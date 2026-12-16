import {RecipeError} from './recipe-errors.mjs';
import {announcementDestinationUrl} from './announcement-destinations.mjs';
import {canReadResults,canManageAnnouncement,canPublishAnnouncements} from './announcement-access.mjs';

export const announcementStyles=[
 ['Atardecer','#9e340f','#d85a18'],['Frambuesa','#891b48','#bf315d'],
 ['Océano','#123f7d','#2261a8'],['Esmeralda','#07574c','#138474'],
 ['Lavanda','#4d2786','#7848b9'],['Caramelo','#753b1b','#b76a2c'],
 ['Cobalto','#232d94','#4759d2'],['Coral','#9f2940','#cb5231'],
 ['Bosque','#25522d','#558137'],['Grafito','#263243','#4c6075'],
];
export const announcementAudiences={all:'Todo el equipo',internal:'Equipo interno',commercial:'Comercial',horeca:'Horeca',pdv:'PDV seleccionados'};
export const newAnnouncements=()=>({items:[],receipts:{}});

function matches(item,user){
 if(item.audience==='pdv')return user.convenios==='pdv'&&item.pdvIds.includes(user.pdvId);
 if(item.audience==='internal')return Boolean(user.userId||user.id)&&user.convenios!=='pdv';
 if(item.audience==='commercial')return user.convenios!=='pdv'&&(['author','coordinator'].includes(user.convenios)||['basic','edit'].includes(user.horeca));
 if(item.audience==='horeca')return user.convenios!=='pdv'&&['basic','edit'].includes(user.horeca);
 return item.audience==='all';
}

const started=(item,now)=>item.startsAt<=now;
const active=(item,now)=>started(item,now)&&!item.archivedAt&&(!item.endsAt||now<item.endsAt);
const canSee=(item,user)=>user.storeRole&&item.audience==='pdv'
 ?item.pdvIds.some(id=>user.storeIds.includes(id))
 :matches(item,user)||Boolean(!user.storeRole&&user.userId&&item.createdById===user.userId);
const receipt=(state,item,id)=>state.receipts[item.id]?.[id];
const fail=(message,status=400)=>{throw new RecipeError(message,status);};
const field=(value,label,max,required=false)=>{
 const clean=typeof value==='string'?value.trim():'';
 if(clean.length>max||(required&&!clean))fail('Revisa el campo '+label+'.');
 return clean;
};
function date(value,fallback){
 if(!value)return fallback;
 if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))fail('Revisa la fecha y hora.');
 return new Date(value).toISOString();
}

export function announcementView(state,session,users,directory,now,manage=false){
 const managing=manage&&(canPublishAnnouncements(session)||canReadResults(session));
 const visible=state.items.filter(item=>canSee(item,session));
 const nextChangeAt=visible.filter(item=>!item.archivedAt)
  .flatMap(item=>[item.startsAt,item.endsAt]).filter(date=>date&&date>now).sort()[0];
 const items=state.items.filter(item=>managing?(canManageAnnouncement(session,item)||(canReadResults(session)&&!canPublishAnnouncements(session)&&started(item,now)&&canSee(item,session))):(started(item,now)&&canSee(item,session)))
  .sort((a,b)=>Number(b.priority)-Number(a.priority)||b.startsAt.localeCompare(a.startsAt)||b.createdAt.localeCompare(a.createdAt));
 return {canReadResults:canReadResults(session),canPublish:canPublishAnnouncements(session),nextChangeAt,items:items.map(item=>{
  const result={...item,active:active(item,now),receivedAt:receipt(state,item,session.userId)?.at};
  if(session.storeRole)result.pdvIds=item.pdvIds.filter(id=>session.storeIds.includes(id));
  if(!managing||!canReadResults(session))return result;
  const grouped=new Map();
  for(const user of users.filter(user=>matches(item,user))){
   const key=item.audience==='pdv'?user.pdvId:user.id;
   const entry=grouped.get(key)||{id:key,label:item.audience==='pdv'?(directory.find(row=>row.id===key)?.name||key):user.pdvName||user.name||user.email};
   const confirmation=receipt(state,item,user.id);
   if(confirmation&&(!entry.at||confirmation.at<entry.at))Object.assign(entry,confirmation);
   grouped.set(key,entry);
  }
  if(item.audience==='pdv')for(const id of item.pdvIds){
   if(!grouped.has(id))grouped.set(id,{id,label:directory.find(row=>row.id===id)?.name||id,noAccount:true});
  }
  return {...result,recipients:[...grouped.values()]};
 })};
}

