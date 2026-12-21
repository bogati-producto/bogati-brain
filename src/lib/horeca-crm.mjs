import {RecipeError} from './recipe-errors.mjs';

export const crmStages = ['Nuevo','Contactado','Lista enviada','Pedido confirmado','Cotización emitida','Cotización enviada','Esperando pago','Ganado','Perdido'];
export const crmSources = ['Evento Horeca','Campaña de marketing','Hostelería.com','Referido','Otro'];
export const crmActivityTypes = ['WhatsApp','Llamada','Correo','Reunión','Nota','Lista enviada'];
export const newCrm = () => ({contacts:[],deals:[],campaigns:[],tasks:[],history:[],read:{}});

const must = (condition,message,status=400) => {if (!condition) throw new RecipeError(message,status);};
const text = (value,limit=200) => {
  must(value==null || typeof value==='string' && value.length<=limit,'Revisa la longitud del dato.');
  return value?.trim() || '';
};
const required = (value,label,limit) => {const result=text(value,limit);must(result,`Completa ${label}.`);return result;};
const cents = (value, allowZero=false) => {
  const amount=String(value??'').trim().replace(',','.');
  const result=Math.round(Number(amount)*100);
  must(/^\d{1,9}(?:\.\d{1,2})?$/.test(amount) && result>=(allowZero?0:1),'Ingresa un monto válido.');
  return result;
};
const phoneKey = value => {
  const digits=value.replace(/\D/g,'');
  if (/^09\d{8}$/.test(digits)) return `593${digits.slice(1)}`;
  if (/^9\d{8}$/.test(digits)) return `593${digits}`;
  return digits;
};
export function crmWhatsappUrl(phone){
  const raw=String(phone??'').trim();
  if(!/^\+?[\d\s().-]+$/.test(raw))return null;
  const digits=raw.replace(/\D/g,'');
  const international=raw.startsWith('+')||digits.startsWith('00');
  const number=international?digits.replace(/^00/,''):phoneKey(raw);
  if(number.startsWith('593')){
    if(!/^593(9\d{8}|[2-7]\d{7})$/.test(number))return null;
  }else if(!international||!/^[1-9]\d{7,14}$/.test(number))return null;
  return 'https://wa.me/'+number;
}
const byId = (rows,id) => rows.find(row=>row.id===id);
const people = contact => [contact.owner,...contact.shared];
const canWork = (contact,actor) => Boolean(contact && (actor.role==='manager' || people(contact).includes(actor.id)));
const canOwn = (contact,actor) => contact.owner===actor.id || actor.role==='manager';
const dueDate = value => {
  must(typeof value==='string' && Number.isFinite(Date.parse(value)),'Indica fecha y hora de la tarea.');
  return new Date(value).toISOString();
};
const dateOnly = value => {
  const date=text(value,10);
  must(!date || /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date,'Indica una fecha válida.');
  return date;
};

function duplicates(state,contact) {
  const keys=row=>[row.email,row.phoneKey,...(row.identityAliases||[])].filter(Boolean);
  const source=keys(contact);
  return state.contacts.filter(other=>other.id!==contact.id && keys(other).some(key=>source.includes(key)))
    .sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
}

function setPaymentStage(deal, now) {
  if (deal.payments.some(payment=>!payment.voidedAt)) {
    if (deal.stage!=='Ganado') {deal.beforeWon=deal.stage==='Perdido'?'Esperando pago':deal.stage;deal.wonAt=now;}
    deal.stage='Ganado';
  } else if (deal.stage==='Ganado') {
    deal.stage=deal.beforeWon || 'Esperando pago';
    deal.wonAt=null;
  }
}

export function crmAlerts(state,actor,now) {
  const assigned=new Set(state.contacts.filter(contact=>people(contact).includes(actor.id)).map(contact=>contact.id));
  const read=state.read[actor.id] || {};
  return state.tasks.filter(task=>assigned.has(task.contactId) && !task.doneAt && task.remindAt<=now)
    .sort((a,b)=>a.remindAt.localeCompare(b.remindAt)).map(task=>({id:`${task.id}:${task.version}`,taskId:task.id,
      title:task.title,contact:byId(state.contacts,task.contactId).name,dueAt:task.dueAt,read:read[task.id]===task.version}));
}

