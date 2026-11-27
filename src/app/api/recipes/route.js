import {migrateCategories} from '../../../lib/recipe-categories.mjs';
import {viewerCatalog} from '../../../lib/recipe-workflow.mjs';
import {cloudEnabled,cloudRead,cloudCommit} from '../../../lib/recipe-cloud.mjs';
import {currentAccess} from '../../../lib/recipe-access-provider.mjs';
import {applyRecipeAction} from '../../../lib/recipe-actions.mjs';
import brainData from '../../../data/brain-data.json';
import {buildRecipeCatalog} from '../../../lib/recipe-catalog.mjs';
import {openRecipeStore} from '../../../lib/recipe-store.mjs';
import {recipeEditor,recipeSession,sameOrigin} from '../../../lib/recipe-auth.mjs';
import {migrateHub} from '../../../lib/material-hub.mjs';
import path from 'node:path';
import {RecipeError,recipeBody,recipeFailure} from '../../../lib/recipe-errors.mjs';
import {importMaterialList} from '../../../lib/material-import.mjs';
import {importEcuadorRecipeCosts} from '../../../lib/recipe-cost-import.mjs';
import {importProductRecipeSheets} from '../../../lib/recipe-product-sheets.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
function store(){
 const source=buildRecipeCatalog(brainData.nodes);
 const migrate=s=>importProductRecipeSheets(importEcuadorRecipeCosts(migrateCategories(migrateHub(importMaterialList(s)))),source.recipes);
 return openRecipeStore(path.resolve('.local-data/recipes.sqlite'),migrate(source),migrate);
}
export async function GET(req){
 let db;try{
 const access=await currentAccess();
 if(!recipeSession(req,access))throw new RecipeError('Ingresa para consultar Producto.',401);
 if(cloudEnabled()){const value=migrateCategories((await cloudRead('catalog')).value);return Response.json({state:recipeEditor(req,access)?value:viewerCatalog(value),editor:Boolean(recipeEditor(req,access)),storage:'supabase'},{headers:{'Cache-Control':'no-store'}});}
 db=store();return Response.json({state:recipeEditor(req,access)?db.read():viewerCatalog(db.read()),editor:Boolean(recipeEditor(req,access)),storage:'local-server'},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return recipeFailure(error,'load');}finally{db?.close();}
}
export async function POST(req){
 let db,operation='save';try{
 const actor=recipeEditor(req,await currentAccess());
 if(!sameOrigin(req)||!actor)throw new RecipeError('Autoriza la edición antes de guardar.',403);
 const {action,revision}=await recipeBody(req,800000);
 if(action?.type==='publishRecipe')operation='publish';
 if(action?.type==='submitRecipe')operation='submit-review';
 if(cloudEnabled()){const record=await cloudRead('catalog');if(record.value.revision!==revision)throw new RecipeError('Los datos cambiaron. Actualiza antes de reintentar.',409);const next=applyRecipeAction(record.value,action,actor);await cloudCommit('catalog',record.revision,next);return Response.json({state:next,editor:true,storage:'supabase'},{headers:{'Cache-Control':'no-store'}});}
 db=store();return Response.json({state:db.change(action,actor,revision),editor:true,storage:'local-server'},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return recipeFailure(error,operation);}finally{db?.close();}
}
