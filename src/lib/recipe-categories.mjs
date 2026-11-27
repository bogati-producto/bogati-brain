import {RecipeError} from './recipe-errors.mjs';
export const categoryKey=name=>String(name||'').trim().replace(/\s+/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es');
const clean=name=>typeof name==='string'?name.trim().replace(/\s+/g,' '):'';
const check=(value,message)=>{if(!value)throw new RecipeError(message);};
export const categoryActions=new Set(['createCategory','renameCategory','archiveCategory','moveCatalogItem']);
// Stable IDs for legacy names, independent of order, clock or storage backend.
export function migrateCategories(original){
 if(original.categoryVersion===5)return original;
 const s=structuredClone(original);s.categories||=[];
 for(const r of s.recipes){if(typeof r.active!=='boolean')r.active=r.published?true:null;r.sellable=typeof r.sellable==='boolean'?r.sellable:r.type==='venta';r.ldmKind=r.sellable?'producto':'preparacion';r.costErrorPercent=Number.isFinite(r.costErrorPercent)?r.costErrorPercent:null;const name=clean(r.category)||'Sin clasificar',key=categoryKey(name);let c=s.categories.find(c=>categoryKey(c.name)===key&&!c.archived);
 if(!c){c={id:'category:'+encodeURIComponent(key),name,archived:false,createdAt:null,createdBy:'Importación'};s.categories.push(c);}r.categoryId=c.id;r.category=c.name;}
 s.packs||=[];
 if(s.packs.length){let packCategory=s.categories.find(c=>categoryKey(c.name)==='packs'&&!c.archived);if(!packCategory){packCategory={id:'category:packs',name:'Packs',icon:'package',archived:false,createdAt:null,createdBy:'Importación'};s.categories.push(packCategory);}for(const p of s.packs){const category=s.categories.find(c=>c.id===p.categoryId&&!c.archived);if(!category){p.categoryId=packCategory.id;p.category=packCategory.name;}else p.category=category.name;}}
 // Convert historical packs into the same reusable list catalog. Keep their old
 // pack rows as immutable compatibility evidence for already approved snapshots.
 const recipesById=new Set(s.recipes.map(r=>r.id));
 for(const p of s.packs){if(!recipesById.has(p.id)){s.recipes.push({id:p.id,number:'LDM',name:p.name,category:p.category||'Sin clasificar',categoryId:p.categoryId,type:'base',sellable:false,ldmKind:'lista',legacyPack:true,ingredients:(p.items||[]).map((i,n)=>({id:`${p.id}-line-${n}`,name:i.name,materialId:i.materialId,baseId:null,packId:null,quantity:i.quantity,unit:i.unit||'unidad',approvedPrice:null,subtotal:null,issue:null})),prepIngredients:[],preparation:'',presentation:'',yieldQuantity:1,yieldUnit:'unidad',yieldLabel:'1 unidad',merma:0,mermaMethod:'recargo',costErrorPercent:null,pvp:null,market:{country:'EC',region:'',city:''},marketPrices:{},packIds:{},active:null,revision:p.revision||1,source:p.source||'Pack convertido a lista de materiales',workflow:{status:'draft',origin:'recipes',createdBy:'Migración'}});recipesById.add(p.id);}p.migratedToLdm=true;}
 for(const r of s.recipes)for(const row of r.ingredients||[])if(row.packId&&recipesById.has(row.packId)){row.baseId=row.packId;row.materialId=null;row.packId=null;row.unit='unidad';}
 // Compatibility metadata: legacy product prices remain visible and are flagged for
 // review before being split into serving, pickup and delivery prices.
 for(const r of s.recipes){r.marketPrices||={};const market=r.market||{country:'EC',region:'',city:''};const key=[market.country||'EC',market.region||'',market.city||''].join(':');if(r.pvp!=null&&!r.marketPrices[key])r.marketPrices[key]={...market,currency:market.country==='ES'?'EUR':'USD',modes:{},legacyPvp:r.pvp,legacy:true};}
 s.commercialLocations||=[];for(const market of [{country:'EC',region:'',city:'',label:'Ecuador · Nacional',currency:'USD'},{country:'ES',region:'',city:'',label:'España',currency:'EUR'},...s.recipes.flatMap(r=>[r.market,...Object.values(r.marketPrices||{})]).filter(Boolean)]){const key=[market.country||'EC',market.region||'',market.city||''].join(':');if(!s.commercialLocations.some(x=>[x.country||'EC',x.region||'',x.city||''].join(':')===key))s.commercialLocations.push({...market,key,label:market.label||(market.country==='EC'?'Ecuador · Nacional':market.country==='ES'?'España':`EE. UU. · ${market.region||market.city}`),currency:market.currency||(market.country==='ES'?'EUR':'USD')});}
 s.categoryVersion=5;return s;
}
export function resolveCategory(state,id,name){
 const c=id?state.categories.find(c=>c.id===id):state.categories.find(c=>categoryKey(c.name)===categoryKey(name)&&!c.archived);
 check(c&&!c.archived,'Selecciona una categoría vigente o créala desde el campo Categoría.');return c;
}
export function applyCategoryAction(original,a,actor,now){
 const s=structuredClone(migrateCategories(original));check(clean(a.reason)&&a.reason.length<=1000,'Indica el motivo del cambio.');
 let c=s.categories.find(c=>c.id===a.id),before=c?structuredClone(c):null,after=null,affected=[];
 if(a.type==='moveCatalogItem'){
  const target=resolveCategory(s,a.categoryId);check(['recipe','pack'].includes(a.itemType),'Tipo de lista inválido.');
  if(a.itemType==='recipe'){const r=s.recipes.find(r=>r.id===a.itemId);check(r&&!r.catalogHidden,'Lista no encontrada.');before={id:r.id,categoryId:r.categoryId,category:r.category};r.categoryId=target.id;r.category=target.name;after={id:r.id,categoryId:r.categoryId,category:r.category};affected=[r.id];}
  else{const p=s.packs.find(p=>p.id===a.itemId);check(p,'Lista no encontrada.');before={id:p.id,categoryId:p.categoryId,category:p.category};p.categoryId=target.id;p.category=target.name;after={id:p.id,categoryId:p.categoryId,category:p.category};affected=s.recipes.filter(r=>r.ingredients.some(i=>i.packId===p.id)||Object.values(r.packIds||{}).includes(p.id)).map(r=>r.id);}
  s.revision++;s.history.unshift({id:crypto.randomUUID(),type:a.type,target:a.itemId,actor,at:now,reason:a.reason,affected,before,after});return s;
 }
 if(a.type==='createCategory'||a.type==='renameCategory'){
 const name=clean(a.name);check(name&&name.length<=100,'Escribe un nombre de categoría de hasta 100 caracteres.');
 check(!s.categories.some(x=>x.id!==a.id&&!x.archived&&categoryKey(x.name)===categoryKey(name)),'Esta categoría ya existe. Selecciónala en la lista.');
 const icons=['folder','coffee','cake','icecream','cookie','chef','package'];
 const icon=a.icon||c?.icon||'folder';check(icons.includes(icon),'Icono de categoría inválido.');
 if(a.type==='createCategory'){c={id:crypto.randomUUID(),name,icon,archived:false,createdAt:now,createdBy:actor};s.categories.push(c);}
 else{check(c&&!c.archived,'Categoría no disponible.');c.name=name;c.icon=icon;}
 }else{
 check(c&&!c.archived,'Categoría no disponible.');const used=s.recipes.filter(r=>r.categoryId===c.id),usedPacks=s.packs.filter(p=>p.categoryId===c.id);
 const replacement=a.replacementId?resolveCategory(s,a.replacementId):null;
 check(!replacement||replacement.id!==c.id,'Selecciona otra categoría.');check(!(used.length||usedPacks.length)||replacement,'Elige a qué categoría mover las listas antes de eliminar.');
 c.archived=true;c.replacedBy=replacement?.id||null;
 for(const r of used){affected.push(r.id);r.categoryId=replacement.id;r.category=replacement.name;}
 for(const p of usedPacks){p.categoryId=replacement.id;p.category=replacement.name;for(const r of s.recipes)if(r.ingredients.some(i=>i.packId===p.id)||Object.values(r.packIds||{}).includes(p.id))affected.push(r.id);}
 }
 c.updatedAt=now;c.updatedBy=actor;
 if(a.type==='renameCategory'){for(const r of s.recipes)if(r.categoryId===c.id){affected.push(r.id);r.category=c.name;}for(const p of s.packs)if(p.categoryId===c.id)p.category=c.name;}
 // Do not rewrite approved snapshots: their category is historical evidence.
 s.revision++;s.history.unshift({id:crypto.randomUUID(),type:a.type,target:c.id,actor,at:now,reason:a.reason,affected,before,after:structuredClone(c)});return s;
}
