import {changeAccessRecord,currentAccess} from '../../../../lib/recipe-access-provider.mjs';
import {recipeSession,sameOrigin} from '../../../../lib/recipe-auth.mjs';
import {readRecipeCatalog} from '../../../../lib/recipe-catalog-provider.mjs';
import {recipeBody,recipeFailure,RecipeError} from '../../../../lib/recipe-errors.mjs';
import {canExportRecipes,managesRecipeExports} from '../../../../lib/recipe-export-access.mjs';
import {marginWorkbook,pickupWorkbook,recipeWorkbook} from '../../../../lib/recipe-export.mjs';

export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};

export async function GET(req){
 try{
  const access=await currentAccess();
  if(!managesRecipeExports(recipeSession(req,access)))throw new RecipeError('El registro pertenece a la cuenta de Producto.',403);
  const offset=Number(new URL(req.url).searchParams.get('offset')||0);
  if(!Number.isSafeInteger(offset)||offset<0)throw new RecipeError('Página inválida.');
  const events=access.recipeExports||[];
  return Response.json({events:events.slice(offset,offset+50),total:events.length},{headers});
 }catch(error){return recipeFailure(error,'recipe-export-history');}
}

export async function POST(req){
 try{
  if(!sameOrigin(req))throw new RecipeError('Origen no autorizado.',403);
  const access=await currentAccess();
  const session=recipeSession(req,access);
  if(!session)throw new RecipeError('Ingresa para descargar las recetas.',401);
  if(!canExportRecipes(session,access))throw new RecipeError('Tu cuenta requiere permiso para exportar recetas.',403);
  const {scope,id,ids}=await recipeBody(req,50000);
  const batch=scope==='pickup'||scope==='margins';
  if(!['recipe','all','pickup','margins'].includes(scope)||(scope==='recipe'&&(typeof id!=='string'||!id||id.length>200)))throw new RecipeError('Selecciona una receta o el catálogo completo.');
  if(batch&&(!Array.isArray(ids)||ids.length===0||ids.length>250||ids.some(value=>typeof value!=='string'||!value||value.length>200)))throw new RecipeError('Selecciona los productos para descargar el Excel.');
  const selected=new Set(batch?ids:[]);
  const state=await readRecipeCatalog();
  const recipes=state.recipes.filter(r=>r.type==='venta'&&!r.archived&&!r.catalogHidden&&(scope==='all'||batch&&selected.has(r.id)||scope==='recipe'&&r.id===id))
   .sort((a,b)=>a.name.localeCompare(b.name,'es'));
  if(!recipes.length)throw new RecipeError('No se encontraron recetas para exportar.',404);
  if(batch&&recipes.length!==selected.size)throw new RecipeError('Algunos productos seleccionados ya no están disponibles. Actualiza la lista.',409);
  const workbook=scope==='margins'?await marginWorkbook(state,recipes):scope==='pickup'?await pickupWorkbook(state,recipes):await recipeWorkbook(state,recipes);
  const event={id:crypto.randomUUID(),at:new Date().toISOString(),email:session.email,...(session.name?{name:session.name}:{}),scope,count:recipes.length,
   ...(scope==='recipe'?{recipeId:id,recipeName:recipes[0].name}:batch?{recipeNames:recipes.map(r=>r.name)}:{})};
  for(let attempt=0;;attempt++){
   try{
    await changeAccessRecord(latest=>{
     const current=recipeSession(req,latest);
     if(!canExportRecipes(current,latest))throw new RecipeError('El permiso de exportación ya no está disponible.',403);
     return {...latest,recipeExports:[event,...(latest.recipeExports||[])]};
    });
    break;
   }catch(error){
    if(error.status!==409||attempt>=2)throw error;
   }
  }
  return new Response(new Uint8Array(workbook),{headers:{...headers,
   'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
   'Content-Disposition':`attachment; filename="${scope==='margins'?'Margenes':scope==='pickup'?'LDM-Pickup':scope==='all'?'Recetario':'Receta'}-Bogati.xlsx"`,
  }});
 }catch(error){return recipeFailure(error,'recipe-export-download');}
}
