import {supabaseRows} from './recipe-cloud.mjs';
import {RecipeError} from './recipe-errors.mjs';

const documents = (query, options) => supabaseRows('development_documents', query, options);
const folders = (query, options) => supabaseRows('development_folders', query, options);
const idFilter = id => `id=eq.${encodeURIComponent(id)}`;
const ownerFilter = owner => `owner=eq.${encodeURIComponent(owner)}`;
const readableFilter = user => `or=(owner.eq.${encodeURIComponent(user)},recipients.cs.${encodeURIComponent(`{${user}}`)})`;
const conflict = () => new RecipeError('El documento cambió en otra sesión. Vuelve a abrirlo.',409);

async function verifyFolder(folder, user) {
  if (folder!==null && !(await folders(`${idFilter(folder)}&${ownerFilter(user)}&select=id`)).length) throw new RecipeError('Carpeta no encontrada.',404);
}

export function documentTitle(canvas) {
  return canvas.title.trim() || canvas.blocks.find(block => block.text?.trim())?.text.trim().split('\n')[0].slice(0,80) || '';
}

export async function cloudDocumentList(user) {
  const [rows, ownFolders] = await Promise.all([
    documents(`${readableFilter(user)}&select=id,owner,folder,title&order=updated_at.desc,id`),
    folders(`${ownerFilter(user)}&select=id,name&order=name`),
  ]);
  return {canvases:rows.map(row => ({id:row.id, title:row.title, owned:row.owner===user, folder:row.owner===user?row.folder:null})), folders:ownFolders};
}

export async function cloudDocument(id,user,fields='id,owner,folder,recipients,revision,value') {
  const [row] = await documents(`${idFilter(id)}&${readableFilter(user)}&select=${fields}`);
  if (!row) throw new RecipeError('Documento no encontrado.',404);
  return row;
}

export async function cloudSaveDocument(value,revision,folder,user) {
  const data = {value, title:documentTitle(value), revision:revision+1, updated_at:new Date().toISOString()};
  if (revision===0) {
    await verifyFolder(folder,user);
    const rows = await documents('on_conflict=id&select=revision',{method:'POST',body:{...data,id:value.id,owner:user,folder},prefer:'resolution=ignore-duplicates,return=representation'});
    if (rows.length===1) return;
  } else {
    const info = await cloudDocument(value.id,user,'owner,revision');
    if (info.owner!==user) throw new RecipeError('Documento compartido en modo lectura.',403);
    const rows = await documents(`${idFilter(value.id)}&${ownerFilter(user)}&revision=eq.${revision}&select=revision`,{method:'PATCH',body:data});
    if (rows.length===1) return;
  }
  const [current] = await documents(`${idFilter(value.id)}&${ownerFilter(user)}&revision=eq.${revision+1}&select=value`);
  if (!current || JSON.stringify(validateOrder(current.value))!==JSON.stringify(validateOrder(value))) throw conflict();
}

function validateOrder(value) {
  if (Array.isArray(value)) return value.map(validateOrder);
  if (value && typeof value==='object') return Object.fromEntries(Object.keys(value).sort().map(key=>[key,validateOrder(value[key])]));
  return value;
}

export async function cloudCreateFolder(user,folder) {
  const existing = await folders(`${ownerFilter(user)}&select=id&limit=100`);
  if (existing.length>=100) throw new RecipeError('Límite de 100 carpetas.');
  await folders('select=id',{method:'POST',body:{...folder,owner:user}});
}

export async function cloudOrganizeDocument({action,id,folder,recipients,revision},user) {
  const row = await cloudDocument(id,user,'owner,revision');
  if (row.owner!==user) throw new RecipeError('Solo la persona propietaria puede realizar esta acción.',403);
  const query = `${idFilter(id)}&${ownerFilter(user)}&select=id`;
  if (action==='delete') {
    const rows = await documents(`${query}&revision=eq.${Number.isSafeInteger(revision)?revision:-1}`,{method:'DELETE'});
    if (rows.length!==1) throw conflict();
    return;
  }
  if (action==='move') await verifyFolder(folder,user);
  const rows = await documents(query,{method:'PATCH',body:action==='move'?{folder}:{recipients:[...new Set(recipients)]}});
  if (rows.length!==1) throw conflict();
}
