export const offerTypes=['Convenio','Promoción','Descuento','Gift Card','Pick & Gift'];
export const offerGroups={Convenio:'agreement','Gift Card':'agreement','Pick & Gift':'agreement','Promoción':'promotion',Descuento:'discount'};
export const billingModes={gift:'Gift Card',pick:'Pick & Gift',discount:'Descuento directo',consumption:'Orden de consumo'};
export const benefitEmojis=[['🥉','Bronce'],['🥈','Plata'],['🥇','Oro'],['💎','Platino'],['🎁','Regalo'],['🍦','Helado'],['🧇','Waffle'],['☕','Café'],['🏷️','Descuento'],['🎟️','Cupón'],['⭐','Destacado']];
export const redemptionScopes={global:'Global · Compartido entre todos los PDV participantes',pdv:'Por PDV · Cada local tiene su propio límite'};
export function formatRedemptionLimit(benefit){
 const {redemptionLimit,redemptionScope}=benefit;
 if(!redemptionLimit||!Object.hasOwn(redemptionScopes,redemptionScope))return '';
 const count=redemptionLimit+' '+(redemptionLimit===1?'canje':'canjes');
 return redemptionScope==='pdv'?count+' por PDV':count+' en total'+(benefit.scope==='national'?' a nivel nacional (límite compartido entre todos los PDV)':' para este código entre los PDV participantes');
}
export const billingActions={gift:'Ingresa el código de la tarjeta',pick:'Ingresa el código y selecciona el producto',discount:'Aplica el descuento en factura',consumption:'Busca por cédula en el POS'};
const legacyModes={'Gift Card':'gift','Pick & Gift':'pick','Promoción':'discount',Descuento:'discount'};
export const caseType=details=>offerGroups[details.type]==='agreement'?'Convenio':'Promoción';
export function benefitMode(details,benefit){
 if(benefit.mode!==undefined)return benefit.mode;
 const legacyOrder=details.type==='Gift Card'&&[benefit.title,details.title].some(title=>searchable(title).startsWith('orden de consumo'));
 return legacyOrder?'consumption':legacyModes[details.type]??'';
}
export function editableOffer(details){
 if(details.format===2)return details;
 const {pdvIds,startsOn,endsOn,opens,closes}=details;
 return {...details,format:2,type:caseType(details),benefits:details.benefits.map((benefit,index)=>{
  const mode=benefitMode(details,benefit);
  return {...benefit,id:'legacy-'+index,mode,startsOn,endsOn,opens,closes,pdvIds,
   scope:mode==='consumption'?'national':'selected',discountTarget:details.type==='Descuento'&&benefit.products?'product':'',
   discountValue:mode==='pick'?benefit.charge:mode==='discount'?benefit.title:'',
  };
 })};
}
export const offerStates={draft:'Borrador',review:'En revisión',returned:'Devuelta',approved:'Aprobada',sent:'Enviada a TI',confirmed:'Confirmada en caja'};
export const offerEvents={create:'Borrador creado',save:'Borrador guardado',submit:'Enviada a revisión',return:'Devuelta con observaciones',approve:'Aprobada por Producto',sent:'Correo enviado a TI',confirm:'Activación de TI registrada',revise:'Nueva versión',setGiftCode:'Código de Gift Card guardado',archive:'Ficha archivada',restore:'Ficha restaurada',delete:'Borrador eliminado'};
offerEvents.editCheckoutGuide='Guía de caja actualizada';

export function unsubmittedOffer(record){
 const version=record.current??record.versions.at(-1);
 return version.number===1&&version.state==='draft'&&!version.confirmations.length&&
  !record.activity.some(event=>event.action==='submit');
}

