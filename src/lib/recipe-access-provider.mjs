import {cloudCommit,cloudEnabled,cloudRead} from './recipe-cloud.mjs';
import {accessConfig,updateAccessRecord} from './recipe-auth.mjs';
export async function currentAccess(){return cloudEnabled()?(await cloudRead('access')).value:accessConfig();}
export async function changeAccessRecord(transform){
 if(!cloudEnabled())return updateAccessRecord(transform);
 const current=await cloudRead('access');
 const next=await transform(current.value);
 await cloudCommit('access',current.revision,next);
 return next;
}
