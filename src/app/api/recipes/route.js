import {publishBatch} from '../../../lib/recipe-publication.mjs';
import {viewerCatalog} from '../../../lib/recipe-workflow.mjs';
import {cloudEnabled,cloudRead,cloudCommit} from '../../../lib/recipe-cloud.mjs';
import {currentAccess} from '../../../lib/recipe-access-provider.mjs';
import {applyRecipeAction} from '../../../lib/recipe-actions.mjs';
import {localRecipeCatalog,readRecipeCatalog} from '../../../lib/recipe-catalog-provider.mjs';
import {recipeEditor,recipeSession,sameOrigin} from '../../../lib/recipe-auth.mjs';
import {RecipeError,recipeBody,recipeFailure} from '../../../lib/recipe-errors.mjs';
import {managesRecipeExports,canExportRecipes} from '../../../lib/recipe-export-access.mjs';
export const maxDuration=60;
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req){
 try{
 const access=await currentAccess();
 const session=recipeSession(req,access);
 if(!session)throw new RecipeError('Ingresa para consultar Producto.',401);
 const value=await readRecipeCatalog();
 const editor=Boolean(recipeEditor(req,access));
 const destination=new URL(req.url).searchParams.get('announcementDestination');
 if(destination==='product'||destination==='material'){
  if(destination==='material'&&!editor)throw new RecipeError('Tu cuenta no puede consultar Materia Prima.',403);
  const rows=destination==='material'?value.materials:(editor?value:viewerCatalog(value)).recipes;
  return Response.json({options:rows.filter(row=>!row.archived&&!row.catalogHidden).map(({id,name,category,code})=>({id,name,detail:category||code}))},{headers:{'Cache-Control':'no-store'}});
 }
 return Response.json({state:editor?value:viewerCatalog(value),editor,canExportRecipes:canExportRecipes(session,access),storage:cloudEnabled()?'supabase':'local-server'},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return recipeFailure(error,'load');}
}
export async function POST(req){
 let db,operation='save';try{
 const access=await currentAccess();
 const actor=recipeEditor(req,access);
 if(!sameOrigin(req)||!actor)throw new RecipeError('Autoriza la edición antes de guardar.',403);
 const {action,revision}=await recipeBody(req,800000);
 if(action?.type==='publishRecipe')operation='publish';
 if(action?.type==='submitRecipe')operation='submit-review';
 const capabilities={editor:true,canExportRecipes:canExportRecipes(recipeSession(req,access),access)};
 if(cloudEnabled()){const record=await cloudRead('catalog');if(record.value.revision!==revision)throw new RecipeError('Los datos cambiaron. Actualiza antes de reintentar.',409);
  const batch=action?.type==='publishCatalog';
  if(batch&&!managesRecipeExports(recipeSession(req,access)))throw new RecipeError('Solo Producto puede publicar en lote.',403);
  const next=batch?publishBatch(record.value,action.steps,actor):applyRecipeAction(record.value,action,actor);await cloudCommit('catalog',record.revision,next);return Response.json({state:next,...capabilities,storage:'supabase'},{headers:{'Cache-Control':'no-store'}});}
 db=localRecipeCatalog();return Response.json({state:db.change(action,actor,revision),...capabilities,storage:'local-server'},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return recipeFailure(error,operation);}finally{db?.close();}
}
