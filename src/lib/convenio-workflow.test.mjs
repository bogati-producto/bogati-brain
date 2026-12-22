import {inbox} from './convenio-alerts.mjs';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {issueRecipeSession} from './recipe-auth.mjs';
import {activeStaffOffers,changeOffer,expiredStaffOffers,offerRegister,pdvOffers,staffOffers} from './convenio-workflow.mjs';
import {registerEntries} from './convenio-register.mjs';
import {campaignTotals,offersSaleMode,simulationTotals} from './convenio-costing.mjs';

test('An unavailable presentation cannot contribute cost or PVP, while a missing PVP still permits a fixed-price simulation',()=>{
 const products=[{id:'cup',name:'Cono en vaso',modes:{
  servir:{available:false,pvp:2,cost:.5,issue:'Esta presentación no se ofrece.'},
  pickup:{available:true,pvp:null,cost:.75},
 }}];
 const items=[{id:'cup',quantity:2}];
 assert.equal(offersSaleMode(products[0],'servir'),false);
 assert.equal(campaignTotals({items,presentation:'servir',kind:'price',value:4},products,'discount').promoMargin,null);
 const result=simulationTotals([{...items[0],presentation:'pickup'}],products,4);
 assert.equal(result.cost,1.5);
 assert.equal(result.habitual,null);
 assert.equal(result.promoProfit.toFixed(2),'1.98');
 assert.equal(campaignTotals({items,presentation:'pickup',kind:'percent',value:20},products,'discount').promo,null);
});

test('The standalone simulator compares the same basket at two prices using each row’s presentation',()=>{
 const products=[{id:'magica',name:'Copa Mágica',modes:{servir:{pvp:3.6,cost:1.35},delivery:{pvp:4.1,cost:1.65}}}];
 const items=[{id:'magica',quantity:1,presentation:'servir'},{id:'magica',quantity:1,presentation:'delivery'}];
 const result=simulationTotals(items,products,4.99);
 assert.equal(result.habitual.toFixed(2),'7.70');
 assert.equal(result.cost,3);
 assert.equal(result.promoProfit.toFixed(2),'1.34');
 assert.equal(result.promoMargin.toFixed(1),'30.9');
 assert.equal(simulationTotals(items,products,0).promoProfit,-3);
 assert.equal(simulationTotals(items,products,0).promoMargin,null);
 assert.equal(simulationTotals(items,products,null).promoProfit,null);
 const unavailable=simulationTotals([...items,{id:'otro',quantity:1,presentation:'delivery'}],products,4.99);
 assert.equal(unavailable.promoProfit,null);
 assert.equal(unavailable.habitual,null);
});
import {currentPublishedOffer,duplicateBenefit,editableOffer,formatRedemptionLimit,matchPastedPdvs,offerAvailability,offerClock,offerEmail,searchable} from './convenio-display.mjs';
import {openConvenioStore} from './convenio-store.mjs';
import {GET,POST} from '../app/api/recipes/convenios/route.js';
import {GET as readAccess,POST as saveAccess} from '../app/api/recipes/access/route.js';
import {POST as signIn} from '../app/api/recipes/session/route.js';

const colon={id:'pich-quito-norte-la-colon',name:'PICH QUITO NORTE LA COLON'};
const chillogallo={id:'pich-quito-sur-chillogallo',name:'PICH QUITO SUR CHILLOGALLO'};
const directory=[colon,chillogallo];
const author={id:'author',credentialVersion:'test',email:'marketing@bogati.test',role:'viewer',convenios:'author'};
const product={id:'reviewer',credentialVersion:'test',email:'producto@bogati.ec',role:'admin',convenios:'coordinator'};
const branch=(pdv,email)=>({id:pdv.id,credentialVersion:'test',email,role:'viewer',convenios:'pdv',pdvId:pdv.id});
const benefit={title:'2 Tuli Bogati por $5,50',products:'2 Tuli Bogati',charge:'$5,50',instructions:'Registra 2 Tuli Bogati en la factura.'};
const promo={title:benefit.title,type:'Descuento',requester:'Eduardo Naula',pdvIds:[colon.id,chillogallo.id],startsOn:'2026-11-27',endsOn:'2026-12-26',opens:'09:30',closes:'19:00',notes:'Observaciones internas',benefits:[benefit]};
const artwork='data:image/jpeg;base64,/9j/2Q==';

test('Coordinación updates only the live checkout guide while a replacement draft stays private',()=>{
 const now=new Date('2026-12-08T16:00:00Z');
 let record=changeOffer(null,{action:'create',submitNow:true,details:promo},author,directory,now);
 for(const action of ['approve','sent','confirm','revise']){
  record=changeOffer(record,{action,revision:record.revision,pdvIds:[colon.id]},product,directory,now);
 }
 const change={action:'editCheckoutGuide',reason:'Actualizar pasos',revision:record.revision,version:1,checkoutGuide:'Registra la promoción.\nVerifica el total.',benefitNotes:[''],benefitEmojis:['🥇'],details:{pdvIds:[chillogallo.id]}};
 assert.throws(()=>changeOffer(record,change,author,directory,now),{status:403});
 assert.throws(()=>changeOffer(record,{...change,version:2},product,directory,now),{status:409});
 assert.throws(()=>changeOffer(record,{...change,benefitEmojis:['texto']},product,directory,now),{status:400});
 const next=changeOffer(record,change,product,directory,now);
 assert.deepEqual(next.versions[1],record.versions[1]);
 assert.deepEqual(next.versions[0].confirmations,record.versions[0].confirmations);
 assert.equal(next.versions[0].details.benefits[0].charge,benefit.charge);
 assert.equal(pdvOffers([next],colon.id,now)[0].details.checkoutGuide,change.checkoutGuide);
 assert.equal(pdvOffers([next],colon.id,now)[0].details.benefits[0].emoji,'🥇');
 assert.deepEqual(pdvOffers([next],chillogallo.id,now),[]);
 assert.equal(next.activity[0].version,1);
 assert.equal(next.activity[0].changes[0].after,change.checkoutGuide);
 assert.throws(()=>changeOffer(next,change,product,directory,now),{status:409});
});

