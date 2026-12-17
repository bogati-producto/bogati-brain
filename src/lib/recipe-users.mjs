import {surveyRoles} from './survey-access.mjs';
import {randomUUID} from 'node:crypto';
import {accountName,horecaPermission,matchesPassword,passwordRecord,recipeSession} from './recipe-auth.mjs';
import {RecipeError} from './recipe-errors.mjs';
import {managesRecipeExports} from './recipe-export-access.mjs';
import {pdvDirectory,convenioAccountFields,convenioIdentity,conveniosEnabled} from './convenio-directory.mjs';
import {canUseDevelopment} from './development-access.mjs';
import {crmRole,crmRoles,crmCampaigns} from './horeca-crm-access.mjs';
import {announcementRole,announcementRoles} from './announcement-access.mjs';

export const accountEmail=value=>typeof value==='string'?value.trim().toLowerCase():'';
const roles=new Set(['admin','viewer']);
const assert=(condition,message,status)=>{if(!condition)throw new RecipeError(message,status);};
const validPassword=password=>typeof password==='string'&&password.length>=8&&password.length<=200&&password.trim().length>0;
const validPhone=phone=>typeof phone==='string'&&/^\+?[\d ().-]{7,30}$/.test(phone.trim())&&phone.replace(/\D/g,'').length>=7;
const validEmail=email=>email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const credentials=password=>({password:passwordRecord(password),credentialVersion:randomUUID()});

export function publicUsers(access){
 return (access.users||[]).map(user=>{
  const {id,email,phone,role,canChangePassword,horeca}=user;
  const convenio=convenioIdentity(user);
  return {id,email,...(user.surveyRole?{surveyRole:user.surveyRole}:{}),...(user.developmentReadOnly?{developmentReadOnly:true}:{}),...(user.announcementResults!==undefined?{announcementResults:user.announcementResults}:{}),...(user.storeRole?{storeRole:user.storeRole,storeIds:user.storeIds}:{}),name:accountName(user),lastLoginAt:user.lastLoginAt||null,createdAt:user.createdAt||null,phone,role,canChangePassword,announcementRole:announcementRole(user),...(canUseDevelopment(user)?{development:true}:{}),...(crmRole(user)!=='none'?{crmRole:crmRole(user),crmCampaigns:crmCampaigns(user)}:{}),canExportRecipes:user.canExportRecipes===true,horeca:horecaPermission(horeca),...(conveniosEnabled()&&convenio.convenios!=='none'?convenio:{})};
 });
}

export function checkAccountPassword(email,password,access){
 if(!access)return null;
 const user=access.users?.find(u=>u.email===accountEmail(email));
 const valid=matchesPassword(password,user?.password||access.admin||access);
 return user&&valid?{secret:access.secret,role:user.role,user}:null;
}

