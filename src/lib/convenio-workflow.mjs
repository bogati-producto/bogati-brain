import {randomUUID} from 'node:crypto';
import {RecipeError} from './recipe-errors.mjs';
import {validateRecipePhoto} from './recipe-photo.mjs';
import {availabilityAt,billingModes,offerAvailability,offerClock,offerGroups,offerMediaUrl,offerTypes,redemptionScopes} from './convenio-display.mjs';

const assert=(condition,message,status=400)=>{if(!condition)throw new RecipeError(message,status);};
const canDraft=state=>state==='draft'||state==='returned';
const canRevise=state=>['approved','sent','confirmed'].includes(state);
const owner=(record,actor)=>actor.convenios==='coordinator'||record.author===actor.email;
const latest=record=>record.versions.at(-1);
const str=(value,max,field)=>{
 if(value==null)return '';
 assert(typeof value==='string'&&value.trim().length<=max,'Revisa el campo '+field+'.');
 return value.trim();
};
const safeDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const safeTime=value=>/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
function media(value,field){
 const url=str(value,500,field);
 if(!url)return '';
 const link=offerMediaUrl(url);
 assert(link,'Ingresa un enlace HTTPS válido para '+field+'.');
 return link;
}
function pdvSelection(ids,pdvs){
 assert(Array.isArray(ids)&&ids.length<=pdvs.length,'Selecciona los PDV del directorio.');
 const allowed=new Set(pdvs.map(pdv=>pdv.id));
 assert(ids.every(id=>allowed.has(id)),'Uno de los PDV seleccionados no está en el directorio.');
 return [...new Set(ids)];
}
function schedule(data,pdvs){
 return {
  pdvIds:pdvSelection(data.pdvIds??[],pdvs),
  startsOn:str(data.startsOn,10,'Fecha de inicio'),endsOn:str(data.endsOn,10,'Fecha de fin'),
  opens:str(data.opens,5,'Hora de inicio'),closes:str(data.closes,5,'Hora de cierre'),
 };
}
const checkoutSteps={
 gift:'Ingresa el código de la tarjeta y verifica que el descuento se aplique al total de la factura.',
 pick:'Selecciona el producto indicado, ingresa el código impreso y verifica el descuento antes de facturar.',
 discount:'Registra la compra, aplica el descuento configurado en el POS y verifica el total antes de facturar.',
 consumption:'Pide la cédula, verifica la vigencia y el saldo en el POS y factura en cero el consumo cubierto.',
};
function consumptionBeneficiaries(value){
 const rows=value??[];
 assert(Array.isArray(rows),'Revisa la lista de beneficiarios.');
 const entries=rows.map(row=>({name:str(row?.name,160,'Nombre del beneficiario'),cedula:str(row?.cedula,32,'Cédula del beneficiario')}))
  .filter(entry=>entry.name||entry.cedula);
 const cedulas=new Set();
 for(const entry of entries){
  if(!entry.cedula)continue;
  assert(/^\d+$/.test(entry.cedula),'Escribe las cédulas solo con números.');
  assert(!cedulas.has(entry.cedula),'Hay una cédula repetida en los beneficiarios de esta orden.');
  cedulas.add(entry.cedula);
 }
 return entries;
}
function draftDetails(data,pdvs,coordinator,{requester,previous,copiedArtwork}){
 assert(data&&typeof data==='object','Falta la ficha.');
 const title=str(data.title,150,'Nombre');
 assert(title,'Escribe el nombre de la ficha.');
 assert(offerTypes.includes(data.type),'Elige el tipo de beneficio.');
 const benefits=data.benefits??[];
 assert(Array.isArray(benefits)&&benefits.length<=20,'Puedes incluir hasta 20 beneficios por ficha.');
 const structured=data.format===2;
 if(structured)assert(['Convenio','Promoción'].includes(data.type),'Elige la clase de ficha.');
 const entries=benefits.map((value,index)=>{
  const benefit=value??{};
  const fields={
   title:str(benefit.title,160,'Beneficio'),products:str(benefit.products,350,'Productos incluidos'),
   code:str(benefit.code,80,'Código de caja'),validation:str(benefit.validation,600,'Qué pedir al cliente'),
   charge:str(benefit.charge,160,'Cobro al cliente'),reimbursement:str(benefit.reimbursement,160,'Reembolso al PDV'),
   instructions:str(benefit.instructions,1600,'Pasos en caja'),
   exampleUrl:media(benefit.exampleUrl,'el ticket de ejemplo'),tutorialUrl:media(benefit.tutorialUrl,'el tutorial'),
  };
  if(!structured){
   if(data.type==='Gift Card'&&!coordinator){
    const existing=previous?.type==='Gift Card'?previous.benefits[index]?.code||'':'';
    assert(!fields.code||fields.code===existing,'Solo Coordinación de Producto puede definir el código de Gift Card.',403);
    fields.code=existing;
   }
   return fields;
  }
  const mode=benefit.mode||'';
  assert(!mode||Object.hasOwn(billingModes,mode),'Elige una modalidad de facturación válida.');
  const id=str(benefit.id,80,'Identificador del beneficio')||randomUUID();
  const lockedCode=previous?.format===2?previous.benefits.find(item=>item.id===id&&item.mode==='gift')?.code||'':
   previous?.type==='Gift Card'&&id==='legacy-'+index?previous.benefits[index]?.code||'':'';
  if(mode==='gift'&&!coordinator){
   assert(!fields.code||fields.code===lockedCode,'Solo Coordinación de Producto puede definir el código de Gift Card.',403);
   fields.code=lockedCode;
  }
  if(mode==='discount'||mode==='consumption')fields.code='';
  const scope=mode==='consumption'||benefit.scope==='national'?'national':'selected';
  const discountTarget=mode==='gift'?'invoice':mode==='pick'?'product':mode==='discount'?str(benefit.discountTarget,12,'Aplicación del descuento'):'';
  assert(!discountTarget||['invoice','product'].includes(discountTarget),'Elige si el descuento aplica al total o a un producto.');
  const discountValue=mode==='pick'||mode==='discount'?str(benefit.discountValue,160,'Condición del descuento'):'';
  const redemptionLimit=mode==='pick'?benefit.redemptionLimit??null:null;
  assert(redemptionLimit===null||(Number.isSafeInteger(redemptionLimit)&&redemptionLimit>0),'El máximo de canjes debe ser un número entero mayor que cero.');
  const redemptionScope=redemptionLimit===null?'':str(benefit.redemptionScope,12,'Alcance del límite');
  assert(!redemptionScope||Object.hasOwn(redemptionScopes,redemptionScope),'Elige si el límite de canjes es global o por PDV.');
  if(mode){
   fields.instructions||=checkoutSteps[mode];
   fields.charge||=mode==='consumption'?'$0,00 por el consumo cubierto':'Según el beneficio aplicado en el POS';
  }
  return {...fields,id,mode,scope,discountTarget,
   ...schedule({...benefit,pdvIds:scope==='national'?pdvs.map(pdv=>pdv.id):benefit.pdvIds},pdvs),
   discountValue,
   ...(redemptionLimit===null?{}:{redemptionLimit,redemptionScope}),
   allowance:mode==='consumption'?str(benefit.allowance,160,'Cupo de referencia'):'',
   ...(mode==='consumption'?{beneficiaries:consumptionBeneficiaries(benefit.beneficiaries)}:{}),
  };
 });
 if(structured)assert(new Set(entries.map(entry=>entry.id)).size===entries.length,'Hay beneficios duplicados en la ficha.');
 const terms=structured?{
  format:2,pdvIds:[...new Set(entries.flatMap(benefit=>benefit.pdvIds))],
  startsOn:entries.map(benefit=>benefit.startsOn).filter(Boolean).sort()[0]||'',
  endsOn:entries.map(benefit=>benefit.endsOn).sort().at(-1)||'',opens:'',closes:'',
 }:schedule(data,pdvs);
 const agreement=offerGroups[data.type]==='agreement';
 const coupons=agreement?data.couponQuantity??null:null;
 assert(coupons===null||(Number.isSafeInteger(coupons)&&coupons>0),'Ingresa una cantidad entera de cupones.');
 const retainedArtwork=copiedArtwork??previous?.artwork??'';
 const artwork=agreement?(data.artwork===undefined?retainedArtwork:data.artwork||''):'';
 assert(typeof artwork==='string','Selecciona una imagen para el convenio.');
 return {
  title,type:data.type,partner:structured&&!agreement?'':str(data.partner,120,'Empresa'),requester,
  ...(agreement?{partnerLogoUrl:media(data.partnerLogoUrl,'el logo de la institución'),couponQuantity:coupons,artwork:artwork&&artwork!==retainedArtwork?validateRecipePhoto(artwork):artwork}:{}),
  ...terms,notes:str(data.notes,1500,'Observaciones para TI'),benefits:entries,
 };
}
function validateSchedule(details){
 assert(details.pdvIds.length,'Selecciona al menos un PDV.');
 assert(safeDate(details.startsOn)&&safeDate(details.endsOn)&&details.endsOn>=details.startsOn,'Indica un período de vigencia válido.');
 assert((!details.opens&&!details.closes)||(safeTime(details.opens)&&safeTime(details.closes)&&details.opens<details.closes),'Indica una franja diaria de inicio y cierre válida, o deja ambas horas en blanco.');
}
function validateSubmission(details){
 assert(details.requester,'Indica quién solicita la parametrización.');
 assert(details.benefits.length&&details.benefits.every(benefit=>benefit.title&&benefit.charge&&benefit.instructions),'Cada beneficio necesita un nombre, el cobro al cliente y los pasos de caja.');
 if(details.format!==2){validateSchedule(details);return;}
 assert(details.type!=='Convenio'||details.partner,'Identifica la institución del convenio.');
 const pickCodes=new Set();
 for(const benefit of details.benefits){
  validateSchedule(benefit);
  assert(benefit.mode,'Elige la modalidad de '+benefit.title+'.');
  if(benefit.mode==='discount'||benefit.mode==='pick'){
   assert(benefit.discountTarget&&benefit.discountValue,'Define el descuento de '+benefit.title+'.');
   assert(benefit.discountTarget!=='product'||benefit.products,'Indica el producto de '+benefit.title+'.');
  }
  if(benefit.mode==='pick'){
   if(benefit.redemptionLimit!=null){
    assert(benefit.code,'Ingresa el código de canje de '+benefit.title+'.');
    assert(benefit.redemptionScope,'Indica el alcance del límite de canjes de '+benefit.title+'.');
   }
   if(benefit.code){
    const code=benefit.code.toUpperCase();
    assert(!pickCodes.has(code),'Usa un beneficio por cada código de Pick & Gift en esta ficha.');
    pickCodes.add(code);
   }
  }
  if(benefit.mode==='consumption'){
   assert(benefit.allowance,'Indica el cupo de referencia de '+benefit.title+'.');
   assert(benefit.beneficiaries.every(entry=>entry.name&&entry.cedula),'Completa el nombre y la cédula de cada beneficiario de '+benefit.title+'.');
  }
 }
}
const newVersion=(details,number)=>({number,details,state:'draft',confirmations:[]});

