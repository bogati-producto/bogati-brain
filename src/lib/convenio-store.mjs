import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {changeOffer} from './convenio-workflow.mjs';
import {cloudEnabled,supabaseRows} from './recipe-cloud.mjs';
import {RecipeError} from './recipe-errors.mjs';

export function openConvenioStore(){
 if(cloudEnabled())return cloudConvenioStore;
 const file=process.env.BOGATI_CONVENIOS_FILE||'.local-data/convenios.sqlite';
 mkdirSync(path.dirname(file),{recursive:true});
 const db=new DatabaseSync(file);
 try{
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS offers (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, value TEXT NOT NULL)');
 }catch(error){db.close();throw error;}
 return {
  read(){return db.prepare('SELECT value FROM offers ORDER BY updated_at DESC,id').all().map(row=>JSON.parse(row.value));},
  change(body,actor,directory){
   db.exec('BEGIN IMMEDIATE');
   try{
    const row=body.action==='create'?null:db.prepare('SELECT value FROM offers WHERE id=?').get(typeof body.id==='string'?body.id:'');
    const record=changeOffer(row?JSON.parse(row.value):null,body,actor,directory);
    db.prepare('INSERT INTO offers(id,updated_at,value) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET updated_at=excluded.updated_at,value=excluded.value')
     .run(record.id,record.updatedAt,JSON.stringify(record));
    db.exec('COMMIT');
    return record.id;
   }catch(error){db.exec('ROLLBACK');throw error;}
  },
  close(){db.close();},
 };
}

const cloudConvenioStore={
 async read(){
  const records=[];
  const limit=200;
  let after='';
  for(;;){
   const cursor=after?'&id=gt.'+after:'';
   const page=await supabaseRows('convenios_store','select=id,value&order=id.asc&limit='+limit+'&id=neq.directory'+cursor);
   records.push(...page.map(row=>row.value));
   if(page.length<limit)break;
   after=page.at(-1).id;
  }
  return records.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));
 },
 async change(body,actor,directory){
  if(body.action==='create'){
   const record=changeOffer(null,body,actor,directory);
   await supabaseRows('convenios_store','select=id',{method:'POST',body:{id:record.id,revision:record.revision,value:record,updated_at:record.updatedAt}});
   return record.id;
  }
  const id=String(body.id??'');
  if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))throw new RecipeError('No encontramos esa ficha.',404);
  const [row]=await supabaseRows('convenios_store','id=eq.'+id+'&select=revision,value');
  const record=changeOffer(row?.value,body,actor,directory);
  const saved=await supabaseRows('convenios_store','id=eq.'+id+'&revision=eq.'+row.revision+'&select=id',{
   method:'PATCH',body:{revision:record.revision,value:record,updated_at:record.updatedAt},
  });
  if(saved.length!==1)throw new RecipeError('Otra persona guardó esta ficha. Actualiza antes de continuar.',409);
  return record.id;
 },
};
