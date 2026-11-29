import {currentAccess} from '../../../../lib/recipe-access-provider.mjs';
import {recipeSession,sameOrigin} from '../../../../lib/recipe-auth.mjs';
import {convenioIdentity,conveniosEnabled,currentPdvDirectory} from '../../../../lib/convenio-directory.mjs';
import {RecipeError,recipeBody,recipeFailure} from '../../../../lib/recipe-errors.mjs';
import {openConvenioStore} from '../../../../lib/convenio-store.mjs';
import {activeStaffOffers,expiredStaffOffers,pdvOffers,staffOffers} from '../../../../lib/convenio-workflow.mjs';
import {PHOTO_MAX_BYTES} from '../../../../lib/recipe-photo.mjs';

export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
function staffView(records,actor,directory){
 const now=new Date();
 return {
  permission:actor.convenios,directory,records:staffOffers(records,actor),active:activeStaffOffers(records,directory,now),
  ...(actor.convenios==='coordinator'?{expired:expiredStaffOffers(records,directory,now)}:{}),
 };
}

async function handle(request){
 let store;
 let operation='convenios-load';
 try{
  if(!conveniosEnabled())throw new RecipeError('Convenios no está habilitado en este entorno.',404);
  const session=recipeSession(request,await currentAccess());
  if(!session)throw new RecipeError('Ingresa para consultar Convenios.',401);
  const actor={...session,...convenioIdentity(session)};
  if(actor.convenios==='none')throw new RecipeError('Tu cuenta no tiene acceso a Convenios.',403);
  const directory=await currentPdvDirectory();
  if(request.method==='POST'){
   if(actor.convenios==='pdv'||!sameOrigin(request))throw new RecipeError('Tu cuenta solo puede consultar Convenios.',403);
   operation='convenios-save';
   const body=await recipeBody(request,600000+4*Math.ceil(PHOTO_MAX_BYTES/3)+128);
   store=openConvenioStore();
   const id=await store.change(body,actor,directory);
   return Response.json({id,...staffView(await store.read(),actor,directory)},{headers});
  }
  store=openConvenioStore();
  const records=await store.read();
  if(actor.convenios==='pdv'){
   const pdv=directory.find(place=>place.id===actor.pdvId);
   if(!pdv)throw new RecipeError('Tu cuenta requiere un PDV válido.',403);
   return Response.json({permission:'pdv',pdv,records:pdvOffers(records,pdv.id)},{headers});
  }
  return Response.json(staffView(records,actor,directory),{headers});
 }catch(error){return recipeFailure(error,operation);}
 finally{store?.close?.();}
}
export const GET=handle;
export const POST=handle;