export function crmView(state,actor,users,{createdByMe=false}={}) {
  const label=id=>byId(users,id)?.email || 'Cuenta sin acceso';
  const contacts=state.contacts.filter(contact=>canWork(contact,actor) &&
    (!createdByMe || (contact.creatorId ? contact.creatorId===actor.id : contact.createdBy?.toLowerCase()===actor.email.toLowerCase()))).map(contact=>{
    const matches=duplicates(state,contact);
    const earliest=[contact,...matches].sort((a,b)=>a.createdAt.localeCompare(b.createdAt))[0];
    return {...contact,canManage:canOwn(contact,actor),duplicate:matches.length?{
      createdBy:earliest.createdBy,ids:matches.map(item=>item.id),original:earliest.id,
    }:null};
  });
  const visible=new Set(contacts.map(contact=>contact.id));
  const campaigns=state.campaigns.map(({id,name})=>({id,name}));
  const report=actor.campaigns?state.campaigns.map(campaign=>{
    const leads=state.contacts.filter(contact=>contact.campaignIds.includes(campaign.id));
    const won=state.deals.filter(deal=>deal.campaignId===campaign.id && deal.stage==='Ganado');
    const buyers=new Set(won.map(deal=>deal.contactId)).size;
    const net=won.reduce((sum,deal)=>sum+(deal.net??0),0);
    const gross=won.reduce((sum,deal)=>sum+(deal.gross??0),0);
    const paid=won.flatMap(deal=>deal.payments).reduce((sum,payment)=>sum+(payment.voidedAt?0:payment.amount),0);
    return {...campaign,leads:leads.length,buyers,conversion:leads.length?buyers/leads.length:0,net,gross,paid,balance:gross-paid};
  }):null;
  return {contacts,deals:state.deals.filter(deal=>visible.has(deal.contactId)),tasks:state.tasks.filter(task=>visible.has(task.contactId)),
    history:state.history.filter(event=>visible.has(event.contactId)),campaigns,report,canManageCampaigns:actor.role==='manager'&&actor.campaigns,
    users:users.map(user=>({id:user.id,...(user.name?{name:user.name}:{}),email:label(user.id)})),me:actor.id};
}