test('A new promotion can be sent directly and retains a private Product costing snapshot',()=>{
 const scenario={items:[{id:'magic',quantity:2}],presentation:'servir',kind:'price',value:4.99};
 const productCosts=[{id:'magic',name:'Copa Mágica',modes:{servir:{cost:1.35,pvp:3.60}}}];
 const totals=campaignTotals(scenario,productCosts,'discount');
 assert.equal(totals.habitual,7.2);
 assert.equal(totals.cost,2.7);
 assert.equal(totals.promoProfit.toFixed(2),'1.64');
 assert.equal(totals.promoMargin.toFixed(1),'37.8');
 const now=new Date('2026-12-05T16:00:00Z');
 const details={...promo,format:2,type:'Promoción',benefits:[{...benefit,id:'magic-deal',mode:'discount',
  discountTarget:'product',discountValue:'$4,99 por dos',scenario,startsOn:'2026-12-05',endsOn:'2026-12-06',pdvIds:[colon.id]}]};
 let record=changeOffer(null,{action:'create',submitNow:true,details,serverPricing:productCosts},author,directory,now);
 assert.deepEqual(record.activity.map(event=>event.action),['submit','create']);
 assert.equal(record.versions[0].state,'review');
 assert.equal(record.versions[0].costing.benefits[0].promoProfit,totals.promoProfit);
 for(const action of ['approve','sent','confirm']){
  record=changeOffer(record,{action,revision:record.revision,pdvIds:[colon.id]},product,directory,now);
 }
 const [visible]=pdvOffers([record],colon.id,now);
 assert.equal(visible.details.benefits[0].scenario,undefined);
 assert.equal(visible.costing,undefined);
});

test('The register reports TI confirmations in Ecuador time and counts each ficha once across versions and PDVs',()=>{
 const urdesa='guay-gye-urdesa';
 const details={title:'Promoción Guayaquil',type:'Promoción',format:2,pdvIds:[urdesa,colon.id],
  benefits:[{scope:'national',pdvIds:[urdesa]},{scope:'selected',pdvIds:[colon.id]}]};
 const record={id:'campaign',author:author.email,activity:[
  {action:'submit',version:1,at:'2026-12-01T03:00:00Z',pdvIds:details.pdvIds},
  {action:'submit',version:2,at:'2026-12-15T18:00:00Z',pdvIds:details.pdvIds},
 ],versions:[
  {number:1,details,state:'confirmed',confirmations:[{at:'2026-12-01T05:10:00Z',pdvId:urdesa}]},
  {number:2,details,state:'confirmed',confirmations:[{at:'2026-12-18T10:00:00Z',pdvId:urdesa}]},
 ]};
 const rows=offerRegister([record]);
 const december={month:'2026-12',pdvIds:details.pdvIds};
 const [entry]=registerEntries(rows,december);
 assert.equal(registerEntries(rows,december).length,1);
 assert.equal(entry.requested,true);
 assert.deepEqual([...entry.pending],[colon.id]);
 assert.deepEqual([...entry.confirmed.values()],[{at:'2026-12-18T10:00:00Z',pdvId:urdesa,national:true}]);
 assert.equal(registerEntries(rows,{...december,month:'2026-11'})[0].confirmed.size,0);
 assert.equal(registerEntries(rows,{...december,requester:'otra@bogati.test'}).length,0);
 assert.equal(registerEntries(rows,{...december,pdvIds:[colon.id]})[0].confirmed.size,0);
});

test('Convenio and PDV searches allow repeated spaces and accented names',()=>{
 assert.ok(searchable(promo.title).includes(searchable(' Tuli  Bogati ')));
 assert.ok(searchable(colon.name).includes(searchable('La\u00a0 Colón')));
 assert.equal(searchable('   '),'');
});

test('Pasting PDVs accepts spreadsheet cells, skips zone metadata and reports unmatched names',()=>{
 const text='PDV\r\n  PICH QUITO   NORTE LA COLÓN\tZONA 6\tJIHANA\n\n| PICH QUITO SUR CHILLOGALLO |\n| ZONA 1 |\n| YESSENIA |\nPICH QUITO NORTE LA COLON\nPICH QUITO SUR LOCAL NUEVO';
 assert.deepEqual(matchPastedPdvs(text,directory),{ids:[colon.id,chillogallo.id],unmatched:['PICH QUITO SUR LOCAL NUEVO']});
});

test('A duplicated benefit preserves dates and its own PDV selection and clears a unique code',()=>{
 const original={...benefit,id:'source',mode:'pick',code:'PAUTE1',pdvIds:[colon.id],startsOn:'2026-11-27',scope:'selected'};
 const copy=duplicateBenefit(original,'new');
 assert.deepEqual(copy,{...original,id:'new',title:'',code:''});
 copy.pdvIds.push(chillogallo.id);
 assert.deepEqual(original.pdvIds,[colon.id]);
});

test('The signed creator is the requester even when another account edits the draft',()=>{
 const draft=changeOffer(null,{action:'create',details:{...promo,requester:'other@example.test'}},author,directory);
 assert.equal(draft.versions[0].details.requester,author.email);
 const saved=changeOffer(draft,{action:'save',revision:draft.revision,details:{...promo,requester:product.email}},product,directory);
 assert.equal(saved.versions[0].details.requester,author.email);
 assert.match(offerEmail(saved.versions[0],directory).body,new RegExp(author.email.replaceAll('.','\\.')));
});

test('La Colón has a recurring schedule in Guayaquil and stops at the final closing time',()=>{
 assert.equal(offerAvailability(promo,new Date('2026-11-27T14:29:59Z')).status,'later');
 assert.equal(offerAvailability(promo,new Date('2026-11-27T14:30:00Z')).status,'active');
 assert.equal(offerAvailability(promo,new Date('2026-11-28T00:00:00Z')).status,'later');
 assert.equal(offerAvailability(promo,new Date('2026-12-27T00:00:00Z')).status,'expired');
});

test('The last loaded list advances daily hours and hides individual expired benefits offline',()=>{
 const day='2026-11-27';
 const first={...promo,startsOn:day,endsOn:day};
 const second={...first,endsOn:'2026-12-01'};
 const offer={details:{format:2,benefits:[first,second]}};
 const beforeOpening=currentPublishedOffer(offer,{date:day,time:'09:29'});
 assert.equal(beforeOpening.availability.status,'later');
 assert.equal(currentPublishedOffer(offer,{date:day,time:'09:30'}).availability.status,'active');
 const afterClosing=currentPublishedOffer(offer,{date:day,time:'19:00'});
 assert.equal(afterClosing.availability.status,'later');
 assert.equal(afterClosing.details.benefits.length,1);
 assert.equal(currentPublishedOffer(offer,{date:'2026-12-01',time:'19:00'}),null);
});

