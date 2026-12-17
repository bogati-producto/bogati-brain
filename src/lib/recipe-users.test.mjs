import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {GET as listUsers,POST as saveAccess} from '../app/api/recipes/access/route.js';
import {GET as readSession,POST as signIn} from '../app/api/recipes/session/route.js';
import {issueRecipeSession,passwordRecord} from './recipe-auth.mjs';
import {viewerCatalog} from './recipe-workflow.mjs';
import {changeRecipeUsers} from './recipe-users.mjs';
import {GET as listDownloads,POST as downloadRecipes} from '../app/api/recipes/export/route.js';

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

test('Producto puede delegar Anuncios sin dar edición de Producto',()=>{
 const master={id:'master',email:'producto@bogati.ec',role:'admin',credentialVersion:'1'};
 const editor={id:'editor',email:'editor@example.invalid',role:'admin',credentialVersion:'1'};
 const target={id:'marketing',email:'marketing@example.invalid',role:'viewer',credentialVersion:'1'};
 const state={secret:'test-announcement-roles',users:[master,editor,target]};
 const signed=user=>request('/api/recipes/access',{cookie:'recipe_session='+issueRecipeSession({...state,user,role:user.role},user.email)});
 const update={action:'updateUser',id:target.id,phone:'',role:'viewer',canChangePassword:false,announcementRole:'publisher'};
 assert.throws(()=>changeRecipeUsers(state,update,signed(editor)),{status:403});
 const forms={...update,surveyRole:'editor'};
 delete forms.announcementRole;
 assert.throws(()=>changeRecipeUsers(state,forms,signed(editor)),{status:403});
 assert.equal(changeRecipeUsers(state,forms,signed(master)).users[2].surveyRole,'editor');
 assert.throws(()=>changeRecipeUsers(state,{...forms,surveyRole:'invalid'},signed(master)),{status:400});
 const updated=changeRecipeUsers(state,update,signed(master));
 assert.equal(updated.users[2].role,'viewer');
 assert.equal(updated.users[2].announcementRole,'publisher');
 assert.throws(()=>changeRecipeUsers(updated,{...update,convenios:'pdv'},signed(master)),{status:400});
});

test('individual accounts enforce roles, password permissions and independent session revocation',async()=>{
 const folder=mkdtempSync(path.join(tmpdir(),'bogati-users-'));
 const previous=process.env.RECIPE_ACCESS_FILE;
 process.env.RECIPE_ACCESS_FILE=path.join(folder,'access.json');
 try{
  writeFileSync(process.env.RECIPE_ACCESS_FILE,JSON.stringify({secret:'test-key',users:[{id:'admin',role:'admin',email:'admin@example.invalid',credentialVersion:'a',password:passwordRecord('editor-compartido')}],admin:passwordRecord('editor-compartido'),viewer:passwordRecord('consulta-compartida')}));
  const admin=cookieFrom(await login({password:'editor-compartido',email:'admin@example.invalid'}));
  assert.ok(admin);
  assert.equal((await login({password:'editor-compartido',actor:'Test'})).status,401);
  assert.equal((await access(admin,{action:'createUser',email:'unnamed@example.invalid',phone:'0991234567',role:'viewer',password:'inicial-123',canChangePassword:false})).status,400);
  const listed=await (await listUsers(request('/api/recipes/access',{cookie:admin}))).json();
  assert.ok(Date.parse(listed.users[0].lastLoginAt));
  const create=await access(admin,{action:'createUser',name:'Persona de prueba',email:' PDV@EXAMPLE.INVALID ',phone:'+593 99 123 4567',role:'viewer',password:'inicial-123',canChangePassword:false});
  assert.equal(create.status,200);
  const [,user]=(await create.json()).users;
  assert.deepEqual(Object.keys(user).sort(),['announcementRole','canChangePassword','canExportRecipes','createdAt','email','horeca','id','lastLoginAt','name','phone','role']);
  assert.equal(user.name,'Persona de prueba');
  assert.equal(user.lastLoginAt,null);
  assert.equal(user.canExportRecipes,false);
  assert.equal(user.horeca,'none');
  assert.equal(user.email,'pdv@example.invalid');
  const duplicate=await access(admin,{action:'createUser',name:'Persona de prueba',email:'pdv@example.invalid',phone:'0991234567',role:'viewer',password:'inicial-123',canChangePassword:false});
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

  const newEditor=await access(admin,{action:'createUser',name:'Persona de prueba',email:'edicion@example.invalid',phone:'0991234567',role:'admin',password:'edicion-123',canChangePassword:true});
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

test('only Producto grants recipe exports and sees the private download history',async()=>{
 const folder=mkdtempSync(path.join(tmpdir(),'bogati-exports-'));
 const previous=process.env.RECIPE_ACCESS_FILE;
 process.env.RECIPE_ACCESS_FILE=path.join(folder,'access.json');
 const owner={id:'owner',email:'producto@bogati.ec',role:'admin',credentialVersion:'one'};
 const editor={id:'editor',email:'editor@example.invalid',role:'admin',credentialVersion:'two'};
 const viewer={id:'viewer',email:'viewer@example.invalid',role:'viewer',credentialVersion:'three',phone:'0991234567'};
 const secret='export-test-key';
 const cookie=user=>'recipe_session='+issueRecipeSession({secret,user,role:user.role},user.email);
 const endpoint='/api/recipes/export';
 const update={action:'updateUser',id:viewer.id,role:'viewer',phone:viewer.phone,canChangePassword:false,canExportRecipes:true};
 try{
  writeFileSync(process.env.RECIPE_ACCESS_FILE,JSON.stringify({secret,users:[owner,editor,viewer],recipeExports:[{id:'download',scope:'all',count:63}]}));
  assert.equal((await downloadRecipes(request(endpoint,{cookie:cookie(viewer),body:{scope:'all'}}))).status,403);
  assert.equal((await access(cookie(editor),update)).status,403);
  const granted=await access(cookie(owner),update);
  assert.equal(granted.status,200);
  assert.equal((await granted.json()).users.find(user=>user.id===viewer.id).canExportRecipes,true);
  assert.equal((await listDownloads(request(endpoint,{cookie:cookie(viewer)}))).status,403);
  assert.equal((await listDownloads(request(endpoint,{cookie:cookie(editor)}))).status,403);
  const history=await listDownloads(request(endpoint,{cookie:cookie(owner)}));
  assert.equal(history.status,200);
  assert.equal((await history.json()).events[0].count,63);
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
 const draft={...recipe,id:'draft',active:false,preparation:'Preparación por revisar'};
 const state={revision:5,recipes:[draft],packs:[pack],categories:[],materials:[]};
 assert.equal(viewerCatalog(state).recipes.length,0);
 const preview=viewerCatalog(state,draft);
 assert.equal(preview.recipes[0].preparation,'Preparación por revisar');
 assert.equal(preview.packs[0].items[0].name,'Tapa');
 assert.doesNotMatch(JSON.stringify(preview),/approvedPrice|packPricing|margin|Interno/);
});
