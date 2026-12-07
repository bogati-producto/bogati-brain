import {readRecipeCatalog} from './recipe-catalog-provider.mjs';
import {marketPriceKey,salesSummary} from './recipe-workflow.mjs';
import {ecuadorVat,saleModes} from './convenio-costing.mjs';

const market={country:'EC'};
export function convenioProductSummaries(state){
 return state.recipes.filter(recipe=>recipe.type==='venta'&&!recipe.archived&&!recipe.catalogHidden)
  .map(recipe=>({id:recipe.id,name:recipe.name,modes:Object.fromEntries(Object.keys(saleModes).map(mode=>{
   const summary=salesSummary(state,recipe,mode,market);
   const price=recipe.marketPrices?.[marketPriceKey(market)]?.modes?.[mode];
   const taxIncluded=price?.priceIncludesTax??recipe.priceIncludesTax;
   const pvp=summary.pvp==null?null:taxIncluded===false?Math.round(summary.pvp*(1+ecuadorVat)*100)/100:summary.pvp;
   return [mode,{pvp,cost:summary.perUnit,issue:summary.perUnit==null?
    summary.missing.length?'Revisar '+summary.missing.join(', '):'Revisar el costo o envase de esta presentación en Producto.':null}];
  }))})).sort((a,b)=>a.name.localeCompare(b.name,'es'));
}

export async function convenioProducts(){
 return convenioProductSummaries(await readRecipeCatalog());
}