export function changeOffer(record,body,actor,pdvs,now=new Date()){
 const coordinator=actor.convenios==='coordinator';
 assert(coordinator||actor.convenios==='author','Tu cuenta solo puede consultar las promociones de su PDV.',403);
 const at=now.toISOString();
 let next=record?structuredClone(record):null;
 let note='';
 let eventPdvs=[];
 if(body.action==='create'){
  let copiedArtwork;
  if(body.copyArtwork===true){
   assert(record&&owner(record,actor),'No encontramos esa ficha.',404);
   assert(record.revision===body.revision,'Otra persona guardó esta ficha. Actualiza antes de continuar.',409);
   copiedArtwork=latest(record).details.artwork;
  }else assert(!record,'Esa ficha ya existe.',409);
  next={id:randomUUID(),author:actor.email,revision:0,activity:[],versions:[newVersion(draftDetails(body.details,pdvs,coordinator,{requester:actor.email,copiedArtwork}),1)]};
 }else{
  assert(next&&owner(next,actor),'No encontramos esa ficha.',404);
  assert(next.revision===body.revision,'Otra persona guardó esta ficha. Actualiza antes de continuar.',409);
  const version=latest(next);
  switch(body.action){
   case 'save':
   case 'submit':
    assert(canDraft(version.state),'Esta versión está en revisión o aprobada.',409);
    assert(version.details.format!==2||body.details?.format===2,'Actualiza la ficha para continuar.',409);
    version.details=draftDetails(body.details,pdvs,coordinator,{requester:next.author,previous:version.details});
    if(body.action==='submit'){
     validateSubmission(version.details);
     version.state='review';
    }
    break;
   case 'setGiftCode': {
    assert(coordinator,'Solo Coordinación de Producto puede definir el código de Gift Card.',403);
    assert(version.state==='review'&&version.details.format===2,'La ficha debe estar en revisión.',409);
    const benefit=version.details.benefits.find(entry=>entry.id===body.benefitId&&entry.mode==='gift');
    assert(benefit,'No encontramos esa Gift Card.',404);
    benefit.code=str(body.code,80,'Código de Gift Card');
    assert(benefit.code,'Ingresa el código de Gift Card.');
    break;
   }
   case 'return':
   case 'approve':
    assert(coordinator,'Solo Coordinación de Producto puede revisar.',403);
    assert(version.state==='review','Esta versión ya no está en revisión.',409);
    if(body.action==='return'){
     note=str(body.note,600,'Motivo de devolución');
     assert(note,'Indica qué debe corregir el equipo.');
    }
    if(body.action==='approve'&&version.details.format===2){
     assert(version.details.benefits.every(benefit=>benefit.mode!=='gift'||benefit.code),'Asigna el código de cada Gift Card antes de aprobar.');
    }
    version.state=body.action==='approve'?'approved':'returned';
    break;
   case 'sent':
    assert(coordinator,'Solo Coordinación de Producto registra el envío a TI.',403);
    assert(version.state==='approved','Aprueba la ficha antes de registrar el envío.',409);
    note=str(body.note,300,'Referencia del correo');
    version.state='sent';
    break;
   case 'confirm': {
    assert(coordinator,'Solo Coordinación de Producto registra la confirmación de TI.',403);
    assert(version.state==='sent'||version.state==='confirmed','Registra el correo enviado a TI primero.',409);
    assert(Array.isArray(body.pdvIds)&&body.pdvIds.length<=version.details.pdvIds.length,'Selecciona los PDV que TI confirmó.');
    const targets=new Set(version.details.pdvIds);
    const confirmed=new Set(version.confirmations.map(entry=>entry.pdvId));
    const ids=[...new Set(body.pdvIds)];
    assert(ids.length&&ids.every(id=>targets.has(id)),'Selecciona solo PDV incluidos en la versión aprobada.');
    eventPdvs=ids.filter(id=>!confirmed.has(id));
    assert(eventPdvs.length,'Los PDV seleccionados ya están confirmados.',409);
    note=str(body.note,600,'Referencia de confirmación');
    version.confirmations.push(...eventPdvs.map(pdvId=>({pdvId,at,actor:actor.email})));
    version.state='confirmed';
    break;
   }
   case 'revise':
    assert(canRevise(version.state),'Completa la revisión de esta versión primero.',409);
    next.versions.push(newVersion(structuredClone(version.details),version.number+1));
    break;
   default: throw new RecipeError('Acción desconocida.');
  }
 }
 next.revision++;
 next.updatedAt=at;
 next.activity.unshift({action:body.action,version:latest(next).number,at,actor:actor.email,note,pdvIds:eventPdvs});
 return next;
}

