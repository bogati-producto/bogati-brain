import {RecipeError} from './recipe-errors.mjs';
import {purchaseCost,unitFactor} from './material-purchase.mjs';
export const units=['g','kg','ml','L','unidad','porción'];
export const currencies={EC:'USD',US:'USD',ES:'EUR'};
const ok=(condition,message)=>{if(!condition)throw new RecipeError(message);};
const number=(n,min=0)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=1e9;
const str=(s,max=200)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
export const contextKey=c=>`${c.country}:${(c.region||'').trim().toLowerCase()}${c.city?':'+c.city.trim().toLowerCase():''}`;
export function migrateHub(original){
 if(original.hubVersion===1)return original;
 const state=structuredClone(original);state.hubVersion=1;state.suppliers=[];
 for(const m of state.materials){m.kind='individual';m.archived=false;m.tags=[];m.offers=[];m.rules={};
  if(m.price!=null)m.rules['EC:']={mode:'manual',price:m.price,currency:'USD',legacy:true};
 }
 for(const r of state.recipes){r.market={country:'EC',region:''};r.versions=[];if(r.approved)r.versions.push({number:0,legacy:true,at:r.approved.at,approval:structuredClone(r.approved),note:'Aprobación anterior a versiones completas; procedimiento histórico no reconstruido.'});}
 state.revision++;state.history.unshift({id:'hub-migration-1',type:'migration',at:new Date().toISOString(),actor:'Sistema',target:null,affected:[],before:null,after:{hubVersion:1},reason:'Migración conservando importes y aprobaciones existentes'});return state;
}
export function materialCost(state,id,context={country:'EC',region:''},trail=[]){
 const m=state.materials.find(m=>m.id===id),currency=currencies[context.country];
 const fail=issue=>({price:null,currency,issue});
 if(!m)return fail('Insumo ausente');if(trail.includes(id))return fail('Dependencia circular');
 if(m.archived)return fail('Insumo archivado: revisar sustitución');
 if(m.kind==='weighted'){
  let cost=0,quantity=0;const components=[];
  for(const c of m.components){const item=state.materials.find(x=>x.id===c.materialId),value=materialCost(state,c.materialId,context,[...trail,id]);
   const q=m.basis==='litre'?item?.gramsPerLitre:c.quantity;
   if(!item||item.unit!==m.unit||!number(q,.000001)||value.price==null)return fail(`${item?.name||c.materialId}: ${value.issue||'falta cantidad o gramos por litro'}`);
   cost+=value.price*q;quantity+=q;components.push({materialId:item.id,name:item.name,quantity:q,price:value.price,cost:q*value.price});
  }
  return quantity?{price:cost/quantity,currency,components,totalCost:cost,totalQuantity:quantity,issue:null}:fail('Sin componentes');
 }
 const exact=m.rules?.[contextKey(context)];
 const rule=exact||(context.localOnly?null:m.rules?.[contextKey({...context,city:''})]||m.rules?.[`${context.country}:`]);
 if(!rule)return fail('Configura el precio para este país o ubicación');
 if(rule.mode==='manual')return {price:rule.price,currency,issue:null,rule};
 const today=new Date().toISOString().slice(0,10);
 let offers=(m.offers||[]).filter(o=>o.country===context.country&&o.currency===currency&&o.date<=today&&o.active!==false);
 // Latest revision per supplier and location; old offers remain in audit history.
 if(rule.mode==='local')offers=offers.filter(o=>o.region.trim().toLowerCase()===(context.region||'').trim().toLowerCase()&&(o.city||'').trim().toLowerCase()===(context.city||'').trim().toLowerCase());
 if(rule.mode==='offer')offers=offers.filter(o=>o.id===rule.offerId);
 if(!offers.length)return fail('No hay oferta vigente para esta regla');
 const chosen=rule.mode==='max'?offers.reduce((a,b)=>a.net/a.quantity>=b.net/b.quantity?a:b):offers.find(o=>o.id===rule.offerId)||offers[0];
 if(rule.mode==='local'&&offers.length>1&&!rule.offerId)return fail('Selecciona el proveedor para esta ubicación');
 if(rule.mode==='local'&&rule.offerId&&!offers.some(o=>o.id===rule.offerId))return fail('El proveedor seleccionado no tiene oferta en esta ubicación');
 return {price:chosen.net/chosen.quantity,currency,issue:null,offer:chosen,rule};
}
export function usesOf(state,id){
 const materials=new Set([id]);let changed=true;
 while(changed){changed=false;for(const m of state.materials)if(!materials.has(m.id)&&m.components?.some(c=>materials.has(c.materialId))){materials.add(m.id);changed=true;}}
 const packs=(state.packs||[]).filter(p=>!p.migratedToLdm&&p.items.some(i=>materials.has(i.materialId)));
 const recipes=new Set((state.recipes||[]).filter(r=>r.ingredients.some(i=>materials.has(i.materialId))||Object.values(r.packIds||{}).some(p=>packs.some(x=>x.id===p))).map(r=>r.id));
 changed=true;while(changed){changed=false;for(const r of state.recipes||[])if(!recipes.has(r.id)&&(r.ingredients.some(i=>recipes.has(i.baseId)||packs.some(p=>p.id===i.packId))||Object.values(r.packIds||{}).some(id=>recipes.has(id))||Object.values(r.marketPrices||{}).some(entry=>Object.values(entry.modes||{}).some(mode=>recipes.has(mode.packId)||packs.some(p=>p.id===mode.packId))))){recipes.add(r.id);changed=true;}}
 return {materials:[...materials].filter(x=>x!==id),packs:packs.map(p=>p.id),recipes:[...recipes]};
}
export function projectMarket(state,context){return {...state,marketProjected:true,marketContext:structuredClone(context),materials:state.materials.map(m=>{const c=materialCost(state,m.id,context);return {...m,price:c.price,costIssue:c.issue,currency:c.currency};})};}
export const hubActions=new Set(['materialDetails','offer','pricingRule','weighted','archiveMaterial','deleteMaterial','supplier','recipeMarket']);
export function applyHubAction(state,a,actor,now){
 ok(str(a.reason,1000),'Indica el motivo del cambio');
 let m=state.materials.find(m=>m.id===a.id),before=m?structuredClone(m):null,after,target=a.id,conversion=null;
 if(a.type==='supplier'){
  ok(str(a.name)&&typeof(a.contact||'')==='string'&&(a.contact||'').length<=500,'Proveedor inválido');
  const old=state.suppliers.find(s=>s.id===a.id);before=old?{...old}:null;
  after={id:old?.id||`supplier-${state.revision+1}`,name:a.name.trim(),contact:a.contact||''};if(old)Object.assign(old,after);else state.suppliers.push(after);target=after.id;
 }else if(a.type==='recipeMarket'){
  const r=state.recipes.find(r=>r.id===a.id);ok(r&&currencies[a.country]&&typeof a.region==='string'&&a.region.length<=100,'Ubicación inválida');before={market:r.market,pvp:r.pvp};
  if(currencies[a.country]!==currencies[r.market?.country||'EC']){ok(number(a.pvp,0),'Registra el PVP en la moneda del nuevo país; no se convierte automáticamente');r.pvp=a.pvp;}
  ok(typeof(a.city||'')==='string'&&(a.city||'').length<=100,'Ciudad inválida');r.market={country:a.country,region:a.region.trim(),city:(a.city||'').trim()};after={market:r.market,pvp:r.pvp};
 }else if(a.type==='weighted'){
  ok(str(a.name)&&['litre','quantity'].includes(a.basis)&&Array.isArray(a.components)&&a.components.length>=2&&a.components.length<=100,'Selecciona al menos dos insumos y un nombre');
  ok(new Set(a.components.map(c=>c.materialId)).size===a.components.length,'No repitas componentes');
  const items=a.components.map(c=>state.materials.find(x=>x.id===c.materialId));ok(items.every(x=>x&&!x.archived),'Hay componentes archivados o ausentes');
  const unit=items[0].unit;ok(units.includes(unit)&&items.every(x=>x.unit===unit),'Los componentes deben usar la misma unidad base');
  ok(a.basis!=='litre'||unit==='g'&&items.every(x=>number(x.gramsPerLitre,.000001)),'Para un litro de cada sabor, registra gramos por litro en todos');
  ok(a.components.every(c=>a.basis==='litre'||number(c.quantity,.000001)),'Cantidad inválida');
  if(m)ok(m.kind==='weighted','Solo se puede editar la composición de un ponderado');
  const id=m?.id||`weighted-${state.revision+1}`;
  after={...(m||{id,revision:0,candidates:[],offers:[],rules:{},tags:[],updatedAt:null,source:'Ponderado calculado',price:null}),name:a.name.trim(),unit,type:'ingrediente',kind:'weighted',archived:false,basis:a.basis,components:a.components.map(c=>({materialId:c.materialId,quantity:a.basis==='litre'?1:c.quantity}))};
  if(m)Object.assign(m,after);else {m=after;state.materials.push(m);}target=id;
  const walk=(id,path=[])=>{ok(!path.includes(id),'Dependencia circular en ponderados');for(const c of state.materials.find(x=>x.id===id)?.components||[])walk(c.materialId,[...path,id]);};walk(id);
 }else{
  ok(m,'Materia prima no encontrada');
  if(a.type==='materialDetails'){
   ok(str(a.name)&&units.includes(a.unit)&&['ingrediente','empaque'].includes(a.materialType),'Nombre, tipo o unidad inválidos');
   if(a.unit!==m.unit){
    const uses=usesOf(state,m.id),factor=unitFactor(m.unit,a.unit)??a.conversionFactor;
    ok(m.kind!=='weighted'&&!uses.materials.length,'Este insumo participa en un ponderado. Revisa su composición antes de cambiar la unidad de uso; la unidad de compra sí puede editarse.');
    ok(number(factor,.000001)&&a.confirmConversion===true,'Confirma la conversión de cantidades y costos a la nueva unidad.');
    const references=()=>({recipes:state.recipes.filter(r=>r.ingredients.some(i=>i.materialId===m.id)).map(r=>({id:r.id,ingredients:structuredClone(r.ingredients)})),packs:state.packs.filter(p=>p.items.some(i=>i.materialId===m.id)).map(p=>({id:p.id,items:structuredClone(p.items)}))});
    conversion={from:m.unit,to:a.unit,factor,before:references()};
    for(const r of state.recipes)for(const row of r.ingredients)if(row.materialId===m.id){ok(row.unit===m.unit,'Resuelve primero las unidades incompatibles de las recetas');row.quantity*=factor;row.unit=a.unit;if(row.approvedPrice!=null)row.approvedPrice/=factor;}
    for(const p of state.packs)for(const row of p.items)if(row.materialId===m.id){row.quantity*=factor;if(row.unit)row.unit=a.unit;}
    for(const o of m.offers||[]){o.quantity*=factor;if(o.unitsPerPurchase)o.unitsPerPurchase*=factor;}
    for(const rule of Object.values(m.rules||{}))if(rule.mode==='manual')rule.price/=factor;
    if(m.price!=null)m.price/=factor;if(m.purchaseQuantity)m.purchaseQuantity*=factor;
    conversion.after=references();
   }
   ok(typeof a.presentation==='string'&&a.presentation.length<=200&&typeof a.code==='string'&&a.code.length<=100,'Presentación o código inválido');
   ok(Array.isArray(a.tags)&&a.tags.length<=30&&a.tags.every(t=>str(t,50)),'Etiquetas inválidas');
   ok(a.gramsPerLitre===null||number(a.gramsPerLitre,.000001),'Gramos por litro inválidos');
   ok(!a.photo||typeof a.photo==='string'&&a.photo.length<700000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(a.photo),'Usa una foto PNG, JPEG o WebP menor de 500 KB');
   Object.assign(m,{name:a.name.trim(),unit:a.unit,type:a.materialType,presentation:a.presentation,code:a.code,tags:a.tags,gramsPerLitre:a.gramsPerLitre,photo:a.photo||null});
  }else if(a.type==='offer'){
   if(a.purchaseUnit)a={...a,...purchaseCost(a,m.unit)};
   ok(m.kind!=='weighted'&&!m.archived,'No se asignan ofertas a ponderados o archivados');
   ok((!a.supplierId||state.suppliers.some(s=>s.id===a.supplierId))&&currencies[a.country]===a.currency,'Proveedor, país o moneda inválidos');
   ok(typeof(a.city||'')==='string'&&(a.city||'').length<=100,'Ciudad inválida');
   ok(str(a.presentation)&&typeof a.region==='string'&&a.region.length<=100&&number(a.net)&&number(a.quantity,.000001)&&(number(a.tax)||(a.priceMode==='net'&&a.tax===null))&&str(a.source,500),'Completa presentación, cantidades, precio, impuesto y fuente');
   ok(/^\d{4}-\d{2}-\d{2}$/.test(a.date)&&Number.isFinite(Date.parse(a.date))&&new Date(a.date).toISOString().slice(0,10)===a.date&&a.date<=now.slice(0,10),'Fecha inválida o futura');
   m.offers||=[];const old=m.offers.find(o=>o.id===a.offerId);if(a.offerId)ok(old,'Oferta no encontrada');
   const offer={id:old?.id||`offer-${state.revision+1}`,supplierId:a.supplierId||null,country:a.country,region:a.region.trim(),city:(a.city||'').trim(),currency:a.currency,presentation:a.presentation,net:a.net,quantity:a.quantity,tax:a.tax,date:a.date,source:a.source,active:true};
   if(a.purchaseUnit)Object.assign(offer,{purchaseUnit:a.purchaseUnit,purchaseQuantity:a.purchaseQuantity,unitsPerPurchase:a.unitsPerPurchase,enteredPrice:a.enteredPrice,priceMode:a.priceMode,taxRate:a.taxRate});
   if(old)Object.assign(old,offer);else m.offers.push(offer);
   if(a.useForCost===true){m.rules||={};m.rules[contextKey(a)]={mode:'offer',offerId:offer.id,currency:a.currency,updatedAt:now};}
  }else if(a.type==='pricingRule'){
   ok(m.kind!=='weighted'&&currencies[a.country]&&typeof a.region==='string'&&a.region.length<=100,'Ubicación inválida');
   ok(typeof(a.city||'')==='string'&&(a.city||'').length<=100,'Ciudad inválida');
   ok(['manual','offer','local','max'].includes(a.mode),'Regla inválida');
   if(a.mode==='manual')ok(number(a.price),'Precio base inválido');
   if(a.mode==='offer'||a.offerId)ok(m.offers?.some(o=>o.id===a.offerId&&o.country===a.country),'Selecciona una oferta del país');
   m.rules||={};m.rules[contextKey(a)]={mode:a.mode,price:a.mode==='manual'?a.price:null,offerId:a.offerId||null,currency:currencies[a.country],updatedAt:now};
   if(a.tub){
    const {netGrams,transportPercent,deliveredCost}=a.tub;
    ok(m.id==='mat-helado-g'&&m.unit==='g'&&contextKey(a)==='EC:'&&a.mode==='manual','El tacho corresponde al helado nacional en gramos.');
    ok(number(netGrams,1)&&number(transportPercent)&&number(deliveredCost,0.000001),'Revisa el peso, el costo y el transporte.');
    const price=deliveredCost/netGrams;
    Object.assign(m.rules['EC:'],{price,tub:{netGrams,transportPercent,deliveredCost}});
    Object.assign(m,{price,purchasePrice:deliveredCost,purchaseQuantity:netGrams,presentation:'Tacho',priceWithTax:null,updatedAt:now});
   }
  }else if(a.type==='archiveMaterial'){m.archived=Boolean(a.archived);
  }else if(a.type==='deleteMaterial'){
   const used=usesOf(state,m.id);ok(!used.recipes.length&&!used.packs.length&&!used.materials.length,'El insumo está relacionado: archívalo, no lo borres');
   ok(!state.history.some(h=>h.target===m.id)&&!m.importId&&!m.offers?.length,'Tiene historial u origen documentado: archívalo');state.materials=state.materials.filter(x=>x.id!==m.id);
  }
  after=a.type==='deleteMaterial'?null:structuredClone(m);
 }
 if(m&&a.type!=='deleteMaterial')m.revision=(m.revision||0)+1;
 state.revision++;state.history.unshift({id:`event-${state.revision}`,type:a.type,target,at:now,actor,reason:a.reason,affected:m?usesOf(state,m.id).recipes:[],before,after:structuredClone(after),...(conversion?{conversion}:{})});
 return state;
}
