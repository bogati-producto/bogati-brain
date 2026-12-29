import {gzipSync,gunzipSync} from 'node:zlib'
import {supabaseRows} from './recipe-cloud.mjs'
export const passId='00000000-0000-0000-0000-000000000003'
const kind='bogati-pass-v1',table='convenios_store',filter='id=eq.'+passId
export async function passCloud(fn,request=supabaseRows){
 for(let i=0;i<4;i++){
 const [row]=await request(table,filter+'&select=revision,value')
 if(row&&row.value.kind!==kind)throw Error('Registro de tarjetas incompatible')
 const raw=row?gunzipSync(Buffer.from(row.value.gzip,'base64'),{maxOutputLength:32000000}).toString():'{"cards":[],"grants":[]}'
 const state=JSON.parse(raw)
 const result=fn(state)
 const next=JSON.stringify(state)
 if(next===raw)return result
 if(Buffer.byteLength(next)>32000000)throw Error('Capacidad de tarjetas agotada')
 const body={id:passId,revision:(row?.revision||0)+1,value:{kind,deleted:true,gzip:gzipSync(next).toString('base64')},updated_at:new Date().toISOString()}
 const saved=await request(table,row?filter+'&revision=eq.'+row.revision+'&select=id':'on_conflict=id&select=id',{
 method:row?'PATCH':'POST',body,prefer:row?'return=representation':'resolution=ignore-duplicates,return=representation'})
 if(saved.length===1)return result
 }
 throw Error('Otra caja está actualizando los canjes. Vuelve a intentarlo.')
}
