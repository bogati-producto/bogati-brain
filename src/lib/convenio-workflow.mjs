import {makeNotice} from './convenio-alerts.mjs';
import {randomUUID} from 'node:crypto';
import {RecipeError,convenioCodeConflict} from './recipe-errors.mjs';
import {validateRecipePhoto} from './recipe-photo.mjs';
import {availabilityAt,benefitEmojis,benefitMode,billingModes,caseType,offerAvailability,offerClock,offerGroups,offerMediaUrl,offerTypes,redemptionScopes,unsubmittedOffer} from './convenio-display.mjs';
import {campaignScenario,campaignTotals} from './convenio-costing.mjs';

const assert=(condition,message,status=400)=>{if(!condition)throw new RecipeError(message,status);};
const canDraft=state=>state==='draft'||state==='returned';
const canRevise=state=>['approved','sent','confirmed'].includes(state);
const owner=(record,actor)=>actor.convenios==='coordinator'||record.author===actor.email;
const latest=record=>record.versions.at(-1);
function cardCodes(details){
 return details.benefits.flatMap(benefit=>{
  if(!['gift','pick'].includes(benefitMode(details,benefit)))return [];
  const code=benefit.code?.trim().toUpperCase();
  return code?[code]:[];
 });
}
const checkCodes=action=>!['archive','delete','return','revise','editCheckoutGuide'].includes(action);
export function validateOfferCodeRegistry(record,action,readOthers){
 if(!checkCodes(action))return;
 const requested=new Set(cardCodes(latest(record).details));
 if(requested.size&&readOthers().some(other=>other.id!==record.id&&other.versions.some(version=>cardCodes(version.details).some(code=>requested.has(code))))){
  throw convenioCodeConflict();
 }
}
const str=(value,max,field)=>{
 if(value==null)return '';
 assert(typeof value==='string'&&value.trim().length<=max,'Revisa el campo '+field+'.');
 return value.trim();
};
function benefitEmoji(value){
 const emoji=str(value,8,'Emoji del beneficio');
 assert(!emoji||benefitEmojis.some(([option])=>option===emoji),'Selecciona un emoji de la lista.');
 return emoji;
}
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
 const entries=rows.map(row=>({name:str(row?.name,160,'Nombre del beneficiario'),cedula:str(row?.cedula,32,'Cédula del beneficiario'),
  ...(row?.allowance?{allowance:str(row.allowance,40,'Cupo individual')}:{})}))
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
   ...(benefit.emoji!==undefined?{emoji:benefitEmoji(benefit.emoji)}:{}),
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
   allowance:mode==='consumption'||mode==='gift'?str(benefit.allowance,160,'Cupo de referencia'):'',
   ...(benefit.scenario?{scenario:campaignScenario(benefit.scenario)}:{}),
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
  ...terms,notes:str(data.notes,1500,'Observaciones para TI'),checkoutGuide:str(data.checkoutGuide,1600,'Cómo facturar en el POS'),benefits:entries,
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
  }
  if(benefit.mode==='consumption'){
   assert(benefit.allowance,'Indica el cupo de referencia de '+benefit.title+'.');
   assert(benefit.beneficiaries.every(entry=>entry.name&&entry.cedula),'Completa el nombre y la cédula de cada beneficiario de '+benefit.title+'.');
  }
 }
}
function changesBetween(before,after,pdvs){
 const changes=[];
 const add=(field,a,b)=>{if((a??'')!==(b??''))changes.push({field,before:String(a??'—'),after:String(b??'—')})};
 const compare=(a,b,prefix='')=>{
  const labels={title:'Nombre',partner:'Institución',startsOn:'Inicio',endsOn:'Fin',opens:'Apertura',closes:'Cierre',products:'Productos',code:'Código',charge:'Cobro',discountValue:'Descuento',allowance:'Cupo',redemptionLimit:'Límite',reimbursement:'Reembolso',instructions:'Pasos de caja',notes:'Observaciones',mode:'Modalidad',checkoutGuide:'Guía de caja',validation:'Validación',couponQuantity:'Cupones',emoji:'Emoji'};
  for(const [key,label] of Object.entries(labels))add(prefix+label,a[key],b[key]);
  const list=(x,y)=>(x.pdvIds||[]).filter(id=>!y.pdvIds?.includes(id)).map(id=>pdvs.find(p=>p.id===id)?.name||id).join(', ');
  const plus=list(b,a),minus=list(a,b);
  if(plus)add(prefix+'PDV agregados','—',plus);
  if(minus)add(prefix+'PDV retirados',minus,'—');
  if(JSON.stringify(a.beneficiaries||[])!==JSON.stringify(b.beneficiaries||[]))add(prefix+'Beneficiarios',a.beneficiaries?.length||0,(b.beneficiaries?.length||0)+' · lista actualizada');
  if(a.scenario||b.scenario)add(prefix+'Valor de promoción',a.scenario?.value,b.scenario?.value);
 };
 compare(before,after);
 const keyed=d=>new Map(d.benefits.map((b,i)=>[b.id||'legacy-'+i,b]));
 const left=keyed(before),right=keyed(after);
 for(const id of new Set([...left.keys(),...right.keys()])){
  const a=left.get(id),b=right.get(id);
  if(a&&b)compare(a,b,(b.title||'Beneficio')+' · ');
  else add('Beneficio',a?.title,b?.title);
 }
 return changes;
}
function planChange(version,body){
 const reason=str(body.reason,600,'Motivo del cambio');
 assert(reason,'Explica el motivo del cambio.');
 const value=str(body.effectiveAt,16,'Fecha y hora del cambio');
 assert(value.length===16&&value[10]==='T'&&safeDate(value.slice(0,10))&&safeTime(value.slice(11)),'Indica la fecha y hora del cambio en Ecuador continental.');
 version.reason=reason;
 version.effectiveAt=value;
}
export const effectiveMoment=v=>Date.parse(v.effectiveAt+':00-05:00');
const newVersion=(details,number)=>({number,details,state:'draft',confirmations:[]});

