import {viewerCatalog} from '../../../lib/recipe-workflow.mjs';
import {cloudEnabled,cloudRead,cloudCommit} from '../../../lib/recipe-cloud.mjs';
import {currentAccess} from '../../../lib/recipe-access-provider.mjs';
import {applyRecipeAction} from '../../../lib/recipe-actions.mjs';
import {localRecipeCatalog,readRecipeCatalog} from '../../../lib/recipe-catalog-provider.mjs';
import {recipeEditor,recipeSession,sameOrigin} from '../../../lib/recipe-auth.mjs';
import {RecipeError,recipeBody,recipeFailure} from '../../../lib/recipe-errors.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req){
 try{
 const access=await currentAccess();
 if(!recipeSession(req,access))throw new RecipeError('Ingresa para consultar Producto.',401);
 const value=await readRecipeCatalog();
 const editor=Boolean(recipeEditor(req,access));
 return Response.json({state:editor?value:viewerCatalog(value),editor,storage:cloudEnabled()?'supabase':'local-server'},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return recipeFailure(error,'load');}
}
export async function POST(req){
 let db,operation='save';try{
 const actor=recipeEditor(req,await currentAccess());
 if(!sameOrigin(req)||!actor)throw new RecipeError('Autoriza la edición antes de guardar.',403);
 const {action,revision}=await recipeBody(req,800000);
 if(action?.type==='publishRecipe')operation='publish';
 if(action?.type==='submitRecipe')operation='submit-review';
 if(cloudEnabled()){const record=await cloudRead('catalog');if(record.value.revision!==revision)throw new RecipeError('Los datos cambiaron. Actualiza antes de reintentar.',409);const next=applyRecipeAction(record.value,action,actor);await cloudCommit('catalog',record.revision,next);return Response.json({state:next,editor:true,storage:'supabase'},{headers:{'Cache-Control':'no-store'}});}
 db=localRecipeCatalog();return Response.json({state:db.change(action,actor,revision),editor:true,storage:'local-server'},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return recipeFailure(error,operation);}finally{db?.close();}
}