test('SQLite migrates repeated old artwork without changing revisions or historical versions',()=>{
 const temporary=mkdtempSync(path.join(tmpdir(),'bogati-artwork-'));
 const previous=process.env.BOGATI_CONVENIOS_FILE;
 const file=path.join(temporary,'offers.sqlite');
 process.env.BOGATI_CONVENIOS_FILE=file;
 const before={id:'66a58fbf-e68a-4c63-bde2-346a85d32e2e',revision:2,versions:[
  {number:1,details:{artwork},confirmations:[]},
  {number:2,details:{artwork},confirmations:[]},
 ]};
 try{
  const old=new DatabaseSync(file);
  old.exec('CREATE TABLE offers (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, value TEXT NOT NULL)');
  old.prepare('INSERT INTO offers VALUES (?,?,?)').run(before.id,'2026-11-29T00:00:00Z',JSON.stringify(before));
  old.close();
  const store=openConvenioStore();
  try{
   const [row]=store.read();
   const id=row.versions[0].details.artwork;
   assert.match(id,/^[0-9a-f]{64}$/);
   assert.equal(store.readArtwork(id),artwork);
   const expected=structuredClone(before);
   for(const version of expected.versions)version.details.artwork=id;
   assert.deepEqual(row,expected);
   const check=new DatabaseSync(file,{readOnly:true});
   try{assert.equal(check.prepare('SELECT count(*) AS total FROM artwork').get().total,1);}
   finally{check.close();}
  }finally{store.close();}
 }finally{
  if(previous===undefined)delete process.env.BOGATI_CONVENIOS_FILE;
  else process.env.BOGATI_CONVENIOS_FILE=previous;
  rmSync(temporary,{recursive:true,force:true});
 }
});

test('A convenio card publishes its institution logo with the confirmed version',()=>{
 const now=new Date('2026-11-28T16:00:00Z');
 const partnerLogoUrl='https://example.com/logo.png';
 const details={...promo,type:'Convenio',partner:'Institución de ejemplo',partnerLogoUrl};
 for(const invalid of ['http://example.com/logo.png','https://user:secret@example.com/logo.png']){
  assert.throws(()=>changeOffer(null,{action:'create',details:{...details,partnerLogoUrl:invalid}},author,directory,now),{status:400});
 }
 let record=changeOffer(null,{action:'create',details},author,directory,now);
 assert.equal(record.versions[0].details.partnerLogoUrl,partnerLogoUrl);
 for(const action of ['submit','approve','sent','confirm']){
  record=changeOffer(record,{action,revision:record.revision,details,pdvIds:[colon.id]},action==='submit'?author:product,directory,now);
 }
 assert.equal(pdvOffers([record],colon.id,now)[0].details.partnerLogoUrl,partnerLogoUrl);
 assert.equal(activeStaffOffers([record],directory,now)[0].details.partnerLogoUrl,partnerLogoUrl);
 assert.deepEqual(pdvOffers([record],chillogallo.id,now),[]);
});

test('An institutional ficha keeps the scope, billing mode and expiration of each benefit',()=>{
 const now=new Date('2026-11-28T16:00:00Z');
 const terms={startsOn:'2026-11-27',endsOn:'2026-11-30',pdvIds:[colon.id]};
 const details={format:2,title:'Convenio institucional',type:'Convenio',partner:'Institución de ejemplo',requester:'Producto',benefits:[
  {...terms,id:'descuento',title:'2 por $5,50',mode:'discount',discountTarget:'product',discountValue:'2 por $5,50',products:'2 Tuli Bogati',code:'sobrante de formulario'},
  {...terms,id:'tarjeta',title:'Tarjeta institucional',mode:'gift',discountTarget:'product',pdvIds:[chillogallo.id]},
  {...terms,id:'producto',title:'Copa con cupón',mode:'pick',products:'Copa Mágica',discountValue:'100% con la tarjeta',pdvIds:[chillogallo.id]},
  {...terms,id:'orden',title:'Orden de consumo',mode:'consumption',allowance:'$15',endsOn:'2026-12-31',pdvIds:[],internalBeneficiaries:['private']},
 ]};
 const unauthorized={...details,benefits:[{...details.benefits[1],code:'Solo PM'}]};
 assert.throws(()=>changeOffer(null,{action:'create',details:unauthorized},author,directory,now),{status:403});
 let record=changeOffer(null,{action:'create',details},author,directory,now);
 const apply=(action,actor,payload={})=>{
  record=changeOffer(record,{action,revision:record.revision,...payload},actor,directory,now);
 };
 apply('submit',author,{details});
 assert.throws(()=>apply('approve',product),/código de cada Gift Card/);
 assert.throws(()=>apply('setGiftCode',author,{benefitId:'tarjeta',code:'PM-12'}),{status:403});
 apply('setGiftCode',product,{benefitId:'tarjeta',code:'PM-12'});
 apply('approve',product);
 assert.match(offerEmail(record.versions[0],directory).body,/Cupo de referencia: \$15/);
 apply('sent',product);
 apply('confirm',product,{pdvIds:[colon.id]});
 assert.deepEqual(pdvOffers([record],chillogallo.id,now),[]);
 apply('confirm',product,{pdvIds:[chillogallo.id]});
 const contents=pdv=>pdvOffers([record],pdv.id,now)[0].details;
 assert.deepEqual(contents(colon).benefits.map(b=>b.id),['descuento','orden']);
 assert.equal(contents(colon).benefits[0].code,'');
 assert.deepEqual(contents(chillogallo).benefits.map(b=>b.id),['tarjeta','producto','orden']);
 assert.equal(contents(chillogallo).benefits[0].discountTarget,'invoice');
 assert.equal(contents(chillogallo).benefits[0].code,'PM-12');
 assert.equal(contents(chillogallo).benefits[1].discountTarget,'product');
 assert.equal(contents(colon).benefits[1].scope,'national');
 assert.doesNotMatch(JSON.stringify(contents(colon)),/pdvIds|internalBeneficiaries/);
 const broad=activeStaffOffers([record],directory,now)[0];
 assert.equal(broad.details.benefits.length,4);
 assert.deepEqual(broad.details.benefits.find(b=>b.id==='orden').locations,[colon.name,chillogallo.name]);
 const december=new Date('2026-12-01T15:00:00Z');
 assert.deepEqual(pdvOffers([record],colon.id,december)[0].details.benefits.map(b=>b.id),['orden']);
 const archived=expiredStaffOffers([record],directory,december);
 assert.deepEqual(archived.map(item=>item.archiveKey),['descuento','tarjeta','producto']);
 assert.deepEqual(archived.map(item=>item.pdvs),[[colon],[chillogallo],[chillogallo]]);
});

test('Existing Pick & Gift and discount fichas inherit their approved terms when edited',()=>{
 const oldAgreement={...promo,type:'Pick & Gift',partner:'El Sagrario',artwork:'existing artwork'};
 const draft=editableOffer(oldAgreement);
 assert.equal(draft.type,'Convenio');
 assert.equal(draft.artwork,oldAgreement.artwork);
 assert.equal(draft.benefits[0].mode,'pick');
 assert.deepEqual(draft.benefits[0].pdvIds,promo.pdvIds);
 assert.equal(draft.benefits[0].startsOn,promo.startsOn);
 assert.equal(editableOffer(promo).benefits[0].mode,'discount');
 const oldOrder={...promo,type:'Gift Card',title:'Orden de consumo · $15 de saldo inicial'};
 assert.equal(editableOffer(oldOrder).benefits[0].mode,'consumption');
 assert.match(offerEmail({details:oldOrder},directory).body,/Modalidad: Orden de consumo/);
});

