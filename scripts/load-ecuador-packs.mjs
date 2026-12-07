import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {localRecipeCatalog} from '../src/lib/recipe-catalog-provider.mjs';
import {materialCost,usesOf} from '../src/lib/material-hub.mjs';
import {recipeCost} from '../src/lib/recipe-catalog.mjs';
import {salesSummary} from '../src/lib/recipe-workflow.mjs';

const mark='packs-ecuador-asinfo-2026-12';
const at=new Date().toISOString();
const actor='Producto · carga local de lista confirmada';
const mid=slug=>'mat-'+slug+'-unidad';
const lid=n=>'pack-'+n;
const market={country:'EC',region:'',city:'',currency:'USD'};
const key='EC::';
const prices=[
 ['envase-1-lt',.2],['envase-1-2-lt',.135],['tapa-1-lt',.085],['tapa-1-2-lt',.08],
 ['kit-cuchara',.055],['funda-pequena',.03],['funda-mediana',.045],['kit-waffle',.095],
 ['envase-liso-pet-12-oz',.095],['tapa-pet-domo',.07],['envase-3-5-oz',.09],
 ['tapa-3-5-oz',.04],['envase-7-oz',.115],['tapa-7-oz',.065],
];
// PDF order uses existing stable IDs (pack 3 is outside this PDF).
const entries=[
 [1,'7 oz · Funda de papel',.4,'cono-max-1-sabor cono-max-2-sabores cono-bogati',null,['sticker']],
 [2,'7 oz · Funda pequeña',.4,'copa-duo copa-promocional cono-bogati-plus'],
 [4,'Tarrina ½ L',.5,'tulipan tuliduo tuli-bogati',{'tarrina-1-2-lt':'envase-1-2-lt'}],
 [5,'Envase ½ L · Funda pequeña',.5,'copa-gelaxia-jr banana-bogati-jr copa-lasana-jr copa-chococake-jr'],
 [6,'PET 12 oz · Cucharas',.4,'copa-bogati copa-magica copa-fresas-bogati fresas-bogati-jr fresas-con-crema duraznos-bogati duraznos-bogati-jr'],
 [7,'Rectangular · Vaso 3,5 oz',.4,'fresas-y-nutella'],
 [8,'PET 12 oz · Funda de papel',.5,'combo-yogurt'],
 [9,'Rectangular · 7 oz · Kit cuchara',.4,'lody-cake-chocolate'],
 [10,'Cuadrado · 7 oz · Kit waffle',.4,'crepe-con-helado',{'plastico-rectangular':'plastico-cuadrado'}],
 [11,'Cuadrado · Vaso 10 oz',.4,'combo-chocolate',{sorbete:'removedor'}],
 [12,'Rectangular · ½ L',.5,'waffle-bogati'],
 [13,'Cuadrado · Kit waffle',.4,'crepe-sin-helado',{'plastico-rectangular':'plastico-cuadrado'}],
 [14,'Cuadrado · Envase 3,5 oz',.4,'tosttini nachos'],
 [15,'Vaso 10 oz · Bebidas calientes',.4,'americano capuchino mocachino',{'sorbete-biodegradable':'removedor'}],
 [16,'PET 12 oz · Sorbete biodegradable',.4,'yogurt-bogati milkshake'],
 [17,'Vaso 10 oz + envase 3,5 oz',.5,'chocolate-ambateno',{'sorbete-biodegradable':'removedor'}],
 [18,'Rectangular · Servilleta',.4,'tostada-salami'],
 [19,'Envase 1 L',.5,'copa-super-magica copa-gelaxia banana-bogati copa-lasana ensalada-de-frutas-con-helado copa-chococake'],
 [20,'Rectangular · Kit cuchara',.4,'tortas'],
 [21,'Funda de papel',.4,'pan-de-yuca',null,['funda-de-papel','sticker','servilleta']],
 [22,'PET 7 oz · Kit cuchara',.4,'picada-tropical',null,['envase-7-oz','kit-cuchara']],
 [23,'Dulce Festín',1.5,'cost-064-dulce-festin',null,['lonchera-cuadrada','sticker',['envase-1-2-lt',3],['tapa-1-2-lt',3],'envase-3-5-oz','tapa-3-5-oz',['kit-waffle',2],['funda-mediana',2]]],
];
const store=localRecipeCatalog();
const old=store.read();
store.close();
assert(!old.history.some(event=>event.id===mark),'Esta lista ya se cargó.');
const state=structuredClone(old);
const rowsBefore=[];
const material=id=>state.materials.find(m=>m.id===id);
for(const [slug,name] of [['removedor','Removedor'],['lonchera-cuadrada','Lonchera Cuadrada']]){
 if(!material(mid(slug)))state.materials.push({id:mid(slug),name,unit:'unidad',type:'empaque',price:null,revision:1,updatedAt:null,source:'ENVASES ASINFO PACK',kind:'individual',tags:[],archived:false,candidates:[],offers:[],rules:{}});
}
for(const [slug,net] of prices){
 const m=material(mid(slug));
 assert(m?.type==='empaque'&&m.unit==='unidad'&&!m.archived,slug);
 rowsBefore.push(structuredClone(m));
 const price=Number((net*1.055).toFixed(6));
 Object.assign(m,{price,revision:m.revision+1,updatedAt:at});
 m.rules['EC:']={mode:'manual',price,currency:'USD',updatedAt:at,source:'Precio a franquicia sin IVA · base propuesta + 5,5 %'};
}
const recipe=id=>state.recipes.find(r=>r.id===id);
const changedProducts=[];
const component=([slug,quantity])=>{
 const m=material(mid(slug));
 assert(m?.unit==='unidad'&&!m.archived,slug);
 return {name:m.name,materialId:m.id,unit:m.unit,quantity,baseId:null,packId:null,approvedPrice:null,subtotal:null,issue:null};
};
function saveList(id,name,ingredients,pvp,packPresentation){
 const prior=recipe(id);
 const fields={id,name,packPresentation,category:'Packs',categoryId:'category:packs',type:'base',sellable:false,ldmKind:'lista',yieldQuantity:1,yieldUnit:'unidad',yieldLabel:'1 unidad',market:{country:'EC',region:'',city:''},merma:0,mermaMethod:'recargo',costErrorPercent:null,pvp,priceIncludesTax:pvp!=null,taxRate:pvp==null?null:15,
  marketPrices:pvp==null?{}:{[key]:{...market,modes:{servir:{pvp,priceIncludesTax:true,taxRate:15}}}},
  ingredients:ingredients.map((row,i)=>({...row,id:prior?.ingredients.find(item=>item.materialId===row.materialId)?.id??id+'-asinfo-'+i})),
  revision:(prior?.revision||0)+1,source:'ENVASES ASINFO PACK · Ecuador'};
 if(prior)Object.assign(prior,fields);
 else state.recipes.push({number:'LDM',prepIngredients:[],preparation:'',presentation:'',packIds:{},active:null,workflow:{status:'draft',origin:'recipes',createdBy:actor},...fields});
}
for(const [n,name,pvp,products,replacements,additions] of entries){
 const id=lid(n);
 const suffix=materialId=>materialId.slice(4,-7);
 const listed=(recipe(id)?.ingredients||[]).map(row=>[replacements?.[suffix(row.materialId)]||suffix(row.materialId),row.quantity]);
 const rows=[...listed,...(additions||[]).map(row=>typeof row==='string'?[row,1]:row)].map(component);
 assert(rows.length>0&&new Set(rows.map(row=>row.materialId)).size===rows.length,id);
 saveList(id,'Pack '+name,rows,pvp,'delivery');
 const legacy=state.packs.find(p=>p.id===id);
 if(legacy)Object.assign(legacy,{name:'Pack '+name,items:rows.map(({name,materialId,quantity,unit})=>({name,materialId,quantity,unit})),revision:legacy.revision+1});
 const pickup=id+'-pickup';
 const pickupRows=rows.filter(row=>!/^mat-(tapa|funda)-/.test(row.materialId));
 if(pickupRows.length)saveList(pickup,'Pack '+name+' · Pickup',pickupRows,null,'pickup');
 for(const name of products.split(' ')){
  const product=recipe(name.startsWith('cost-')?name:'rec-'+name);
  assert(product?.sellable&&!product.catalogHidden,name);
  const before={packIds:structuredClone(product.packIds),delivery:structuredClone(product.marketPrices?.[key]?.modes?.delivery)};
  product.packIds.delivery=id;
  if(pickupRows.length&&!Object.hasOwn(product.packIds,'pickup'))product.packIds.pickup=pickup;
  const mode=product.marketPrices?.[key]?.modes?.delivery;
  if(mode?.packPricing)mode.packPricing={code:mode.packPricing.code||'',cost:null,pvp:null};
  changedProducts.push({id:product.id,before,after:{packIds:product.packIds,delivery:mode}});
 }
}
const reason='Costos de piezas para PDV sin IVA (+5,5 %); PVP de pack al público con IVA incluido, según ENVASES ASINFO PACK.';
const snapshot=event=>structuredClone(event);
state.revision++;
state.history.unshift({id:mark,type:'migration',at,actor,reason,target:null,affected:changedProducts.map(p=>p.id),before:{products:changedProducts.map(p=>({id:p.id,...p.before})),lists:old.recipes.filter(r=>entries.some(([n])=>lid(n)===r.id))},after:{products:changedProducts.map(p=>({id:p.id,...p.after})),packs:entries.length}});
for(const before of rowsBefore){
 state.revision++;
 state.history.unshift({id:'event-'+state.revision,type:'pricingRule',at,actor,reason,target:before.id,affected:usesOf(state,before.id).recipes,before,after:snapshot(material(before.id))});
}
for(const r of old.recipes)assert.deepEqual(recipe(r.id).published,r.published);
for(const [slug,net] of prices)assert.equal(materialCost(state,mid(slug)).price,Number((net*1.055).toFixed(6)));
const copa=recipe('rec-copa-bogati');
for(const [mode,cost,pvp] of [['delivery',.279575,.4],['pickup',.15825,null]]){
 const result=salesSummary(state,copa,mode);
 assert(Math.abs(result.packPerUnit-cost)<1e-9);
 assert.equal(result.packPvp,pvp);
}
const americano=salesSummary(state,recipe('rec-americano'),'delivery');
assert.equal(americano.packPerUnit,null);
assert(americano.missing.includes('Removedor'));
assert.equal(americano.packPvp,.4);
const missing=Object.fromEntries(entries.map(([n])=>recipe(lid(n))).map(r=>[r.name,recipeCost(state,r).rows.filter(row=>row.cost==null).map(row=>row.name)]).filter(([,rows])=>rows.length));
if(process.argv.includes('--apply')){
 const db=new DatabaseSync('.local-data/recipes.sqlite');
 try{
  db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
  const stored=db.prepare('SELECT value FROM catalog WHERE id=1').get().value;
  assert.deepEqual(JSON.parse(stored),old,'El catálogo cambió; vuelve a verificar.');
  writeFileSync('.local-data/'+mark+'-backup.json',stored,{flag:'wx'});
  assert.equal(db.prepare('UPDATE catalog SET value=? WHERE id=1').run(JSON.stringify(state)).changes,1);
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}finally{db.close();}
 const reopened=localRecipeCatalog();
 try{assert.deepEqual(reopened.read(),JSON.parse(JSON.stringify(state)));}finally{reopened.close();}
}
console.log(JSON.stringify({revision:state.revision,materials:prices.length,delivery:entries.length,pickup:entries.filter(([n])=>recipe(lid(n)+'-pickup')).length,products:changedProducts.length,pending:Object.keys(missing).length,missing:[...new Set(Object.values(missing).flat())]},null,2));
