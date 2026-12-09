import {keyOf,packCost,recipeCost} from './recipe-catalog.mjs';
import {marketPriceKey} from './recipe-workflow.mjs';

export function presentationPack(state,recipe,market,mode){
 const key=marketPriceKey(market);
 const primary=key===marketPriceKey(recipe.market);
 const local=recipe.marketPrices?.[key]?.modes?.[mode];
 const id=Object.hasOwn(local||{},'packId')?local.packId:primary?recipe.packIds?.[mode]:undefined;
 const list=state.recipes.find(item=>item.id===id)||state.packs.find(item=>item.id===id&&!item.migratedToLdm);
 return {id,list,available:!recipe.availableSaleModes||recipe.availableSaleModes.includes(mode)};
}

export function breakdownRows(state,list,{costs=false,mode='all',trail=[]}={}){
 if(trail.includes(list.id))return [];
 const legacy=Boolean(list.items);
 const rows=costs?(legacy?packCost(state,list,mode).items:recipeCost(state,list).rows)
  :(list.ingredients||list.items||[]).filter(row=>!legacy||mode!=='pickup'||!/^tapa|^funda/.test(keyOf(row.name)));
 return rows.map(row=>{
  const nested=row.baseId?state.recipes.find(item=>item.id===row.baseId)
   :row.packId?state.packs.find(item=>item.id===row.packId):null;
  return {
   id:row.id??row.materialId,name:row.name,quantity:row.quantity,unit:row.unit,
   price:row.price??(row.cost!=null&&row.quantity>0?row.cost/row.quantity:null),
   cost:row.cost??null,nestedName:nested?.name,baseId:row.baseId,
   children:nested?breakdownRows(state,nested,{costs,trail:[...trail,list.id]}):[],
  };
 });
}
