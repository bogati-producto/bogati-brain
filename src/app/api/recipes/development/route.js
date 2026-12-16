import {mkdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {currentAccess} from '../../../../lib/recipe-access-provider.mjs';
import {canvasId, validateCanvas} from '../../../../lib/development-canvas.mjs';
import {materialCost} from '../../../../lib/material-hub.mjs';
import {recipeSession, sameOrigin} from '../../../../lib/recipe-auth.mjs';
import {canUseDevelopment, developmentOwnerEmail} from '../../../../lib/development-access.mjs';
import {readRecipeCatalog} from '../../../../lib/recipe-catalog-provider.mjs';
import {cloudEnabled} from '../../../../lib/recipe-cloud.mjs';
import {cloudCreateFolder, cloudDocument, cloudDocumentList, cloudOrganizeDocument, cloudSaveDocument} from '../../../../lib/development-cloud.mjs';
import {RecipeError, recipeBody, recipeFailure} from '../../../../lib/recipe-errors.mjs';

export const runtime = 'nodejs';
const headers = {'Cache-Control':'no-store'};

async function authorize(req) {
  if (!cloudEnabled() && process.env.NODE_ENV !== 'development') throw new RecipeError('Documentos requiere almacenamiento persistente.',404);
  const access = await currentAccess();
  const session = recipeSession(req, access);
  if (!session?.userId || !session.development) throw new RecipeError('Tu cuenta requiere acceso a Desarrollo de Producto.', 403);
  if(session.developmentReadOnly&&req.method!=='GET')throw new RecipeError('Solo tienes permiso para consultar documentos.',403);
  return {session, users:access.users || []};
}

function openCanvases(users) {
  mkdirSync('.local-data', {recursive:true});
  const db = new DatabaseSync('.local-data/development.sqlite');
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS canvases (
      id TEXT PRIMARY KEY, value TEXT NOT NULL, revision INTEGER NOT NULL,
      updated_at TEXT NOT NULL, updated_by TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS document_folders (id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS document_access (id TEXT PRIMARY KEY, owner TEXT NOT NULL, folder TEXT);
    CREATE TABLE IF NOT EXISTS document_shares (document TEXT NOT NULL, recipient TEXT NOT NULL, PRIMARY KEY(document, recipient));`);
  const legacy = db.prepare(`INSERT OR IGNORE INTO document_access (id, owner)
    SELECT id, ? FROM canvases WHERE lower(updated_by)=?`);
  for (const user of users) legacy.run(user.id,user.email);
  const owner = users.find(user => user.email === developmentOwnerEmail);
  if (owner) db.prepare(`INSERT OR IGNORE INTO document_access (id, owner) SELECT id, ? FROM canvases
    WHERE updated_by='Prueba local del lienzo' AND json_extract(value, '$.title')='Prueba · Leche y colorante'`).run(owner.id);
  return db;
}

function metadata(db,id,user) {
  if (!canvasId(id)) throw new RecipeError('Identificador inválido.');
  const info = db.prepare(`SELECT a.*, c.revision FROM document_access a JOIN canvases c USING(id)
    WHERE a.id=? AND (a.owner=? OR EXISTS(SELECT 1 FROM document_shares WHERE document=a.id AND recipient=?))`).get(id,user,user);
  if (!info) throw new RecipeError('Documento no encontrado.',404);
  return info;
}

export async function GET(req) {
  let db;
  try {
    const {session,users} = await authorize(req);
    const user = session.userId;
    const remote = cloudEnabled();
    if (!remote) db = openCanvases(users);
    const id = new URL(req.url).searchParams.get('id');
    if (id !== null) {
      if (!canvasId(id)) throw new RecipeError('Identificador inválido.');
      const info = remote ? await cloudDocument(id,user) : metadata(db,id,user);
      const record = remote ? info : db.prepare('SELECT value, revision FROM canvases WHERE id=?').get(id);
      const owned = info.owner === user && !session.developmentReadOnly;
      const sharedWith = !owned ? [] : remote ? info.recipients : db.prepare('SELECT recipient FROM document_shares WHERE document=?').all(id).map(row => row.recipient);
      return Response.json({canvas:remote ? record.value : JSON.parse(record.value), revision:record.revision, owned, folder:owned?info.folder:null, sharedWith,
        ownerName:users.find(account=>account.id===info.owner)?.name,ownerEmail:users.find(account => account.id===info.owner)?.email || ''}, {headers});
    }
    const state = await readRecipeCatalog();
    const materials = state.materials.filter(material => !material.archived).map(({id, name, unit}) => {
      const {price, issue} = materialCost(state, id);
      return {id, name, unit, price, issue};
    });
    const readOnly=session.developmentReadOnly;
    const recipients = readOnly?[]:users.filter(account => account.id!==user && canUseDevelopment(account)).map(({id,email,name}) => ({id,email,name}));
    if (remote) return Response.json({...await cloudDocumentList(user),readOnly,materials,recipients},{headers});
    const canvases = db.prepare(`SELECT c.id, a.owner=? AS owned, CASE WHEN a.owner=? THEN a.folder END AS folder, COALESCE(NULLIF(TRIM(json_extract(value, '$.title')), ''),
      (SELECT substr(trim(json_extract(block.value, '$.text')), 1, 80)
       FROM json_each(c.value, '$.blocks') AS block
       WHERE trim(json_extract(block.value, '$.text')) <> '' LIMIT 1), '') AS title
      FROM canvases c JOIN document_access a USING(id) WHERE a.owner=? OR EXISTS(
        SELECT 1 FROM document_shares WHERE document=c.id AND recipient=?) ORDER BY c.updated_at DESC, c.id`).all(user,user,user,user);
    const folders = db.prepare('SELECT id,name FROM document_folders WHERE owner=? ORDER BY name').all(user);
    return Response.json({canvases, materials, folders, recipients,readOnly}, {headers});
  } catch (error) { return recipeFailure(error, 'development-load'); }
  finally { db?.close(); }
}

export async function PUT(req) {
  let db;
  try {
    const {session,users} = await authorize(req);
    const user = session.userId;
    if (!sameOrigin(req)) throw new RecipeError('Origen no autorizado.', 403);
    const {canvas, revision, folder = null} = await recipeBody(req, 1024000);
    const value = validateCanvas(canvas);
    if (!Number.isSafeInteger(revision) || revision < 0) throw new RecipeError('Versión del lienzo inválida.');
    if (revision===0 && folder!==null && !canvasId(folder)) throw new RecipeError('Carpeta no encontrada.',404);
    if (cloudEnabled()) {
      await cloudSaveDocument(value,revision,folder,user);
      return Response.json({revision:revision+1},{headers});
    }
    db = openCanvases(users);
    if (revision > 0 && metadata(db,value.id,user).owner !== user) throw new RecipeError('Documento compartido en modo lectura.',403);
    if (revision === 0 && folder !== null) assertFolder(db,folder,user);
    const now = new Date().toISOString();
    const json = JSON.stringify(value);
    let result;
    if (revision === 0) {
      db.exec('BEGIN IMMEDIATE');
      try {
        result = db.prepare('INSERT OR IGNORE INTO canvases VALUES (?, ?, 1, ?, ?)').run(value.id,json,now,session.email);
        if (result.changes) db.prepare('INSERT INTO document_access VALUES (?, ?, ?)').run(value.id,user,folder);
        db.exec('COMMIT');
      } catch (error) {db.exec('ROLLBACK');throw error;}
    } else result = db.prepare(`UPDATE canvases SET value=?, revision=revision+1, updated_at=?, updated_by=?
      WHERE id=? AND revision=? AND EXISTS(SELECT 1 FROM document_access WHERE id=? AND owner=?)`).run(json,now,session.email,value.id,revision,value.id,user);
    if (!result.changes) {
      const current = db.prepare('SELECT value, revision FROM canvases JOIN document_access USING(id) WHERE id=? AND owner=?').get(value.id,user);
      if (current?.value === json && current.revision === revision+1) return Response.json({revision:current.revision}, {headers});
      throw new RecipeError('Otra sesión guardó cambios en este documento. Conserva tu trabajo en otro documento.', 409);
    }
    return Response.json({revision:revision+1}, {headers});
  } catch (error) { return recipeFailure(error, 'development-save'); }
  finally { db?.close(); }
}

function assertFolder(db,folder,user) {
  if (!canvasId(folder) || !db.prepare('SELECT 1 FROM document_folders WHERE id=? AND owner=?').get(folder,user)) {
    throw new RecipeError('Carpeta no encontrada.',404);
  }
}

export async function POST(req) {
  let db;
  try {
    const {session,users} = await authorize(req);
    const user = session.userId;
    if (!sameOrigin(req)) throw new RecipeError('Origen no autorizado.',403);
    const {action,id,name,folder,recipients,revision} = await recipeBody(req,12000);
    if (!['folder','move','share','delete'].includes(action)) throw new RecipeError('Acción desconocida.');
    if (action!=='folder' && !canvasId(id)) throw new RecipeError('Identificador inválido.');
    if (action==='move' && folder!==null && !canvasId(folder)) throw new RecipeError('Carpeta no encontrada.',404);
    if (action==='share' && (!Array.isArray(recipients) || recipients.length>100 || recipients.some(recipient=>
      recipient===user || !users.some(account=>account.id===recipient && canUseDevelopment(account))))) {
      throw new RecipeError('Selecciona cuentas con acceso a Desarrollo de Producto.');
    }
    if (cloudEnabled()) {
      if (action==='folder') {
        const title = typeof name==='string' && name.trim();
        if (!title || title.length>80) throw new RecipeError('Escribe un nombre de hasta 80 caracteres.');
        const created = {id:crypto.randomUUID(),name:title};
        await cloudCreateFolder(user,created);
        return Response.json({folder:created},{headers});
      }
      await cloudOrganizeDocument({action,id,folder,recipients,revision},user);
      return Response.json({ok:true},{headers});
    }
    db = openCanvases(users);
    if (action === 'folder') {
      const title = typeof name === 'string' && name.trim();
      if (!title || title.length>80) throw new RecipeError('Escribe un nombre de hasta 80 caracteres.');
      if (db.prepare('SELECT count(*) AS total FROM document_folders WHERE owner=?').get(user).total>=100) throw new RecipeError('Límite de 100 carpetas.');
      const created = {id:crypto.randomUUID(),name:title};
      db.prepare('INSERT INTO document_folders VALUES (?,?,?)').run(created.id,user,title);
      return Response.json({folder:created},{headers});
    }
    const info = metadata(db,id,user);
    if (info.owner!==user) throw new RecipeError('Solo la persona propietaria puede realizar esta acción.',403);
    if (action === 'move') {
      if (folder !== null) assertFolder(db,folder,user);
      db.prepare('UPDATE document_access SET folder=? WHERE id=? AND owner=?').run(folder,id,user);
    } else if (action === 'share' || action === 'delete') {
      db.exec('BEGIN IMMEDIATE');
      try {
        if (action === 'delete') {
          if (!db.prepare('DELETE FROM canvases WHERE id=? AND revision=?').run(id,Number.isSafeInteger(revision)?revision:-1).changes) {
            throw new RecipeError('El documento cambió. Vuelve a abrirlo antes de eliminarlo.',409);
          }
          db.prepare('DELETE FROM document_access WHERE id=?').run(id);
        }
        db.prepare('DELETE FROM document_shares WHERE document=?').run(id);
        if (action === 'share') {
          const insert = db.prepare('INSERT INTO document_shares VALUES (?,?)');
          for (const recipient of new Set(recipients)) insert.run(id,recipient);
        }
        db.exec('COMMIT');
      } catch (error) {db.exec('ROLLBACK');throw error;}
    } else throw new RecipeError('Acción desconocida.');
    return Response.json({ok:true},{headers});
  } catch (error) {return recipeFailure(error,'development-organize');}
  finally {db?.close();}
}
