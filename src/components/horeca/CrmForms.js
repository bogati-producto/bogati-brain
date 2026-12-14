'use client';

import {useEffect,useRef,useState} from 'react';
import {X} from 'lucide-react';
import {crmActivityTypes,crmSources,crmStages} from '../../lib/horeca-crm.mjs';
import {crmLocalDate,crmMoney} from './crm-client';

const titles={contact:'Contacto',deal:'Negociación',campaign:'Campaña',task:'Tarea',activity:'Registrar actividad',share:'Compartir responsabilidad',transfer:'Transferir contacto',merge:'Fusionar duplicados',deleteContact:'Eliminar contacto',payment:'Registrar abono',voidPayment:'Anular abono',quote:'Vincular cotización'};
const amount=value=>value==null?'':(value/100).toFixed(2);
const options=(items,key='id',label='name')=>items.map(item=><option key={item[key]} value={item[key]}>{item[label]}</option>);
const choices=items=>items.map(item=><option key={item}>{item}</option>);

export default function CrmForms({form,data,quotes,busy,error,onClose,onSave}) {
  const dialog=useRef(null);
  const [now]=useState(Date.now);
  useEffect(()=>{dialog.current.showModal();},[]);
  const {type,item={},contact,deal,task}=form;
  const [stage,setStage]=useState(item.stage||'Nuevo');
  const mode=form.mode;
  const fixedContactId=contact?.id||item.contactId||'';
  const [selectedContactId,setSelectedContactId]=useState(fixedContactId);
  const contactId=fixedContactId||selectedContactId;
  const id=item.id;
  const associatedContact=data.contacts.find(row=>row.id===contactId);
  const associatedDeal=deal||data.deals.find(row=>row.id===(task?.dealId||item.dealId));
  const contactDeals=type==='task'?data.deals.filter(row=>row.contactId===contactId):[];
  function submit(event){
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    const values=Object.fromEntries(fields);
    if(type==='contact')values.campaignIds=fields.getAll('campaignIds');
    if(type==='task') {values.early=Number(values.early);values.dueAt=`${values.dueAt}:00-05:00`;}
    if(type==='payment')values.sentToAccounts=fields.has('sentToAccounts');
    const existingDeal=mode?{title:item.title,campaignId:item.campaignId,stage:item.stage,invoice:item.invoice,
      delivery:item.delivery,deliveryDate:item.deliveryDate,lostReason:item.lostReason}:{};
    onSave({type,id,contactId,dealId:deal?.id??item.dealId,taskId:task?.id,...existingDeal,...values});
  }
  return <dialog className="crm-dialog" ref={dialog} aria-labelledby="crm-form-title" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <form onSubmit={submit}>
      <header><h2 id="crm-form-title">{({stage:'Cambiar etapa',invoice:'Registrar factura',delivery:'Actualizar entrega'})[mode]||(type==='task'?(id?'Posponer tarea':'Programar tarea'):titles[type])}</h2><button type="button" aria-label="Cerrar" disabled={busy} onClick={onClose}><X size={19}/></button></header>
      {(type==='contact')&&<><div className="crm-fields">
        <label>Nombre<input name="name" defaultValue={item.name} required maxLength={200}/></label>
        <label>Empresa<input name="company" defaultValue={item.company}/></label><label>Correo<input name="email" type="email" defaultValue={item.email}/></label>
        <label>Celular<input name="phone" type="tel" defaultValue={item.phone}/></label><label>Ciudad<input name="city" defaultValue={item.city}/></label>
        <label>Tipo de negocio<input name="businessType" defaultValue={item.businessType} list="crm-business-types"/></label><datalist id="crm-business-types">{choices(['Restaurante','Hotel','Cafetería','Heladería','Catering','Otro'])}</datalist>
        <label>Fuente<select name="source" defaultValue={item.source||'Otro'}>{choices(crmSources)}</select></label>
        <label>Interés<input name="interest" maxLength={500} defaultValue={item.interest}/></label></div>
        {data.campaigns.length>0&&<fieldset><legend>Campañas</legend><div className="crm-checks">{data.campaigns.map(campaign=><label key={campaign.id}><input type="checkbox" name="campaignIds" value={campaign.id} defaultChecked={item.campaignIds?.includes(campaign.id)}/>{campaign.name}</label>)}</div></fieldset>}</>}
      {type==='deal'&&<div className="crm-fields">
        {!mode&&<>
        {fixedContactId?<p><strong>Contacto</strong> · {associatedContact?.name}</p>:<label>Contacto<select name="contactId" required><option value="">Seleccionar</option>{options(data.contacts)}</select></label>}
        <label>Nombre<input name="title" defaultValue={item.title} required maxLength={200}/></label>
        <label>Campaña<select name="campaignId" defaultValue={item.campaignId||''}><option value="">Sin campaña</option>{options(data.campaigns)}</select></label>
        </>}
        {(!mode||mode==='stage')&&<label>Etapa<select name="stage" value={stage} onChange={event=>setStage(event.target.value)}>{choices(item.stage==='Ganado'?['Ganado']:crmStages.filter(stage=>stage!=='Ganado'))}</select></label>}
        {(!mode||mode==='stage')&&stage==='Perdido'&&<label>Motivo de pérdida<input name="lostReason" defaultValue={item.lostReason} maxLength={500} required/></label>}
        {!mode&&<>
        <label>Venta sin IVA<input name="net" inputMode="decimal" defaultValue={amount(item.net)}/></label>
        <label>Venta con IVA<input name="gross" inputMode="decimal" defaultValue={amount(item.gross)}/></label>
        </>}
        {(!mode||mode==='invoice')&&<label>Número de factura<input name="invoice" defaultValue={item.invoice} required={mode==='invoice'}/></label>}
        {mode==='invoice'&&<input type="hidden" name="stage" value="Esperando pago"/>}
        {(!mode||mode==='delivery')&&<><label>Fecha de entrega<input type="date" name="deliveryDate" defaultValue={item.deliveryDate}/></label>
        <label>Entrega<select name="delivery" defaultValue={item.delivery||'Pendiente'}>{choices(['Pendiente','Despachado','Entregado'])}</select></label>
        </>}</div>}
      {type==='campaign'&&<div className="crm-fields"><label>Nombre<input name="name" required defaultValue={item.name}/></label><label>Inversión ($)<input name="investment" required inputMode="decimal" defaultValue={amount(item.investment)}/></label></div>}
      {type==='task'&&<>
        <p className="crm-contact-empty">Programa un seguimiento. La alerta llegará a todos los responsables del contacto.</p>
        {fixedContactId?<p><strong>Contacto</strong> · {associatedContact?.name}</p>:<label>Contacto<select name="contactId" required value={contactId} onChange={event=>setSelectedContactId(event.target.value)}><option value="">Seleccionar</option>{options(data.contacts)}</select></label>}
        {id||deal?(associatedDeal&&<p><strong>Negociación</strong> · {associatedDeal.title}</p>):contactDeals.length>0&&<label>Negociación (opcional)<select key={contactId} name="dealId"><option value="">Solo contacto</option>{options(contactDeals,'id','title')}</select></label>}
        <div className="crm-fields"><label>Tarea<input name="title" defaultValue={item.title} required maxLength={200}/></label><label>Fecha y hora de Ecuador<input name="dueAt" type="datetime-local" defaultValue={item.dueAt?crmLocalDate(item.dueAt):crmLocalDate(now+60000)} required/></label><label>Recordar<select name="early" defaultValue={item.early??0}><option value="0">A la hora de la tarea</option>{[5,15,30,60].map(minutes=><option key={minutes} value={minutes}>{minutes} min antes</option>)}</select></label></div>
      </>}
      {type==='activity'&&<>
        <p><strong>Se registra en</strong> · {[associatedContact?.name,associatedDeal?.title,task?.title].filter(Boolean).join(' → ')}</p>
        <p className="crm-contact-empty">Deja constancia de algo que ya pasó, como una llamada sin respuesta o un correo enviado.</p>
        <label>Tipo de actividad<select name="kind" defaultValue="" required><option value="" disabled>Selecciona un tipo</option>{choices(crmActivityTypes)}</select></label>
        <label>Qué pasó<textarea name="detail" required maxLength={1500}/></label>
      </>}
      {(type==='transfer'||type==='share')&&<><label>Cuenta<select name="userId" required><option value="">Seleccionar</option>{options(data.users.filter(user=>user.id!==contact.owner),'id','email')}</select></label>
        {type==='transfer'?<p>Se transfiere toda la ficha y se retira el acceso del responsable anterior.</p>:<label>Acción<select name="remove"><option value="">Dar acceso como responsable compartido</option><option value="1">Retirar acceso</option></select></label>}</>}
      {type==='merge'&&<><p>El duplicado se incorporará a la ficha más antigua, creada por <strong>{contact.duplicate.createdBy}</strong>. Se conservarán las negociaciones, tareas, actividades y campañas.</p><label>Ficha coincidente<select name="otherId" required>{contact.duplicate.ids.map((key,index)=><option key={key} value={key}>{data.contacts.find(row=>row.id===key)?.name||`Coincidencia ${index+1}`}{key===contact.duplicate.original?' · Original':''}</option>)}</select></label></>}
      {type==='deleteContact'&&<p>¿Eliminar a <strong>{contact.name}</strong> y sus actividades y tareas? Los contactos con negociaciones se conservan.</p>}
      {type==='quote'&&(quotes.length?<label>Cotización del historial<select name="quoteId" required><option value="">Seleccionar</option>{quotes.map(quote=><option key={quote.id} value={quote.id}>{quote.number} · {quote.client||'Sin datos'} · {quote.volume} L · {crmMoney(Math.round(quote.total*100))}</option>)}</select></label>:<p>Para vincular una cotización, primero emítela desde Nueva cotización en Horeca.</p>)}
      {type==='payment'&&<><div className="crm-fields"><label>Monto recibido ($)<input name="amount" required inputMode="decimal" defaultValue={amount(item.amount)}/></label><label>Fecha<input name="date" type="date" required defaultValue={item.date||crmLocalDate(now).slice(0,10)}/></label><label>Referencia del comprobante<input name="reference" defaultValue={item.reference} required/></label></div><label className="crm-check"><input name="sentToAccounts" type="checkbox" defaultChecked={item.sentToAccounts}/> Comprobante enviado a Cartera</label></>}
      {type==='voidPayment'&&<p>¿Anular el abono de <strong>{crmMoney(item.amount)}</strong>? La anulación quedará en el historial.</p>}
      {error&&<p className="crm-error" role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={onClose}>{type==='quote'&&!quotes.length?'Cerrar':'Cancelar'}</button>{(type!=='quote'||quotes.length>0)&&<button className="crm-primary" disabled={busy}>{busy?'Guardando…':type==='activity'?'Guardar actividad':type==='task'?(id?'Posponer tarea':'Programar tarea'):type==='deleteContact'?'Eliminar':type==='merge'?'Fusionar':type==='voidPayment'?'Anular':'Guardar'}</button>}</footer>
    </form>
  </dialog>;
}