test('Consumption beneficiaries preserve leading zeroes and stay in the internal ficha',()=>{
 const now=new Date('2026-11-28T16:00:00Z');
 const beneficiary={name:'Persona de prueba',cedula:'0012345678'};
 const order={id:'orden',mode:'consumption',title:'Orden de consumo',allowance:'$15',startsOn:'2026-11-28',endsOn:'2026-11-30',beneficiaries:[beneficiary]};
 const details={format:2,type:'Convenio',title:'Convenio de prueba',partner:'Institución de prueba',requester:'Producto',benefits:[order]};
 assert.throws(()=>changeOffer(null,{action:'create',details:{...details,benefits:[{...order,beneficiaries:[beneficiary,beneficiary]}]}},author,directory,now),/cédula repetida/);
 let record=changeOffer(null,{action:'create',details},author,directory,now);
 const apply=(action,actor,payload={})=>{
  record=changeOffer(record,{action,revision:record.revision,...payload},actor,directory,now);
 };
 assert.throws(()=>apply('submit',author,{details:{...details,benefits:[{...order,beneficiaries:[{name:'Nombre sin cédula'}]}]}}),/Completa el nombre y la cédula/);
 apply('submit',author,{details});
 assert.deepEqual(staffOffers([record],author)[0].current.details.benefits[0].beneficiaries,[beneficiary]);
 assert.deepEqual(staffOffers([record],product)[0].current.details.benefits[0].beneficiaries,[beneficiary]);
 assert.deepEqual(staffOffers([record],{...author,email:'otro@bogati.test'}),[]);
 apply('approve',product);
 assert.doesNotMatch(offerEmail(record.versions[0],directory).body,/0012345678|Persona de prueba/);
 apply('sent',product);
 apply('confirm',product,{pdvIds:[colon.id]});
 const publicViews=[pdvOffers([record],colon.id,now),activeStaffOffers([record],directory,now),expiredStaffOffers([record],directory,new Date('2026-12-01T16:00:00Z'))];
 for(const view of publicViews){
  assert.equal(view.length,1);
  assert.equal(view[0].details.benefits[0].beneficiaries,undefined);
 }
});

test('Pick & Gift keeps each Paute code, the shared national cap and the DIMAMBRU lot distinct',()=>{
 const paute={id:'azuy-paute',name:'AZUY PAUTE'};
 const stores=[...directory,paute];
 const pick=(code,products,terms)=>({id:code,title:code,mode:'pick',code,products,discountValue:'100% sobre el producto',charge:'$0,00',...terms});
 const create=(title,benefits,terms={})=>({format:2,title,type:'Promoción',requester:'Producto',benefits,...terms});
 function submit(details,date,confirmedAt=[]){
  const now=new Date(date);
  let record=changeOffer(null,{action:'create',details},author,stores,now);
  const apply=(action,actor,body={})=>{record=changeOffer(record,{action,revision:record.revision,...body},actor,stores,now);};
  apply('submit',author,{details});
  apply('approve',product);
  apply('sent',product);
  if(confirmedAt.length)apply('confirm',product,{pdvIds:confirmedAt});
  return record;
 }
 const terms={pdvIds:[paute.id],startsOn:'2026-11-23',endsOn:'2026-11-27',redemptionLimit:1,redemptionScope:'global'};
 const pauteOffer=create('Pick & Gift Paute',['BGTPAUTE1','BGTPAUTE2'].map(code=>pick(code,'1 Copa Bogati',terms)));
 const pauteDate='2026-11-24T16:00:00Z';
 const pauteRecord=submit(pauteOffer,pauteDate,[paute.id]);
 const pauteReceipt=pdvOffers([pauteRecord],paute.id,new Date(pauteDate))[0];
 assert.deepEqual(pauteReceipt.details.benefits.map(b=>[b.code,b.redemptionLimit,b.redemptionScope]),[['BGTPAUTE1',1,'global'],['BGTPAUTE2',1,'global']]);
 assert.deepEqual(pdvOffers([pauteRecord],colon.id,new Date(pauteDate)),[]);
 const pauteEmail=offerEmail(pauteRecord.versions[0],stores).body;
 for(const code of ['BGTPAUTE1','BGTPAUTE2'])assert.match(pauteEmail,new RegExp('Código de canje: '+code+'\\nLímite de canjes por código: 1 canje en total'));
 assert.deepEqual(expiredStaffOffers([pauteRecord],stores,new Date('2026-11-28T16:00:00Z')).map(item=>item.details.benefits[0].code),['BGTPAUTE1','BGTPAUTE2']);

 const nationalDate='2026-11-18T16:00:00Z';
 const national=pick('BGT010','1 Copa Promocional',{scope:'national',startsOn:'2026-11-16',endsOn:'2026-11-25',redemptionLimit:400,redemptionScope:'global'});
 const nationalRecord=submit(create('Copa Promocional nacional',[national]),nationalDate,stores.map(pdv=>pdv.id));
 for(const pdv of stores){
  const [offer]=pdvOffers([nationalRecord],pdv.id,new Date(nationalDate));
  assert.match(formatRedemptionLimit(offer.details.benefits[0]),/400 canjes en total a nivel nacional.*compartido/);
 }
 assert.match(offerEmail(nationalRecord.versions[0],stores).body,/Código de canje: BGT010\nLímite de canjes por código: 400 canjes en total a nivel nacional/);
 assert.equal(formatRedemptionLimit({...national,redemptionScope:'pdv'}),'400 canjes por PDV');

 const dimambru=pick('DIMAMBRUCGJR','1 Copa Gelaxia Jr.',{scope:'national',startsOn:'2026-09-01',endsOn:'2026-11-01'});
 const institution={type:'Convenio',partner:'DIMAMBRU',couponQuantity:8};
 const lot=submit(create('Tickets corporativos DIMAMBRU',[dimambru],institution),'2026-09-02T16:00:00Z');
 const lotEmail=offerEmail(lot.versions[0],stores).body;
 assert.match(lotEmail,/Cupones emitidos: 8/);
 assert.match(lotEmail,/Código de canje: DIMAMBRUCGJR/);
 assert.doesNotMatch(lotEmail,/Límite de canjes/);

 const firstPauteCode=pauteOffer.benefits[0];
 assert.throws(()=>submit(create('Sin código',[{...firstPauteCode,code:''}]),pauteDate),/Ingresa el código de canje/);
 assert.throws(()=>submit(create('Sin alcance',[{...firstPauteCode,redemptionScope:''}]),pauteDate),/alcance del límite/);
 assert.throws(()=>submit(create('Límite inválido',[{...firstPauteCode,redemptionLimit:0}]),pauteDate),/entero mayor que cero/);
 assert.throws(()=>submit(create('Código repetido',[firstPauteCode,{...firstPauteCode,id:'otro',code:'bgtpaute1'}]),pauteDate),{code:'convenios_code_conflict'});
});