export const searchable=word=>String(word??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
export function matchPastedPdvs(text,directory){
 const names=new Map();
 const prefixes=new Set();
 for(const pdv of directory){
  const name=searchable(pdv.name);
  names.set(name,names.has(name)?null:pdv.id);
  prefixes.add(name.split(' ')[0]);
 }
 const ids=new Set();
 const unmatched=new Map();
 let afterZone=false;
 for(const row of text.split(/\r?\n/)){
  const name=row.trim().replace(/^\s*\|/,'').split(/[\t|]/)[0].trim().replace(/^"|"$/g,'');
  const key=searchable(name);
  if(!key||/^[\s:-]+$/.test(key)||['pdv','puntos de venta','local','sucursal','responsable'].includes(key))continue;
  if(/^zona\s+\d+$/.test(key)){afterZone=true;continue;}
  const id=names.get(key);
  if(id)ids.add(id);
  else if(!afterZone||prefixes.has(key.split(' ')[0])||names.has(key))unmatched.set(key,name);
  afterZone=false;
 }
 return {ids:[...ids],unmatched:[...unmatched.values()]};
}

export function duplicateBenefit(benefit,id){
 const copy={...structuredClone(benefit),id,title:''};
 if(benefit.mode==='gift'||benefit.mode==='pick')copy.code='';
 return copy;
}

export function offerMediaUrl(value){
 try{
  const url=new URL(value);
  return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';
 }catch{return '';}
}
const calendar=new Intl.DateTimeFormat('es-EC',{dateStyle:'medium',timeZone:'UTC'});
const months=new Intl.DateTimeFormat('es-EC',{month:'long',year:'numeric',timeZone:'UTC'});
export const formatOfferMonth=month=>months.format(new Date(month+'-01T00:00:00Z'));
export function formatOfferDate(date){
 const parsed=new Date(date+'T00:00:00Z');
 return Number.isNaN(parsed.getTime())?'Por definir':calendar.format(parsed);
}
export const formatOfferHours=details=>details.opens?details.opens+' a '+details.closes:'Todo el día';

const ecuador=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function offerClock(now){
 const {year,month,day,hour,minute}=Object.fromEntries(ecuador.formatToParts(now).map(part=>[part.type,part.value]));
 return {date:year+'-'+month+'-'+day,time:hour+':'+minute};
}

export function offerAvailability(details,now=new Date()){
 return availabilityAt(details,offerClock(now));
}
export function availabilityAt(details,{date,time}){
 if(date<details.startsOn)return {status:'future',label:'Programada'};
 if(date>details.endsOn||(date===details.endsOn&&details.closes&&time>=details.closes))return {status:'expired',label:'Vencida'};
 if(details.opens&&time<details.opens)return {status:'later',label:'Disponible hoy desde las '+details.opens};
 if(details.closes&&time>=details.closes)return {status:'later',label:'Vuelve mañana a las '+details.opens};
 return {status:'active',label:'Disponible ahora'};
}

export function currentPublishedOffer(offer,clock){
 const {details}=offer;
 if(details.format!==2){
  const availability=availabilityAt(details,clock);
  return availability.status==='expired'?null:{...offer,availability};
 }
 const benefits=details.benefits.map(benefit=>({...benefit,availability:availabilityAt(benefit,clock)}))
  .filter(benefit=>benefit.availability.status!=='expired');
 if(!benefits.length)return null;
 const availability=benefits.find(benefit=>benefit.availability.status==='active')?.availability??benefits[0].availability;
 return {...offer,details:{...details,benefits},availability};
}

export function offerEmail(version,pdvs){
 const {details}=version;
 const targets=pdvs.filter(pdv=>details.pdvIds.includes(pdv.id)).map(pdv=>pdv.name);
 const benefits=details.benefits.map(benefit=>{
  const mode=benefitMode(details,benefit);
  const redemption=formatRedemptionLimit(benefit);
  return [
   benefit.title,mode&&'Modalidad: '+billingModes[mode],benefit.products&&'Productos: '+benefit.products,
   benefit.code&&mode!=='consumption'&&(mode==='pick'?'Código de canje: ':'Código de caja: ')+benefit.code,
   redemption&&'Límite de canjes por código: '+redemption,
   benefit.pdvIds&&'Alcance: '+(benefit.scope==='national'?'Nacional':pdvs.filter(pdv=>benefit.pdvIds.includes(pdv.id)).map(pdv=>pdv.name).join(', ')),
   benefit.startsOn&&'Vigencia: '+formatOfferDate(benefit.startsOn)+' al '+formatOfferDate(benefit.endsOn)+' · '+formatOfferHours(benefit),
   benefit.discountTarget&&'Aplica a: '+(benefit.discountTarget==='invoice'?'Total de factura':'Producto específico'),
   benefit.discountValue&&'Condición del descuento: '+benefit.discountValue,
   benefit.allowance&&'Cupo de referencia: '+benefit.allowance,
   benefit.validation&&'Validación: '+benefit.validation,benefit.charge&&'Cobro al cliente: '+benefit.charge,
   benefit.reimbursement&&'Reembolso al PDV: '+benefit.reimbursement,'En caja: '+benefit.instructions,
  ].filter(Boolean).join('\n');
 });
 return {
  subject:(version.number>1?'Modificación V'+version.number+' | ':'Parametrización en ERP y POS | ')+details.title,
  body:[
   'Estimado equipo de TI,','Por favor, parametrizar la siguiente ficha en el ERP y POS de los PDV indicados.',
   ...(version.effectiveAt?['Cambio desde '+version.effectiveAt.replace('T',' ')+' (Ecuador continental)','Motivo: '+version.reason,...(version.changes||[]).map(c=>c.field+': '+c.before+' → '+c.after)]:[]),
   'Solicitud de: '+details.requester,'Nombre: '+details.title,'Clase de ficha: '+caseType(details),
   details.couponQuantity&&'Cupones emitidos: '+details.couponQuantity,
   'PDV participantes:\n'+targets.join('\n'),
   'Vigencia: '+formatOfferDate(details.startsOn)+' al '+formatOfferDate(details.endsOn),
   'Horario diario: '+formatOfferHours(details)+' (hora de Ecuador continental)',
   'Beneficios:\n'+benefits.join('\n\n'),details.notes&&'Observaciones: '+details.notes,
   'Por favor, confirmen la activación por PDV.','Gracias,\nCoordinación de Producto · Bogati',
  ].filter(Boolean).join('\n\n'),
 };
}