export function staffOffers(records,actor){
 return records.filter(record=>owner(record,actor)).map(record=>{
  const {versions,...rest}=record;
  const current=versions.at(-1);
  return {...rest,current:{...current,details:{...current.details,requester:record.author}},hasPublished:versions.some(version=>version.confirmations.length>0)};
 });
}

function offerSnapshot(record,version,availability,publishedAt,benefits=version.details.benefits,schedule=version.details){
 const {title,type,partner,partnerLogoUrl,couponQuantity,artwork,format}=version.details;
 const {startsOn,endsOn,opens,closes}=schedule;
 const visual={...(partnerLogoUrl?{partnerLogoUrl}:{}),...(artwork?{artwork}:{}),...(couponQuantity?{couponQuantity}:{})};
 return {id:record.id,version:version.number,details:{title,type,partner,...visual,...(format===2?{format}:{}),startsOn,endsOn,opens,closes,benefits},availability,publishedAt};
}

function publishedForPdv(record,pdvId,clock){
 const {date,time}=clock;
 for(const version of record.versions.toReversed()){
  const {details}=version;
  if(!version.confirmations.length||date<details.startsOn)continue;
  const effective=date>details.startsOn||!details.opens||time>=details.opens;
  if(!details.pdvIds.includes(pdvId)){
   if(effective)break;
   continue;
  }
  const confirmation=version.confirmations.find(entry=>entry.pdvId===pdvId);
  if(!confirmation)continue;
  if(details.format===2){
   const started=details.benefits.filter(benefit=>benefit.pdvIds.includes(pdvId)&&date>=benefit.startsOn);
   if(!started.length)continue;
   const live=started.map(benefit=>publishedBenefit(benefit,availabilityAt(benefit,clock)))
    .filter(benefit=>benefit.availability.status!=='expired');
   if(!live.length)break;
   return offerSnapshot(record,version,preferredAvailability(live),confirmation.at,live);
  }
  const availability=availabilityAt(details,clock);
  if(availability.status==='expired')break;
  return offerSnapshot(record,version,availability,confirmation.at);
 }
 return null;
}

