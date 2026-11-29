import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {changeOffer} from './convenio-workflow.mjs';

export function openConvenioStore(){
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
