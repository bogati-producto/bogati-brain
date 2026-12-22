import webpush from 'web-push';
import {supabaseRows} from './recipe-cloud.mjs';

// Reserved server-only settings, excluded from every offer query.
// deleted keeps older readers from treating settings as an offer on rollback.
export const settingsId='00000000-0000-0000-0000-000000000001';
const table='convenios_store';
const query='id=eq.'+settingsId;
let cached;
export async function settings(){
 const read=async()=>(await supabaseRows(table,query+'&select=revision,value'))[0];
 let row=await read();
 if(!row){
  await supabaseRows(table,'on_conflict=id&select=id',{
   method:'POST',prefer:'resolution=ignore-duplicates,return=representation',
   body:{id:settingsId,revision:1,value:{kind:'web-push-v1',deleted:true,keys:webpush.generateVAPIDKeys(),devices:{}}}
  });
  row=await read();
 }
 if(row?.value?.kind!=='web-push-v1'||!row.value.keys?.privateKey||!row.value.keys.publicKey)throw Error('Push configuration unavailable');
 return row;
}
export async function cloudKeys(){
 if(!cached)cached=settings().then(row=>row.value.keys).catch(e=>{cached=null;throw e});
 return cached;
}
export async function devices(action,row){
 for(let i=0;i<8;i++){
  const {revision,value}=await settings();
  const devices=value.devices;
  if(action==='list')return Object.values(devices);
  if(action==='delete'){
   if(devices[row.id]?.account!==row.account)return;
   delete devices[row.id];
  }else{
   if(!devices[row.id]&&Object.values(devices).filter(d=>d.account===row.account).length>=12)throw Error('Device limit reached');
   devices[row.id]=row;
  }
  const saved=await supabaseRows(table,query+'&revision=eq.'+revision+'&select=id',{
   method:'PATCH',body:{revision:revision+1,value,updated_at:new Date().toISOString()}
  });
  if(saved.length)return;
 }
 throw Error('Concurrent push subscription changes');
}
