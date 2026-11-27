import {createHmac,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import path from 'node:path';

export function bridgeSecret(localSecret){
 if(process.env.BOGATI_PREVIEW_HORECA_BRIDGE_SECRET)return process.env.BOGATI_PREVIEW_HORECA_BRIDGE_SECRET;
 if(process.env.VERCEL||process.env.NODE_ENV==='production')return null;
 if(localSecret)return localSecret;
 try{
  const file=process.env.RECIPE_ACCESS_FILE||path.resolve('../../.local-data/recipe-access.json');
  return JSON.parse(readFileSync(file,'utf8')).secret||null;
 }catch{return null;}
}

function signature(key,method,path,mode,timestamp){
 return createHmac('sha256',key).update(['bogati-horeca-v1',method,path,mode,timestamp].join('\n')).digest('hex');
}

export function createBridgeHeader(key,method,path,mode,now=Date.now()){
 return [mode,now,signature(key,method,path,mode,now)].join('.');
}

export function bridgePermission(key,header,method,path,now=Date.now()){
 if(!key||typeof header!=='string')return null;
 const match=/^(basic|edit)\.(\d{13})\.([0-9a-f]{64})$/.exec(header);
 if(!match)return null;
 const [,mode,timestamp,digest]=match;
 if(Math.abs(now-Number(timestamp))>30_000)return null;
 return timingSafeEqual(Buffer.from(digest,'hex'),Buffer.from(signature(key,method,path,mode,timestamp),'hex'))?mode:null;
}
