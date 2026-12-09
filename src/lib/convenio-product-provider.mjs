import {readRecipeCatalog} from './recipe-catalog-provider.mjs';
import {checkoutSaleSummary} from './recipe-workflow.mjs';
import {saleModes} from './convenio-costing.mjs';

const market={country:'EC'};
export function convenioProductSummaries(state){
 return state.recipes.filter(recipe=>recipe.type==='venta'&&!recipe.archived&&!recipe.catalogHidden)
  .map(recipe=>({id:recipe.id,name:recipe.name,modes:Object.fromEntries(Object.keys(saleModes).map(mode=>{
   if(recipe.availableSaleModes&&!recipe.availableSaleModes.includes(mode))return [mode,{available:false,pvp:null,cost:null,issue:'Esta presentación no se ofrece.'}];
   const summary=checkoutSaleSummary(state,recipe,mode,market);
   return [mode,{available:true,pvp:summary.pvp,cost:summary.perUnit,issue:summary.perUnit==null?
    summary.missing.length?'Revisar '+summary.missing.join(', '):'Revisar el costo o envase de esta presentación en Producto.':null}];
  }))})).sort((a,b)=>a.name.localeCompare(b.name,'es'));
}

export async function convenioProducts(){
 return convenioProductSummaries(await readRecipeCatalog());
}