function publishedBenefit(benefit,availability){
 const snapshot={...benefit,availability};
 delete snapshot.pdvIds;
 delete snapshot.beneficiaries;
 return snapshot;
}

const preferredAvailability=benefits=>benefits.find(benefit=>benefit.availability.status==='active')?.availability||benefits[0].availability;
const newestFirst=(a,b)=>b.publishedAt.localeCompare(a.publishedAt);

export function pdvOffers(records,pdvId,now=new Date()){
 const clock=offerClock(now);
 return records.map(record=>publishedForPdv(record,pdvId,clock)).filter(Boolean).sort(newestFirst);
}

export function activeStaffOffers(records,directory,now=new Date()){
 const clock=offerClock(now);
 const pdvs=new Map(directory.map(pdv=>[pdv.id,pdv.name]));
 return records.flatMap(record=>{
  const confirmed=new Set(record.versions.flatMap(version=>version.confirmations.map(entry=>entry.pdvId)));
  const versions=new Map();
  for(const pdvId of confirmed){
   const name=pdvs.get(pdvId);
   if(!name)continue;
   const published=publishedForPdv(record,pdvId,clock);
   if(!published)continue;
   const group=versions.get(published.version);
   if(group){
    group.locations.push(name);
    if(published.publishedAt>group.publishedAt)group.publishedAt=published.publishedAt;
   }else{
    versions.set(published.version,{...published,locations:[name]});
   }
   if(published.details.format===2){
    const combined=versions.get(published.version);
    if(!group)combined.details={...published.details,benefits:[]};
    for(const benefit of published.details.benefits){
     const prior=combined.details.benefits.find(item=>item.id===benefit.id);
     if(prior)prior.locations.push(name);
     else combined.details.benefits.push({...benefit,locations:[name]});
    }
    combined.availability=preferredAvailability(combined.details.benefits);
   }
  }
  return [...versions.values()].map(offer=>({...offer,locations:offer.locations.sort((a,b)=>a.localeCompare(b,'es'))}));
 }).sort(newestFirst);
}

