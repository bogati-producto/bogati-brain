import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {transact,storageMode} from '../lib/store.mjs';
import {bridgePermission,bridgeSecret} from '../lib/bridge.mjs';
import {quoteOperations} from '../lib/operations.mjs';
const productionPassword=()=>process.env.VERCEL_ENV==='production'?process.env.APP_PASSWORD:null;
const signature=(key,day)=>createHmac('sha256',key).update('bogati:'+day).digest('hex');
function standaloneAuthorized(request,key){
 if(!key)return false;
 const session=request.headers.cookie?.match(/(?:^|;\s*)bogati_session=(\d+)\.([a-f0-9]{64})(?:;|$)/);
 if(!session)return false;
 const day=Number(session[1]);
 return Math.abs(Math.floor(Date.now()/86400000)-day)<=1
  &&timingSafeEqual(Buffer.from(session[2]),Buffer.from(signature(key,day)));
}
async function body(req){if(req.body&&typeof req.body==='object')return req.body;if(typeof req.body==='string'){try{return JSON.parse(req.body);}catch{throw Error('Datos inválidos.');}}let s='';for await(const chunk of req){s+=chunk;if(s.length>1000000){const e=Error('El archivo es demasiado grande.');e.status=413;throw e;}}try{return JSON.parse(s);}catch{throw Error('Datos inválidos.');}}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
 const send=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(data));};
 try{const route=new URL(req.url,'http://localhost').pathname;
 if(req.method!=='GET'&&req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`&&req.headers.origin!==`https://${req.headers.host}`)return send(403,{error:'Origen no permitido.'});
 const key=productionPassword();
 if(route==='/api/login'&&req.method==='POST'&&key){
  const {password}=await body(req);
  const given=Buffer.from(typeof password==='string'?password:'');
  const expected=Buffer.from(key);
  if(given.length!==expected.length||!timingSafeEqual(given,expected)){
   await new Promise(resolve=>setTimeout(resolve,700));
   return send(401,{error:'Clave incorrecta.'});
  }
  const day=Math.floor(Date.now()/86400000);
  res.setHeader('Set-Cookie',`bogati_session=${day}.${signature(key,day)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400; Secure`);
  return send(200,{ok:true});
 }
 const bridgeMode=bridgePermission(bridgeSecret(),req.headers['x-horeca-bridge'],req.method,route)
 const mode=bridgeMode||(standaloneAuthorized(req,key)?'edit':null);
 if(!mode)return send(401,{error:'Ingresa desde Bogati Brain con una cuenta habilitada para Horeca.'});
 if(route==='/api/state'&&req.method==='GET')return send(200,await quoteOperations.state(transact,mode,storageMode()));
 if(route==='/api/config'&&req.method==='PUT'&&mode!=='edit')return send(403,{error:'Tu cuenta no puede editar el cotizador.'});
 if(route==='/api/config'&&req.method==='PUT')return send(200,await quoteOperations.config(transact,await body(req)));
 if(route==='/api/quotes'&&req.method==='POST')return send(201,await quoteOperations.quotes(transact,await body(req),bridgeMode?decodeURIComponent(req.headers['x-horeca-owner']||''):null));
 return send(404,{error:'Ruta no encontrada.'});
 }catch(e){
  const status=e.status||400;
  if(status<500)return send(status,{error:e.message||'No se pudo completar la operación.'});
  const requestId=randomUUID();
  res.setHeader('X-Request-Id',requestId);
  console.warn(JSON.stringify({scope:'horeca',requestId,status,code:e.diagnosticCode||'upstream_error'}));
  return send(status,{error:'El cotizador no pudo completar la operación.',requestId});
 }
}