test('Expired offers keep the original version, expiration month and stores confirmed before close',()=>{
 const beforeClose='2026-12-31T23:59:00Z';
 const afterClose='2027-01-01T00:01:00Z';
 const guidance={...promo,endsOn:'2026-12-31'};
 const record={id:'tuli',versions:[{
  number:1,details:guidance,confirmations:[
   {pdvId:colon.id,at:'2026-11-27T14:30:00Z'},
   {pdvId:chillogallo.id,at:afterClose},
  ],
 },{
  number:2,details:{...guidance,title:'Borrador posterior'},confirmations:[],
 }]};
 assert.deepEqual(expiredStaffOffers([record],directory,new Date(beforeClose)),[]);
 const [history]=expiredStaffOffers([record],directory,new Date(afterClose));
 assert.equal(history.version,1);
 assert.equal(history.details.title,promo.title);
 assert.equal(history.details.endsOn.slice(0,7),'2026-12');
 assert.equal(history.availability.status,'expired');
 assert.deepEqual(history.pdvs,[colon]);
 assert.equal(history.details.notes,undefined);
 assert.deepEqual(expiredStaffOffers([record],[colon],new Date(afterClose),colon.id),[history]);
 assert.deepEqual(expiredStaffOffers([record],[chillogallo],new Date(afterClose),chillogallo.id),[]);
 assert.deepEqual(pdvOffers([record],colon.id,new Date(afterClose)),[]);
});

test('A returned draft and a new version retain the previous confirmed copy until TI confirms the replacement',()=>{
 const now=new Date('2026-11-28T16:00:00Z');
 let record=changeOffer(null,{action:'create',details:promo},author,directory,now);
 function apply(action,actor,body={}){
  record=changeOffer(record,{action,revision:record.revision,...body},actor,directory,now);
 }
 apply('submit',author,{details:promo});
 assert.throws(()=>apply('approve',author),{status:403});
 apply('return',product,{note:'Verifica el horario.'});
 assert.equal(record.versions[0].state,'returned');
 apply('submit',author,{details:promo});
 apply('approve',product);
 assert.match(offerEmail(record.versions[0],directory).body,/09:30 a 19:00/);
 assert.equal(pdvOffers([record],colon.id,now).length,0);
 assert.deepEqual(activeStaffOffers([record],directory,now),[]);
 apply('sent',product);
 apply('confirm',product,{pdvIds:[colon.id]});
 assert.equal(pdvOffers([record],colon.id,now)[0].version,1);
 assert.equal(pdvOffers([record],chillogallo.id,now).length,0);
 apply('revise',author);
 const revised={...promo,benefits:[{...benefit,charge:'$5,25'}]};
 apply('submit',author,{details:revised,reason:'Ajuste de precio',effectiveAt:'2026-11-28T10:00'});
 apply('approve',product);
 assert.equal(pdvOffers([record],colon.id,now)[0].details.benefits[0].charge,'$5,50');
 apply('sent',product);
 apply('confirm',product,{pdvIds:[chillogallo.id]});
 const byVersion=activeStaffOffers([record],directory,now).sort((a,b)=>a.version-b.version);
 assert.deepEqual(byVersion.map(offer=>offer.locations),[[colon.name],[chillogallo.name]]);
 assert.equal(byVersion[0].details.benefits[0].charge,'$5,50');
 assert.equal(byVersion[1].details.benefits[0].charge,'$5,25');
 apply('confirm',product,{pdvIds:[colon.id]});
 assert.equal(pdvOffers([record],colon.id,now)[0].details.benefits[0].charge,'$5,25');
 assert.equal(pdvOffers([record],chillogallo.id,now)[0].version,2);
 assert.deepEqual(activeStaffOffers([record],directory,now).map(offer=>offer.locations),[[colon.name,chillogallo.name]]);
 assert.deepEqual(activeStaffOffers([record],directory,new Date('2026-12-27T00:01:00Z')),[]);
 assert.equal(record.versions[0].details.benefits[0].charge,'$5,50');
});

