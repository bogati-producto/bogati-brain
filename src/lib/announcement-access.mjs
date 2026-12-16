import {managesRecipeExports} from './recipe-export-access.mjs';

export const announcementRoles={none:'Solo recibir anuncios',publisher:'Publicar y gestionar sus anuncios',manager:'Administrar todos los anuncios'};

export function announcementRole(account){
 if(!(account?.userId||account?.id)||account.convenios==='pdv')return 'none';
 if(account.storeRole)return 'publisher';
 if(managesRecipeExports(account))return 'manager';
 return Object.hasOwn(announcementRoles,account.announcementRole)?account.announcementRole:'none';
}

export const canPublishAnnouncements=account=>announcementRole(account)!=='none';
export const canManageAnnouncement=(account,item)=>announcementRole(account)==='manager'||
 (announcementRole(account)==='publisher'&&item.createdById===(account.userId||account.id)&&(!account.storeRole||(item.audience==='pdv'&&item.pdvIds.every(id=>account.storeIds.includes(id)))));

export function canReadResults(user){
 if(user.convenios==='pdv')return false;
 return announcementRole(user)==='manager'||(user.announcementResults??canPublishAnnouncements(user));
}
