// Checks use local sessions. Read-only accounts may not create business records.
import assert from 'node:assert/strict';
import {accessConfig,issueRecipeSession} from '../src/lib/recipe-auth.mjs';
const base=process.argv[2]||'http://127.0.0.1:3000',config=accessConfig();
const url=new URL(base);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname),'Use a local server');
assert.ok(config,'Local access must be configured');
const request=(path,options)=>fetch(new URL(path,url),{signal:AbortSignal.timeout(15000),...options});
const get=headers=>request('/api/recipes',{headers});
assert.equal((await get({})).status,401,'Producto requires a session');
assert.equal((await request('/api/recipes/horeca/index.html')).status,401,'Horeca requires a session');
const page=await request('/');
assert.equal(page.status,200);
const pageHtml=await page.text();
assert.match(pageHtml,/<link[^>]+rel="icon"[^>]+href="\/bogati-logo-login\.png"/);
assert.equal((await request('/bogati-logo-login.png')).headers.get('content-type'),'image/png');
for(const role of ['viewer','admin']){
 const headers={Cookie:`recipe_session=${issueRecipeSession({...config,role},'Verificación técnica')}`};
 const response=await get(headers);assert.equal(response.status,200);
 const payload=await response.json();assert.equal(payload.editor,role==='admin');
 if(role==='viewer'){
  assert.deepEqual(payload.state.materials,[]);
  assert.ok(payload.state.recipes.every(recipe=>recipe.workflow.status==='published'));
  assert.equal((await request('/api/recipes',{
   method:'POST',headers:{...headers,Origin:url.origin,'Content-Type':'application/json'},
   body:JSON.stringify({action:{type:'invalid-verification-only'},revision:payload.state.revision}),
  })).status,403,'Read-only role cannot modify Producto');
 }else{
  assert.equal(payload.state.hubVersion,1);
  assert.ok(payload.state.materials.length);
 }
 assert.equal((await request('/api/recipes/horeca/index.html',{headers})).status,403,'Product role alone does not grant Horeca');
 console.log(`${role}: lectura correcta; edición ${payload.editor?'autorizada':'bloqueada'}`);
}
const horecaEditor=config.users?.find(user=>user.horeca==='edit');
if(horecaEditor){
 const Cookie=`recipe_session=${issueRecipeSession({...config,role:horecaEditor.role,user:horecaEditor},'Verificación técnica')}`;
 const asset=await request('/api/recipes/horeca/index.html',{headers:{Cookie}});
 assert.equal(asset.status,200,'Horeca serves its UI to authorized accounts');
 const upstream=await request('/api/recipes/horeca/api/state',{headers:{Cookie}});
 assert.equal(upstream.status,200,'Horeca state responds through the authenticated bridge');
 console.log('Horeca: interfaz y conexión con el cotizador correctas.');
}else{
 console.log('Horeca: falta una cuenta local con permiso de edición para verificar la conexión.');
}
console.log('Inicio, favicon y protección sin sesión verificados.');
