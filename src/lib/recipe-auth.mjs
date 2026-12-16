import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {scryptSync,timingSafeEqual,createHmac,randomBytes} from 'node:crypto';
import {RecipeError} from './recipe-errors.mjs';
import {canUseDevelopment} from './development-access.mjs';
import {crmRole,crmCampaigns} from './horeca-crm-access.mjs';
import {announcementRole} from './announcement-access.mjs';
const attempts=new Map(),file=()=>process.env.RECIPE_ACCESS_FILE||'.local-data/recipe-access.json';
export const horecaPermission=value=>value==='basic'||value==='edit'?value:'none';
export function accessConfig(){try{return JSON.parse(readFileSync(/* turbopackIgnore: true */ file(),'utf8'));}catch{return null;}}
export function passwordRecord(password){const salt=randomBytes(24).toString('hex');return {salt,hash:scryptSync(password,salt,64).toString('hex')};}
export function matchesPassword(password,c){if(typeof password!=='string'||password.length>200||!c?.hash||!c.salt)return false;const a=Buffer.from(c.hash,'hex'),b=scryptSync(password,c.salt,64);return a.length===b.length&&timingSafeEqual(a,b);}
const matches=matchesPassword;
export function checkRecipePassword(password,c=accessConfig()){if(!c||typeof password!=='string'||password.length>200)return null;if(matches(password,c.admin||c))return {...c,role:'admin'};if(matches(password,c.viewer))return {...c,role:'viewer'};return null;}
export function issueRecipeSession(c,actor='Responsable no declarado'){
 const user=c.user;
 const payload={actor,role:c.role||'admin',expires:Date.now()+8*3600000,...(user?{userId:user.id,credentialVersion:user.credentialVersion}:{})};
 const value=Buffer.from(JSON.stringify(payload)).toString('base64url');
 return `${value}.${createHmac('sha256',c.secret).update(value).digest('hex')}`;
}
export function accountName(u){
 if(u.convenios==='pdv')return u.pdvName||u.pdvId?.replaceAll('-',' ').toUpperCase()||'PDV';
 return u.name?.trim()||(u.email==='producto@bogati.ec'?'Eduardo Naula':'');
}
export function recipeSession(req,c=accessConfig()){
 const token=req.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('recipe_session='))?.slice(15);
 if(!c||!token)return null;
 const parts=token.split('.');
 if(parts.length!==2||!/^[a-f0-9]{64}$/.test(parts[1]))return null;
 const expected=createHmac('sha256',c.secret).update(parts[0]).digest();
 if(!timingSafeEqual(expected,Buffer.from(parts[1],'hex')))return null;
 try{
  const s=JSON.parse(Buffer.from(parts[0],'base64url').toString());
  if(!(s.expires>Date.now())||!['admin','viewer'].includes(s.role)||typeof s.actor!=='string')return null;
  if(!s.userId)return c.users?.length?null:s;
  const user=c.users?.find(u=>u.id===s.userId);
  if(!user||user.role!==s.role||user.credentialVersion!==s.credentialVersion)return null;
  return {...s,name:accountName(user),actor:user.email,email:user.email,canChangePassword:user.canChangePassword===true,horeca:horecaPermission(user.horeca),convenios:user.convenios,storeRole:user.storeRole,storeIds:user.storeIds,pdvId:user.pdvId,development:canUseDevelopment(user),developmentReadOnly:user.developmentReadOnly===true&&user.email!=='producto@bogati.ec',announcementResults:user.announcementResults,announcementRole:announcementRole(user),...(crmRole(user)!=='none'?{crmRole:crmRole(user),crmCampaigns:crmCampaigns(user)}:{})};
 }catch{return null;}
}
export const recipeEditor=(req,c=accessConfig())=>{const s=recipeSession(req,c);return s?.role==='admin'?(s.name ? s.name+' · '+s.email : s.actor):null;};
export function changedAccess(b,c=accessConfig()){if(!c||typeof b.currentPassword!=='string'||b.currentPassword.length>200||!matches(b.currentPassword,c.admin||c))throw new RecipeError('Clave actual incorrecta.',403);if(!['admin','viewer'].includes(b.role)||typeof b.password!=='string'||b.password.length<3||b.password.length>200)throw new RecipeError('Elige rol y clave de 3 a 200 caracteres.');if(matches(b.password,b.role==='admin'?c.viewer:c.admin||c))throw new RecipeError('Las claves deben ser diferentes.');const next={...c,admin:c.admin||{salt:c.salt,hash:c.hash},[b.role]:passwordRecord(b.password),secret:randomBytes(48).toString('hex'),updatedAt:new Date().toISOString()};delete next.hash;delete next.salt;return next;}
export function updateAccessRecord(transform){
 const next=transform(accessConfig());
 writeFileSync(file()+'.tmp',JSON.stringify(next),{mode:0o600});
 renameSync(file()+'.tmp',file());
 return next;
}
export function updateAccess(b){return updateAccessRecord(c=>changedAccess(b,c));}
export function sameOrigin(req){try{const origin=new URL(req.headers.get('origin')),url=new URL(req.url);return origin.host===(req.headers.get('host')||url.host)&&origin.protocol===url.protocol;}catch{return false;}}
export function loginAllowed(key='shared'){
 const now=Date.now();
 for(const [id,attempt] of attempts)if(attempt.until<=now)attempts.delete(id);
 const attempt=attempts.get(key)||{count:0,until:now+60000};
 if(!attempts.has(key)&&attempts.size>=2000)return false;
 attempt.count++;
 attempts.set(key,attempt);
 return attempt.count<=10;
}
