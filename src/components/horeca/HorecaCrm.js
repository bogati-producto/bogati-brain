'use client';

import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Bell,MessageCircle,Check,ChevronRight,Clock3,FileText,Plus,RefreshCw,Search} from 'lucide-react';
import {crmStages,crmWhatsappUrl} from '../../lib/horeca-crm.mjs';
import CrmForms from './CrmForms';
import CrmQuotePreview from './CrmQuotePreview';
import {crmDate,crmLocalDate,crmMoney,crmRequest} from './crm-client';
import './crm.css';

function ContactPhone({phone}){
  const url=crmWhatsappUrl(phone);
  return url?<a href={url} target="_blank" rel="noopener noreferrer" title="Abrir en WhatsApp" aria-label={'Abrir WhatsApp con '+phone} style={{color:'#09734d',display:'inline-flex',alignItems:'center',gap:5}}>
    <MessageCircle size={15} aria-hidden="true"/>{phone}
  </a>:phone||'—';
}

const sections=['Contactos','Negociaciones','Tareas','Campañas'];
const normalize=value=>value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'');
const percent=new Intl.NumberFormat("es-EC",{style:"percent",maximumFractionDigits:1});
const received=deal=>deal.payments.reduce((sum,payment)=>sum+(payment.voidedAt?0:payment.amount),0);

function RecordShortcuts({onActivity}){
  return <nav className="crm-record-shortcuts" aria-label="Atajos de la ficha"><button className="crm-primary" onClick={onActivity}>Registrar actividad</button><a href="#crm-activity">Ver historial</a><a href="#crm-related">Ver relacionados</a></nav>;
}

function Timeline({rows, onRegister, renderEntry}) {
  return <section id="crm-activity" className="crm-contact-panel crm-contact-activity" aria-label="Actividad">
    <header><h3>Historial de actividades</h3><button className="crm-primary" onClick={onRegister}><Plus size={15}/> Registrar actividad</button></header>
    {rows.length?<ol className="crm-contact-timeline">{rows.map(row=><li key={row.id}>
      <Clock3 size={15} aria-hidden="true"/><div><strong>{row.kind}</strong><p>{row.detail}</p>{renderEntry?.(row)}<small>{row.byName||row.by} · {crmDate(row.at)}</small></div>
    </li>)}</ol>:<p className="crm-contact-empty">Aún no hay actividades registradas.</p>}
  </section>;
}

function RecordPath({items}) {
  return <nav aria-label="Ruta de la ficha" className="crm-record-path">
    {items.map(({label,open},index)=><span key={index}>
      {index>0&&<ChevronRight size={14} aria-hidden="true"/>}
      {open?<button className="crm-link" onClick={open}>{label}</button>:<strong aria-current="page">{label}</strong>}
    </span>)}
  </nav>;
}

function RelatedTasks({rows,onOpen,onNew}) {
  return <section className="crm-contact-panel"><header><h3>Tareas <span>{rows.filter(task=>!task.doneAt).length}</span></h3><button className="crm-link" onClick={onNew}><Bell size={15}/> Programar tarea</button></header>
    {rows.length?<ul className="crm-related-list">{rows.map(task=><li key={task.id}><button className="crm-link" onClick={()=>onOpen(task)}>{task.title}</button><small>{task.doneAt?'Completada':crmDate(task.dueAt)}</small></li>)}</ul>:<p className="crm-contact-empty">Sin tareas.</p>}
  </section>;
}