export function expiredStaffOffers(records,directory,now=new Date()){
 const names=new Map(directory.map(pdv=>[pdv.id,pdv.name]));
 return records.flatMap(record=>record.versions.flatMap(version=>{
  if(version.confirmations.length===0)return [];
  const separate=version.details.format===2;
  return (separate?version.details.benefits:[version.details]).flatMap(terms=>{
   const availability=offerAvailability(terms,now);
   if(availability.status!=='expired')return [];
   const validConfirmations=version.confirmations.filter(({pdvId,at})=>terms.pdvIds.includes(pdvId)&&offerAvailability(terms,new Date(at)).status!=='expired');
   if(validConfirmations.length===0)return [];
   const pdvs=validConfirmations.map(({pdvId})=>({id:pdvId,name:names.get(pdvId)||pdvId.replaceAll('-',' ').toUpperCase()}));
   pdvs.sort((a,b)=>a.name.localeCompare(b.name,'es'));
   const snapshot=offerSnapshot(record,version,availability,validConfirmations[0].at,separate?[publishedBenefit(terms,availability)]:version.details.benefits,terms);
   return [{...snapshot,pdvs,...(separate?{archiveKey:terms.id}:{})}];
  });
 })).sort((a,b)=>b.details.endsOn.localeCompare(a.details.endsOn)||newestFirst(a,b));
}