async function verifyPdvAccess(storage){
 const temporary=mkdtempSync(path.join(tmpdir(),'bogati-convenios-'));
 const env={BOGATI_PDV_DIRECTORY:path.join(temporary,'pdvs.txt'),BOGATI_CONVENIOS_FILE:path.join(temporary,'offers.sqlite'),RECIPE_ACCESS_FILE:path.join(temporary,'access.json')};
 if(storage==='supabase')Object.assign(env,{
  VERCEL:'1',VERCEL_ENV:'production',BOGATI_CONVENIOS_ENABLED:'1',
  SUPABASE_URL:'https://bogati.example.test',SUPABASE_SECRET_KEY:'sb_secret_fixture',
 });
 const before=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
 const originalFetch=globalThis.fetch;
 Object.assign(process.env,env);
 const guayaquil={id:'guay-gye-urdesa',name:'GUAY GYE URDESA'};
 const testDirectory=[...directory,guayaquil];
 const unassigned={...branch(colon,'otra@bogati.test'),id:'other',convenios:'none'};
 const community={...author,id:'community',email:'community@bogati.test'};
 const access={secret:'local-test-key',users:[author,product,unassigned,community]};
 const origin='http://localhost:3000';
 const cookieFor=user=>!user?'':user.cookie||'recipe_session='+issueRecipeSession({...access,user,role:user.role},user.email);
 const request=(route,user,body)=>new Request(origin+'/api/recipes/'+route,{
  method:body?'POST':'GET',headers:{Origin:origin,Cookie:cookieFor(user)},body:body?JSON.stringify(body):undefined,
 });
 const call=(user,body)=>(body?POST:GET)(request('convenios',user,body));
 async function account(email,pdv){
  const password='consulta-de-prueba';
  const saved=await saveAccess(request('access',product,{action:'createUser',email,password,phone:'0991234567',role:'viewer',convenios:'pdv',pdvId:pdv.id,canChangePassword:false}));
  assert.equal(saved.status,200);
  const login=await signIn(request('session',null,{email,password}));
  assert.equal(login.status,200);
  assert.equal((await login.json()).pdvId,pdv.id);
  const cookie=login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  return {cookie};
 };
 try{
  const source=testDirectory.map(pdv=>pdv.name).join('\n');
  const images=new Map();
  let conflict=false;
  let codeConflict=false;
  if(storage==='supabase'){
   const offers=new Map([['directory',{id:'directory',revision:0,value:{source}}]]);
   const accounts=new Map([['access',{id:'access',revision:0,value:access}]]);
   globalThis.fetch=async (input,{method,headers,body})=>{
    const url=new URL(input);
    assert.equal(url.origin,env.SUPABASE_URL);
    assert.equal(headers.apikey,env.SUPABASE_SECRET_KEY);
    const table=url.pathname==='/rest/v1/convenios_store'?offers:url.pathname==='/rest/v1/convenios_artwork'?images:accounts;
    const id=url.searchParams.get('id')?.slice(3);
    const revision=url.searchParams.get('revision')?.slice(3);
    if(method==='GET'){
     if(url.searchParams.get('id')?.startsWith('eq.'))return Response.json(table.has(id)?[table.get(id)]:[]);
     return Response.json([...table.values()].filter(row=>row.id!=='directory'));
    }
    const change=JSON.parse(body);
    if(codeConflict&&table===offers){
     codeConflict=false;
     return Response.json({code:'PT409',message:'convenios_code_conflict'},{status:409});
    }
    if(method==='POST'){
     if(table===images){
      assert.match(headers.Prefer,/resolution=ignore-duplicates/);
      for(const row of change)table.set(row.id,row);
      return Response.json(change.map(({id})=>({id})));
     }
     assert.equal(table.has(change.id),false);
     table.set(change.id,change);
     return Response.json([{id:change.id}]);
    }
    assert.equal(method,'PATCH');
    if(conflict&&table===offers){
     conflict=false;
     return Response.json([]);
    }
    if(String(table.get(id)?.revision)!==revision)return Response.json([]);
    table.set(id,{...change,id});
    return Response.json([{id}]);
   };
   const {settingsId}=await import('./convenio-push-store.mjs');
   const published=await (await GET(request('convenios?pushPublicKey=1'))).json();
   assert.deepEqual(Object.keys(published),['key']);
   assert.equal(published.key,offers.get(settingsId).value.keys.publicKey);
   const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/fake',keys:{auth:'a'.repeat(22),p256dh:published.key}};
   const enroll=remove=>POST(request('convenios?alerts=1',author,{subscription,remove}));
   assert.equal((await enroll(false)).status,200);
   assert.equal(Object.keys(offers.get(settingsId).value.devices).length,1);
   const response=await call(product);
   assert.equal(response.status,200);
   assert.ok(!(await response.text()).includes(offers.get(settingsId).value.keys.privateKey));
   assert.equal((await enroll(true)).status,200);
   assert.equal(Object.keys(offers.get(settingsId).value.devices).length,0);
  }else{
   writeFileSync(env.BOGATI_PDV_DIRECTORY,source);
   writeFileSync(env.RECIPE_ACCESS_FILE,JSON.stringify(access));
  }
  const local=await account('lacolon@bogati.test',colon);
  const other=await account('chillogallo@bogati.test',chillogallo);
  const assigned=[];
  for(const storeRole of ['manager','zonal']){
   const body={action:'createUser',name:'Responsable prueba',email:storeRole+'@example.invalid',password:'only-for-test',phone:'0991234567',canChangePassword:true,storeRole,storeIds:[colon.id]};
   assert.equal((await saveAccess(request('access',product,{...body,storeIds:['missing']}))).status,400);
   const saved=await saveAccess(request('access',product,body));
   assert.equal(saved.status,200);
   const user=(await saved.json()).users.find(u=>u.email===body.email);
   const signed=await signIn(request('session',null,{email:body.email,password:body.password}));
   user.cookie=signed.headers.get('set-cookie').split(';')[0];
   assigned.push(user);
   assert.equal(user.convenios,'operations');
   assert.equal(user.role,'viewer');
   const limited=await (await readAccess(request('access',user))).json();
   assert.deepEqual(limited.users.map(u=>u.pdvId),[colon.id]);
   assert.equal(limited.readOnly,true);
   assert.equal((await call(user,{action:'create'})).status,403);
  }
  const reassigned=async storeIds=>{
   const u=assigned[0];
   const saved=await saveAccess(request('access',product,{action:'updateUser',id:u.id,name:u.name,phone:u.phone,canChangePassword:true,storeRole:'manager',storeIds}));
   assert.equal(saved.status,200);
  };
  assert.equal((await call(null)).status,401);
  assert.equal((await call(unassigned)).status,403);
  const {date}=offerClock(new Date());
  const details={...promo,format:2,type:'Convenio',partner:'Empresa de prueba',artwork,benefits:[{
   ...benefit,mode:'discount',discountTarget:'product',discountValue:'2 por $5,50',scope:'selected',pdvIds:[colon.id],startsOn:date,endsOn:date,
  }]};
  assert.equal((await call(local,{action:'create',details})).status,403);
  const create=await call(author,{action:'create',details});
  assert.equal(create.status,200);
  let {id,records:[initial]}=await create.json();
  let revision=initial.revision;
  const photoPath=initial.current.details.artwork;
  assert.match(photoPath,/^\/api\/recipes\/convenios\?offer=.*&artwork=[0-9a-f]{64}$/);
  const photo=(path,user,etag)=>GET(new Request(origin+path,{headers:{Cookie:cookieFor(user),...(etag?{'If-None-Match':etag}:{})}}));
  assert.equal((await photo(photoPath,local)).status,404);
  assert.equal((await photo(photoPath,community)).status,404);
  const mutate=async (user,action,data={})=>{
   const response=await call(user,{id,revision,action,...data});
   assert.equal(response.status,200);
   const {records}=await response.json();
   revision=records.find(item=>item.id===id).revision;
  };
  if(storage==='supabase'){
   conflict=true;
   assert.equal((await call(author,{id,revision,action:'submit',details})).status,409);
  }
  const {artwork:omittedArtwork,...retainedDetails}=details;
  assert.equal(omittedArtwork,artwork);
  await mutate(author,'submit',{details:retainedDetails});
  assert.equal((await call(author,{id,revision,action:'approve'})).status,403);
  assert.deepEqual((await (await call(community)).json()).records,[]);
  assert.equal((await (await call(product)).json()).records[0].current.state,'review');
  await mutate(product,'approve');
  assert.deepEqual((await (await call(local)).json()).records,[]);
  assert.deepEqual((await (await call(product)).json()).active,[]);
  assert.deepEqual((await (await call(product)).json()).expired,[]);
  assert.deepEqual((await (await call(community)).json()).active,[]);
  await mutate(product,'sent');
  await mutate(product,'confirm',{pdvIds:[colon.id]});
  for(const user of assigned)assert.equal((await (await call(user)).json()).records.length,1);
  await reassigned([chillogallo.id]);
  assert.equal((await (await call(assigned[0])).json()).records.length,0);
  assert.equal((await photo(photoPath,assigned[0])).status,404);
  assert.equal((await (await call(assigned[1])).json()).records.length,1);
  const view=await (await call(local)).json();
  assert.equal(view.records.length,1);
  assert.equal(view.records[0].details.benefits[0].charge,'$5,50');
  assert.equal(view.directory,undefined);
  assert.deepEqual(view.expired,[]);
  assert.equal(view.register,undefined);
  assert.equal(view.records[0].details.notes,undefined);
  assert.ok(view.checkedAt);
  assert.equal(view.records[0].details.artwork,photoPath);
  const original=await photo(photoPath,local);
  const etag=original.headers.get('etag');
  assert.equal(original.status,200);
  assert.equal(original.headers.get('content-type'),'image/jpeg');
  assert.equal(Buffer.from(await original.arrayBuffer()).toString('base64'),artwork.split(',')[1]);
  assert.equal((await photo(photoPath,local,etag)).status,304);
  assert.equal((await photo(photoPath,other,etag)).status,404);
  assert.deepEqual((await (await call(other)).json()).records,[]);
  const communityView=await (await call(community)).json();
  assert.deepEqual(communityView.records,[]);
  assert.deepEqual(communityView.expired,[]);
  const [tracked]=communityView.register;
  assert.equal(tracked.requester,author.email);
  assert.deepEqual(tracked.confirmations.map(item=>item.pdvId),[colon.id]);
  assert.equal(tracked.details,undefined);
  assert.deepEqual(communityView.active.map(item=>[item.id,item.locations]),[[id,[colon.name]]]);
  await mutate(author,'revise');
  const history=user=>GET(request('convenios?history='+id,user));
  for(const user of [author,product])assert.deepEqual((await (await history(user)).json()).versions.map(v=>v.number),[1,2]);
  assert.equal((await history(community)).status,404);
  const afterRevision=await (await call(author)).json();
  assert.equal(afterRevision.records[0].current.details.artwork,photoPath);
  const copy={action:'create',copyArtwork:true,replica:true,id,revision,details:{...retainedDetails,title:'Copia de prueba',
   benefits:[{...retainedDetails.benefits[0],pdvIds:[guayaquil.id]}]}};
  assert.equal((await call(community,copy)).status,404);
  const duplicated=await (await call(author,copy)).json();
  const replica=duplicated.records.find(item=>item.id===duplicated.id);
  assert.deepEqual(replica.replicatedFrom,{id,title:promo.title});
  assert.deepEqual(replica.current.details.pdvIds,[guayaquil.id]);
  const reference=replica.current.details.artwork;
  assert.notEqual(reference,photoPath);
  assert.equal(new URL(origin+reference).searchParams.get('artwork'),new URL(origin+photoPath).searchParams.get('artwork'));
  assert.equal((await photo(reference,author)).status,200);
  assert.equal((await photo(reference,local)).status,404);
  if(storage==='supabase')assert.equal(images.size,1);

  const national={...retainedDetails,type:'Promoción',title:'Promoción nacional',benefits:[{...details.benefits[0],title:'Beneficio nacional',scope:'national'}]};
  const createdNational=await call(author,{action:'create',details:national});
  assert.equal(createdNational.status,200);
  const nationwide=await createdNational.json();
  const nationalRecord=nationwide.records.find(item=>item.id===nationwide.id);
  assert.deepEqual(new Set(nationalRecord.current.details.pdvIds),new Set(testDirectory.map(pdv=>pdv.id)));
  id=nationwide.id;
  revision=nationalRecord.revision;
  await mutate(author,'submit',{details:national});
  await mutate(product,'approve');
  await mutate(product,'sent');
  const titles=async user=>(await (await call(user)).json()).records.map(item=>item.details.title).sort();
  assert.deepEqual(await titles(local),[promo.title]);
  assert.deepEqual(await titles(other),[]);
  await mutate(product,'confirm',{pdvIds:testDirectory.map(pdv=>pdv.id)});
  const newAccount=await account('urdesa@bogati.test',guayaquil);
  assert.deepEqual(await titles(local),[promo.title,national.title].sort());
  assert.deepEqual(await titles(other),[national.title]);
  assert.deepEqual(await titles(newAccount),[national.title]);

  assert.equal((await call(author,{action:'delete',id,revision})).status,409);
  assert.equal((await call(author,{action:'archive',id,revision})).status,403);
  assert.equal((await call(local,{action:'archive',id,revision})).status,403);
  const beforeArchive=revision;
  await mutate(product,'archive');
  assert.equal((await call(product,{action:'restore',id,revision:beforeArchive})).status,409);
  const archivedView=await (await call(author)).json();
  const archived=archivedView.records.find(item=>item.id===id);
  assert.equal(archived.archived.actor,product.email);
  assert.equal(archived.current.state,'confirmed');
  assert.equal(archived.activity[0].action,'archive');
  assert.equal(archivedView.register.find(item=>item.id===id).confirmations.length,testDirectory.length);
  assert.equal(archivedView.register.find(item=>item.id===id).current,false);
  assert.deepEqual(await titles(newAccount),[]);
  await mutate(product,'restore');
  assert.deepEqual(await titles(newAccount),[national.title]);

  const replicaRevision=replica.revision;
  id=replica.id;
  revision=replicaRevision;
  assert.equal((await call(community,{action:'delete',id,revision})).status,404);
  await mutate(author,'archive');
  assert.equal((await call(author,{action:'save',id,revision,details:copy.details})).status,409);
  assert.equal((await call(author,{action:'delete',id,revision:replicaRevision})).status,409);
  const removed=await call(author,{action:'delete',id,revision});
  assert.equal(removed.status,200);
  assert.equal((await removed.json()).records.some(item=>item.id===id),false);
  assert.equal((await photo(reference,author)).status,404);
  assert.equal((await photo(photoPath,local)).status,200);
  assert.equal((await call(author,{action:'restore',id,revision:revision+1})).status,404);

  const cardDetails=(mode,code)=>({...national,title:mode,benefits:[{...national.benefits[0],mode,code}]});
  const pickDraft=await call(author,{action:'create',details:cardDetails('pick','Paute-001')});
  assert.equal(pickDraft.status,200);
  const pickResult=await pickDraft.json();
  id=pickResult.id;
  revision=pickResult.records.find(item=>item.id===id).revision;
  await mutate(author,'archive');
  if(storage==='sqlite'){
   const duplicate=await call(product,{action:'create',details:cardDetails('gift','  paute-001  ')});
   assert.equal(duplicate.status,409);
   assert.match((await duplicate.json()).error,/código ya está asignado/);
  }
  const giftRequest=await call(author,{action:'create',submitNow:true,details:cardDetails('gift','')});
  assert.equal(giftRequest.status,200);
  const giftResult=await giftRequest.json();
  const giftRecord=giftResult.records.find(item=>item.id===giftResult.id);
  if(storage==='supabase')codeConflict=true;
  const rejected=await call(product,{action:'setGiftCode',id:giftRecord.id,revision:giftRecord.revision,
   benefitId:giftRecord.current.details.benefits[0].id,code:'PAUTE-001'});
  assert.equal(rejected.status,409);
  assert.match((await rejected.json()).error,/código ya está asignado/);
 }finally{
  globalThis.fetch=originalFetch;
  for(const [key,value] of Object.entries(before)){
   if(value===undefined)delete process.env[key];
   else process.env[key]=value;
  }
  rmSync(temporary,{recursive:true,force:true});
 }
}

