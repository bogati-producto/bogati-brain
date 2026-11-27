import {migrateCategories,categoryActions,applyCategoryAction} from './recipe-categories.mjs';
import {workflowActions,applyWorkflow,salesSummary,marketPriceKey,recipeMedia} from './recipe-workflow.mjs';
import {applyRecipeSection,validateRecipeLinks} from './recipe-sections.mjs';
import {recipeCost,packCost,keyOf} from './recipe-catalog.mjs';
import {RecipeError} from './recipe-errors.mjs';
import {hubActions,applyHubAction,projectMarket,usesOf} from './material-hub.mjs';
const requireValue=(ok,message)=>{if(!ok)throw new RecipeError(message);};
const finite=(value,min,max)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
const text=(value,max=200)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
export function applyRecipeAction(original,action,actor,now=new Date().toISOString()){
 original=migrateCategories(original);
 if(action?.type==='saveRecipeSection'){
  requireValue(text(action.reason,1000),'Indica el motivo del cambio.');
  return applyRecipeSection(structuredClone(original),action,actor,now,recipeMedia);
 }
 if(categoryActions.has(action?.type))return applyCategoryAction(original,action,actor,now);
 if(workflowActions.has(action?.type))return applyWorkflow(original,action,actor,now);
 const next=applyLegacyAction(original,action,actor,now);
 // Existing editors must invalidate a pending review too, without changing publications.
 const ids=next.history[0]?.affected||[];
 if(action?.type!=='setRecipeActive')for(const r of next.recipes)if(ids.includes(r.id)&&r.workflow)r.workflow={...r.workflow,status:'draft',updatedAt:now,updatedBy:actor};
 return next;
}
function applyLegacyAction(original,action,actor,now){
 const state=structuredClone(original);
 requireValue(action&&typeof action==='object','Acción inválida');
 if(hubActions.has(action.type))return applyHubAction(state,action,actor,now);
 if(state.hubVersion)requireValue(text(action.reason,1000),'Indica el motivo del cambio');
 if(state.hubVersion&&['link','addIngredient','pack'].includes(action.type)){
  const ids=action.type==='pack'?action.items?.map(i=>i.materialId):[action.materialId];
  requireValue((ids||[]).every(id=>!id||!state.materials.find(m=>m.id===id)?.archived),'No puedes seleccionar insumos archivados');
 }
 let affected=[],before,after;
 if(action.type==='material'){
  const m=state.materials.find(m=>m.id===action.id);requireValue(m,'Materia prima no encontrada');
  requireValue(finite(action.price,0,1000000)&&text(action.source)&&/^\d{4}-\d{2}-\d{2}$/.test(action.date),'Indica precio válido, fuente y fecha');
  requireValue(Number.isFinite(Date.parse(action.date))&&new Date(action.date).toISOString().slice(0,10)===action.date,'La fecha de precio no existe');
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
  requireValue(action.date<=today,'La fecha de precio no puede estar en el futuro');
  requireValue(finite(action.purchaseQuantity,0.000001,100000000),'Cantidad de compra inválida');
  before={...m};m.price=action.price/action.purchaseQuantity;m.purchasePrice=action.price;m.purchaseQuantity=action.purchaseQuantity;m.updatedAt=action.date;m.source=action.source.trim();m.revision++;
  if(state.hubVersion){requireValue(m.kind!=='weighted'&&!m.archived,'Actualiza los componentes del ponderado; no su precio');m.rules||={};m.rules['EC:']={mode:'manual',price:m.price,currency:'USD'};}
  affected=state.recipes.filter(r=>r.ingredients.some(i=>i.materialId===m.id||state.packs.find(p=>p.id===i.packId)?.items.some(pi=>pi.materialId===m.id))||Object.values(r.packIds).some(id=>state.packs.find(p=>p.id===id)?.items.some(i=>i.materialId===m.id))).map(r=>r.id);
  after={...m};
 }else if(action.type==='createMaterial'){
  requireValue(text(action.name)&&['g','kg','ml','L','unidad','porción'].includes(action.unit)&&['ingrediente','empaque'].includes(action.materialType),'Nombre, unidad o categoría inválidos');
  requireValue(!state.materials.some(m=>keyOf(m.name)===keyOf(action.name)&&m.unit===action.unit),'Ya existe esa materia prima y unidad');
  const id=`mat-${keyOf(action.name).replaceAll(' ','-')}-${action.unit}`;
  after={id,name:action.name.trim(),unit:action.unit,type:action.materialType,price:null,revision:1,updatedAt:null,source:'Creada; precio pendiente',candidates:[],kind:'individual',archived:false,tags:[],offers:[],rules:{},presentation:action.initialPrice?.presentation||''};state.materials.push(after);
  if(action.initialPrice){
   const next=applyHubAction(state,{...action.initialPrice,type:'offer',id,reason:action.reason},actor,now);
   next.history.unshift({id:`created-${id}-${next.revision}`,type:'createMaterial',target:id,at:now,actor,reason:action.reason,before:null,after:structuredClone(after),affected:[]});
   return next;
  }
 }else if(action.type==='link'){
  const recipe=state.recipes.find(r=>r.id===action.recipeId),row=recipe?.ingredients.find(i=>i.id===action.rowId);
  requireValue(row,'Ingrediente no encontrado');before={...row};
  requireValue(finite(action.quantity,0.000001,1000000),'Cantidad inválida');
  if(action.baseId){
   const base=state.recipes.find(r=>r.id===action.baseId);requireValue(base&&base.id!==recipe.id,'Lista de materiales inválida');
   requireValue(base.yieldQuantity>0&&base.yieldUnit===action.unit,'Configura primero el rendimiento y la unidad de la base');
   row.baseId=base.id;row.packId=null;row.materialId=null;
  }else if(action.packId){
   const p=state.packs.find(p=>p.id===action.packId);requireValue(p&&action.unit==='unidad','Pack inválido; usa la unidad unidad');
   row.packId=p.id;row.baseId=null;row.materialId=null;
  }else{
   const m=state.materials.find(m=>m.id===action.materialId);requireValue(m&&!m.archived,'Materia prima ausente o archivada');requireValue(m.unit===action.unit,'Usa la unidad de la materia prima y convierte la cantidad');
   row.materialId=m.id;row.baseId=null;row.packId=null;
  }
  row.quantity=action.quantity;row.unit=action.unit;row.issue=null;
  requireValue(!recipeCost(state,recipe).rows.some(r=>r.baseId&&recipeCost(state,state.recipes.find(x=>x.id===r.baseId),[recipe.id]).issues.includes('Dependencia circular entre preparaciones.')),'Dependencia circular');
  // Explicit graph cycle check, including longer chains.
  const walk=(id,path=[])=>{requireValue(!path.includes(id),'Dependencia circular');for(const r of state.recipes.find(x=>x.id===id).ingredients)if(r.baseId)walk(r.baseId,[...path,id]);};walk(recipe.id);
  after={...row};affected=[recipe.id];
 }else if(action.type==='setRecipeActive'){
  const r=state.recipes.find(r=>r.id===action.id);requireValue(r?.type==='venta','Solo los productos terminados tienen estado activo.');requireValue(typeof action.active==='boolean','Selecciona Activo o Inactivo');requireValue(text(action.reason,1000),'Indica el motivo del cambio.');before={active:r.active??null};r.active=action.active;after={active:r.active};affected=[r.id];
 }else if(action.type==='recipe'){
  const r=state.recipes.find(r=>r.id===action.id);requireValue(r,'Receta no encontrada');
  requireValue(finite(action.merma,0,99)&&['recargo','rendimiento'].includes(action.mermaMethod),'Merma inválida');
  requireValue(action.pvp===null||finite(action.pvp,0,1000000),'PVP inválido');
  requireValue(action.yieldQuantity===null||(finite(action.yieldQuantity,0.000001,1000000)&&['g','ml','unidad','porción'].includes(action.yieldUnit)),'Rendimiento inválido');
  requireValue(typeof action.preparation==='string'&&action.preparation.length<=20000&&typeof action.presentation==='string'&&action.presentation.length<=5000,'Texto demasiado largo');
  before={merma:r.merma,mermaMethod:r.mermaMethod,pvp:r.pvp,yieldQuantity:r.yieldQuantity,yieldUnit:r.yieldUnit,preparation:r.preparation,presentation:r.presentation};
  after={merma:action.merma,mermaMethod:action.mermaMethod,pvp:action.pvp,yieldQuantity:action.yieldQuantity,yieldUnit:action.yieldUnit,preparation:action.preparation,presentation:action.presentation};Object.assign(r,after);affected=[r.id];
 }else if(action.type==='setRecipeCommercial'){
  const r=state.recipes.find(r=>r.id===action.id);requireValue(r,'Producto o lista no encontrada');
  requireValue(['EC','US','ES'].includes(action.country)&&['servir','pickup','delivery'].includes(action.mode),'Ubicación o presentación inválida');
  requireValue(typeof(action.region||'')==='string'&&(action.region||'').length<=100&&typeof(action.city||'')==='string'&&(action.city||'').length<=100,'Ubicación demasiado larga');
  requireValue(action.pvp===null||finite(action.pvp,0,1000000),'PVP inválido');
  requireValue((action.priceIncludesTax===null||typeof action.priceIncludesTax==='boolean')&&(action.taxRate===null||finite(action.taxRate,0,100)),'Revisa impuestos del PVP');
  requireValue(action.costErrorPercent===undefined||action.costErrorPercent===null||finite(action.costErrorPercent,0,99),'El ajuste de costo debe estar entre 0 y 99 %');
  const market={country:action.country,region:(action.region||'').trim(),city:(action.city||'').trim()},key=marketPriceKey(market);before={market:structuredClone(r.marketPrices?.[key]||null),costErrorPercent:r.costErrorPercent??null};
  state.commercialLocations||=[];if(!state.commercialLocations.some(x=>marketPriceKey(x)===key))state.commercialLocations.push({...market,key,label:market.country==='EC'?'Ecuador · Nacional':market.country==='ES'?'España':`EE. UU. · ${market.region||market.city}`,currency:market.country==='ES'?'EUR':'USD'});
  if(action.packId!=null)requireValue(state.recipes.some(list=>list.id===action.packId&&list.id!==r.id&&list.yieldQuantity>0&&!list.catalogHidden),'Selecciona una lista de presentación válida.');
  if(action.priceIncludesTax&&action.pvp!=null)requireValue(action.taxRate!=null,'Ingresa la tasa incluida en el PVP.');
  r.marketPrices||={};
  const entry=r.marketPrices[key]||{...market,currency:action.country==='ES'?'EUR':'USD',modes:{}};
  entry.modes||={};
  entry.modes[action.mode]={...entry.modes[action.mode],pvp:action.pvp,priceIncludesTax:action.priceIncludesTax,taxRate:action.priceIncludesTax?action.taxRate:null};
  if(action.packPricing!==undefined){
   const {cost,pvp,code}=action.packPricing||{};
   requireValue((cost===null||finite(cost,0,1000000))&&(pvp===null||finite(pvp,0,1000000))&&(!code||text(code,40)),'Revisa los valores del envase.');
   entry.modes[action.mode].packPricing={cost,pvp,code:code||''};
  }
  if(action.clearPack===true)delete entry.modes[action.mode].packId;
  else if(Object.hasOwn(action,'packId'))entry.modes[action.mode].packId=action.packId;
  r.marketPrices[key]=entry;
  validateRecipeLinks(state,r);
  if(action.costErrorPercent!==undefined)r.costErrorPercent=action.costErrorPercent;
  after={market:structuredClone(entry),costErrorPercent:r.costErrorPercent};affected=[r.id];
 }else if(action.type==='addIngredient'){
  const r=state.recipes.find(r=>r.id===action.recipeId),m=state.materials.find(m=>m.id===action.materialId);requireValue(r&&m,'Selecciona receta e ingrediente');requireValue(finite(action.quantity,.000001,1000000),'Cantidad inválida');
  const row={id:`${r.id}-line-${r.ingredients.length}-${state.revision}`,name:m.name,quantity:action.quantity,unit:m.unit,subtotal:null,materialId:m.id,baseId:null,packId:null,approvedPrice:null};r.ingredients.push(row);after=row;affected=[r.id];
 }else if(action.type==='assignPack'){
  const r=state.recipes.find(r=>r.id===action.recipeId),p=state.packs.find(p=>p.id===action.packId);requireValue(r&&p&&['delivery','pickup','servir'].includes(action.mode),'Asignación inválida');before={...r.packIds};r.packIds[action.mode]=p.id;after={...r.packIds};affected=[r.id];
 }else if(action.type==='pack'){
  const p=state.packs.find(p=>p.id===action.id);requireValue(p,'Pack no encontrado');
  requireValue(text(action.name)&&Array.isArray(action.items)&&action.items.length>0&&action.items.length<100,'Pack inválido');
  const items=action.items.map(row=>{const m=state.materials.find(m=>m.id===row.materialId);requireValue(m?.type==='empaque'&&finite(row.quantity,.000001,1000000),'Material o cantidad de pack inválidos');return {name:m.name,materialId:m.id,quantity:row.quantity,unit:m.unit};});
  requireValue(new Set(items.map(i=>i.materialId)).size===items.length,'No repitas un material en el pack');
  before={...p};p.name=action.name.trim();p.items=items;p.revision++;after={...p};affected=state.recipes.filter(r=>Object.values(r.packIds).includes(p.id)||r.ingredients.some(i=>i.packId===p.id)).map(r=>r.id);
 }else if(action.type==='approve'){
  requireValue(Array.isArray(action.ids)&&action.ids.length>0&&action.ids.length<=200,'Selecciona las recetas');
  const selected=action.ids.map(id=>state.recipes.find(r=>r.id===id));requireValue(selected.every(Boolean),'Receta no encontrada');
  const plans=selected.map(r=>({r,cost:recipeCost(state,r)}));
  requireValue(plans.every(({cost})=>cost.complete),'Resuelve los ingredientes y la merma antes de aprobar');
  requireValue(plans.every(({r})=>Object.keys(r.packIds||{}).every(mode=>salesSummary(state,r,mode).total!=null)),'Completa el costo de cada presentación relacionada');
  before=selected.map(r=>({id:r.id,approved:r.approved}));
  for(const {r,cost} of plans){r.ingredients.forEach((row,i)=>{row.approvedPrice=cost.rows[i].price;if(row.packId)row.approvedPackRevision=state.packs.find(p=>p.id===row.packId)?.revision;});r.approved={currency:r.market?.country==='ES'?'EUR':'USD',total:cost.total,food:cost.food,waste:cost.waste,error:cost.error,packaging:cost.packaging,at:now,actor,rows:cost.rows.map(row=>({id:row.id,quantity:row.quantity,price:row.price})),presentations:Object.fromEntries(Object.keys(r.packIds||{}).map(mode=>[mode,salesSummary(state,r,mode)]))};}
  after=selected.map(r=>({id:r.id,approved:r.approved}));affected=action.ids;
  if(state.hubVersion)for(const {r,cost} of plans){const marketState=projectMarket(state,r.market||{country:'EC',region:''});r.approved.presentations=Object.fromEntries(Object.keys(r.packIds||{}).map(mode=>[mode,salesSummary(state,r,mode)]));r.versions||=[];const snapshot=structuredClone({...r,versions:undefined});r.versions.push({number:r.versions.length+1,at:now,actor,reason:action.reason,snapshot,cost:structuredClone(cost),materials:structuredClone(marketState.materials),packs:structuredClone(state.packs),bases:structuredClone(state.recipes.filter(x=>x.id!==r.id).map(x=>({...x,versions:undefined})))});}
 }else throw new RecipeError('Acción desconocida');
 // Include every dependent recipe, even when a base is nested in another base.
 const impacted=new Set(affected);
 if(state.hubVersion&&action.type==='material')for(const id of usesOf(state,action.id).recipes)impacted.add(id);
 let changed=true;
 while(changed){changed=false;for(const recipe of state.recipes){if(!impacted.has(recipe.id)&&recipe.ingredients.some(row=>impacted.has(row.baseId))){impacted.add(recipe.id);changed=true;}}}
 affected=[...impacted];
 state.revision++;
 state.history.unshift({id:`event-${state.revision}`,at:now,actor,reason:action.reason||null,type:action.type,target:action.id||action.recipeId||null,affected,before:before??null,after});
 return state;
}
