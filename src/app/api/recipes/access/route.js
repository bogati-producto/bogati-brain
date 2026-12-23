import {changeAccessRecord,currentAccess} from '../../../../lib/recipe-access-provider.mjs';
import {loginAllowed,recipeSession,sameOrigin} from '../../../../lib/recipe-auth.mjs';
import {changeRecipeUsers,publicUsers} from '../../../../lib/recipe-users.mjs';
import {recipeBody,recipeFailure,RecipeError} from '../../../../lib/recipe-errors.mjs';
import {savePlace,conveniosEnabled,currentPdvDirectory,pdvDirectory} from '../../../../lib/convenio-directory.mjs';
import {cloudEnabled} from '../../../../lib/recipe-cloud.mjs';
import {managesRecipeExports} from '../../../../lib/recipe-export-access.mjs';

export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};

const zonesFor=(access,pdvs)=>Object.fromEntries(pdvs.map(p=>[p.id,access.zones?.[p.id]||'']));
function setZones(access,body,session,directory){
 if(!managesRecipeExports(session))throw new RecipeError('Solo Producto asigna zonas.',403);
 const zones={...access.zones};
 for(const [id,zone] of Object.entries(body.zones||{})){
  if(!directory.some(p=>p.id===id)||typeof zone!=='string'||!/^([1-9]|)$/.test(zone))throw new RecipeError('Zona o PDV inválido.');
  zones[id]=zone;
 }
 return {...access,zones};
}
export async function GET(req){
 try{
  const access=await currentAccess();
  const session=recipeSession(req,access);
  if(session?.storeRole){
   const pdvs=(await currentPdvDirectory()).filter(p=>session.storeIds.includes(p.id));
   const users=publicUsers(access).filter(u=>u.convenios==='pdv'&&pdvs.some(p=>p.id===u.pdvId))
    .map(({id,email,phone,pdvId,lastLoginAt,createdAt,name,convenios})=>({id,email,phone,pdvId,lastLoginAt,createdAt,name,convenios}));
   return Response.json({users,pdvs,readOnly:true,zones:zonesFor(access,pdvs)},{headers});
  }
  if(session?.role!=='admin')throw new RecipeError('Solo Edición puede administrar usuarios.',403);
  return Response.json({users:publicUsers(access),zones:access.zones||{},managesRecipeExports:managesRecipeExports(session),...(conveniosEnabled()?{pdvs:await currentPdvDirectory(managesRecipeExports(session))}:{})},{headers});
 }catch(error){return recipeFailure(error,'access-list');}
}

export async function POST(req){
 try{
  if(!sameOrigin(req))throw new RecipeError('Origen no autorizado.',403);
  const body=await recipeBody(req,32000);
  if(body.action==='savePlace')return Response.json({pdvs:await savePlace(recipeSession(req,await currentAccess()),body)},{headers});
  const next=await changeAccessRecord(access=>{
   const session=recipeSession(req,access);
   if(!session)throw new RecipeError('Ingresa nuevamente para continuar.',401);
   if(body.action==='changeOwnPassword'&&!loginAllowed('password:'+session.userId))throw new RecipeError('Espera un minuto antes de reintentar.',429);
   if(body.action==='setZones')return cloudEnabled()?currentPdvDirectory().then(d=>setZones(access,body,session,d)):setZones(access,body,session,pdvDirectory());
   if(cloudEnabled()&&conveniosEnabled()&&session.role==='admin'&&(body.convenios==='pdv'||body.storeRole)&&['createUser','updateUser'].includes(body.action)){
    return currentPdvDirectory().then(directory=>changeRecipeUsers(access,body,req,directory));
   }
   return changeRecipeUsers(access,body,req);
  });
  const session=recipeSession(req,next);
  return Response.json({ok:true,reauthenticate:!session,...(session?.role==='admin'?{users:publicUsers(next),zones:next.zones||{}}:{})},{headers});
 }catch(error){return recipeFailure(error,'access-save');}
}
