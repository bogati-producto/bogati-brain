import {RecipeError,convenioCodeConflict} from './recipe-errors.mjs';
export const cloudEnabled=()=>Boolean(process.env.VERCEL||process.env.RECIPE_STORAGE==='supabase');
export function cloudCredentials(){
 if(process.env.VERCEL&&!['preview','production'].includes(process.env.VERCEL_ENV))return {url:undefined,key:undefined};
 const preview=process.env.VERCEL_ENV==='preview'||(!process.env.VERCEL&&Boolean(process.env.BOGATI_PREVIEW_SUPABASE_URL));
 return preview
  ?{url:process.env.BOGATI_PREVIEW_SUPABASE_URL,key:process.env.BOGATI_PREVIEW_SUPABASE_SECRET_KEY}
  :{url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY};
}
export async function supabaseRows(table,query,{method='GET',body,fetcher=fetch,prefer='return=representation'}={}){
 const {url,key}=cloudCredentials();
 const moduleName=table==='survey_campaigns'?'Formularios':table.startsWith('convenios_')?'Convenios':table==='horeca_crm_store'?'CRM de Horeca':table==='announcements_store'?'Anuncios':'Producto';
 if(!url||!key)throw new RecipeError('Falta configurar Supabase para '+moduleName+'.',503,'supabase_config_missing');
 const headers={apikey:key,'Content-Type':'application/json',Prefer:prefer};
 if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;
 let response;try{response=await fetcher(url.replace(/\/$/,'')+'/rest/v1/'+table+'?'+query,{method,headers,body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(15000)});}catch{throw new RecipeError('No se pudo conectar con la base de Bogati. Intenta de nuevo.',503,'supabase_unreachable');}
 if(!response.ok){
  if(table==='convenios_store'&&response.status===409){
   const error=await response.json().catch(()=>null);
   if(error?.code==='PT409'&&error.message==='convenios_code_conflict')throw convenioCodeConflict();
  }
  throw new RecipeError('No se pudo acceder a la base de '+moduleName+'. Revisa su instalación y permisos.',503,'supabase_request_failed');
 }
 return response.json();
}
const call=(query,method,body,fetcher)=>supabaseRows('producto_store',query,{method,body,fetcher});
let catalogCache;
export async function cloudRead(id,fetcher){
 if(id==='catalog'&&!fetcher&&catalogCache){
  const current=catalogCache;
  const [head]=await call('id=eq.catalog&select=revision','GET');
  if(head?.revision===current.revision)return structuredClone(current);
 }
 const rows=await call('id=eq.'+id+'&select=revision,value','GET',undefined,fetcher);if(!rows[0])throw new RecipeError('Falta migrar los datos de Producto a Supabase.',503,'supabase_data_missing');if(id==='catalog'&&!fetcher)catalogCache=structuredClone(rows[0]);return rows[0];}
export async function cloudCommit(id,revision,value,fetcher){const rows=await call('id=eq.'+id+'&revision=eq.'+revision+'&select=id,revision','PATCH',{value,revision:revision+1,updated_at:new Date().toISOString()},fetcher);if(rows.length!==1)throw new RecipeError('Otra persona guardó cambios. Actualiza antes de volver a intentar.',409);return rows[0];}
export async function cloudInitialize(catalog,access){return call('','POST',[{id:'catalog',revision:0,value:catalog},{id:'access',revision:0,value:access}]);}
