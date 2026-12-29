import {passId} from './pass-cloud.mjs'
import {marketId} from './market-cloud.mjs';
import {settingsId} from './convenio-push-store.mjs';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {changeOffer,validateOfferCodeRegistry} from './convenio-workflow.mjs';
import {cloudEnabled,supabaseRows} from './recipe-cloud.mjs';
import {RecipeError} from './recipe-errors.mjs';
import {separateArtwork} from './convenio-artwork.mjs';

const offerId=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

function saveLocalArtwork(db,record){
 const images=separateArtwork(record);
 if(!images.size)return false;
 const insert=db.prepare('INSERT INTO artwork(id,jpeg) VALUES (?,?) ON CONFLICT(id) DO NOTHING');
 for(const [id,jpeg] of images)insert.run(id,jpeg);
 return true;
}

function migrateLocalArtwork(db){
 if(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='artwork'").get())return;
 db.exec('BEGIN IMMEDIATE');
 try{
  db.exec('CREATE TABLE IF NOT EXISTS artwork (id TEXT PRIMARY KEY, jpeg TEXT NOT NULL)');
  const rows=db.prepare("SELECT id,value FROM offers WHERE instr(value,'data:image/jpeg;base64,')>0").all();
  const updated=db.prepare('UPDATE offers SET value=? WHERE id=?');
  for(const row of rows){
   const record=JSON.parse(row.value);
   if(saveLocalArtwork(db,record))updated.run(JSON.stringify(record),row.id);
  }
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}
}

export function openConvenioStore(){
 if(cloudEnabled())return cloudConvenioStore;
 const file=process.env.BOGATI_CONVENIOS_FILE||'.local-data/convenios.sqlite';
 mkdirSync(path.dirname(file),{recursive:true});
 const db=new DatabaseSync(file);
 try{
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS offers (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, value TEXT NOT NULL)');
  migrateLocalArtwork(db);
 }catch(error){db.close();throw error;}
 function readOffer(id){
  const row=offerId(id)?db.prepare('SELECT value FROM offers WHERE id=?').get(id):null;
  const record=row?JSON.parse(row.value):null;
  return record?.deleted?null:record;
 }
 return {
  notices(){return db.prepare("SELECT json_extract(value,'$.notices') notices FROM offers WHERE json_extract(value,'$.notices') IS NOT NULL AND coalesce(json_extract(value,'$.archived'),0)=0").all().map(row=>({notices:JSON.parse(row.notices)}));},
  read(){return db.prepare("SELECT value FROM offers WHERE json_extract(value,'$.deleted') IS NULL ORDER BY updated_at DESC,id").all().map(row=>JSON.parse(row.value));},
  readOffer,
  readArtwork(id){return db.prepare('SELECT jpeg FROM artwork WHERE id=?').get(id)?.jpeg;},
  change(body,actor,directory){
   db.exec('BEGIN IMMEDIATE');
   try{
    const previous=body.action!=='create'||body.copyArtwork===true?readOffer(body.id):null;
    const record=changeOffer(previous,body,actor,directory);
    validateOfferCodeRegistry(record,body.action,()=>this.read());
    if(!record.deleted)saveLocalArtwork(db,record);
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
 async notices(){
  const rows=[];
  for(let offset=0;;offset+=200){
   const page=await supabaseRows('convenios_store','select=notices:value->notices&value->notices=not.is.null&or=(value->>archived.is.null,value->>archived.eq.false)&order=id.asc&limit=200&offset='+offset);
   rows.push(...page);
   if(page.length<200)return rows;
  }
 },
 async readOffer(id){
  if(id===passId||id===marketId||id===settingsId||!offerId(id))return null;
  const [row]=await supabaseRows('convenios_store','id=eq.'+id+'&select=value');
  return row?.value?.deleted?null:row?.value??null;
 },
 async readArtwork(id){
  const [row]=await supabaseRows('convenios_artwork','id=eq.'+id+'&select=jpeg');
  return row?.jpeg;
 },
 async read(){
  const records=[];
  const limit=200;
  let after='';
  for(;;){
   const cursor=after?'&id=gt.'+after:'';
   const page=await supabaseRows('convenios_store','select=id,value&order=id.asc&limit='+limit+'&id=neq.directory&id=neq.'+settingsId+'&id=neq.'+marketId+'&id=neq.'+passId+cursor);
   records.push(...page.filter(row=>!row.value.deleted).map(row=>row.value));
   if(page.length<limit)break;
   after=page.at(-1).id;
  }
  return records.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));
 },
 async change(body,actor,directory){
  const creating=body.action==='create';
  const previous=(!creating||body.copyArtwork===true)?await this.readOffer(body.id):null;
  const record=changeOffer(previous,body,actor,directory);
  const images=record.deleted?null:separateArtwork(record);
  if(images?.size){
   await supabaseRows('convenios_artwork','on_conflict=id&select=id',{
    method:'POST',body:[...images].map(([id,jpeg])=>({id,jpeg})),
    prefer:'resolution=ignore-duplicates,return=representation',
   });
  }
  if(creating){
   await supabaseRows('convenios_store','select=id',{method:'POST',body:{id:record.id,revision:record.revision,value:record,updated_at:record.updatedAt}});
   return record.id;
  }
  const saved=await supabaseRows('convenios_store','id=eq.'+record.id+'&revision=eq.'+previous.revision+'&select=id',{
   method:'PATCH',body:{revision:record.revision,value:record,updated_at:record.updatedAt},
  });
  if(saved.length!==1)throw new RecipeError('Otra persona guardó esta ficha. Actualiza antes de continuar.',409);
  return record.id;
 },
};
