import {migrateCategories,resolveCategory,categoryKey} from './recipe-categories.mjs';
import {recipeCost,packCost,keyOf} from './recipe-catalog.mjs';
import {projectMarket} from './material-hub.mjs';
import {RecipeError} from './recipe-errors.mjs';
const ok=(x,m,code)=>{if(!x)throw new RecipeError(m,400,code);};
const str=(s,n=200)=>typeof s==='string'&&s.trim().length>0&&s.length<=n;
const number=(v,min=0)=>Number.isFinite(v)&&v>=min&&v<=1e6;
export const workflowActions=new Set(['saveRecipeDraft','submitRecipe','returnRecipe','publishRecipe','createRecipePack']);
export const workflowLabel=r=>({draft:'Borrador',in_review:'En revisión',returned:'Con observaciones',published:'Aprobada'})[r.workflow?.status]||'Por revisar';
export function recipeMedia(url){if(!url)return '';try{const u=new URL(url);ok(u.protocol==='https:'&&!u.username&&!u.password,'Usa un enlace HTTPS sin credenciales.');return u.href;}catch{throw new RecipeError('Usa un enlace HTTPS válido para la foto o video.');}}
export const marketPriceKey=market=>[market?.country||'EC',market?.region||'',market?.city||''].join(':');
export function historicalSale(recipe,summary,market,mode='servir'){
 const official=recipe.official;
 if(mode!=='servir'||marketPriceKey(market)!=='EC::'||!official||summary?.pvp==null||summary.pvp!==official.pvp)return null;
 return official.commercialConflict?{...official,profit:null,margin:null}:official;
}
export function recipeSaleMetrics(recipe,summary,market,mode){
 const historical=historicalSale(recipe,summary,market,mode);
 const currentMargin=summary?.legacyPrice?null:summary?.margin;
 const currentProfit=summary?.legacyPrice?null:summary?.profit;
 const currentCost=summary?.perUnit;
 const recipeCost=summary?.basePerUnit;
 return {
  cost:currentCost??recipeCost??historical?.total??null,
  costLabel:currentCost!=null?'Costo por venta':recipeCost!=null?'Costo de receta':historical?.total!=null?'Costo histórico':'Costo por venta',
  margin:currentMargin??historical?.margin??null,
  marginLabel:currentMargin==null&&historical?.margin!=null?'Margen histórico':'Margen',
  profit:currentProfit??historical?.profit??null,
  profitLabel:currentProfit==null&&historical?.profit!=null?'Rentabilidad histórica':'Rentabilidad',
 };
}
export function salesSummary(state,recipe,mode,market=recipe.market){
 const primary=marketPriceKey(market)===marketPriceKey(recipe.market);
 const entry=recipe.marketPrices?.[marketPriceKey(market)];
 const price=entry?.modes?.[mode];
 const context=state.hubVersion?projectMarket(state,{country:'EC',...market,localOnly:!primary}):state;
 const cost=recipeCost(context,{...recipe,market});
 const linkedId=primary&&!Object.hasOwn(price||{},'packId')?recipe.packIds?.[mode]:price?.packId;
 const linked=context.recipes.find(list=>list.id===linkedId);
 const oldPack=context.packs.find(pack=>pack.id===linkedId&&!pack.migratedToLdm);
 const presentation=linked?recipeCost(context,linked):oldPack?packCost(context,oldPack,mode):null;
 const overrideCost=linked?.packPresentation?null:price?.packPricing?.cost;
 const packPerUnit=(linked||oldPack)?(overrideCost??(linked&&presentation?.complete&&linked.yieldQuantity>0?presentation.total/linked.yieldQuantity:oldPack?presentation?.total:null)):null;
 const hasNoPack=linkedId===null||mode==='base'||Boolean(recipe.packPresentation);
 const basePerUnit=cost.complete&&recipe.yieldQuantity>0?cost.total/recipe.yieldQuantity:null;
 // A presentation pack supplies its own disposable components.
 const packRows=linked?.ingredients||oldPack?.items||[];
 const remaining=new Map(packRows.filter(row=>row.materialId).map(row=>[JSON.stringify([row.materialId,row.unit]),row.quantity/(linked?.yieldQuantity||1)]));
 const repeated=(overrideCost!=null||linked?.packPresentation)&&recipe.yieldQuantity>0?cost.rows.reduce((total,row)=>{
  const key=JSON.stringify([row.materialId,row.unit]);
  const covered=Math.min(row.quantity/recipe.yieldQuantity,remaining.get(key)||0);
  if(covered)remaining.set(key,remaining.get(key)-covered);
  return total+covered*(row.price||0);
 },0):0;
 const perUnit=basePerUnit==null?null:hasNoPack?basePerUnit:packPerUnit==null?null:basePerUnit-repeated*(1+(recipe.costErrorPercent||0)/100)+packPerUnit;
 const total=perUnit==null?null:perUnit*recipe.yieldQuantity;
 const legacy=primary&&mode==='servir'?(entry?.legacyPvp??recipe.pvp??null):null;
 const pvp=price?price.pvp:legacy;
 const includesTax=price?price.priceIncludesTax:recipe.priceIncludesTax;
 const taxRate=price?price.taxRate:recipe.taxRate;
 const net=!price||pvp==null||typeof includesTax!=='boolean'?null:includesTax?(Number.isFinite(taxRate)?pvp/(1+taxRate/100):null):pvp;
 const missingPack=overrideCost!=null?[]:(presentation?.rows||presentation?.items||[]).filter(row=>row.cost==null);
 const missing=[...cost.rows.filter(row=>row.cost==null),...missingPack].map(row=>row.name);
 const packPvp=(linked?.packPresentation?linked.marketPrices?.[marketPriceKey(market)]?.modes?.servir?.pvp:price?.packPricing?.pvp)??null;
 return {total,perUnit,basePerUnit,packPerUnit,packPvp,packId:linkedId,linkedPackPricing:Boolean(linked?.packPresentation),pvp,legacyPrice:!price&&legacy!=null,net,profit:perUnit!=null&&net!=null?net-perUnit:null,margin:perUnit!=null&&net>0?(net-perUnit)/net*100:null,missing:[...new Set(missing)]};
}
export function checkoutSaleSummary(state,recipe,mode,market=recipe.market,summary=salesSummary(state,recipe,mode,market)){
 if(mode==='base'||mode==='servir'&&recipe.type==='base')return summary;
 const base=mode!=='servir'&&summary.pvp==null?salesSummary(state,recipe,'servir',market):summary;
 const source=base===summary?mode:'servir';
 const entry=recipe.marketPrices?.[marketPriceKey(market)]?.modes?.[source];
 const included=entry?.priceIncludesTax??recipe.priceIncludesTax;
 const ecuador=(market?.country??'EC')==='EC';
 // Only infer a price from the serving price and pack when no final PVP was set.
 const packDue=source==='servir'&&mode!=='servir'&&summary.packId!==null;
 const packPvp=summary.packId===undefined?null:summary.packPvp;
 const round=value=>Math.round(value*100)/100;
 const finalBase=base.pvp==null?null:ecuador&&included===false?round(base.pvp*1.15):base.pvp;
 const pvp=finalBase==null||packDue&&packPvp==null?null:round(finalBase+(packDue?packPvp:0));
 const net=pvp==null||base.net==null?null:ecuador?pvp/1.15:packDue?null:base.net;
 return {...summary,pvp,net,profit:net!=null&&summary.perUnit!=null?net-summary.perUnit:null,
  margin:net>0&&summary.perUnit!=null?(net-summary.perUnit)/net*100:null,legacyPrice:base.legacyPrice};
}
function validateGraph(state,r,path=[]){ok(!path.includes(r.id),'Dependencia circular entre listas de materiales.');for(const row of r.ingredients){if(row.baseId){const base=state.recipes.find(b=>b.id===row.baseId);ok(base?.yieldQuantity>0&&base.yieldUnit===row.unit,'Revisa el rendimiento y unidad de la lista relacionada.');validateGraph(state,base,[...path,r.id]);}if(row.packId)ok(state.packs.some(p=>p.id===row.packId)&&row.unit==='unidad','Revisa la lista relacionada y su unidad (unidad).');}}
function primaryPresentations(recipe){
 const modes=recipe.marketPrices?.[marketPriceKey(recipe.market)]?.modes||{};
 return [...new Set([
  ...Object.keys(recipe.packIds||{}),
  ...Object.keys(modes).filter(mode=>Object.hasOwn(modes[mode],'packId')),
 ])].filter(mode=>!recipe.availableSaleModes||recipe.availableSaleModes.includes(mode));
}
function ready(state,r,publish=false){
 ok(r.ingredients.length&&str(r.preparation,20000)&&r.yieldQuantity>0,'Completa ingredientes, rendimiento y preparación antes de enviar.','recipe_incomplete');
 validateGraph(state,r);
 const modes=r.type==='base'?[]:primaryPresentations(r);
 if(r.type!=='base')ok(modes.length>0,'Define el envase, o selecciona Sin envase, en una presentación.','presentation_missing');
 if(!publish)return;
 ok(recipeCost(state,r).complete,'Completa precios, vínculos y merma antes de aprobar.','recipe_cost_incomplete');
 let confirmedPrice=false;
 for(const mode of modes){
  const sale=salesSummary(state,r,mode);
  ok(sale.total!=null,'Completa el costo de la lista asignada a la presentación.','presentation_cost_incomplete');
  if(sale.pvp!=null){
   ok(sale.net!=null&&!sale.legacyPrice,'Confirma los datos del PVP registrado antes de publicar.','presentation_price_missing');
   confirmedPrice=true;
  }
 }
 if(r.type==='venta')ok(confirmedPrice,'Confirma el PVP de al menos una presentación antes de publicar.','presentation_price_missing');
 for(const row of r.ingredients)if(row.baseId){
  const base=state.recipes.find(recipe=>recipe.id===row.baseId);
  ok(base?.legacyPack||(base?.published&&base.workflow?.status==='published'),'Aprueba primero las listas de materiales relacionadas y sus cambios pendientes.','dependency_not_approved');
 }
}
function snapshot(state,recipe,trail=[]){
 ok(!trail.includes(recipe.id),'Dependencia circular.');
 const links=new Set([
  ...recipe.ingredients.flatMap(row=>[row.baseId,row.packId]),
  ...Object.values(recipe.packIds||{}),
  ...Object.values(recipe.marketPrices||{}).flatMap(entry=>Object.values(entry.modes||{}).map(mode=>mode.packId)),
 ].filter(Boolean));
 const bases=state.recipes.filter(item=>links.has(item.id));
 const packs=state.packs.filter(item=>links.has(item.id)&&!bases.some(base=>base.id===item.id));
 return {
  recipe:structuredClone({...recipe,published:undefined,publications:undefined,versions:undefined}),
  packs:structuredClone(packs),
  bases:bases.map(item=>snapshot(state,item,[...trail,recipe.id])),
 };
}
export function applyWorkflow(original,a,actor,now){const s=structuredClone(migrateCategories(original));ok(str(a.reason,1000),'Indica el motivo o comentario.');let r=s.recipes.find(r=>r.id===a.id),before=r?structuredClone({...r,published:undefined,publications:undefined,versions:undefined}):null;
 if(a.type==='createRecipePack'){ok(str(a.name)&&Array.isArray(a.items)&&a.items.length>0&&a.items.length<=100,'Indica nombre y materiales del pack.');const category=resolveCategory(s,a.categoryId,a.categoryId?undefined:'Packs');const items=a.items.map(i=>{const m=s.materials.find(m=>m.id===i.materialId);ok(m?.type==='empaque'&&!m.archived&&number(i.quantity,.000001),'Revisa los empaques y cantidades.');return {materialId:m.id,name:m.name,unit:m.unit,quantity:i.quantity};});ok(new Set(items.map(i=>i.materialId)).size===items.length,'No repitas empaques.');const p={id:crypto.randomUUID(),name:a.name.trim(),categoryId:category.id,category:category.name,items,products:[],revision:1,source:'Creado en Producto',note:''};s.packs.push(p);s.revision++;s.history.unshift({id:crypto.randomUUID(),type:a.type,at:now,actor,reason:a.reason,target:p.id,affected:[],before:null,after:p});return s;}
 if(a.type==='saveRecipeDraft'){
 const d=a.recipe;ok(d&&str(d.name)&&str(d.category,100)&&['venta','base'].includes(d.type),'Completa nombre, categoría y tipo.');ok(!s.recipes.some(x=>x.id!==r?.id&&keyOf(x.name)===keyOf(d.name)),'Ya existe una receta con ese nombre.');ok(number(d.yieldQuantity,.000001)&&['g','kg','ml','L','unidad','porción'].includes(d.yieldUnit),'Define rendimiento y unidad.');ok(number(d.merma)&&d.merma<100&&['recargo','rendimiento'].includes(d.mermaMethod),'Revisa la merma.');ok(d.costErrorPercent==null||number(d.costErrorPercent)&&d.costErrorPercent<100,'Ajuste de costeo inválido.');ok(d.pvp===null||number(d.pvp),'PVP inválido.');ok(!d.priceIncludesTax||(number(d.taxRate)&&d.taxRate<=100),'Indica la tasa de impuestos del PVP.');ok(['EC','US','ES'].includes(d.market?.country),'País inválido.');ok(typeof d.preparation==='string'&&d.preparation.length<=20000&&typeof d.presentation==='string'&&d.presentation.length<=5000,'Procedimiento demasiado largo.');ok(Array.isArray(d.tags)&&d.tags.length<=30&&d.tags.every(t=>str(t,60)),'Revisa las etiquetas.');ok(Array.isArray(d.media)&&d.media.length<=5,'Máximo cinco enlaces.');const media=d.media.map(m=>{ok(['image','video','link'].includes(m.type),'Tipo de enlace inválido.');return {type:m.type,url:recipeMedia(m.url)};});
 if(!d.categoryId&&!s.categories.some(c=>!c.archived&&categoryKey(c.name)===categoryKey(d.category)))s.categories.push({id:crypto.randomUUID(),name:d.category.trim().replace(/\s+/g,' '),archived:false,createdBy:actor,createdAt:now});const category=resolveCategory(s,d.categoryId,d.category);
 const id=r?.id||crypto.randomUUID();ok(Array.isArray(d.ingredients)&&d.ingredients.length<=150,'Revisa los ingredientes.');const ingredients=d.ingredients.map((i,n)=>{ok(number(i.quantity,.000001),'Cantidad de ingrediente inválida.');if(i.packId){const p=s.packs.find(p=>p.id===i.packId);ok(p&&i.unit==='unidad','Lista de materiales no disponible o unidad inválida.');return {id:id+'-line-'+n,name:p.name,materialId:null,baseId:null,packId:p.id,quantity:i.quantity,unit:'unidad',approvedPrice:null,subtotal:null,issue:null};}const m=i.baseId?s.recipes.find(b=>b.id===i.baseId):s.materials.find(m=>m.id===i.materialId);ok(m&&!m.archived,'Ingrediente o lista relacionada no disponible.');return {id:id+'-line-'+n,name:m.name,materialId:i.baseId?null:m.id,baseId:i.baseId?m.id:null,quantity:i.quantity,unit:i.baseId?m.yieldUnit:m.unit,approvedPrice:null,subtotal:null,issue:null};});
 const packIds={};for(const [mode,linkedId] of Object.entries(d.packIds||{})){ok(['servir','pickup','delivery'].includes(mode)&&(linkedId===null||s.packs.some(p=>p.id===linkedId)||s.recipes.some(x=>x.id===linkedId&&x.id!==id)),'Lista de materiales o presentación inválida.');packIds[mode]=linkedId;}ok(d.type!=='base'||Object.keys(packIds).length===0,'Las listas de componente no llevan presentación comercial.');
 const market={country:d.market.country,region:String(d.market.region||'').slice(0,100),city:String(d.market.city||'').slice(0,100)},marketPrices=structuredClone(d.marketPrices||r?.marketPrices||{}),initialMarketKey=[market.country,market.region,market.city].join(':');if(!r&&d.pvp!=null)marketPrices[initialMarketKey]={...market,currency:market.country==='ES'?'EUR':'USD',modes:{servir:{pvp:d.pvp,priceIncludesTax:Boolean(d.priceIncludesTax),taxRate:d.priceIncludesTax?d.taxRate:null}}};
 const next={...r,id,number:r?.number||'NUEVA',name:d.name.trim(),category:category.name,categoryId:category.id,type:d.type,sellable:d.type==='venta',ldmKind:d.type==='venta'?'producto':'preparacion',tags:d.tags,media,ingredients,prepIngredients:[],yieldQuantity:d.yieldQuantity,yieldUnit:d.yieldUnit,yieldLabel:d.yieldQuantity+' '+d.yieldUnit,merma:d.merma,mermaMethod:d.mermaMethod,costErrorPercent:d.costErrorPercent??r?.costErrorPercent??null,pvp:d.pvp,priceIncludesTax:Boolean(d.priceIncludesTax),taxRate:d.priceIncludesTax?d.taxRate:null,market,marketPrices,preparation:d.preparation,presentation:d.presentation,packIds,notes:'',source:r?.source||'Desarrollo de Producto',sourceDate:now.slice(0,10),approved:r?.approved||null,active:r?r.active:false,workflow:{...r?.workflow,status:'draft',createdBy:r?.workflow?.createdBy||actor,origin:r?.workflow?.origin||a.origin||'recipes',updatedAt:now,updatedBy:actor}};
 if(r)s.recipes[s.recipes.indexOf(r)]=next;else s.recipes.push(next);r=next;validateGraph(s,r);
 }else{ok(r,'Receta no encontrada.');r.workflow||={status:'draft',createdBy:actor};if(a.type==='submitRecipe'){ok(r.workflow.status!=='in_review','Ya está en revisión.');ready(s,r);r.workflow={...r.workflow,status:'in_review',submittedAt:now,submittedBy:actor,comment:a.reason};}
 else if(a.type==='returnRecipe'){ok(r.workflow.status==='in_review','La receta no está en revisión.');r.workflow={...r.workflow,status:'returned',reviewedAt:now,reviewedBy:actor,feedback:a.reason};}
 else if(a.type==='publishRecipe'){
  ok(r.workflow.status==='in_review','Envía la receta a revisión antes de aprobar.','recipe_not_in_review');
  ready(s,r,true);
  const cost=recipeCost(s,r);
  const presentations=Object.fromEntries(primaryPresentations(r).map(mode=>[mode,checkoutSaleSummary(s,r,mode)]));
  r.ingredients.forEach((row,i)=>{row.approvedPrice=cost.rows[i].price;if(row.packId)row.approvedPackRevision=s.packs.find(p=>p.id===row.packId)?.revision;});
  r.approved={currency:r.market?.country==='ES'?'EUR':'USD',total:cost.total,food:cost.food,waste:cost.waste,error:cost.error,packaging:cost.packaging,at:now,actor,rows:cost.rows.map(row=>({id:row.id,quantity:row.quantity,price:row.price})),presentations};
  r.workflow={...r.workflow,status:'published',reviewedAt:now,reviewedBy:actor};
  if(r.active==null)r.active=true;
  const version={number:(r.publications?.length||0)+1,at:now,actor,reason:a.reason,cost:structuredClone(cost),sales:structuredClone(presentations),...snapshot(s,r)};
  r.publications||=[];r.publications.push(version);r.published=structuredClone(version);
 }
 }
 s.revision++;s.history.unshift({id:crypto.randomUUID(),type:a.type,at:now,actor,reason:a.reason,target:r.id,affected:[r.id],before,after:structuredClone({...r,published:undefined,publications:undefined,versions:undefined})});return s;
}
// Only published snapshots leave the server for the PDV role. Nested bases and packs
// receive snapshot-specific ids, so later edits cannot change an approved procedure.
export function viewerCatalog(state,previewRecipe){
 const recipes=[],packs=[],visited=new Set();
 const location=({country,region,city})=>({country,region,city});
 const row=({id,name,quantity,unit})=>({id,name,quantity,unit});
 function visit(bundle,id,root=false){
  if(!bundle||visited.has(id))return;
  visited.add(id);
  const recipe=bundle.recipe;
  const link=(sourceId)=>{
   if(sourceId==null)return sourceId;
   const targetId=id+':list:'+sourceId;
   const nested=(bundle.bases||[]).find(item=>item.recipe.id===sourceId);
   if(nested){visit(nested,targetId);return targetId;}
   const pack=(bundle.packs||[]).find(item=>item.id===sourceId);
   if(!pack)return undefined;
   if(!packs.some(item=>item.id===targetId))packs.push({id:targetId,name:pack.name,categoryId:pack.categoryId,products:pack.products||[],items:pack.items.map(row),migratedToLdm:false});
   return targetId;
  };
  const packIds=Object.fromEntries(Object.entries(recipe.packIds||{}).map(([mode,ref])=>[mode,link(ref)]).filter(([,ref])=>ref!==undefined));
  const ingredients=recipe.ingredients.map(ingredient=>{
   if(ingredient.baseId)return {...row(ingredient),baseId:link(ingredient.baseId)};
   if(ingredient.packId)return {...row(ingredient),packId:link(ingredient.packId)};
   return row(ingredient);
  });
  const marketPrices=Object.fromEntries(Object.entries(recipe.marketPrices||{}).map(([key,entry])=>[key,{
   ...location(entry),legacyPvp:entry.legacyPvp,
   modes:Object.fromEntries(Object.entries(entry.modes||{}).map(([mode,value])=>{
    const ref=link(value.packId);
    return [mode,{pvp:value.pvp,...(ref!==undefined?{packId:ref}:{})}];
   })),
  }]));
  if(bundle.sales&&recipe.type==='venta'){
   const key=marketPriceKey(recipe.market);
   const entry=marketPrices[key]??{...location(recipe.market||{country:'EC'}),modes:{}};
   for(const [mode,sale] of Object.entries(bundle.sales)){
    // Older snapshots may have added the pack to an explicit presentation price.
    const saved=recipe.marketPrices?.[key]?.modes?.[mode];
    const explicit=saved?.pvp!=null&&(saved.priceIncludesTax??recipe.priceIncludesTax)!==false;
    if(!explicit&&Object.hasOwn(sale,'packId')&&sale.pvp!=null)entry.modes[mode]={...entry.modes[mode],pvp:sale.pvp};
   }
   marketPrices[key]=entry;
  }
  const {name,number,category,categoryId,type,preparation,presentation,yieldQuantity,yieldUnit,yieldLabel,pvp}=recipe;
  recipes.push({id,name,number,category,categoryId,type,preparation,presentation,yieldQuantity,yieldUnit,yieldLabel,pvp,availableSaleModes:recipe.availableSaleModes,packPresentation:recipe.packPresentation,
   market:recipe.market?location(recipe.market):undefined,marketPrices,ingredients,packIds,active:root,
   media:(recipe.media||[]).map(({type,url})=>({type,url})),workflow:{status:'published'},publishedAt:bundle.at,catalogHidden:!root,
  });
 }
 if(previewRecipe)visit(snapshot(state,previewRecipe),previewRecipe.id,true);
 else for(const recipe of state.recipes)if(!recipe.archived&&recipe.published&&recipe.active===true)visit(recipe.published,recipe.id,true);
 const categories=(state.categories||[]).filter(category=>recipes.some(r=>r.categoryId===category.id)).map(({id,name,icon,archived})=>({id,name,icon,archived}));
 const commercialLocations=(state.commercialLocations||[]).map(({country,region,city,label})=>({country,region,city,label}));
 return {revision:state.revision,recipes,packs,categories,commercialLocations,materials:[],history:[]};
}
