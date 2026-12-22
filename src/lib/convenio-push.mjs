import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import webpush from 'web-push';
import {cloudEnabled} from './recipe-cloud.mjs';
import {convenioIdentity} from './convenio-directory.mjs';
import {noticeFor} from './convenio-alerts.mjs';
import {RecipeError} from './recipe-errors.mjs';

import {cloudKeys,devices} from "./convenio-push-store.mjs";
export async function pushKey(){
 if(cloudEnabled())return (await cloudKeys()).publicKey;
 return process.env.BOGATI_PUSH_PRIVATE_KEY&&process.env.BOGATI_PUSH_PUBLIC_KEY||null;
}
async function subscriptions(action,row){
 if(cloudEnabled())return devices(action,row);
 const db=new DatabaseSync(process.env.BOGATI_PUSH_FILE||'.local-data/convenios-push.sqlite');
 try{
  db.exec('CREATE TABLE IF NOT EXISTS subscriptions(id TEXT PRIMARY KEY,account TEXT,subscription TEXT)');
  if(action==='list')return db.prepare('SELECT * FROM subscriptions').all().map(r=>({...r,subscription:JSON.parse(r.subscription)}));
  if(action==='delete')return db.prepare('DELETE FROM subscriptions WHERE id=? AND account=?').run(row.id,row.account);
  db.prepare('INSERT OR REPLACE INTO subscriptions VALUES (?,?,?)').run(row.id,row.account,JSON.stringify(row.subscription));
 }finally{db.close()}
}
export async function registerPush(account,body){
 if(!account||!await pushKey())throw new RecipeError('Avisos externos sin configurar.',403);
 const {endpoint,keys}=body.subscription||{};
 const invalid=new RecipeError('Suscripción no válida.',400);
 let url;
 try{url=new URL(endpoint)}catch{throw invalid}
 if(typeof endpoint!=='string'||typeof keys?.auth!=='string'||typeof keys?.p256dh!=='string'||url.protocol!=='https:'||url.port||url.username||url.password||
 !/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(url.hostname)||
 !/^[\w-]{87}$/.test(keys?.p256dh||'')||!/^[\w-]{22}$/.test(keys?.auth||''))throw invalid;
 const id=createHash('sha256').update(endpoint).digest('hex');
 await subscriptions(body.remove?'delete':'add',{account,id,subscription:{endpoint,keys:{auth:keys.auth,p256dh:keys.p256dh}}});
}
export async function dispatchNotice(item,users){
 const publicKey=await pushKey();
 if(!publicKey)return;
 const targets=new Map();
 for(const user of users){
  const alert=noticeFor(item,{...user,...convenioIdentity(user)});
  if(alert)targets.set(user.id,alert);
 }
 const rows=(await subscriptions('list')).filter(row=>targets.has(row.account));
 const vapidDetails={subject:'mailto:producto@bogati.ec',publicKey,privateKey:cloudEnabled()?(await cloudKeys()).privateKey:process.env.BOGATI_PUSH_PRIVATE_KEY};
 while(rows.length){
  await Promise.all(rows.splice(0,20).map(async row=>{
   try{
    await webpush.sendNotification(row.subscription,JSON.stringify({id:item.id}),{TTL:3600,timeout:5000,vapidDetails});
   }catch(err){
    if([404,410].includes(err.statusCode))await subscriptions('delete',row);
    else console.warn('convenios-push',err.statusCode||'failed');
   }
  }));
 }
}