test('Local accounts see only confirmed offers for their linked PDV, including national promotions',()=>verifyPdvAccess('sqlite'));
test('Production Supabase keeps approval, account scope and optimistic revisions',()=>verifyPdvAccess('supabase'));

test('Campana de Convenios por rol y PDV, sin aviso de envío a TI',()=>{
 const now=new Date('2026-12-08T16:00:00Z');
 let record=changeOffer(null,{action:'create',submitNow:true,details:promo},author,directory,now);
 const notices=user=>inbox([record],user);
 const apply=(action,fields={})=>record=changeOffer(record,{action,revision:record.revision,...fields},product,directory,now);
 assert.equal(notices(product).length,1);
 assert.equal(notices(author).length,0);
 const submitted=record;
 apply('return',{note:'Cambiar fecha'});
 assert.match(notices(author)[0].contact,/Cambiar fecha/);
 record=submitted;
 apply('approve');
 assert.equal(notices(author).length,1);
 const approved=record.notices;
 apply('sent');
 assert.deepEqual(record.notices,approved);
 const local=branch(colon,'local@example.com');
 assert.equal(notices(local).length,0);
 apply('confirm',{pdvIds:[colon.id,chillogallo.id]});
 assert.equal(notices(author).length,2);
 assert.equal(notices(local).length,1);
 assert.equal(notices(branch({id:'otro'},'otro@example.com')).length,0);
 for(const storeRole of ['zonal','manager']){
  const user={storeRole,convenios:'operations',storeIds:promo.pdvIds};
  assert.equal(notices(user).length,1);
  assert.match(notices(user)[0].contact,/2 PDV/);
  assert.equal(notices({...user,storeIds:['otro']}).length,0);
 }
 assert.equal(notices({...author,email:'otro@example.com'}).length,0);
 assert.ok(!JSON.stringify(notices(local)).includes(author.email));
 record=submitted;
 apply('approve');apply('sent');apply('confirm',{pdvIds:[colon.id]});
 assert.equal(notices(branch(chillogallo,'otro@example.com')).length,0);
});