export function changeOffer(record,body,actor,pdvs,now=new Date()){
 const coordinator=actor.convenios==='coordinator';
 assert(coordinator||actor.convenios==='author','Tu cuenta solo puede consultar las promociones de su PDV.',403);
 const at=now.toISOString();
 let next=record?structuredClone(record):null;
 let note='';
 let eventPdvs=[];
 let guideEdit;
 function submit(version){
  validateSubmission(version.details);
  eventPdvs=version.details.pdvIds;
  version.state='review';
  if(body.serverPricing)version.costing={at,benefits:version.details.benefits.flatMap(benefit=>{
   const totals=campaignTotals(benefit.scenario,body.serverPricing,benefit.mode);
   return totals?[{id:benefit.id,...totals}]:[];
  })};
 }
 if(body.action==='create'){
  let copiedArtwork;
  if(body.copyArtwork===true){
   assert(record&&owner(record,actor),'No encontramos esa ficha.',404);
   assert(record.revision===body.revision,'Otra persona guardó esta ficha. Actualiza antes de continuar.',409);
   assert(!record.archived,'Restaura la ficha antes de duplicarla.',409);
   copiedArtwork=latest(record).details.artwork;
  }else assert(!record,'Esa ficha ya existe.',409);
  next={id:randomUUID(),author:actor.email,authorName:actor.name,revision:0,activity:[],versions:[newVersion(draftDetails(body.details,pdvs,coordinator,{requester:actor.email,copiedArtwork}),1)]};
  if(body.copyArtwork===true&&body.replica===true)next.replicatedFrom={id:record.id,title:latest(record).details.title};
  if(body.submitNow===true){
   next.activity.push({action:'create',version:1,at,actor:actor.email,actorName:actor.name,note:'',pdvIds:[]});
   submit(latest(next));
  }
 }else{
  assert(next&&owner(next,actor),'No encontramos esa ficha.',404);
  assert(next.revision===body.revision,'Otra persona guardó esta ficha. Actualiza antes de continuar.',409);
  assert(!next.archived||['restore','delete'].includes(body.action),'Restaura la ficha antes de continuar.',409);
  const version=latest(next);
  switch(body.action){
   case 'editCheckoutGuide': {
    assert(coordinator,'Solo Coordinación de Producto puede editar la guía de caja vigente.',403);
    const published=next.versions.find(item=>item.number===body.version);
    assert(published?.confirmations.length,'Esta versión aún no está confirmada en caja.',409);
    const visible=pdvs.some(pdv=>publishedForPdv(next,pdv.id,offerClock(now))?.version===published.number);
    assert(visible,'Esta versión ya no está vigente en caja.',409);
    const details=published.details;
    const checkoutGuide=str(body.checkoutGuide,1600,'Cómo facturar en el POS');
    const notes=body.benefitNotes;
    assert(Array.isArray(notes)&&notes.length===details.benefits.length,'Revisa las notas de los beneficios.');
    const instructions=notes.map(value=>str(value,1600,'Nota por beneficio'));
    const emojis=body.benefitEmojis;
    assert(emojis===undefined||Array.isArray(emojis)&&emojis.length===details.benefits.length,'Revisa los emojis de los beneficios.');
    const icons=emojis?.map(benefitEmoji);
    const agreement=caseType(details)==='Convenio';
    const artwork=body.artwork===undefined?details.artwork:body.artwork===''&&agreement?'':agreement?validateRecipePhoto(body.artwork):details.artwork;
    assert(checkoutGuide||(instructions.every(Boolean)&&instructions.length),'Escribe una guía general o los pasos de cada beneficio.');
    note=str(body.reason,600,'Motivo del cambio');
    assert(note,'Explica el motivo del cambio.');
    guideEdit={version:published.number,changes:[]};
    const set=(field,oldValue,newValue,write)=>{if(oldValue!==newValue){guideEdit.changes.push({field,before:oldValue,after:newValue});write();}};
    if(body.displayTitle!==undefined){
     const display=str(body.displayTitle,150,'Título visible');
     assert(display,'Escribe el título visible.');
     set('Título visible',details.title,display,()=>{details.title=display});
    }
    set('Cómo facturar',details.checkoutGuide||'',checkoutGuide,()=>{details.checkoutGuide=checkoutGuide;});
    details.benefits.forEach((item,i)=>set('Nota · '+(item.title||i+1),item.instructions||'',instructions[i],()=>{item.instructions=instructions[i];}));
    if(icons)details.benefits.forEach((item,i)=>set('Emoji · '+(item.title||i+1),item.emoji||'',icons[i],()=>{item.emoji=icons[i];}));
    if(artwork!==details.artwork){
     guideEdit.changes.push({field:'Arte',before:details.artwork?'Imagen anterior':'Sin imagen',after:artwork?'Imagen actualizada':'Sin imagen'});
     details.artwork=artwork;
    }
    assert(guideEdit.changes.length,'No hay cambios para guardar.');
    break;
   }
   case 'delete':
    assert(unsubmittedOffer(next),'Solo puedes eliminar un borrador que nunca se envió a aprobación.',409);
    // Preserve the revision guard and discard the draft payload without requiring DELETE grants.
    return {id:next.id,revision:next.revision+1,updatedAt:at,deleted:true};
   case 'archive':
   case 'restore':
    assert(coordinator||unsubmittedOffer(next),'Solo Coordinación de Producto puede archivar o restaurar solicitudes enviadas.',403);
    if(body.action==='archive')next.archived={at,actor:actor.email};
    else{
     assert(next.archived,'La ficha ya está fuera de Archivadas.',409);
     delete next.archived;
    }
    break;
   case 'save':
   case 'submit':
    assert(canDraft(version.state),'Esta versión está en revisión o aprobada.',409);
    assert(version.details.format!==2||body.details?.format===2,'Actualiza la ficha para continuar.',409);
    version.details=draftDetails(body.details,pdvs,coordinator,{requester:next.author,previous:version.details});
    if(version.number>1){
     planChange(version,body);
     note=version.reason;
     version.changes=changesBetween(next.versions.at(-2).details,version.details,pdvs);
     const old=new Set();
     for(const v of next.versions.slice(0,-1))for(const c of v.confirmations){
      if(v.details.pdvIds.includes(c.pdvId))old.add(c.pdvId);else old.delete(c.pdvId);
     }
     version.removedIds=[...old].filter(id=>!version.details.pdvIds.includes(id)&&pdvs.some(p=>p.id===id));
    }
    if(body.action==='submit'){
     if(version.number>1){
      const d=version.details;
      assert((d.format===2?d.benefits:[d]).every(b=>version.effectiveAt<b.endsOn+'T'+(b.closes||'24:00')&&offerAvailability(b,now).status!=='expired'),'Actualiza las fechas de los beneficios. El cambio debe entrar antes del cierre.');
     }
     submit(version);
     if(body.approveNow===true){
      assert(coordinator&&version.number>1,'Solo Coordinación puede aprobar directamente una modificación.',403);
      assert(version.details.benefits.every(b=>benefitMode(version.details,b)!=='gift'||b.code),'Asigna el código de la Gift Card.');
      next.activity.unshift({action:'submit',actor:actor.email,actorName:actor.name,at,version:version.number,note,pdvIds:eventPdvs});
      version.state='approved';
     }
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
    assert(Array.isArray(body.pdvIds)&&body.pdvIds.length<=version.details.pdvIds.length+(version.removedIds?.length||0),'Selecciona los PDV que TI confirmó.');
    const targets=new Set([...version.details.pdvIds,...(version.removedIds||[])]);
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
    const source=body.sourceVersion===undefined?version:next.versions.find(v=>v.number===body.sourceVersion);
    assert(source,'No se encontró la versión de origen.');
    const draft=newVersion(structuredClone(source.details),version.number+1);
    draft.sourceVersion=source.number;
    draft.createdBy=actor.name||actor.email;
    draft.createdAt=at;
    next.versions.push(draft);
    break;
   default: throw new RecipeError('Acción desconocida.');
  }
 }
 if(checkCodes(body.action)){
  const codes=cardCodes(latest(next).details);
  if(new Set(codes).size!==codes.length)throw convenioCodeConflict();
 }
 next.revision++;
 next.updatedAt=at;
 next.activity.unshift({actorName:actor.name,action:body.action==='submit'&&body.approveNow===true?'approve':body.action==='create'&&body.submitNow===true?'submit':body.action,version:guideEdit?.version??latest(next).number,at,actor:actor.email,note,pdvIds:eventPdvs,...(guideEdit?{changes:guideEdit.changes}:{})});
 const notice=makeNotice(next);
 if(notice)next.notices=[notice,...(next.notices||[])].slice(0,50);
 return next;
}

export function staffOffers(records,actor){
 return records.filter(record=>owner(record,actor)).map(record=>{
  const {versions,...rest}=record;delete rest.notices;
  const current=versions.at(-1);
  const publishedGuide=actor.convenios==='coordinator'?versions.filter(version=>version.confirmations.length>0).map(({number,details})=>({number,title:details.title,checkoutGuide:details.checkoutGuide||'',artwork:Boolean(details.artwork),benefits:details.benefits.map(({title,instructions,emoji})=>({title,instructions,emoji}))})):undefined;
  return {...rest,current:{...current,details:{...current.details,requester:record.author}},hasPublished:versions.some(version=>version.confirmations.length>0),...(publishedGuide?{publishedGuide}:{})};
 });
}

function offerSnapshot(record,version,availability,publishedAt,benefits=version.details.benefits,schedule=version.details){
 const {title,type,partner,partnerLogoUrl,couponQuantity,artwork,format,checkoutGuide}=version.details;
 const {startsOn,endsOn,opens,closes}=schedule;
 const visual={...(partnerLogoUrl?{partnerLogoUrl}:{}),...(artwork?{artwork}:{}),...(couponQuantity?{couponQuantity}:{})};
 return {id:record.id,version:version.number,details:{title,type,partner,...visual,...(checkoutGuide?{checkoutGuide}:{}),...(format===2?{format}:{}),startsOn,endsOn,opens,closes,benefits},availability,publishedAt};
}

function publishedForPdv(record,pdvId,clock){
 if(record.archived)return null;
 const {date,time}=clock;
 for(const version of record.versions.toReversed()){
  const {details}=version;
  if(version.effectiveAt&&date+'T'+time<version.effectiveAt)continue;
  if(version.removedIds?.includes(pdvId)&&version.confirmations.some(c=>c.pdvId===pdvId))break;
  if(!version.confirmations.length||date<details.startsOn)continue;
  const effective=date>details.startsOn||!details.opens||time>=details.opens;
  if(!details.pdvIds.includes(pdvId)){
   if(!version.effectiveAt&&effective)break;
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
 delete snapshot.scenario;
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

export function expiredStaffOffers(records,directory,now=new Date(),onlyPdvId){
 const names=new Map(directory.map(pdv=>[pdv.id,pdv.name]));
 return records.flatMap(record=>record.versions.flatMap(version=>{
  if(version.confirmations.length===0)return [];
  const separate=version.details.format===2;
  return (separate?version.details.benefits:[version.details]).flatMap(terms=>{
   const availability=offerAvailability(terms,now);
   if(availability.status!=='expired')return [];
   const validConfirmations=version.confirmations.filter(({pdvId,at})=>(onlyPdvId instanceof Set?onlyPdvId.has(pdvId):!onlyPdvId||pdvId===onlyPdvId)&&terms.pdvIds.includes(pdvId)&&offerAvailability(terms,new Date(Math.max(Date.parse(at),effectiveMoment(version)||0))).status!=='expired');
   if(validConfirmations.length===0)return [];
   const pdvs=validConfirmations.map(({pdvId})=>({id:pdvId,name:names.get(pdvId)||pdvId.replaceAll('-',' ').toUpperCase()}));
   pdvs.sort((a,b)=>a.name.localeCompare(b.name,'es'));
   const snapshot=offerSnapshot(record,version,availability,validConfirmations[0].at,separate?[publishedBenefit(terms,availability)]:version.details.benefits,terms);
   return [{...snapshot,pdvs,...(separate?{archiveKey:terms.id}:{})}];
  });
 })).sort((a,b)=>b.details.endsOn.localeCompare(a.details.endsOn)||newestFirst(a,b));
}

// Minimal staff projection. Full fichas remain restricted to their owner and Product.
export function offerRegister(records){
 return records.flatMap(record=>{
  const submittedVersion=Math.max(0,...record.activity.filter(event=>event.action==='submit').map(event=>event.version));
  return record.versions.flatMap(version=>{
  const {details,confirmations,number,state}=version;
  const submissions=record.activity.filter(event=>event.action==='submit'&&event.version===number);
  if(!submissions.length&&!confirmations.length)return [];
  const nationalPdvs=new Set(details.format===2?details.benefits
   .filter(benefit=>benefit.scope==='national').flatMap(benefit=>benefit.pdvIds):[]);
  return [{
   id:record.id,version:number,title:details.title,type:caseType(details),requester:record.author,state,
   current:!record.archived&&number===submittedVersion,pdvIds:details.pdvIds,
   submissions:submissions.map(event=>({at:event.at,pdvIds:event.pdvIds?.length?event.pdvIds:details.pdvIds})),
   confirmations:confirmations.map(({at,pdvId})=>({at,pdvId,national:nationalPdvs.has(pdvId)})),
  }];
  });
 });
}