export default function HorecaCrm({focusTask,focusContact,focusCampaign}) {
  const [data,setData]=useState(null), [tab,setTab]=useState(focusTask?'Tareas':focusCampaign?'Campañas':'Contactos'), [scope,setScope]=useState('all');
  const [contactId,setContact]=useState(focusContact||null), [dealId,setDeal]=useState(null), [taskId,setTask]=useState(null), [query,setQuery]=useState('');
  const [form,setForm]=useState(null), [quotes,setQuotes]=useState([]), [busy,setBusy]=useState(false), [error,setError]=useState('');
  const [previewQuote,setPreviewQuote]=useState(null);
  const [ownerFilter,setOwnerFilter]=useState(''), [campaignId,setCampaign]=useState(focusCampaign||null);
  const [loadVersion,setLoadVersion]=useState(0);
  const [now,setNow]=useState(Date.now);
  const pendingTask=useRef(focusTask);
  useEffect(()=>{
    const controller=new AbortController();
    let pending=false;
    async function refresh(){
      if(pending)return;
      pending=true;
      try {
        const next=await crmRequest('',null,controller.signal);
        if(controller.signal.aborted)return;
        setData(next);
        if(pendingTask.current){
          const target=next.tasks.find(task=>task.id===pendingTask.current);
          pendingTask.current=null;
          if(target){setContact(target.contactId);setDeal(null);setTask(target.id);}
        }
      }
      catch(error){if(!controller.signal.aborted)setError(error.message);}
      finally {pending=false;}
    }
    void refresh();
    const timer=setInterval(()=>{setNow(Date.now());if(!busy&&!form)void refresh();},8000);
    return ()=>{controller.abort();clearInterval(timer);};
  },[loadVersion,busy,form]);

  function selectTab(value){setTab(value);setContact(null);setDeal(null);setTask(null);setQuery('');setOwnerFilter('');setCampaign(null);setPreviewQuote(null);}
  async function save(action,close=true) {
    if(busy)return;
    setBusy(true);setError('');
    try {
      const next=await crmRequest('',action);
      setData(next);
      if(['contact','merge','transfer','deleteContact'].includes(action.type))setContact(next.contacts.some(row=>row.id===next.id)?next.id:null);
      if(action.type==='deal'){setTab('Negociaciones');setContact(action.contactId);setDeal(next.id);setTask(null);}
      if(close)setForm(null);
      window.dispatchEvent(new Event('crm:changed'));
    } catch(error) {setError(error.message);}
    finally {setBusy(false);}
  }
  async function edit(next){
    setError('');
    if(next.type==='quote'){
      setBusy(true);
      try {const result=await crmRequest('?view=quotes');setQuotes(result.quotes.filter(quote=>!data.deals.some(row=>row.quotes.some(link=>link.id===quote.id))));}
      catch(error){setError(error.message);return;}
      finally {setBusy(false);}
    }
    setForm(next);
  }
  const activeTab=tab;
  const selectedTask=data?.tasks.find(task=>task.id===taskId);
  const contact=data?.contacts.find(row=>row.id===contactId);
  const deal=data?.deals.find(row=>row.id===dealId);
  const contactName=id=>data.contacts.find(row=>row.id===id)?.name||'Contacto';
  const userName=id=>data.users.find(row=>row.id===id)?.name||data.users.find(row=>row.id===id)?.email||'Cuenta sin acceso';
  const campaignName=id=>data.campaigns.find(row=>row.id===id)?.name||'Sin campaña';
  const openContact=id=>{selectTab('Contactos');setContact(id);};
  const openDeal=row=>{selectTab('Negociaciones');setContact(row.contactId);setDeal(row.id);};
  const openTask=row=>{selectTab('Tareas');setContact(row.contactId);setTask(row.id);};
  const field=(label,value)=><div><dt>{label}</dt><dd>{value||'—'}</dd></div>;
  const today=crmLocalDate(now).slice(0,10);
  const tasks=data?.tasks.slice().sort((a,b)=>a.dueAt.localeCompare(b.dueAt))||[];
  const contactDeals=contact?data.deals.filter(row=>row.contactId===contact.id):[];
  const contactTasks=contact?tasks.filter(row=>row.contactId===contact.id&&(!deal||row.dealId===deal.id)):[];
  const tasksById=new Map(contactTasks.map(row=>[row.id,row]));
  const dealsById=new Map(contactDeals.map(row=>[row.id,row]));
  const contactHistory=contact?data.history.filter(row=>row.contactId===contact.id).reverse():[];
  const taskDeal=selectedTask?contactDeals.find(row=>row.id===selectedTask.dealId):null;
  const filteredContacts=data?.contacts.filter(row=>(scope==='all'||(scope==='mine'?row.owner===data.me:row.shared.includes(data.me)))&&normalize(`${row.name} ${row.company} ${row.email} ${row.phone}`).includes(normalize(query.trim())))||[];
  const contactsById=new Map(data?.contacts.map(row=>[row.id,row]));
  const filteredDeals=data?.deals.filter(row=>{
    const customer=contactsById.get(row.contactId);
    return (!ownerFilter||customer?.owner===ownerFilter)&&normalize([row.title,customer?.name,customer?.company].join(' ')).includes(normalize(query.trim()));
  })||[];
  const campaign=data?.report?.find(row=>row.id===campaignId);
  const editDeal=mode=>edit({type:'deal',mode,item:deal,contact});
  const nextDealAction={
    Nuevo:['Registrar primer contacto',()=>edit({type:'activity',contact,deal})],
    Contactado:['Registrar seguimiento',()=>edit({type:'activity',contact,deal})],
    'Lista enviada':['Programar seguimiento',()=>edit({type:'task',contact,deal})],
    'Pedido confirmado':['Vincular cotización',()=>edit({type:'quote',contact,deal})],
    'Cotización enviada':['Registrar factura',()=>editDeal('invoice')],
    'Esperando pago':['Registrar abono',()=>edit({type:'payment',contact,deal})],
    Ganado:['Actualizar entrega',()=>editDeal('delivery')],
  }[deal?.stage];
  const quoteButton=quote=><button className="crm-link" onClick={()=>setPreviewQuote(quote)}><FileText size={14} aria-hidden="true"/>{quote.number}</button>;
  const dealQuotes=new Map(deal?.quotes.map(quote=>[quote.id,quote]));
  const legacyQuoteLinks=new Map(deal?.quotes.map(quote=>[`Vinculada ${quote.number}`,quote]));
  function activityContext(row,showDeal) {
    const linkedDeal=showDeal&&dealsById.get(row.dealId);
    const linkedTask=tasksById.get(row.taskId);
    return (linkedDeal||linkedTask)&&<p className="crm-activity-context">
      {linkedDeal&&<button className="crm-link" onClick={()=>openDeal(linkedDeal)}>Negociación · {linkedDeal.title}</button>}
      {linkedTask&&<button className="crm-link" onClick={()=>openTask(linkedTask)}>Tarea · {linkedTask.title}</button>}
    </p>;
  }
  const taskGroups=[['Vencidas',tasks.filter(task=>!task.doneAt && Date.parse(task.dueAt)<now)],['Hoy',tasks.filter(task=>!task.doneAt && Date.parse(task.dueAt)>=now && crmLocalDate(task.dueAt).startsWith(today))],['Próximas',tasks.filter(task=>!task.doneAt && crmLocalDate(task.dueAt).slice(0,10)>today)],['Completadas',tasks.filter(task=>task.doneAt)]];

  return <section className="crm-page">
    <header className="crm-heading"><div><small>Horeca</small><h1>CRM comercial</h1></div><button onClick={()=>setLoadVersion(value=>value+1)} title="Actualizar" aria-label="Actualizar CRM"><RefreshCw size={17}/></button></header>
    {data&&<nav className="crm-tabs" aria-label="CRM Horeca">{sections.filter(section=>section!=='Campañas'||data.report).map(section=><button key={section} aria-pressed={activeTab===section} onClick={()=>selectTab(section)}>{section}</button>)}</nav>}
    {!form&&error&&<p className="crm-error" role="alert">{error}</p>}
    {!data&&!error&&<p role="status">Cargando CRM…</p>}
    {data&&((contactId&&!contact)||(campaignId&&!campaign))&&<p className="crm-empty">La ficha solicitada ya no está disponible para tu cuenta.</p>}
    {data&&!contact&&activeTab==='Contactos'&&<>
      <div className="crm-toolbar"><label><Search size={16}/><input aria-label="Buscar contactos" placeholder="Buscar por nombre, empresa, correo o celular" value={query} onChange={event=>setQuery(event.target.value)}/></label><select aria-label="Cartera" value={scope} onChange={event=>setScope(event.target.value)}><option value="all">Contactos visibles</option><option value="mine">Mi cartera</option><option value="shared">Compartidos conmigo</option></select><button className="crm-primary" onClick={()=>edit({type:'contact'})}><Plus size={16}/> Nuevo contacto</button></div>
      <div className="crm-table"><table><thead><tr>{['Contacto','Empresa','Ciudad','Responsable','Negociaciones'].map(name=><th key={name}>{name}</th>)}</tr></thead><tbody>
        {filteredContacts.map(row=><tr key={row.id}><td><button className="crm-link" onClick={()=>setContact(row.id)}>{row.name}</button><small>{row.duplicate?'Posible duplicado':row.email}</small>{row.phone&&<small><ContactPhone phone={row.phone}/></small>}</td><td>{row.company}</td><td>{row.city}</td><td>{userName(row.owner)}{row.shared.length>0&&<small>+{row.shared.length} compartido(s)</small>}</td><td>{data.deals.filter(item=>item.contactId===row.id).length}</td></tr>)}
      </tbody></table>{!filteredContacts.length&&<div className="crm-empty">{data.contacts.length?"No encontramos contactos.":"Agrega el primer contacto de Horeca."} {data.contacts.length>0&&<button className="crm-link" onClick={()=>{setScope("all");setQuery("");}}>Limpiar filtros</button>}</div>}</div>
    </>}
    {data&&!contact&&activeTab==='Negociaciones'&&<><div className="crm-toolbar"><h2>Negociaciones por etapa</h2><button className="crm-primary" disabled={!data.contacts.length} onClick={()=>edit({type:'deal'})}><Plus size={16}/> Nueva negociación</button></div><div className="crm-toolbar"><label><Search size={16}/><input aria-label="Buscar negociaciones" placeholder="Buscar por cliente o negociación" value={query} onChange={event=>setQuery(event.target.value)}/></label><select aria-label="Responsable" value={ownerFilter} onChange={event=>setOwnerFilter(event.target.value)}><option value="">Todos los responsables</option>{data.users.filter(user=>data.contacts.some(row=>row.owner===user.id)).map(user=><option key={user.id} value={user.id}>{user.name||user.email}</option>)}</select></div>
    {!filteredDeals.length&&<p className="crm-empty">{data.deals.length?'No encontramos negociaciones con estos filtros.':'Aún no hay negociaciones.'}</p>}
    <div className="crm-board">{crmStages.map(stage=>{
      const cards=filteredDeals.filter(row=>row.stage===stage);
      return <section key={stage}><h3>{stage} <span>{cards.length}</span></h3>{cards.map(row=><button key={row.id} onClick={()=>openDeal(row)}><strong>{row.title}</strong><small>{contactName(row.contactId)}</small><span>{crmMoney(row.gross)}</span></button>)}</section>;
    })}</div></>}
    {data&&!contact&&activeTab==='Campañas'&&data.report&&(campaign?<article className="crm-contact-panel crm-campaign-detail">
      <button className="crm-link" onClick={()=>setCampaign(null)}><ArrowLeft size={16}/> Volver a campañas</button>
      <header><h2>{campaign.name}</h2>{data.canManageCampaigns&&<button onClick={()=>edit({type:'campaign',item:campaign})}>Editar campaña</button>}</header>
      <dl className="crm-metrics">{field('Contactos',String(campaign.leads))}{field('Compradores',String(campaign.buyers))}{field('Conversión',percent.format(campaign.conversion))}{field('Cobrado',crmMoney(campaign.paid))}{field('Inversión',crmMoney(campaign.investment))}{field('Venta sin IVA',crmMoney(campaign.net))}{field('Venta con IVA',crmMoney(campaign.gross))}{field('Saldo',crmMoney(campaign.balance))}</dl>
      <p className="crm-contact-empty">Conversión = compradores únicos con una negociación ganada ÷ contactos de la campaña.</p>
      <div className="crm-campaign-lists">
        <section><h3>Contactos de la campaña</h3><ul className="crm-related-list">{data.contacts.filter(row=>row.campaignIds.includes(campaign.id)).map(row=><li key={row.id}><button className="crm-link" onClick={()=>openContact(row.id)}>{row.name}</button></li>)}</ul></section>
        <section><h3>Ventas ganadas</h3><ul className="crm-related-list">{data.deals.filter(row=>row.campaignId===campaign.id&&row.stage==='Ganado').map(row=><li key={row.id}><button className="crm-link" onClick={()=>openDeal(row)}>{row.title}</button><small>{contactName(row.contactId)} · {crmMoney(row.gross)}</small></li>)}</ul></section>
      </div>
      <p className="crm-contact-empty">El detalle muestra los registros que tu cuenta puede abrir.</p>
    </article>:<>
      <div className="crm-toolbar"><h2>Resultados por campaña</h2>{data.canManageCampaigns&&<button className="crm-primary" onClick={()=>edit({type:'campaign'})}><Plus size={16}/> Nueva campaña</button>}</div>
      <div className="crm-table"><table><thead><tr>{['Campaña','Contactos','Compradores','Conversión','Cobrado'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{data.report.map(row=><tr key={row.id}><td><button className="crm-link" onClick={()=>setCampaign(row.id)}>{row.name}</button></td><td>{row.leads}</td><td>{row.buyers}</td><td>{percent.format(row.conversion)}</td><td>{crmMoney(row.paid)}</td></tr>)}</tbody>
      </table>{!data.report.length&&<p className="crm-empty">Aún no hay campañas.</p>}</div>
    </>)}
    {data&&!contact&&activeTab==='Tareas'&&<><div className="crm-toolbar"><h2>Tareas y recordatorios</h2><button className="crm-primary" disabled={!data.contacts.length} onClick={()=>edit({type:'task'})}><Bell size={16}/> Programar tarea</button></div>
      {!tasks.length&&<p className="crm-empty">Aún no hay tareas programadas.</p>}
      {taskGroups.filter(([,rows])=>rows.length).map(([label,rows])=><details open={label!=='Completadas'} className="crm-task-group" data-group={label} key={label}><summary>{label} <small>{rows.length}</small></summary>{rows.map(task=>{
        const linkedDeal=data.deals.find(row=>row.id===task.dealId);
        return <div className="crm-task" key={task.id}><div><button className="crm-link" onClick={()=>openTask(task)}>{task.title}</button><small>{contactName(task.contactId)}{linkedDeal?' · '+linkedDeal.title:''}</small><small>{task.doneAt?'Completada '+crmDate(task.doneAt):'Vence '+crmDate(task.dueAt)+' · Aviso '+crmDate(task.remindAt||task.dueAt)}</small></div>{!task.doneAt&&<><button onClick={()=>edit({type:'task',item:task})}>Posponer</button><button disabled={busy} onClick={()=>save({type:'completeTask',id:task.id})}><Check size={15}/> Completar</button></>}</div>;
      })}</details>)}</>}

    {contact&&!deal&&!selectedTask&&<article className="crm-contact-record" aria-label={`Ficha de ${contact.name}`}>
      <button className="crm-link crm-record-back" onClick={()=>{setDeal(null);setContact(null);}}><ArrowLeft size={16}/>Volver a la lista</button>
      <RecordShortcuts onActivity={()=>edit({type:"activity",contact})}/>
      <button className="crm-link crm-mobile-only" onClick={()=>edit({type:"deal",contact})}>Nueva negociación</button>
      <div className="crm-contact-grid">
        <section className="crm-contact-panel crm-contact-profile" aria-label="Datos del contacto">
          <header><small>{contact.company||'Contacto Horeca'}</small><h2>{contact.name}</h2><button onClick={()=>edit({type:'contact',item:contact})}>Editar contacto</button></header>
          <dl>{field('Responsable',userName(contact.owner))}{contact.shared.length>0&&field('Compartido con',contact.shared.map(userName).join(', '))}{field('Correo',contact.email)}{field('Celular',<ContactPhone phone={contact.phone}/>)}{field('Ciudad',contact.city)}{field('Tipo de negocio',contact.businessType)}{field('Interés',contact.interest)}{field('Fuente',contact.source)}</dl>
          {(contact.canManage||contact.duplicate)&&<details className="crm-contact-actions"><summary>Administrar contacto</summary><div className="crm-row-actions">
            {contact.canManage&&<><button onClick={()=>edit({type:'share',contact})}>Compartir</button><button onClick={()=>edit({type:'transfer',contact})}>Transferir</button><button disabled={contactDeals.length>0} onClick={()=>edit({type:'deleteContact',contact})}>Eliminar contacto</button></>}
            {contact.duplicate&&<button onClick={()=>edit({type:'merge',contact})}>Fusionar duplicado · {contact.duplicate.createdBy}</button>}
          </div></details>}
        </section>
        <Timeline rows={contactHistory} onRegister={()=>edit({type:'activity',contact})} renderEntry={row=>activityContext(row,true)}/>
        <aside id="crm-related" className="crm-contact-related" aria-label="Registros relacionados">
          <section className="crm-contact-panel"><header><h3>Negociaciones <span>{contactDeals.length}</span></h3><button className="crm-link" aria-label="Nueva negociación" onClick={()=>edit({type:'deal',contact})}><Plus size={15}/> Nueva</button></header>
            {contactDeals.length?<ul className="crm-related-list">{contactDeals.map(row=><li key={row.id}><button className="crm-link" onClick={()=>openDeal(row)}>{row.title}</button><small>{row.stage} · {crmMoney(row.gross)}</small></li>)}</ul>:<p className="crm-contact-empty">Sin negociaciones.</p>}
          </section>
          <section className="crm-contact-panel"><header><h3>Campañas <span>{contact.campaignIds.length}</span></h3></header>
            {contact.campaignIds.length?<ul className="crm-related-list">{contact.campaignIds.map(id=><li key={id}>{campaignName(id)}</li>)}</ul>:<p className="crm-contact-empty">Sin campañas vinculadas.</p>}
          </section>
          <RelatedTasks rows={contactTasks} onOpen={openTask} onNew={()=>edit({type:'task',contact})}/>
        </aside>
      </div>
    </article>}

    {contact&&deal&&<article aria-label={`Ficha de ${deal.title}`}>
      <RecordPath items={[{label:'Negociaciones',open:()=>selectTab('Negociaciones')},{label:contact.name,open:()=>openContact(contact.id)},{label:deal.title}]}/>
      <div className="crm-stage-bar"><strong>{deal.stage}</strong>{nextDealAction&&<button className="crm-primary" onClick={nextDealAction[1]}>{nextDealAction[0]}</button>}{deal.stage==='Cotización emitida'&&<a className="crm-link" href="#crm-quotes">Ver cotizaciones para marcar el envío</a>}{deal.stage!=='Ganado'&&<button onClick={()=>editDeal('stage')}>Cambiar etapa</button>}</div>
      <RecordShortcuts onActivity={()=>edit({type:'activity',contact,deal})}/>
      <div className="crm-contact-grid">
        <section className="crm-contact-panel crm-contact-profile" aria-label="Datos de la negociación">
          <header><h2>{deal.title}</h2><button onClick={()=>edit({type:'deal',item:deal,contact})}>Editar negociación</button></header>
          <dl>{field('Etapa',deal.stage)}{field('Factura',deal.invoice)}{field('Venta sin IVA',crmMoney(deal.net))}{field('Venta con IVA',crmMoney(deal.gross))}{field('Cobrado',crmMoney(received(deal)))}{field('Saldo',deal.gross==null?'—':crmMoney(deal.gross-received(deal)))}{field('Entrega',`${deal.delivery}${deal.deliveryDate?' · '+deal.deliveryDate:''}`)}{deal.lostReason&&field('Motivo de pérdida',deal.lostReason)}</dl>
          <button onClick={()=>edit({type:'payment',contact,deal})}><Plus size={15}/> Registrar abono</button>
          <ul className="crm-related-list">{deal.payments.map(item=><li key={item.id}><strong>{crmMoney(item.amount)} · {item.reference}</strong><small>{item.date} · {item.voidedAt?'Anulado':item.sentToAccounts?'Enviado a Cartera':'Pendiente de enviar a Cartera'}</small>{!item.voidedAt&&<div className="crm-row-actions"><button onClick={()=>edit({type:'payment',contact,deal,item})}>Editar</button><button onClick={()=>edit({type:'voidPayment',contact,deal,item})}>Anular</button></div>}</li>)}</ul>
        </section>
        <Timeline rows={contactHistory.filter(row=>row.dealId===deal.id)} onRegister={()=>edit({type:'activity',contact,deal})} renderEntry={row=>{
          const quote=dealQuotes.get(row.quoteId)||(row.kind==='Cotización'?legacyQuoteLinks.get(row.detail):null);
          return quote?<p>{quoteButton(quote)}</p>:activityContext(row,false);
        }}/>
        <aside id="crm-related" className="crm-contact-related" aria-label="Registros relacionados">
          <section className="crm-contact-panel"><header><h3>Contacto</h3></header><button className="crm-link" onClick={()=>openContact(contact.id)}>{contact.name}</button></section>
          <section className="crm-contact-panel"><header><h3>Campaña</h3></header><p>{campaignName(deal.campaignId)}</p></section>
          <section id="crm-quotes" className="crm-contact-panel"><header><h3>Cotizaciones <span>{deal.quotes.length}</span></h3></header><button className="crm-link" disabled={busy} onClick={()=>edit({type:'quote',contact,deal})}>Vincular cotización del Historial</button>
            <ul className="crm-related-list">{deal.quotes.map(quote=><li key={quote.id}>{quoteButton(quote)}<small>{quote.volume} L · {crmMoney(Math.round(quote.total*100))}</small>
                {deal.activeQuoteId===quote.id&&<small><strong>Seleccionada para la venta</strong></small>}
                <small>{quote.sentAt?'Enviada · '+crmDate(quote.sentAt):'Envío sin registrar'}</small>
                <div className="crm-row-actions">
                  {!quote.sentAt&&<button disabled={busy} onClick={()=>save({type:'sendQuote',dealId:deal.id,quoteId:quote.id})}>Marcar como enviada</button>}
                  {deal.activeQuoteId!==quote.id&&!deal.invoice&&!deal.payments.some(payment=>!payment.voidedAt)&&<button disabled={busy} onClick={()=>save({type:'selectQuote',dealId:deal.id,quoteId:quote.id})}>Usar para la venta</button>}
                </div></li>)}</ul>
          </section>
          <RelatedTasks rows={contactTasks} onOpen={openTask} onNew={()=>edit({type:'task',contact,deal})}/>
          {contactDeals.length>1&&<section className="crm-contact-panel"><header><h3>Otras negociaciones</h3></header><ul className="crm-related-list">{contactDeals.filter(row=>row.id!==deal.id).map(row=><li key={row.id}><button className="crm-link" onClick={()=>openDeal(row)}>{row.title}</button><small>{row.stage}</small></li>)}</ul></section>}
        </aside>
      </div>
    </article>}
    {contact&&selectedTask&&<article aria-label={`Ficha de ${selectedTask.title}`}>
      <RecordPath items={[{label:'Tareas',open:()=>selectTab('Tareas')},{label:contact.name,open:()=>openContact(contact.id)},...(taskDeal?[{label:taskDeal.title,open:()=>openDeal(taskDeal)}]:[]),{label:selectedTask.title}]}/>
      <RecordShortcuts onActivity={()=>edit({type:'activity',contact,task:selectedTask})}/>
      <div className="crm-contact-grid">
        <section className="crm-contact-panel crm-contact-profile" aria-label="Datos de la tarea">
          <header><h2>{selectedTask.title}</h2></header>
          <dl>{field('Fecha y hora',crmDate(selectedTask.dueAt))}{field('Estado',selectedTask.doneAt?'Completada':Date.parse(selectedTask.dueAt)<now?'Vencida':'Pendiente')}{field('Responsables',[contact.owner,...contact.shared].map(userName).join(', '))}{selectedTask.doneAt&&field('Completada el',crmDate(selectedTask.doneAt))}</dl>
          {!selectedTask.doneAt&&<div className="crm-row-actions"><button onClick={()=>edit({type:'task',item:selectedTask})}>Posponer</button><button disabled={busy} onClick={()=>save({type:'completeTask',id:selectedTask.id})}><Check size={15}/> Completar</button></div>}
        </section>
        <Timeline rows={contactHistory.filter(row=>row.taskId===selectedTask.id)} onRegister={()=>edit({type:'activity',contact,task:selectedTask})}/>
        <aside id="crm-related" className="crm-contact-related" aria-label="Registros relacionados">
          <section className="crm-contact-panel"><header><h3>Contacto</h3></header><button className="crm-link" onClick={()=>openContact(contact.id)}>{contact.name}</button></section>
          <section className="crm-contact-panel"><header><h3>Negociación</h3></header>{taskDeal?<button className="crm-link" onClick={()=>openDeal(taskDeal)}>{taskDeal.title}</button>:<p className="crm-contact-empty">Sin negociación vinculada.</p>}</section>
          <section className="crm-contact-panel"><header><h3>Campaña</h3></header><p>{campaignName(taskDeal?.campaignId)}</p></section>
        </aside>
      </div>
    </article>}
    {form&&data&&<CrmForms form={form} data={data} quotes={quotes} busy={busy} error={error} onClose={()=>{setForm(null);setError('');}} onSave={save}/>}
    {previewQuote&&deal&&<CrmQuotePreview number={previewQuote.number} quoteId={previewQuote.id} dealId={deal.id} onClose={()=>setPreviewQuote(null)}/>}
  </section>;
}
