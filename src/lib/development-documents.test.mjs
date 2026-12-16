import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {GET,POST,PUT} from '../app/api/recipes/development/route.js';
import {issueRecipeSession} from './recipe-auth.mjs';
import {canvasTextRuns,editCanvasText,validateCanvas} from './development-canvas.mjs';

test('document ownership, folders, sharing and deletion are enforced on the server', async () => {
  const original=process.cwd();
  const mode=process.env.NODE_ENV;
  const root=mkdtempSync(path.join(tmpdir(),'bogati-documents-'));
  try {
    process.chdir(root);
    process.env.NODE_ENV='development';
    mkdirSync('.local-data');
    const makeUser=(email, role, flags={})=>({id:crypto.randomUUID(),credentialVersion:crypto.randomUUID(),email,role,...flags});
    const owner=makeUser('producto@bogati.ec','admin');
    const editor=makeUser('equipo@bogati.test','viewer',{development:true});
    const reader=makeUser('reader@bogati.test','viewer',{development:true,developmentReadOnly:true});
    const pdv=makeUser('pdv@bogati.test','viewer',{development:true,convenios:'pdv'});
    const access={secret:crypto.randomUUID(),users:[owner,editor,pdv,reader]};
    writeFileSync('.local-data/recipe-access.json',JSON.stringify(access));
    const origin='http://localhost:3000';
    const call=(handler,user,body,id)=>handler(new Request(`${origin}/api/recipes/development${id?'?id='+id:''}`,{
      method:handler===GET?'GET':handler===POST?'POST':'PUT',headers:{origin,cookie:`recipe_session=${issueRecipeSession({secret:access.secret,user,role:user.role},user.email)}`},
      ...(body?{body:JSON.stringify(body)}:{}),
    }));
    const canvas={id:crypto.randomUUID(),title:'Prueba privada',blocks:[{id:crypto.randomUUID(),type:'text',text:'Bogati'}]};
    const folderResponse=await call(POST,owner,{action:'folder',name:'Pruebas de producto'});
    assert.equal(folderResponse.status,200);
    const {folder}=await folderResponse.json();
    assert.equal((await call(PUT,editor,{canvas,revision:0,folder:folder.id})).status,404);
    assert.equal((await call(PUT,owner,{canvas,revision:0,folder:folder.id})).status,200);
    assert.equal((await call(GET,editor,null,canvas.id)).status,404);
    assert.equal((await call(GET,pdv,null,canvas.id)).status,403);
    assert.equal((await call(POST,owner,{action:'share',id:canvas.id,recipients:[pdv.id]})).status,400);
    assert.equal((await call(POST,owner,{action:'share',id:canvas.id,recipients:[editor.id]})).status,200);
    assert.equal((await call(POST,owner,{action:'share',id:canvas.id,recipients:[editor.id,reader.id]})).status,200);
    assert.equal((await call(GET,reader,null,canvas.id)).status,200);
    assert.equal((await call(PUT,reader,{canvas:{...canvas,id:crypto.randomUUID()},revision:0})).status,403);
    assert.equal((await call(POST,reader,{action:'folder',name:'Nueva'})).status,403);
    const shared=await (await call(GET,editor,null,canvas.id)).json();
    assert.equal(shared.owned,false);
    assert.equal(shared.folder,null);
    assert.equal((await call(PUT,editor,{canvas,revision:1})).status,403);
    assert.equal((await call(POST,editor,{action:'delete',id:canvas.id,revision:1})).status,403);
    assert.equal((await call(POST,owner,{action:'delete',id:canvas.id,revision:0})).status,409);
    assert.equal((await call(POST,owner,{action:'share',id:canvas.id,recipients:[]})).status,200);
    assert.equal((await call(GET,editor,null,canvas.id)).status,404);
    assert.equal((await call(POST,owner,{action:'delete',id:canvas.id,revision:1})).status,200);
    assert.equal((await call(GET,owner,null,canvas.id)).status,404);
  } finally {
    process.chdir(original);
    if (mode===undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV=mode;
    rmSync(root,{recursive:true,force:true});
  }
});

test('text formatting follows edits and image limits apply to saved documents',()=>{
  const block={id:crypto.randomUUID(),type:'text',text:'A B',marks:[{style:'bold',start:2,end:3}]};
  const edited={...block,...editCanvasText(block,'Hola B')};
  assert.deepEqual(canvasTextRuns(edited),[{text:'Hola ',styles:[]},{text:'B',styles:['bold']}]);
  const canvas={id:crypto.randomUUID(),title:'Prueba',blocks:[edited]};
  assert.doesNotThrow(()=>validateCanvas(canvas));
  assert.throws(()=>validateCanvas({...canvas,blocks:Array.from({length:9},()=>({id:crypto.randomUUID(),type:'image',photo:null}))}),/Máximo 8/);
});
