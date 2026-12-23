import {gzipSync,gunzipSync} from 'node:zlib';
import {supabaseRows} from './recipe-cloud.mjs';
import {RecipeError} from './recipe-errors.mjs';

export const marketId='00000000-0000-0000-0000-000000000002';
const kind='market-2026-v1',table='convenios_store',filter='id=eq.'+marketId;
export function marketStore(request=supabaseRows){
 let cached;
 async function read(){
  if(cached){
   const [head]=await request(table,filter+'&select=revision');
   if(head?.revision===cached.revision)return {...cached};
  }
  const [row]=await request(table,filter+'&select=revision,value');
  if(!row)return {revision:0,strings:[],rows:[],links:{},stores:{}};
  if(row.value.kind!==kind)throw new RecipeError('Histórico incompatible.',503);
  const data=JSON.parse(gunzipSync(Buffer.from(row.value.gzip,'base64'),{maxOutputLength:16000000}));
  if(data.revision!==row.revision)throw new RecipeError('Revisión de ventas incorrecta.',503);
  cached=data;
  return {...data};
 }
 async function write(data){
  const revision=data.revision,initial=revision===1;
  const raw=JSON.stringify(data);
  if(Buffer.byteLength(raw)>16000000)throw new RecipeError('El histórico supera el tamaño admitido.');
  const value={kind,deleted:true,gzip:gzipSync(raw).toString('base64')};
  const rows=await request(table,initial?'on_conflict=id&select=id':filter+'&revision=eq.'+(revision-1)+'&select=id',{
   method:initial?'POST':'PATCH',prefer:initial?'resolution=ignore-duplicates,return=representation':'return=representation',
   body:{id:marketId,revision,value,updated_at:new Date().toISOString()}
  });
  if(rows.length!==1)throw new RecipeError('Las ventas cambiaron. Actualiza antes de continuar.',409);
  cached={...data};
 }
 return {read,write};
}
export const marketCloud=marketStore();
