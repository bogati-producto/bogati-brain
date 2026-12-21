import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {bridgeSecret,createBridgeHeader} from '../../../../../../apps/cotizador-horeca/lib/bridge.mjs';
import {quoteOperations} from '../../../../../../apps/cotizador-horeca/lib/operations.mjs';
import {supabaseTransaction} from '../../../../../../apps/cotizador-horeca/lib/supabase-store.mjs';
import {seed} from '../../../../../../apps/cotizador-horeca/public/engine.mjs';
import {currentAccess} from '../../../../../lib/recipe-access-provider.mjs';
import {cloudCredentials,cloudEnabled} from '../../../../../lib/recipe-cloud.mjs';
import {horecaPermission,recipeSession,sameOrigin} from '../../../../../lib/recipe-auth.mjs';
import {RecipeError,recipeBody,recipeFailure} from '../../../../../lib/recipe-errors.mjs';

export const runtime='nodejs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const assetTypes=new Map([
 ['index.html','text/html; charset=utf-8'],['bogati-logo.png','image/png'],
 ...['pdf.mjs','pdf-lib.mjs','app.mjs','catalog.mjs','engine.mjs'].map(name=>[name,'text/javascript; charset=utf-8']),
 ...['style.css','brain.css','catalog.css'].map(name=>[name,'text/css; charset=utf-8']),
]);
const apiMethods=new Map([['api/state','GET'],['api/config','PUT'],['api/quotes','POST']]);

async function handle(request,{params}){
 try{
  const access=await currentAccess();
  const session=recipeSession(request,access);
  if(!session)throw new RecipeError('Ingresa a Bogati Brain para continuar.',401);
  const mode=horecaPermission(session.horeca);
  if(mode==='none')throw new RecipeError('Tu cuenta no tiene acceso a Horeca.',403);
  const resource=(await params).path.join('/');
  const method=request.method;
  if(method==='GET'&&assetTypes.has(resource)){
   const file=await readFile(resource==='pdf-lib.mjs'?path.join(process.cwd(),'node_modules/pdf-lib/dist/pdf-lib.esm.min.js'):path.join(process.cwd(),'apps','cotizador-horeca','public',resource));
   return new Response(file,{headers:{...headers,'Content-Type':assetTypes.get(resource)}});
  }
  if(apiMethods.get(resource)!==method)throw new RecipeError('Ruta de Horeca no encontrada.',404);
  if(method!=='GET'&&!sameOrigin(request))throw new RecipeError('Origen no autorizado.',403);
  if(resource==='api/config'&&mode!=='edit')throw new RecipeError('Tu cuenta no puede editar el cotizador.',403);
  const responsible=session.name||session.email;
  if(cloudEnabled()){
   const credentials=cloudCredentials();
   if(!credentials.url||!credentials.key)throw new RecipeError('Falta configurar el almacenamiento de Horeca.',503,'horeca_storage_missing');
   const transact=operation=>supabaseTransaction(operation,seed(),credentials);
   const body=method==='GET'?undefined:await recipeBody(request,1_000_000);
   try{
    const data=method==='GET'
     ?await quoteOperations.state(transact,mode,'shared')
     :await quoteOperations[resource.slice(4)](transact,body,responsible);
    return Response.json(data,{status:method==='POST'?201:200,headers});
   }catch(error){
    throw new RecipeError(error.message,error.status||400,error.diagnosticCode);
   }
  }
  const key=bridgeSecret(access.secret);
  const configured=process.env.BOGATI_PREVIEW_HORECA_URL;
  const local=process.env.VERCEL||process.env.NODE_ENV==='production'?'':'http://127.0.0.1:4173/';
  if(!key||!(configured||local))throw new RecipeError('Falta configurar la conexión de Horeca.',503,'horeca_config_missing');
  const upstream=new URL('/'+resource,configured||local);
  const body=method==='GET'?undefined:JSON.stringify(await recipeBody(request,1_000_000));
  let result;
  try{
   result=await fetch(upstream,{method,body,headers:{
    'Content-Type':'application/json','x-horeca-owner':encodeURIComponent(responsible),'x-horeca-bridge':createBridgeHeader(key,method,upstream.pathname,mode),
   },cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  }catch{throw new RecipeError('No se pudo conectar con el cotizador.',503,'horeca_unreachable');}
  if(result.status>=500)return recipeFailure(new RecipeError('El cotizador no pudo completar la operación.',result.status,'horeca_upstream_error'),'horeca',result.headers.get('x-request-id'));
  return new Response(result.body,{status:result.status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
 }catch(error){return recipeFailure(error,'horeca');}
}

export const GET=handle;
export const PUT=handle;
export const POST=handle;