export function applyCrm(state,action,actor,users,quote,now) {
  const id=()=>crypto.randomUUID();
  const contactOf=contactId=>{const contact=byId(state.contacts,contactId);must(canWork(contact,actor),'Contacto no disponible.',404);return contact;};
  const log=(contact,kind,detail,dealId=null,links={})=>state.history.push({id:id(),contactId:contact.id,kind,detail,dealId,...links,by:actor.email,byName:actor.name,at:now});
  const assign=userId=>{must(byId(users,userId),'Selecciona una cuenta con acceso al CRM.');return userId;};
  const campaignIds=value=>{
    must(Array.isArray(value)&&value.length<=200&&value.every(key=>byId(state.campaigns,key)),'Revisa las campañas elegidas.');
    return [...new Set(value)];
  };
  function commercialContact() {
    if (action.contactId) return contactOf(action.contactId).id;
    const email=text(action.contact?.email,254).toLowerCase(), phone=text(action.contact?.phone,40);
    const key=phoneKey(phone);
    must(!state.contacts.some(row=>[...(row.identityAliases||[]),row.email,row.phoneKey].some(value=>value&&(value===email||value===key))),
      'Ya existe un contacto con ese correo o celular. Selecciónalo o solicita acceso a su responsable.',409);
    return applyCrm(state,{...action.contact,type:'contact',id:undefined},actor,users,null,now);
  }
  switch (action.type) {
    case 'commercialContact': {
      const flowId=required(action.flowId,'la referencia de la operación',80);
      const previous=state.contacts.find(contact=>contact.flowId===flowId && contact.createdBy===actor.email);
      if (previous) return contactOf(previous.id).id;
      const contact=contactOf(commercialContact());
      contact.flowId=flowId;
      return contact.id;
    }
    case 'commercialDeal': {
      const flowId=required(action.flowId,'la referencia de la operación',80);
      const previous=state.deals.find(deal=>deal.flowId===flowId && deal.flowOwner===actor.id);
      if (previous) {contactOf(previous.contactId);return previous.id;}
      if (action.dealId) {
        const deal=byId(state.deals,action.dealId);
        const contact=contactOf(action.contactId);
        must(deal?.contactId===contact.id,'Negociación no disponible para este contacto.',404);
        return deal.id;
      }
      const title=required(action.title,'el nombre de la negociación');
      const contactId=commercialContact();
      const dealId=applyCrm(state,{type:'deal',contactId,title},actor,users,null,now);
      Object.assign(byId(state.deals,dealId),{flowId,flowOwner:actor.id});
      return dealId;
    }
    case 'priceList': {
      const flowId=required(action.flowId,'la referencia de la operación',80);
      const previous=state.history.find(row=>row.kind==='Lista de precios'&&row.flowId===flowId&&row.by===actor.email);
      if (previous) return contactOf(previous.contactId).id;
      const contact=contactOf(commercialContact());
      log(contact,'Lista de precios','Lista de sabores y precios preparada para PDF.',null,{flowId});
      return contact.id;
    }
    case 'contact': {
      const existing=action.id?contactOf(action.id):null;
      const email=text(action.email,254).toLowerCase(), phone=text(action.phone,40);
      must(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Revisa el correo.');
      must(!phone || /^\+?[\d .()-]+$/.test(phone) && phoneKey(phone).length>=7,'Revisa el celular.');
      const contact=existing || {id:id(),owner:actor.id,shared:[],createdAt:now,createdBy:actor.email,creatorId:actor.id};
      const linked=campaignIds(action.campaignIds||[]);
      must(state.deals.filter(deal=>deal.contactId===contact.id && deal.campaignId).every(deal=>linked.includes(deal.campaignId)),'Primero cambia la campaña en las negociaciones vinculadas.');
      Object.assign(contact,{name:required(action.name,'el nombre'),email,phone,phoneKey:phoneKey(phone),company:text(action.company),
        city:text(action.city),businessType:text(action.businessType),interest:text(action.interest,500),source:crmSources.includes(action.source)?action.source:'Otro',campaignIds:linked});
      if (!existing) state.contacts.push(contact);
      log(contact,'Contacto',existing?'Datos actualizados.':'Contacto creado.');
      return contact.id;
    }
    case 'share': case 'transfer': {
      const contact=contactOf(action.contactId);
      must(canOwn(contact,actor),'Solo el responsable principal o supervisión puede gestionar el acceso.',403);
      const user=assign(action.userId);
      must(contact.owner!==user,'Esa cuenta ya es responsable principal.');
      if (action.type==='share') {
        contact.shared=action.remove?contact.shared.filter(key=>key!==user):[...new Set([...contact.shared,user])];
        log(contact,'Responsabilidad',`${action.remove?'Acceso retirado a':'Responsabilidad compartida con'} ${byId(users,user).email}`);
      } else {
        contact.owner=user;
        contact.shared=contact.shared.filter(key=>key!==user);
        log(contact,'Transferencia',`Nuevo responsable: ${byId(users,user).email}`);
      }
      return contact.id;
    }
    case 'merge': {
      const source=contactOf(action.contactId);
      const matches=duplicates(state,source);
      must(matches.some(contact=>contact.id===action.otherId),'Selecciona un duplicado confirmado.');
      const other=byId(matches,action.otherId);
      const [keep,remove]=[source,other].sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
      keep.identityAliases=[...new Set([...(keep.identityAliases||[]),...(remove.identityAliases||[]),remove.email,remove.phoneKey].filter(Boolean))];
      log(keep,'Datos del contacto fusionado',[remove.name,remove.email,remove.phone,remove.company,remove.city,remove.businessType,remove.interest,remove.source].filter(Boolean).join(' · '));
      for (const field of ['email','phone','phoneKey','company','city','businessType','interest']) keep[field] ||= remove[field];
      keep.campaignIds=[...new Set([...keep.campaignIds,...remove.campaignIds])];
      for (const row of [...state.deals,...state.tasks,...state.history]) if (row.contactId===remove.id) row.contactId=keep.id;
      state.contacts=state.contacts.filter(contact=>contact.id!==remove.id);
      log(keep,'Fusión',`Registro duplicado de ${remove.createdBy} incorporado a la ficha original.`);
      return canWork(keep,actor)?keep.id:null;
    }
    case 'deleteContact': {
      const contact=contactOf(action.contactId);
      must(canOwn(contact,actor),'Solo el responsable principal o supervisión puede eliminar.',403);
      must(!state.deals.some(deal=>deal.contactId===contact.id),'Este contacto tiene negociaciones. Conserva su historial.');
      for (const list of ['tasks','history']) state[list]=state[list].filter(row=>row.contactId!==contact.id);
      state.contacts=state.contacts.filter(row=>row.id!==contact.id);
      return null;
    }
    case 'campaign': {
      must(actor.role==='manager'&&actor.campaigns,'Tu cuenta no puede administrar campañas.',403);
      const campaign=action.id?byId(state.campaigns,action.id):{id:id()};
      must(campaign,'Campaña no disponible.',404);
      const name=required(action.name,'el nombre');
      must(!state.campaigns.some(row=>row.id!==campaign.id && row.name.toLowerCase()===name.toLowerCase()),'Ya existe una campaña con ese nombre.',409);
      Object.assign(campaign,{name,investment:cents(action.investment,true)});
      if (!action.id) state.campaigns.push(campaign);
      return null;
    }
    case 'deal': {
      const contact=contactOf(action.contactId);
      const deal=action.id?byId(state.deals,action.id):{id:id(),contactId:contact.id,stage:'Nuevo',quotes:[],payments:[],net:null,gross:null};
      must(deal?.contactId===contact.id,'Negociación no disponible.',404);
      const campaignId=action.campaignId||null;
      if (campaignId) {campaignIds([campaignId]);contact.campaignIds=[...new Set([...contact.campaignIds,campaignId])];}
      const stage=action.stage||deal.stage;
      must(crmStages.includes(stage) && (stage==='Ganado')===deal.payments.some(payment=>!payment.voidedAt),'Usa un abono válido para marcar Ganado.');
      Object.assign(deal,{title:required(action.title,'el nombre de la negociación'),campaignId,stage,invoice:text(action.invoice),
        deliveryDate:dateOnly(action.deliveryDate),delivery:['Pendiente','Despachado','Entregado'].includes(action.delivery)?action.delivery:'Pendiente',
        lostReason:stage==='Perdido'?required(action.lostReason,'el motivo de pérdida',500):''});
      const net=action.net===''||action.net==null?deal.net:cents(action.net,true);
      const gross=action.gross===''||action.gross==null?deal.gross:cents(action.gross,true);
      must(net==null || gross==null || gross>=net,'El total con IVA debe ser mayor o igual al subtotal.');
      if(net!==deal.net||gross!==deal.gross)deal.activeQuoteId=null;
      Object.assign(deal,{net,gross});
      if (!action.id) state.deals.push(deal);
      log(contact,'Negociación',`${deal.title} · ${stage}`,deal.id);
      return deal.id;
    }
    case 'quote': case 'sendQuote': case 'selectQuote': case 'payment': case 'voidPayment': {
      const deal=byId(state.deals,action.dealId);
      const contact=contactOf(deal?.contactId);
      if (action.type==='sendQuote'||action.type==='selectQuote') {
        const linked=byId(deal.quotes,action.quoteId);
        must(linked,'Cotización no disponible en esta negociación.',404);
        if(action.type==='sendQuote'){
          if(linked.sentAt)return deal.id;
          linked.sentAt=now;
          if(deal.stage==='Cotización emitida')deal.stage='Cotización enviada';
          log(contact,'Cotización enviada',linked.number,deal.id,{quoteId:linked.id});
        }else{
          if(deal.activeQuoteId===linked.id)return deal.id;
          must(!deal.invoice&&!deal.payments.some(payment=>!payment.voidedAt),'La negociación ya tiene factura o abonos. Revisa sus importes antes de cambiar la cotización.');
          deal.activeQuoteId=linked.id;
          deal.net=Math.round(linked.net*100);
          deal.gross=Math.round(linked.total*100);
          log(contact,'Cotización para la venta',linked.number,deal.id,{quoteId:linked.id});
        }
      } else if (action.type==='quote') {
        must(quote,'Cotización no disponible en Historial.',404);
        must(!state.deals.some(row=>row.id!==deal.id && row.quotes.some(item=>item.id===quote.id)),'La cotización ya está vinculada a otra negociación.',409);
        if (deal.quotes.some(item=>item.id===quote.id)) return deal.id;
        deal.quotes.push(quote);
        if(deal.net==null&&deal.gross==null)deal.activeQuoteId=quote.id;
        deal.net ??= Math.round(quote.net*100);deal.gross ??= Math.round(quote.total*100);
        if (['Nuevo','Contactado','Lista enviada','Pedido confirmado'].includes(deal.stage)) deal.stage='Cotización emitida';
        log(contact,'Cotización',`Vinculada ${quote.number}`,deal.id,{quoteId:quote.id});
      } else {
        if (action.type==='voidPayment') must(action.id,'Selecciona un abono.');
        const payment=action.id?byId(deal.payments,action.id):{id:id()};
        must(payment && !payment.voidedAt,'Abono no disponible.',404);
        const previous=payment.amount==null?'':` (antes: $${(payment.amount/100).toFixed(2)} · ${payment.date} · ${payment.reference} · ${payment.sentToAccounts?'enviado a Cartera':'pendiente de envío'})`;
        if (action.type==='voidPayment') payment.voidedAt=now;
        else {
          Object.assign(payment,{amount:cents(action.amount),date:dateOnly(required(action.date,'la fecha del abono',10)),reference:required(action.reference,'la referencia'),sentToAccounts:action.sentToAccounts===true});
          if (!action.id) deal.payments.push(payment);
        }
        setPaymentStage(deal,now);
        log(contact,'Abono',`${action.type==='voidPayment'?'Anulado':action.id?'Editado':'Registrado'} · $${(payment.amount/100).toFixed(2)}${previous} · ${payment.reference} · ${deal.stage}`,deal.id);
      }
      return deal.id;
    }
    case 'activity': {
      const contact=contactOf(action.contactId);
      must(crmActivityTypes.includes(action.kind),'Selecciona el tipo de actividad.');
      const task=action.taskId?byId(state.tasks,action.taskId):null;
      if (action.taskId) must(task?.contactId===contact.id,'Tarea no disponible.',404);
      const dealId=task?task.dealId:action.dealId;
      if (dealId) must(byId(state.deals,dealId)?.contactId===contact.id,'Negociación no disponible.',404);
      log(contact,action.kind,required(action.detail,'el detalle',1500),dealId||null,task?{taskId:task.id}:{});
      return contact.id;
    }
    case 'task': case 'completeTask': {
      const existing=action.id?byId(state.tasks,action.id):null;
      if (action.id) must(existing,'Tarea no disponible.',404);
      const contact=contactOf(existing?.contactId || action.contactId);
      if (existing && action.contactId) must(existing.contactId===action.contactId,'La tarea pertenece a otro contacto.',409);
      const task=existing || {id:id(),contactId:contact.id,doneAt:null};
      if (action.type==='completeTask') {must(existing,'Tarea no disponible.',404);if (task.doneAt) return task.id;task.doneAt=now;}
      else {
        must(!task.doneAt,'Esta tarea ya se completó.');
        if (existing && action.dealId!==undefined) must((existing.dealId||null)===(action.dealId||null),'Posponer una tarea conserva su negociación.',409);
        const dealId=existing?existing.dealId:action.dealId;
        if (dealId) must(byId(state.deals,dealId)?.contactId===contact.id,'Negociación no disponible.',404);
        const dueAt=dueDate(action.dueAt);
        must([0,5,15,30,60].includes(action.early),'Recordatorio inválido.');
        Object.assign(task,{title:required(action.title,'el nombre de la tarea'),dealId:dealId||null,dueAt,
          remindAt:new Date(Date.parse(dueAt)-action.early*60000).toISOString(),early:action.early,version:id()});
        if (!existing) state.tasks.push(task);
      }
      log(contact,'Tarea',`${task.title} · ${action.type==='completeTask'?'Completada':existing?'Reprogramada':'Creada'}`,task.dealId,{taskId:task.id});
      return task.id;
    }
    case 'readAlert': {
      const alert=crmAlerts(state,actor,now).find(item=>item.id===action.id);
      if (alert) (state.read[actor.id] ||= {})[alert.taskId]=byId(state.tasks,alert.taskId).version;
      return null;
    }
    default: throw new RecipeError('Acción de CRM desconocida.');
  }
}