export function applyAnnouncement(state,action,session,directory,now){
 const prior=state.items.find(row=>row.id===action.id);
 if(action.type==='receive'){
  if(!session.userId||!prior||!started(prior,now)||!canSee(prior,session))fail('Anuncio no disponible.',404);
  if(prior.bannerVersion!==action.bannerVersion)fail('El anuncio cambió. Ábrelo de nuevo para confirmar.',409);
  const receipts=state.receipts[prior.id]||={};
  receipts[session.userId]||={at:now,by:session.email};
  return;
 }
 if(!canPublishAnnouncements(session))fail('Tu cuenta no puede publicar anuncios.',403);
 if(prior&&!canManageAnnouncement(session,prior))fail('Anuncio no disponible para tu cuenta.',404);
 if(action.type==='archive'){
  if(!prior)fail('Anuncio no disponible.',404);
  prior.archivedAt||=now;
  return;
 }
 if(action.type!=='save')fail('Acción de anuncio inválida.');
 if(action.id&&(!prior||prior.archivedAt))fail('Anuncio no disponible para edición.',404);
 if(prior&&prior.version!==action.version)fail('El anuncio cambió. Actualiza la lista y vuelve a abrirlo.',409);
 const title=field(action.title,'título',90,true),message=field(action.message,'mensaje',300,true);
 if(session.storeRole&&(action.audience!=='pdv'||!Array.isArray(action.pdvIds)||action.pdvIds.some(id=>!session.storeIds.includes(id))))fail('Solo puedes anunciar a los PDV asignados.',403);
 if(!Object.hasOwn(announcementAudiences,action.audience))fail('Elige los destinatarios.');
 const pdvIds=action.audience==='pdv'&&Array.isArray(action.pdvIds)?[...new Set(action.pdvIds)]:[];
 if(action.audience==='pdv'&&(!pdvIds.length||!pdvIds.every(id=>directory.some(row=>row.id===id))))fail('Selecciona PDV del directorio.');
 const template=action.template;
 if(!Number.isInteger(template)||!announcementStyles[template])fail('Elige una plantilla.');
 const {colorStart,colorEnd}=action;
 if(![colorStart,colorEnd].every(color=>typeof color==='string'&&/^#[a-f\d]{6}$/i.test(color)))fail('Revisa los colores.');
 const buttonLabel=field(action.buttonLabel,'texto del botón',35);
 const destination=action.destination?(announcementDestinationUrl(action.destination.type,action.destination.id)
  ?{type:action.destination.type,id:action.destination.id}:fail('Selecciona un registro de Bogati Brain.')):null;
 const buttonUrl=destination?announcementDestinationUrl(destination.type,destination.id):field(action.buttonUrl,'enlace',1800);
 if(Boolean(buttonLabel)!==Boolean(buttonUrl))fail('Completa el texto y el enlace del botón.');
 if(buttonUrl&&!destination){
  let url;
  try{url=new URL(buttonUrl);}catch{fail('Escribe un enlace completo que empiece por https:// o http://.');}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password)fail('Usa un enlace HTTP o HTTPS sin credenciales.');
 }
 const startsAt=date(action.startsAt,prior?.startsAt||now),endsAt=date(action.endsAt,null);
 if(endsAt&&endsAt<=startsAt)fail('El fin debe ser posterior al inicio.');
 const content={title,message,audience:action.audience,pdvIds,template,colorStart,colorEnd,buttonLabel,buttonUrl,destination,
  priority:action.priority===true,startsAt,endsAt};
 if(prior){
  const ids=[...pdvIds].sort().join(','),previousIds=[...prior.pdvIds].sort().join(',');
  if(['title','message','audience','buttonLabel','buttonUrl'].some(key=>prior[key]!==content[key])||ids!==previousIds){
   delete state.receipts[prior.id];
   prior.bannerVersion=crypto.randomUUID();
  }
  Object.assign(prior,content,{version:crypto.randomUUID()});
 }else{
  state.items.push({id:crypto.randomUUID(),version:crypto.randomUUID(),bannerVersion:crypto.randomUUID(),createdAt:now,createdById:session.userId,createdByName:session.name,...content});
 }
}
