function standaloneCredentials(){
 if(process.env.VERCEL_ENV==='production')return {
  url:process.env.SUPABASE_URL,
  key:process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,
 };
 return {
  url:process.env.BOGATI_PREVIEW_HORECA_SUPABASE_URL,
  key:process.env.BOGATI_PREVIEW_HORECA_SUPABASE_SECRET_KEY||process.env.BOGATI_PREVIEW_HORECA_SUPABASE_SERVICE_ROLE_KEY,
 };
}
export function supabaseConfigured(){const {url,key}=standaloneCredentials();return Boolean(url&&key);}
async function rpc(name,payload,credentials){
 const {url,key}=credentials||standaloneCredentials();
 if(!url||!key)throw Object.assign(Error('Falta configurar el almacenamiento de Horeca.'),{status:503,diagnosticCode:'horeca_storage_missing'});
 const headers={'Content-Type':'application/json',apikey:key};
 // Legacy service-role JWTs use Authorization. New secret keys use apikey only.
 if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;
 let response;
 try{response=await fetch(url.replace(/\/$/,'')+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});}
 catch{throw Object.assign(Error('No se pudo conectar con el almacenamiento del cotizador.'),{status:503,diagnosticCode:'supabase_unreachable'});}
 if(!response.ok){
  const code=response.status;
  const denied=code===401||code===403;
  throw Object.assign(
   Error(denied?'Revisa la clave privada y los permisos de Supabase en Vercel.':code===404?'Falta ejecutar el script de instalación del cotizador en Supabase.':'No se pudo guardar o leer la información de Supabase. Intenta nuevamente.'),
   {status:503,diagnosticCode:denied?'supabase_permission_denied':code===404?'supabase_schema_missing':'supabase_request_failed'},
  );
 }
 return response.json();
}
export async function supabaseTransaction(fn,initialConfig,credentials){
 const state=await rpc('horeca_read_state',{p_initial_config:initialConfig},credentials);
 if(!state||!state.config||!Array.isArray(state.quotes)||!Number.isInteger(state.revision))throw Error('La respuesta de almacenamiento no es válida.');
 const revision=state.revision,existing=new Set(state.quotes.map(q=>q.id));
 const result=await fn(state);
 if(result.write){const committed=await rpc('horeca_commit_state',{p_expected_revision:revision,p_config:state.config,p_new_quotes:state.quotes.filter(q=>!existing.has(q.id))},credentials);if(committed!==true){const e=Error('Otra persona guardó cambios. Actualiza antes de volver a intentar. Tu edición no se ha perdido.');e.status=409;throw e;}}
 return result.value;
}
