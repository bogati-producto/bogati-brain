import {changeAccessRecord,currentAccess} from '../../../../lib/recipe-access-provider.mjs';
import {changedAccess,loginAllowed,recipeSession,sameOrigin} from '../../../../lib/recipe-auth.mjs';
import {changeRecipeUsers,publicUsers} from '../../../../lib/recipe-users.mjs';
import {recipeBody,recipeFailure,RecipeError} from '../../../../lib/recipe-errors.mjs';
import {conveniosEnabled,currentPdvDirectory} from '../../../../lib/convenio-directory.mjs';
import {cloudEnabled} from '../../../../lib/recipe-cloud.mjs';
import {managesRecipeExports} from '../../../../lib/recipe-export-access.mjs';

export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};

export async function GET(req){
 try{
  const access=await currentAccess();
  const session=recipeSession(req,access);
  if(session?.role!=='admin')throw new RecipeError('Solo Edición puede administrar usuarios.',403);
  return Response.json({users:publicUsers(access),managesRecipeExports:managesRecipeExports(session),...(conveniosEnabled()?{pdvs:await currentPdvDirectory()}:{})},{headers});
 }catch(error){return recipeFailure(error,'access-list');}
}

export async function POST(req){
 try{
  if(!sameOrigin(req))throw new RecipeError('Origen no autorizado.',403);
  const body=await recipeBody(req,3500);
  const next=await changeAccessRecord(access=>{
   const session=recipeSession(req,access);
   if(!session)throw new RecipeError('Ingresa nuevamente para continuar.',401);
   if(body.action==='changeOwnPassword'&&!loginAllowed('password:'+session.userId))throw new RecipeError('Espera un minuto antes de reintentar.',429);
   if(!body.action||body.action==='changeSharedPassword'){
    if(session.role!=='admin')throw new RecipeError('Solo Edición puede cambiar las claves compartidas.',403);
    if(!loginAllowed('shared-password:'+session.actor))throw new RecipeError('Espera un minuto antes de reintentar.',429);
    return changedAccess(body,access);
   }
   if(cloudEnabled()&&conveniosEnabled()&&session.role==='admin'&&body.convenios==='pdv'&&['createUser','updateUser'].includes(body.action)){
    return currentPdvDirectory().then(directory=>changeRecipeUsers(access,body,req,directory));
   }
   return changeRecipeUsers(access,body,req);
  });
  const session=recipeSession(req,next);
  return Response.json({ok:true,reauthenticate:!session,...(session?.role==='admin'?{users:publicUsers(next)}:{})},{headers});
 }catch(error){return recipeFailure(error,'access-save');}
}
