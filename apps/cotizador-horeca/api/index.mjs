import {randomUUID} from 'node:crypto';
import {transact,storageMode} from '../lib/store.mjs';
import {bridgePermission,bridgeSecret} from '../lib/bridge.mjs';
import {validateConfig,quoteSnapshot} from '../public/engine.mjs';
async function body(req){if(req.body&&typeof req.body==='object')return req.body;if(typeof req.body==='string'){try{return JSON.parse(req.body);}catch{throw Error('Datos inválidos.');}}let s='';for await(const chunk of req){s+=chunk;if(s.length>1000000){const e=Error('El archivo es demasiado grande.');e.status=413;throw e;}}try{return JSON.parse(s);}catch{throw Error('Datos inválidos.');}}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
 const send=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(data));};
 try{const route=new URL(req.url,'http://localhost').pathname;
 if(req.method!=='GET'&&req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`&&req.headers.origin!==`https://${req.headers.host}`)return send(403,{error:'Origen no permitido.'});
 const mode=bridgePermission(bridgeSecret(),req.headers['x-horeca-bridge'],req.method,route);
 if(!mode)return send(401,{error:'Ingresa desde Bogati Brain con una cuenta habilitada para Horeca.'});
 if(route==='/api/state'&&req.method==='GET')return send(200,await transact(s=>({value:{config:s.config,quotes:s.quotes,storage:storageMode(),mode}})));
 if(route==='/api/config'&&req.method==='PUT'&&mode!=='edit')return send(403,{error:'Tu cuenta no puede editar el cotizador.'});
 if(route==='/api/config'&&req.method==='PUT'){const c=await body(req);validateConfig(c);return send(200,await transact(s=>{if(c.revision!==s.config.revision){const e=Error('La configuración cambió en otro equipo. Recarga antes de guardar.');e.status=409;throw e;}s.config={...c,revision:c.revision+1,discounts:{enabled:false}};return {write:true,value:s.config};}));}
 if(route==='/api/quotes'&&req.method==='POST'){const d=await body(req);return send(201,await transact(s=>{if(d.configRevision!==s.config.revision){const e=Error('Los precios cambiaron. Actualiza antes de emitir.');e.status=409;throw e;}const q={...quoteSnapshot(s.config,d),id:randomUUID(),number:`BGT-${new Date().getUTCFullYear()}-${String(s.quotes.length+1).padStart(5,'0')}`,createdAt:new Date().toISOString()};s.quotes.unshift(q);return {write:true,value:q};}));}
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
