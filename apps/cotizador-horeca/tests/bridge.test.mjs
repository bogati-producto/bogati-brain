import assert from 'node:assert/strict';
import test from 'node:test';
import {bridgePermission,createBridgeHeader} from '../lib/bridge.mjs';
import handler from '../api/index.mjs';
import {seed} from '../public/engine.mjs';
import {issueRecipeSession} from '../../../src/lib/recipe-auth.mjs';
import {GET as integratedGet,PUT as integratedPut} from '../../../src/app/api/recipes/horeca/[...path]/route.js';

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

test('Production Horeca shares the live store and checks the signed account permission',async(t)=>{
 const env={VERCEL:'1',VERCEL_ENV:'production',SUPABASE_URL:'https://production.example.invalid',SUPABASE_SECRET_KEY:'sb_secret_test'};
 const previous=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
 Object.assign(process.env,env);
 const basic={id:'basic',role:'viewer',email:'basic@example.invalid',credentialVersion:'1',horeca:'basic'};
 const editor={id:'editor',role:'admin',email:'editor@example.invalid',credentialVersion:'1',horeca:'edit'};
 const access={secret:'test-session-key',users:[basic,editor]};
 const config=seed();
 const read=Response.json({revision:0,config,quotes:[]});
 const fetchMock=t.mock.method(globalThis,'fetch',async(input,options)=>{
  const url=new URL(input);
  assert.equal(url.origin,env.SUPABASE_URL);
  assert.equal(options.headers.apikey,env.SUPABASE_SECRET_KEY);
  if(url.pathname==='/rest/v1/producto_store')return Response.json([{revision:0,value:access}]);
  if(url.pathname.endsWith('/horeca_read_state'))return read.clone();
  assert.ok(url.pathname.endsWith('/horeca_commit_state'));
  const {p_expected_revision,p_config}=JSON.parse(options.body);
  assert.equal(p_expected_revision,0);
  assert.equal(p_config.revision,config.revision+1);
  return Response.json(true);
 });
 const request=(handle,method,resource,user)=>handle(new Request('https://bogati.example.invalid/api/recipes/horeca/'+resource,{
  method,headers:{origin:'https://bogati.example.invalid',...(user&&{cookie:'recipe_session='+issueRecipeSession({...access,user,role:user.role},user.email)})},
  ...(method==='PUT'&&{body:JSON.stringify(config)}),
 }),{params:Promise.resolve({path:resource.split('/')})});
 try{
  assert.equal((await request(integratedGet,'GET','api/state')).status,401);
  const state=await request(integratedGet,'GET','api/state',basic);
  assert.equal(state.status,200);
  const basicState=await state.json();
  assert.equal(basicState.mode,'basic');
  assert.deepEqual(basicState.config.packagings.map(pack=>pack.price),[1.5,3]);
  assert.ok(basicState.config.packagings.every(pack=>!Object.hasOwn(pack,'cost')));
  const editorState=await (await request(integratedGet,'GET','api/state',editor)).json();
  assert.deepEqual(editorState.config.packagings.map(pack=>pack.cost),[1.01,2.13]);
  assert.equal((await request(integratedPut,'PUT','api/config',basic)).status,403);
  const saved=await request(integratedPut,'PUT','api/config',editor);
  assert.equal(saved.status,200);
  assert.equal((await saved.json()).revision,config.revision+1);
  assert.equal(fetchMock.mock.callCount(),9);
  for(const asset of ['pdf.mjs','pdf-lib.mjs','bogati-logo.png']){
   assert.equal((await request(integratedGet,'GET',asset)).status,401);
   const response=await request(integratedGet,'GET',asset,basic);
   assert.equal(response.status,200);
   assert.ok((await response.arrayBuffer()).byteLength>1000);
  }
  assert.equal(fetchMock.mock.callCount(),15);
 }finally{
  for(const [key,value] of Object.entries(previous)){
   if(value===undefined)delete process.env[key];
   else process.env[key]=value;
  }
 }
});
