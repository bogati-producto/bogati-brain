import {currentAccess} from '../../../../lib/recipe-access-provider.mjs';
import {recipeSession,sameOrigin} from '../../../../lib/recipe-auth.mjs';
import {convenioIdentity,conveniosEnabled,currentPdvDirectory} from '../../../../lib/convenio-directory.mjs';
import {RecipeError,recipeBody,recipeFailure} from '../../../../lib/recipe-errors.mjs';
import {openConvenioStore} from '../../../../lib/convenio-store.mjs';
import {activeStaffOffers,expiredStaffOffers,offerRegister,pdvOffers,staffOffers} from '../../../../lib/convenio-workflow.mjs';
import {PHOTO_MAX_BYTES} from '../../../../lib/recipe-photo.mjs';
import {artworkId,isArtworkId,isInlineArtwork,linkArtwork} from '../../../../lib/convenio-artwork.mjs';
import {convenioProducts} from '../../../../lib/convenio-product-provider.mjs';

export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
const linkOffer=offer=>({...offer,details:linkArtwork(offer.details,offer.id)});
function staffView(records,actor,directory,now){
 return {
  permission:actor.convenios,directory,checkedAt:now.toISOString(),
  records:staffOffers(records,actor).map(offer=>({...offer,current:{...offer.current,details:linkArtwork(offer.current.details,offer.id)}})),
  active:activeStaffOffers(records,directory,now).map(linkOffer),
  expired:expiredStaffOffers(records,directory,now).map(linkOffer),
  register:offerRegister(records),
 };
}

async function artworkResponse(request,query,store,actor,directory,now){
 const key=query.get('artwork');
 const id=query.get('offer');
 const notFound=()=>new RecipeError('No encontramos el arte de este convenio.',404);
 if(!isArtworkId(key))throw notFound();
 const record=await store.readOffer(id);
 if(!record)throw notFound();
 const records=[record];
 const available=actor.storeRole?[...activeStaffOffers(records,directory,now),...expiredStaffOffers(records,directory,now,new Set(directory.map(p=>p.id)))]:actor.convenios==='pdv'?[
  ...pdvOffers(records,actor.pdvId,now),...expiredStaffOffers(records,directory,now,actor.pdvId),
 ]:[
  ...staffOffers(records,actor).map(offer=>offer.current),
  ...activeStaffOffers(records,directory,now),
  ...expiredStaffOffers(records,directory,now),
 ];
 const image=available.map(offer=>offer.details.artwork).find(value=>value&&artworkId(value)===key);
 if(!image)throw notFound();
 const etag='"'+key+'"';
 const photoHeaders={'Cache-Control':'private, no-cache',Vary:'Cookie',ETag:etag,'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff'};
 if(request.headers.get('if-none-match')?.split(',').some(tag=>tag.trim()===etag)){
  return new Response(null,{status:304,headers:photoHeaders});
 }
 const jpeg=isInlineArtwork(image)?image:await store.readArtwork(key);
 if(!jpeg)throw new RecipeError('No se pudo cargar el arte del convenio.',503,'convenios_artwork_missing');
 return new Response(Buffer.from(jpeg.slice(jpeg.indexOf(',')+1),'base64'),{headers:photoHeaders});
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
  const query=new URL(request.url).searchParams;
  if(request.method==='GET'&&query.has('costing')){
   if(actor.convenios==='pdv')throw new RecipeError('Tu cuenta solo puede consultar los beneficios de su PDV.',403);
   operation='convenios-costing';
   return Response.json({products:await convenioProducts()},{headers});
  }
  const directory=(await currentPdvDirectory()).filter(p=>!actor.storeRole||actor.storeIds.includes(p.id));
  const pdv=actor.convenios==='pdv'?directory.find(place=>place.id===actor.pdvId):null;
  if(actor.convenios==='pdv'&&!pdv)throw new RecipeError('Tu cuenta requiere un PDV válido.',403);
  if(request.method==='POST'){
   if(actor.storeRole||actor.convenios==='pdv'||!sameOrigin(request))throw new RecipeError('Tu cuenta solo puede consultar Convenios.',403);
   operation='convenios-save';
   const body=await recipeBody(request,600000+4*Math.ceil(PHOTO_MAX_BYTES/3)+128);
   delete body.serverPricing;
   const submitting=body.action==='submit'||body.action==='create'&&body.submitNow===true;
   if(submitting&&Array.isArray(body.details?.benefits)&&body.details.benefits.some(benefit=>benefit?.scenario?.items?.length)){
    body.serverPricing=await convenioProducts();
   }
   store=openConvenioStore();
   const id=await store.change(body,actor,directory);
   return Response.json({id,...staffView(await store.read(),actor,directory,new Date())},{headers});
  }
  store=openConvenioStore();
  if(query.has('artwork')){
   operation='convenios-artwork';
   return await artworkResponse(request,query,store,actor,directory,new Date());
  }
  const records=await store.read();
  const now=new Date();
  if(query.has('announcementDestination')){
   const offers=pdv?pdvOffers(records,pdv.id,now):activeStaffOffers(records,directory,now);
   return Response.json({options:[...new Map(offers.map(row=>[row.id,{id:row.id,name:row.details.title,detail:row.details.partner}])).values()]},{headers});
  }
  if(actor.storeRole)return Response.json({permission:'operations',directory,checkedAt:now.toISOString(),
   records:activeStaffOffers(records,directory,now).map(linkOffer),
   expired:expiredStaffOffers(records,directory,now,new Set(directory.map(p=>p.id))).map(linkOffer)
  },{headers});
  if(pdv){
   return Response.json({permission:'pdv',pdv,checkedAt:now.toISOString(),
    records:pdvOffers(records,pdv.id,now).map(linkOffer),
    expired:expiredStaffOffers(records,directory,now,pdv.id).map(linkOffer),
   },{headers});
  }
  return Response.json(staffView(records,actor,directory,now),{headers});
 }catch(error){return recipeFailure(error,operation);}
 finally{store?.close?.();}
}
export const GET=handle;
export const POST=handle;
