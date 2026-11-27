import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {applyRecipeAction} from './recipe-actions.mjs';
import {RecipeError} from './recipe-errors.mjs';
export function openRecipeStore(file,seed,migrate=value=>value){
 mkdirSync(path.dirname(file),{recursive:true});
 const db=new DatabaseSync(file);db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS catalog (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)');
 db.prepare('INSERT OR IGNORE INTO catalog(id,value) VALUES(1,?)').run(JSON.stringify(seed));
 const initial=JSON.parse(db.prepare('SELECT value FROM catalog WHERE id=1').get().value);
 // Refresh only an untouched import. Never overwrite edits or approval history.
 if(initial.revision===0&&initial.version<seed.version)db.prepare('UPDATE catalog SET value=? WHERE id=1 AND value=?').run(JSON.stringify(seed),JSON.stringify(initial));
 db.exec('BEGIN IMMEDIATE');
 try{const current=JSON.parse(db.prepare('SELECT value FROM catalog WHERE id=1').get().value);const next=migrate(current);if(next!==current)db.prepare('UPDATE catalog SET value=? WHERE id=1').run(JSON.stringify(next));db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');db.close();throw error;}
 return {read(){return JSON.parse(db.prepare('SELECT value FROM catalog WHERE id=1').get().value);},change(action,actor,revision){
  db.exec('BEGIN IMMEDIATE');try {const old=this.read();if(old.revision!==revision)throw new RecipeError('Los datos cambiaron en otra sesión. Actualiza e inténtalo de nuevo.',409);const next=applyRecipeAction(old,action,actor);db.prepare('UPDATE catalog SET value=? WHERE id=1').run(JSON.stringify(next));db.exec('COMMIT');return next;}catch(e){db.exec('ROLLBACK');throw e;}
 },close(){db.close();}};
}