test('Web Push envía solo a dispositivos asignados y retira los caducados',async t=>{
 const {registerPush,dispatchNotice}=await import('./convenio-push.mjs');
 const {default:push}=await import('web-push');
 const temp=mkdtempSync(path.join(tmpdir(),'brain-push-'));
 const keys=push.generateVAPIDKeys();
 const env={BOGATI_PUSH_FILE:path.join(temp,'push.db'),BOGATI_PDV_DIRECTORY:path.join(temp,'directory'),BOGATI_PUSH_PUBLIC_KEY:keys.publicKey,BOGATI_PUSH_PRIVATE_KEY:keys.privateKey};
 writeFileSync(env.BOGATI_PDV_DIRECTORY,'');
 for(const [key,value] of Object.entries(env)){
  const prev=process.env[key];process.env[key]=value;
  t.after(()=>{if(prev===undefined)delete process.env[key];else process.env[key]=prev});
 }
 t.after(()=>rmSync(temp,{recursive:true,force:true}));
 const users=[branch(colon,'local@test'),branch(chillogallo,'otro@test'),author];
 const sub=id=>({endpoint:'https://fcm.googleapis.com/fcm/send/'+id,keys:{auth:'a'.repeat(22),p256dh:keys.publicKey}});
 await assert.rejects(registerPush('a',{subscription:{...sub('a'),endpoint:'https://example.org'}}));
 for(const u of users)await registerPush(u.id,{subscription:sub(u.id)});
 const send=t.mock.method(push,'sendNotification',async subscription=>{
  if(subscription.endpoint===sub(author.id).endpoint)throw Object.assign(Error(),{statusCode:410});
 });
 const item={action:'confirm',id:'n1',author:author.email,pdvIds:[colon.id],periods:[]};
 await dispatchNotice(item,users);
 assert.equal(send.mock.calls.length,2);
 await dispatchNotice(item,users);
 assert.equal(send.mock.calls.length,3);
 assert.equal(send.mock.calls[2].arguments[0].endpoint,sub(colon.id).endpoint);
 assert.deepEqual(JSON.parse(send.mock.calls[2].arguments[1]),{id:'n1'});
});

test('Cambios programados: se mantienen precio y PDV hasta la hora de Ecuador y confirmación individual',()=>{
 const now=new Date('2026-12-08T16:00:00Z');
 let record=changeOffer(null,{action:'create',submitNow:true,details:promo},author,directory,now);
 const act=(action,extra={},who=product)=>record=changeOffer(record,{action,revision:record.revision,...extra},who,directory,now);
 act('approve');act('sent');act('confirm',{pdvIds:promo.pdvIds});
 act('revise',{},author);
 const details={...promo,pdvIds:[colon.id],benefits:[{...benefit,charge:'$4,99'}]};
 const plan={details,reason:'Ajustar el precio y retirar un local',effectiveAt:'2026-12-08T14:30'};
 assert.throws(()=>act('submit',{...plan,reason:'  '}),/motivo/);
 assert.throws(()=>act('submit',{...plan,effectiveAt:''}),/fecha y hora/);
 assert.throws(()=>act('submit',{...plan,approveNow:true},author),{status:403});
 act('submit',{...plan,approveNow:true});
 assert.equal(record.versions[1].state,'approved');
 assert.equal(record.versions[1].createdBy,author.email);
 assert.match(offerEmail(record.versions[1],directory).body,/PDV retirados/);
 act('sent');act('confirm',{pdvIds:[colon.id]});
 const before=new Date('2026-12-08T19:29:59Z'),after=new Date('2026-12-08T19:30:00Z');
 assert.equal(pdvOffers([record],colon.id,before)[0].version,1);
 assert.equal(pdvOffers([record],colon.id,after)[0].version,2);
 assert.equal(pdvOffers([record],chillogallo.id,after)[0].version,1);
 act('confirm',{pdvIds:[chillogallo.id]});
 assert.equal(pdvOffers([record],chillogallo.id,before)[0].version,1);
 assert.equal(pdvOffers([record],chillogallo.id,after).length,0);
 assert.ok(inbox([record],branch(chillogallo,'pdv@test'))[0].removed);
 act('revise',{sourceVersion:1});
 assert.equal(record.versions[2].details.benefits[0].charge,benefit.charge);
 assert.equal(record.versions[2].state,'draft');
});
