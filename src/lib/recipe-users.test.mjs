import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {GET as listUsers,POST as saveAccess} from '../app/api/recipes/access/route.js';
import {GET as readSession,POST as signIn} from '../app/api/recipes/session/route.js';
import {passwordRecord} from './recipe-auth.mjs';
import {viewerCatalog} from './recipe-workflow.mjs';

const origin='http://localhost:3000';
const request=(route,{body,cookie}={})=>new Request(origin+route,{
 method:body?'POST':'GET',
 headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},
 body:body?JSON.stringify(body):undefined,
});
const login=body=>signIn(request('/api/recipes/session',{body}));
const session=cookie=>readSession(request('/api/recipes/session',{cookie}));
const access=(cookie,body)=>saveAccess(request('/api/recipes/access',{cookie,body}));
const cookieFrom=response=>response.headers.get('set-cookie')?.split(';')[0];

test('individual accounts enforce roles, password permissions and independent session revocation',async()=>{
 const folder=mkdtempSync(path.join(tmpdir(),'bogati-users-'));
 const previous=process.env.RECIPE_ACCESS_FILE;
 process.env.RECIPE_ACCESS_FILE=path.join(folder,'access.json');
 try{
  writeFileSync(process.env.RECIPE_ACCESS_FILE,JSON.stringify({secret:'test-key',admin:passwordRecord('editor-compartido'),viewer:passwordRecord('consulta-compartida')}));
  const admin=cookieFrom(await login({password:'editor-compartido',actor:'Editor de prueba'}));
  assert.ok(admin);
  const create=await access(admin,{action:'createUser',email:' PDV@EXAMPLE.INVALID ',phone:'+593 99 123 4567',role:'viewer',password:'inicial-123',canChangePassword:false});
  assert.equal(create.status,200);
  const [user]=(await create.json()).users;
  assert.deepEqual(Object.keys(user).sort(),['canChangePassword','email','horeca','id','phone','role']);
  assert.equal(user.horeca,'none');
  assert.equal(user.email,'pdv@example.invalid');
  const duplicate=await access(admin,{action:'createUser',email:'pdv@example.invalid',phone:'0991234567',role:'viewer',password:'inicial-123',canChangePassword:false});
  assert.equal(duplicate.status,409);
  const loginViewer=await login({email:user.email,password:'inicial-123'});
  const viewer=cookieFrom(loginViewer);
  assert.equal((await loginViewer.json()).role,'viewer');
  assert.equal((await listUsers(request('/api/recipes/access',{cookie:viewer}))).status,403);
  assert.equal((await access(viewer,{action:'updateUser',id:user.id,role:'admin'})).status,403);
  assert.equal((await access(viewer,{action:'changeOwnPassword',currentPassword:'inicial-123',password:'otra-clave-1'})).status,403);
  assert.equal((await signIn(request('/api/recipes/session',{cookie:viewer,body:{requireEditor:true,password:'editor-compartido'}}))).status,403);

  const permission=await access(admin,{action:'updateUser',id:user.id,phone:user.phone,role:'viewer',canChangePassword:true,horeca:'edit'});
  assert.equal(permission.status,200);
  assert.equal((await (await session(viewer)).json()).canChangePassword,true);
  assert.equal((await (await session(viewer)).json()).horeca,'edit');
  const selfChange=await access(viewer,{action:'changeOwnPassword',currentPassword:'inicial-123',password:'nueva-clave-1'});
  assert.equal(selfChange.status,200);
  assert.equal((await selfChange.json()).reauthenticate,true);
  assert.equal((await (await session(viewer)).json()).role,null);
  assert.equal((await login({email:user.email,password:'inicial-123'})).status,401);
  const newViewer=cookieFrom(await login({email:user.email,password:'nueva-clave-1'}));
  assert.ok(newViewer);
  assert.equal((await access(admin,{action:'resetUserPassword',id:user.id,password:'reinicio-123'})).status,200);
  assert.equal((await (await session(newViewer)).json()).role,null);
  assert.equal((await (await session(admin)).json()).role,'admin');
  assert.ok(cookieFrom(await login({email:user.email,password:'reinicio-123'})));

  const newEditor=await access(admin,{action:'createUser',email:'edicion@example.invalid',phone:'0991234567',role:'admin',password:'edicion-123',canChangePassword:true});
  assert.equal(newEditor.status,200);
  const editor=cookieFrom(await login({email:'edicion@example.invalid',password:'edicion-123'}));
  const unlock=await signIn(request('/api/recipes/session',{cookie:editor,body:{password:'edicion-123',requireEditor:true}}));
  assert.equal(unlock.status,200);
  assert.equal((await unlock.json()).actor,'edicion@example.invalid');
 }finally{
  if(previous===undefined)delete process.env.RECIPE_ACCESS_FILE;
  else process.env.RECIPE_ACCESS_FILE=previous;
  rmSync(folder,{recursive:true,force:true});
 }
});

test('viewer receives published operational data and retail prices without internal costs',()=>{
 const recipe={id:'copa',name:'Copa',active:true,categoryId:'copas',type:'venta',preparation:'Servir',ingredients:[{id:'line',name:'Helado',quantity:30,unit:'g',materialId:'helado',approvedPrice:.04}],packIds:{delivery:'pack'},market:{country:'EC'},marketPrices:{'EC::':{country:'EC',modes:{delivery:{pvp:3.50,packPricing:{cost:.5}}}}},official:{total:1,margin:55},costReferenceNote:'Interno'};
 const pack={id:'pack',name:'Pack',items:[{name:'Tapa',quantity:1,unit:'unidad',cost:.2}]};
 const result=viewerCatalog({
  revision:4,recipes:[{...recipe,preparation:'Borrador-privado',published:{recipe,packs:[pack],at:'2026-11-27'}},{id:'draft',name:'En desarrollo',active:true}],
  categories:[{id:'copas',name:'Copas'}],materials:[{id:'helado',price:.04}],suppliers:[{id:'proveedor'}],history:[{reason:'interno'}],
 });
 assert.equal(result.recipes.length,1);
 assert.equal(result.recipes[0].preparation,'Servir');
 assert.equal(result.recipes[0].marketPrices['EC::'].modes.delivery.pvp,3.50);
 assert.equal(result.packs[0].items[0].quantity,1);
 assert.equal(result.materials.length,0);
 assert.doesNotMatch(JSON.stringify(result),/Borrador-privado|approvedPrice|packPricing|margin|Interno|suppliers|proveedor/);
});