export function changeRecipeUsers(access,body,request,directory){
 const session=recipeSession(request,access);
 assert(session,'Ingresa nuevamente para continuar.',401);
 const users=access.users||[];
 if(body.action==='changeOwnPassword'){
  const current=users.find(user=>user.id===session.userId);
  assert(current?.canChangePassword,'El cambio de contraseña no está habilitado para tu cuenta.',403);
  assert(matchesPassword(body.currentPassword,current.password),'La contraseña actual es incorrecta.',403);
  assert(validPassword(body.password),'Usa una contraseña de 8 a 200 caracteres.');
  return {...access,users:users.map(user=>user.id===current.id?{...user,...credentials(body.password)}:user)};
 }
 assert(session.role==='admin','Solo Edición puede administrar usuarios.',403);
 const target=users.find(u=>u.id===body.id);
 if(body.storeRole!==undefined||target?.storeRole){
  assert(managesRecipeExports(session),'Solo Coordinación de Producto gestiona estas cuentas.',403);
  if(body.action!=='resetUserPassword'){
   assert(['createUser','updateUser'].includes(body.action)&&['','manager','zonal'].includes(body.storeRole),'Selecciona un cargo válido.');
   if(body.storeRole){
    assert(target?.email!=='producto@bogati.ec'&&accountEmail(body.email)!=='producto@bogati.ec','Conserva la cuenta de Producto.');
    const places=directory??pdvDirectory();
    assert(conveniosEnabled()&&Array.isArray(body.storeIds)&&body.storeIds.length&&body.storeIds.every(id=>places.some(p=>p.id===id)),'Selecciona al menos un PDV válido.');
    body={...body,role:'viewer',convenios:'none',announcementRole:'publisher'};
   }
  }
 }
 const assignment=body.storeRole===undefined?{}:{storeRole:body.storeRole,storeIds:body.storeRole?[...new Set(body.storeIds)]:[]};
 const announcementPermission={};
 if(body.surveyRole!==undefined){
  assert(managesRecipeExports(session),'Solo Coordinación de Producto asigna permisos de Formularios.',403);
  assert(typeof body.surveyRole==='string'&&Object.hasOwn(surveyRoles,body.surveyRole),'Permiso de Formularios inválido.');
  announcementPermission.surveyRole=body.surveyRole;
 }
 for(const key of ['developmentReadOnly','announcementResults']){
  if(body[key]===undefined)continue;
  assert(managesRecipeExports(session),'Solo Producto administra este permiso.',403);
  assert(typeof body[key]==='boolean','Revisa los permisos del módulo.');
  announcementPermission[key]=body[key];
 }
 if(body.convenios==='pdv'){
  assert(!target?.storeRole||body.storeRole==='','Revisa el tipo de cuenta.');
  Object.assign(announcementPermission,{surveyRole:"none",crmRole:'none',crmCampaigns:false,development:false,developmentReadOnly:false,announcementResults:false});
 }
 if(body.announcementRole!==undefined){
  assert(managesRecipeExports(session),'Solo Coordinación de Producto asigna permisos de Anuncios.',403);
  assert(Object.hasOwn(announcementRoles,body.announcementRole),'Elige un permiso válido para Anuncios.');
  const existing=users.find(user=>user.id===body.id);
  assert(body.announcementRole==='none'||(body.convenios??existing?.convenios)!=='pdv','Las cuentas PDV solo reciben anuncios.');
  announcementPermission.announcementRole=body.announcementRole;
 }
 const crmPermission={};
 if(body.crmRole!==undefined || body.crmCampaigns!==undefined){
  assert(managesRecipeExports(session),'Solo Producto administra los permisos del CRM.',403);
  assert(crmRoles.includes(body.crmRole)&&typeof body.crmCampaigns==='boolean','Revisa los permisos del CRM.');
  assert(body.crmRole==='none'||(['basic','edit'].includes(body.horeca)&&body.convenios!=='pdv'),'Habilita Horeca para una cuenta interna antes de asignar el CRM.');
  Object.assign(crmPermission,{crmRole:body.crmRole,crmCampaigns:body.crmRole!=='none'&&body.crmCampaigns});
 }
 const developmentPermission=body.development===undefined?{}:{development:body.development};
 if(body.development!==undefined){
  assert(managesRecipeExports(session),'Solo Coordinación de Producto administra el acceso a Desarrollo de Producto.',403);
  assert(typeof body.development==='boolean','Revisa el permiso de Desarrollo de Producto.');
 }
 if(body.canExportRecipes!==undefined){
  assert(managesRecipeExports(session),'Solo la cuenta de Producto puede autorizar descargas de recetas.',403);
  assert(typeof body.canExportRecipes==='boolean','Revisa el permiso de exportación.');
 }
 const exportPermission=body.canExportRecipes===undefined?{}:{canExportRecipes:body.canExportRecipes};
 if(body.horeca!==undefined)assert(['none','basic','edit'].includes(body.horeca),'Elige un permiso válido para Horeca.');

 function identity(previous){
  if((body.convenios??previous?.convenios)==='pdv'){
   const pdvName=(directory??pdvDirectory()).find(row=>row.id===(body.pdvId??previous?.pdvId))?.name;
   assert(pdvName,'Selecciona un punto de venta válido.');
   return {pdvName,name:null};
  }
  if(previous&&body.name===undefined&&previous.convenios!=='pdv')return {};
  const name=typeof body.name==='string'?body.name.trim().replace(/\s+/g,' '):'';
  assert(name.length<=90&&/\p{L}/u.test(name),'Ingresa el nombre de la persona.');
  return {name,pdvName:null};
 }
 if(body.action==='createUser'){
  const email=accountEmail(body.email);
  assert(validEmail(email)&&validPhone(body.phone),'Ingresa un correo y un teléfono válidos.');
  assert(roles.has(body.role)&&typeof body.canChangePassword==='boolean','Revisa el rol y el permiso de contraseña.');
  assert(validPassword(body.password),'Usa una contraseña de 8 a 200 caracteres.');
  assert(!users.some(user=>user.email===email),'Ya existe un usuario con ese correo.',409);
  const convenio=convenioAccountFields(body,directory);
  return {...access,users:[...users,{id:randomUUID(),...identity(),...assignment,createdAt:new Date().toISOString(),email,phone:body.phone.trim(),role:body.role,canChangePassword:body.canChangePassword,horeca:horecaPermission(body.horeca),...convenio,...exportPermission,...developmentPermission,...crmPermission,...announcementPermission,...credentials(body.password)}]};
 }
 const current=users.find(user=>user.id===body.id);
 assert(current,'Usuario no encontrado.',404);
 let changes;
 if(body.action==='updateUser'){
  assert(validPhone(body.phone)||(body.phone===''&&!current.phone),'Ingresa un teléfono válido.');
  assert(roles.has(body.role)&&typeof body.canChangePassword==='boolean','Revisa el rol y el permiso de contraseña.');
  assert(current.id!==session.userId||body.role===session.role,'Pide a otro editor que cambie tu rol.',409);
  changes={...identity(current),phone:body.phone.trim(),role:body.role,canChangePassword:body.canChangePassword,horeca:body.horeca??horecaPermission(current.horeca),...convenioAccountFields(body,directory)};
  Object.assign(changes,assignment,exportPermission,developmentPermission,crmPermission,announcementPermission);
  if(changes.convenios==='pdv')changes.announcementRole='none';
  if(current.role!==body.role)changes.credentialVersion=randomUUID();
 }else if(body.action==='resetUserPassword'){
  assert(validPassword(body.password),'Usa una contraseña de 8 a 200 caracteres.');
  changes=credentials(body.password);
 }else{
  throw new RecipeError('Acción de acceso desconocida.');
 }
 return {...access,users:users.map(user=>user.id===current.id?{...user,...changes}:user)};
}
