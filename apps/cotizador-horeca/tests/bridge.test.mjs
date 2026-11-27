import assert from 'node:assert/strict';
import test from 'node:test';
import {bridgePermission,createBridgeHeader} from '../lib/bridge.mjs';
import handler from '../api/index.mjs';

test('Horeca bridge binds the permission to the request and rejects expired assertions',()=>{
 const now=Date.now(),key='test-bridge-key';
 const basic=createBridgeHeader(key,'POST','/api/quotes','basic',now);
 assert.equal(bridgePermission(key,basic,'POST','/api/quotes',now),'basic');
 assert.equal(bridgePermission(key,basic,'PUT','/api/config',now),null);
 assert.equal(bridgePermission(key,basic.replace('basic','edit'),'POST','/api/quotes',now),null);
 assert.equal(bridgePermission(key,basic,'POST','/api/quotes',now+31_000),null);
});

test('Horeca rejects direct access and prevents Básico from updating the configuration',async()=>{
 const previousKey=process.env.BOGATI_PREVIEW_HORECA_BRIDGE_SECRET;
 process.env.BOGATI_PREVIEW_HORECA_BRIDGE_SECRET='test-bridge-key';
 const request=async (method,url,headers={})=>{
  const response={setHeader(){},end(){}};
  await handler({method,url,headers},response);
  return response.statusCode;
 };
 try{
  assert.equal(await request('GET','/api/state'),401);
  const token=createBridgeHeader(process.env.BOGATI_PREVIEW_HORECA_BRIDGE_SECRET,'PUT','/api/config','basic');
  assert.equal(await request('PUT','/api/config',{'x-horeca-bridge':token}),403);
 }finally{
  if(previousKey===undefined)delete process.env.BOGATI_PREVIEW_HORECA_BRIDGE_SECRET;
  else process.env.BOGATI_PREVIEW_HORECA_BRIDGE_SECRET=previousKey;
 }
});

test('Horeca returns a traceable 503 when storage is unreachable',async(t)=>{
 const env={BOGATI_PREVIEW_HORECA_BRIDGE_SECRET:'test-bridge-key',BOGATI_PREVIEW_HORECA_SUPABASE_URL:'https://example.invalid',BOGATI_PREVIEW_HORECA_SUPABASE_SECRET_KEY:'sb_secret_test'};
 const previous=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
 Object.assign(process.env,env);
 const warn=t.mock.method(console,'warn',()=>{});
 t.mock.method(globalThis,'fetch',async()=>{throw Error('Raw supplier error');});
 try{
  const headers=new Map();
  const response={setHeader(name,value){headers.set(name,value);},end(value){this.body=JSON.parse(value);}};
  const method='GET',url='/api/state',token=createBridgeHeader(env.BOGATI_PREVIEW_HORECA_BRIDGE_SECRET,method,url,'basic');
  await handler({method,url,headers:{'x-horeca-bridge':token}},response);
  assert.equal(response.statusCode,503);
  assert.equal(response.body.requestId,headers.get('X-Request-Id'));
  assert.doesNotMatch(response.body.error,/Raw supplier error/);
  assert.deepEqual(JSON.parse(warn.mock.calls[0].arguments[0]),{
   scope:'horeca',requestId:response.body.requestId,status:503,code:'supabase_unreachable',
  });
 }finally{
  for(const [key,value] of Object.entries(previous)){
   if(value===undefined)delete process.env[key];
   else process.env[key]=value;
  }
 }
});
