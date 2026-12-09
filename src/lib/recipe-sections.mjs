import {RecipeError} from './recipe-errors.mjs';
import {keyOf} from './recipe-catalog.mjs';
import {resolveCategory} from './recipe-categories.mjs';
import {validateRecipePhoto} from './recipe-photo.mjs';

const modes=['servir','pickup','delivery'];
const units=['g','kg','ml','L','unidad','porción'];
const check=(value,message)=>{if(!value)throw new RecipeError(message);};
const num=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const text=(v,max)=>typeof v==='string'&&v.length<=max;

export function validateRecipeLinks(state,recipe,trail=[]){
 check(!trail.includes(recipe.id),'Una lista no puede contenerse a sí misma, ni directa ni indirectamente.');
 const ids=new Set([...recipe.ingredients.map(row=>row.baseId),...Object.values(recipe.packIds||{}),...Object.values(recipe.marketPrices||{}).flatMap(entry=>Object.values(entry.modes||{}).map(mode=>mode.packId))]);
 for(const id of ids){
  if(!id)continue;
  const linked=state.recipes.find(r=>r.id===id);
  if(linked)validateRecipeLinks(state,linked,[...trail,recipe.id]);
 }
}

export function applyRecipeSection(state,action,actor,now,validateMedia){
 const recipe=state.recipes.find(r=>r.id===action.id&&!r.catalogHidden);
 check(recipe,'Receta no encontrada.');
 const data=action.values;
 check(data&&typeof data==='object','Datos de la sección inválidos.');
 let changes;
 switch(action.section){
 case 'ingredients': {
  check(Array.isArray(data.ingredients)&&data.ingredients.length<=150,'Revisa la lista de ingredientes.');
  const seen=new Set();
  const ingredients=data.ingredients.map(row=>{
   check(row&&num(row.quantity,.000001,1e6),'Revisa las cantidades de los ingredientes.');
   const previous=recipe.ingredients.find(item=>item.id===row.id);
   check(!previous||!seen.has(previous.id),'Un ingrediente aparece repetido.');
   if(previous)seen.add(previous.id);
   const materialId=row.materialId||null,baseId=row.baseId||null,packId=row.packId||null;
   if(previous&&(previous.materialId||null)===materialId&&(previous.baseId||null)===baseId&&(previous.packId||null)===packId){
    return {...previous,quantity:row.quantity};
   }
   check([materialId,baseId,packId].filter(Boolean).length===1,'Selecciona una materia prima o lista.');
   const component=baseId?state.recipes.find(r=>r.id===baseId&&!r.catalogHidden):packId?state.packs.find(p=>p.id===packId&&!p.migratedToLdm):state.materials.find(m=>m.id===materialId&&!m.archived);
   check(component&&(!baseId||component.yieldQuantity>0),'Componente no disponible o sin rendimiento.');
   return {id:previous?.id||crypto.randomUUID(),name:component.name,materialId,baseId,packId,quantity:row.quantity,unit:baseId?component.yieldUnit:packId?'unidad':component.unit,approvedPrice:null,subtotal:null,issue:null};
  });
  changes={ingredients};
  break;
 }
 case 'preparation':
  check(text(data.preparation,20000),'Preparación demasiado larga.');
  changes={preparation:data.preparation};
  break;
 case 'presentation': {
  check(text(data.presentation,5000),'Descripción de presentación demasiado larga.');
  const packIds={};
  for(const mode of modes){
   const id=data.packIds?.[mode];
   if(id===null){packIds[mode]=null;continue;}
   if(!id)continue;
   check(state.recipes.some(r=>r.id===id&&r.id!==recipe.id&&r.yieldQuantity>0)||state.packs.some(p=>p.id===id),'Lista de presentación inválida.');
   packIds[mode]=id;
  }
  const availableSaleModes=data.availableSaleModes;
  check(availableSaleModes===undefined||Array.isArray(availableSaleModes)&&availableSaleModes.length>0&&
   availableSaleModes.length<=modes.length&&new Set(availableSaleModes).size===availableSaleModes.length&&
   availableSaleModes.every(mode=>modes.includes(mode)),'Selecciona las presentaciones disponibles.');
  changes={presentation:data.presentation,packIds,...(availableSaleModes===undefined?{}:{availableSaleModes})};
  break;
 }
 case 'yield':
  check(data.yieldQuantity===null||num(data.yieldQuantity,.000001,1e6)&&units.includes(data.yieldUnit),'Revisa el rendimiento y su unidad.');
  check(data.merma===null||num(data.merma,0,99.999),'Revisa la merma.');
  check(data.mermaMethod===null||['recargo','rendimiento','ajuste'].includes(data.mermaMethod),'Método de merma inválido.');
  check(data.costErrorPercent===null||num(data.costErrorPercent,0,99),'Revisa el ajuste de costeo.');
  check(!state.recipes.some(r=>r.ingredients.some(row=>row.baseId===recipe.id&&(row.unit!==data.yieldUnit||data.yieldQuantity===null))),'Otras recetas usan esta lista con su unidad actual.');
  changes={yieldQuantity:data.yieldQuantity,yieldUnit:data.yieldQuantity===null?null:data.yieldUnit,yieldLabel:data.yieldQuantity===null?'Rendimiento por confirmar':data.yieldQuantity+' '+data.yieldUnit,merma:data.mermaMethod==='ajuste'?null:data.merma,mermaMethod:data.mermaMethod,costErrorPercent:data.costErrorPercent};
  break;
 case 'identity': {
  check(text(data.name,200)&&data.name.trim(),'Indica un nombre.');
  check(!state.recipes.some(r=>r.id!==recipe.id&&keyOf(r.name)===keyOf(data.name)),'Ya existe una lista con ese nombre.');
  const category=resolveCategory(state,data.categoryId);
  check(Array.isArray(data.tags)&&data.tags.length<=30&&data.tags.every(tag=>text(tag,60)),'Revisa las etiquetas.');
  check(Array.isArray(data.media)&&data.media.length<=6&&data.media.filter(item=>item?.type!=='image').length<=5,'Máximo cinco enlaces además de la foto.');
  check(data.media.filter(item=>typeof item?.url==='string'&&item.url.startsWith('data:')).length<=1,'Solo se admite una foto subida.');
  const media=data.media.map(item=>{
   check(item&&['image','video','link'].includes(item.type)&&typeof item.url==='string','Tipo de enlace inválido.');
   const url=item.type==='image'&&item.url.startsWith('data:')?validateRecipePhoto(item.url):validateMedia(item.url);
   return {type:item.type,url};
  });
  check(['venta','base'].includes(data.type),'Selecciona si esta lista se vende al cliente.');
  changes={name:data.name.trim(),category:category.name,categoryId:category.id,tags:data.tags.map(tag=>tag.trim()).filter(Boolean),media,type:data.type,sellable:data.type==='venta',ldmKind:data.type==='venta'?'producto':'lista'};
  break;
 }
 default: throw new RecipeError('Sección desconocida.');
 }
 const before=Object.fromEntries(Object.keys(changes).map(key=>[key,recipe[key]]));
 Object.assign(recipe,changes);
 validateRecipeLinks(state,recipe);
 recipe.workflow={...recipe.workflow,status:'draft',updatedBy:actor,updatedAt:now};
 state.revision++;
 state.history.unshift({id:crypto.randomUUID(),type:'saveRecipeSection',section:action.section,target:recipe.id,affected:[recipe.id],actor,at:now,reason:action.reason,before,after:changes});
 return state;
}
