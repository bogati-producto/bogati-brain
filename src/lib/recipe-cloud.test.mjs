import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudRead,cloudCommit,cloudCredentials} from './recipe-cloud.mjs';
import {passwordRecord,checkRecipePassword,issueRecipeSession,recipeSession,changedAccess} from './recipe-auth.mjs';
process.env.BOGATI_PREVIEW_SUPABASE_URL='https://example.invalid';process.env.BOGATI_PREVIEW_SUPABASE_SECRET_KEY='sb_secret_test';
test('cloud storage uses private headers and revision compare-and-swap',async()=>{let seen;const fetcher=async(url,options)=>{seen={url,options};return {ok:true,json:async()=>[{revision:4,value:{revision:8}}]};};await cloudCommit('catalog',3,{revision:8},fetcher);assert.match(seen.url,/revision=eq.3/);assert.equal(seen.options.method,'PATCH');assert.equal(seen.options.headers.apikey,'sb_secret_test');assert.equal(JSON.parse(seen.options.body).revision,4);});
test('conflicts and missing seed never overwrite or silently initialize',async()=>{const empty=async()=>({ok:true,json:async()=>[]});await assert.rejects(cloudCommit('catalog',3,{},empty),e=>e.status===409);await assert.rejects(cloudRead('catalog',empty),e=>e.status===503);});
test('database failures do not expose service credentials',async()=>{await assert.rejects(cloudRead('catalog',async()=>({ok:false,status:403})),e=>e.status===503&&!e.message.includes('sb_secret'));});
test('supplied cloud access validates roles and revokes old sessions on rotation',()=>{const c={admin:passwordRecord('admin-test'),viewer:passwordRecord('viewer-test'),secret:'test-session-secret'};const login=checkRecipePassword('viewer-test',c);assert.equal(login.role,'viewer');const req=new Request('https://example.invalid',{headers:{cookie:'recipe_session='+issueRecipeSession(login)}});assert.equal(recipeSession(req,c).role,'viewer');const next=changedAccess({currentPassword:'admin-test',role:'viewer',password:'new-viewer-test'},c);assert.equal(recipeSession(req,next),null);assert.equal(checkRecipePassword('viewer-test',next),null);});
test('a Preview deployment cannot fall back to production Supabase credentials',()=>{
 const keys=['VERCEL','VERCEL_ENV','SUPABASE_URL','SUPABASE_SECRET_KEY','BOGATI_PREVIEW_SUPABASE_URL','BOGATI_PREVIEW_SUPABASE_SECRET_KEY'];
 const original=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 try{
  Object.assign(process.env,{VERCEL:'1',VERCEL_ENV:'preview',SUPABASE_URL:'https://prod.example.invalid',SUPABASE_SECRET_KEY:'sb_secret_prod'});
  delete process.env.BOGATI_PREVIEW_SUPABASE_URL;
  delete process.env.BOGATI_PREVIEW_SUPABASE_SECRET_KEY;
  assert.deepEqual(cloudCredentials(),{url:undefined,key:undefined});
  delete process.env.VERCEL_ENV;
  assert.deepEqual(cloudCredentials(),{url:undefined,key:undefined});
  process.env.VERCEL_ENV='production';
  assert.deepEqual(cloudCredentials(),{url:'https://prod.example.invalid',key:'sb_secret_prod'});
 }finally{
  for(const key of keys)if(original[key]===undefined)delete process.env[key];else process.env[key]=original[key];
 }
});
