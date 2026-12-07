"use client";

import {useEffect,useRef,useState} from 'react';
import Image from 'next/image';
import {Archive,ArchiveRestore,ArrowLeft,ArrowRight,Check,Copy,ExternalLink,Eye,Mail,Plus,RefreshCw,Search,Store,TicketPercent,Trash2} from 'lucide-react';
import {benefitMode,billingActions,billingModes,caseType,currentPublishedOffer,editableOffer,formatOfferDate,formatOfferHours,formatOfferMonth,formatRedemptionLimit,offerAvailability,offerClock,offerEmail,offerEvents,offerStates,searchable,unsubmittedOffer} from '../../lib/convenio-display.mjs';
import AgreementCard from './AgreementCard';
import OfferEditor,{Locations,QuickDialog} from './OfferEditor';
import PdvRegister from './PdvRegister';
import {CostComparison,RefreshCosts,useCampaignProducts} from './CampaignCosting';
import {campaignTotals} from '../../lib/convenio-costing.mjs';
import './convenios.css';

const route='/api/recipes/convenios';
const displayTime=new Intl.DateTimeFormat('es-EC',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Guayaquil'});
const checkedTime=new Intl.DateTimeFormat('es-EC',{timeStyle:'short',timeZone:'America/Guayaquil'});
const matches=(details,query)=>searchable([details.title,details.type,details.partner,...details.benefits.flatMap(benefit=>[benefit.title,benefit.products,benefit.code,billingModes[benefitMode(details,benefit)]])].join(' ')).includes(query);
const types=[
 ['all','Todos los tipos'],
 ['Convenio','Convenios'],
 ['Promoción','Promociones y descuentos'],
];
const viewHelp={
 review:'Solicitudes que esperan tu aprobación.',
 follow:'Consulta las solicitudes del equipo y registra el envío a TI o la confirmación en caja.',
 mine:'Tus borradores y el estado de las fichas que enviaste.',
 expired:'Consulta qué beneficios vencieron y en qué locales estuvieron habilitados.',
 archived:'Abre una ficha archivada para consultar su historial o restaurarla.',
};
const publishedLocations=offer=>offer.pdvs?.map(pdv=>pdv.name)??offer.locations??[];

async function request(options){
 const response=await fetch(route,{cache:'no-store',...options});
 const result=await response.json();
 if(!response.ok)throw Object.assign(Error(result.error+(result.requestId&&response.status>=500?' · Código '+result.requestId:'')),{status:response.status});
 return result;
}

function Availability({available}){
 return <span className={'cv-status cv-status-'+available.status}>{available.label}</span>;
}

function OfferContents({offer,locations=[],directory=[]}){
 const details=offer.details;
 const separate=details.format===2;
 return <div className={'cv-contents'+(details.artwork?' cv-contents-with-art':'')}>
  {details.artwork&&<figure className="cv-campaign-visual">
   <Image src={details.artwork} alt={'Arte de '+details.title} width={720} height={480} unoptimized/>
  </figure>}
  <div className="cv-benefit-list">
  {details.benefits.map((benefit,index)=>{
   const mode=benefitMode(details,benefit);
   const action=billingActions[mode];
   const redemption=formatRedemptionLimit(benefit);
   const targets=benefit.locations||directory.filter(pdv=>benefit.pdvIds?.includes(pdv.id)).map(pdv=>pdv.name);
   return <section className="cv-panel cv-benefit" key={benefit.id||index}>
   <div className="cv-panel-head"><h2>{action||benefit.title||'Cómo aplicar en caja'}</h2>{benefit.availability&&<Availability available={benefit.availability}/>}</div>
   {action&&benefit.title!==details.title&&<p className="cv-muted cv-hint">{benefit.title}</p>}
   <dl className="cv-facts">
    {mode&&<div><dt>Modalidad</dt><dd>{billingModes[mode]}</dd></div>}
    {benefit.allowance&&<div><dt>Cupo inicial de referencia</dt><dd><strong>{benefit.allowance}</strong></dd></div>}
    {benefit.validation&&<div><dt>Qué pedir</dt><dd>{benefit.validation}</dd></div>}
    {benefit.products&&<div><dt>Qué entregar</dt><dd>{benefit.products}</dd></div>}
    {benefit.discountValue&&<div><dt>Descuento</dt><dd><strong>{benefit.discountValue}</strong></dd></div>}
    {benefit.discountTarget&&<div><dt>Aplica a</dt><dd>{benefit.discountTarget==='invoice'?'Total de la factura':'Producto específico'}</dd></div>}
    {benefit.charge&&<div><dt>Cobro al cliente</dt><dd><strong>{benefit.charge}</strong></dd></div>}
    {benefit.code&&mode!=='consumption'&&<div><dt>{mode==='pick'?'Código de canje':'Código de caja'}</dt><dd><code>{benefit.code}</code></dd></div>}
    {redemption&&<div><dt>Límite de canjes</dt><dd>{redemption}</dd></div>}
    {benefit.reimbursement&&<div><dt>Reembolso al PDV</dt><dd>{benefit.reimbursement}</dd></div>}
    {separate&&<><div><dt>Vigencia</dt><dd>{formatOfferDate(benefit.startsOn)} al {formatOfferDate(benefit.endsOn)}</dd></div>
     <div><dt>Horario diario</dt><dd>{formatOfferHours(benefit)}</dd></div>
     {benefit.scope==='national'&&<div><dt>Alcance</dt><dd>Nacional</dd></div>}
     {targets.length===1&&<div><dt>PDV</dt><dd>{targets[0]}</dd></div>}</>}
   </dl>
   {targets.length>1&&<details className="cv-disclosure cv-targets"><summary>{targets.length} PDV</summary><ul>{targets.map(name=><li key={name}>{name}</li>)}</ul></details>}
   {benefit.instructions&&<div className="cv-instructions"><p>{benefit.instructions}</p></div>}
   <div className="cv-actions">
    {benefit.exampleUrl&&<a className="cv-button" href={benefit.exampleUrl} target="_blank" rel="noreferrer">Ver ticket de ejemplo<ExternalLink size={14}/></a>}
    {benefit.tutorialUrl&&<a className="cv-button" href={benefit.tutorialUrl} target="_blank" rel="noreferrer">Ver tutorial<ExternalLink size={14}/></a>}
   </div>
   </section>;
  })}
  </div>
  {(!separate||details.couponQuantity||locations.length===1)&&<section className="cv-panel cv-offer-summary">
   {locations.length===1&&<p className="cv-place"><Store size={16}/>{locations[0]}</p>}
   <dl className="cv-facts">
    {!separate&&<><div><dt>Vigencia</dt><dd>{formatOfferDate(details.startsOn)} al {formatOfferDate(details.endsOn)}</dd></div>
    <div><dt>Horario diario</dt><dd>{formatOfferHours(details)}</dd></div></>}
    {details.couponQuantity&&<div><dt>Cupones emitidos</dt><dd>{details.couponQuantity}</dd></div>}
   </dl>
   {!separate&&locations.length>1&&<details className="cv-disclosure cv-targets">
    <summary>{locations.length} PDV habilitados</summary>
    <ul>{locations.map(name=><li key={name}>{name}</li>)}</ul>
   </details>}
  </section>}
 </div>;
}

function Email({version,directory,busy,onAction}){
 const {subject,body}=offerEmail(version,directory);
 const [notice,setNotice]=useState('');
 async function copy(){
  try{await navigator.clipboard.writeText('Asunto: '+subject+'\n\n'+body);setNotice('Correo copiado.');}
  catch{setNotice('Selecciona el texto del correo y cópialo manualmente.');}
 }
 return <details className="cv-panel cv-disclosure" open={version.state==='approved'}>
  <summary><Mail size={17}/>Correo para TI</summary>
  <p className="cv-email-subject">{subject}</p>
  <textarea aria-label="Borrador del correo para TI" className="cv-email" value={body} readOnly rows={9}/>
  <div className="cv-actions"><button type="button" className="cv-button" onClick={copy}><Copy size={15}/>Copiar correo</button>
   {version.state==='approved'&&<button type="button" className="cv-button cv-primary" disabled={busy} onClick={()=>onAction({action:'sent'})}>Marcar enviado a TI</button>}
  </div>
  {notice&&<p role="status" className="cv-muted">{notice}</p>}
 </details>;
}

function ConfirmLocations({version,directory,busy,onAction}){
 const confirmed=new Set(version.confirmations.map(entry=>entry.pdvId));
 const targets=new Set(version.details.pdvIds);
 const pending=directory.filter(pdv=>targets.has(pdv.id)&&!confirmed.has(pdv.id));
 const [selected,setSelected]=useState(()=>pending.map(pdv=>pdv.id)),[note,setNote]=useState('');
 const toConfirm=pending.map(pdv=>pdv.id).filter(id=>selected.includes(id));
 return <section className="cv-panel">
  <div className="cv-panel-head"><h2>Activación en caja</h2><strong className="cv-confirmed">{confirmed.size} de {version.details.pdvIds.length} confirmados</strong></div>
  {pending.length===0?<p className="cv-muted">TI confirmó todos los locales de esta versión.</p>:<fieldset className="cv-form-fieldset" disabled={busy}>
   <p className="cv-muted cv-hint">Los PDV pendientes ya están seleccionados. Desmarca los locales donde TI aún debe confirmar{version.details.format===2?' algún beneficio aplicable':' la activación'}.</p>
   <Locations directory={pending} selected={toConfirm} onChange={setSelected} legend="PDV pendientes de confirmación" compact={pending.length<8}/>
   <label>Referencia de la confirmación <span className="cv-muted">(opcional)</span><input value={note} maxLength={600} onChange={event=>setNote(event.target.value)} placeholder="Asunto del correo o referencia de TI"/></label>
   <div className="cv-actions"><button type="button" className="cv-button cv-primary" disabled={!toConfirm.length||busy} onClick={()=>onAction({action:'confirm',pdvIds:toConfirm,note})}><Check size={17}/>{toConfirm.length?'Confirmar activación · '+toConfirm.length+' PDV':'Confirmar activación'}</button></div>
  </fieldset>}
 </section>;
}

function GiftCodeReview({benefit,busy,onAction}){
 const [code,setCode]=useState(benefit.code);
 return <div className="cv-grid cv-gift-review">
  <label>Código de Gift Card · {benefit.title}<input value={code} onChange={event=>setCode(event.target.value)} maxLength={80}/></label>
  <button type="button" className="cv-button" disabled={busy||!code.trim()||code.trim()===benefit.code} onClick={()=>onAction({action:'setGiftCode',benefitId:benefit.id,code})}>Guardar código</button>
 </div>;
}

function BeneficiaryList({benefit}){
 return <details className="cv-panel cv-disclosure">
  <summary>Beneficiarios · {benefit.title} ({benefit.beneficiaries.length})</summary>
  <table className="cv-beneficiary-list">
   <thead><tr><th scope="col">Nombre completo</th><th scope="col">Cédula</th><th scope="col">Cupo solicitado</th></tr></thead>
   <tbody>{benefit.beneficiaries.map(({name,cedula,allowance})=><tr key={cedula}><td>{name}</td><td>{cedula}</td><td>{allowance||benefit.allowance}</td></tr>)}</tbody>
  </table>
 </details>;
}

function SubmittedCosting({version}){
 const benefits=version.details.benefits.filter(benefit=>benefit.scenario?.items?.length);
 const {products,error,loading,retry}=useCampaignProducts(benefits.length>0&&version.state==='review');
 if(!benefits.length)return null;
 return <section className="cv-panel">
  <div className="cv-panel-head"><h2>Rentabilidad de la propuesta</h2>
   {version.state==='review'&&products&&<RefreshCosts loading={loading} onRefresh={retry}/>}
  </div>
  {error&&<p role="alert" className="cv-error">{error} <button type="button" className="cv-text-button" onClick={retry}>Reintentar</button></p>}
  {benefits.map(benefit=><section key={benefit.id}>
   <h3>{benefit.title}</h3>
   <CostComparison label="Al enviar" result={version.costing?.benefits.find(row=>row.id===benefit.id)} basketOnly={benefit.mode==='consumption'}/>
   {products&&<CostComparison label="Costos actuales" result={campaignTotals(benefit.scenario,products,benefit.mode)} basketOnly={benefit.mode==='consumption'}/>}
  </section>)}
 </section>;
}

function StaffDetails({record,directory,coordinator,busy,onAction}){
 const {current:version}=record;
 const {state,details}=version;
 const [returning,setReturning]=useState(false),[note,setNote]=useState('');
 const targets=directory.filter(pdv=>details.pdvIds.includes(pdv.id));
 const writable=!record.archived;
 return <>
  <SubmittedCosting version={version}/>
  {writable&&coordinator&&state==='review'&&<section className="cv-panel cv-review">
   {returning?<label>Qué debe corregir el equipo<textarea value={note} onChange={event=>setNote(event.target.value)} rows={3} maxLength={600}/></label>:<strong>Revisar versión {version.number}</strong>}
   {!returning&&details.format===2&&details.benefits.filter(benefit=>benefit.mode==='gift').map(benefit=><GiftCodeReview key={benefit.id} benefit={benefit} busy={busy} onAction={onAction}/>)}
   <div className="cv-actions">
    {returning?<><button type="button" className="cv-button" onClick={()=>setReturning(false)}>Cancelar</button><button type="button" className="cv-button cv-primary" disabled={!note.trim()||busy} onClick={()=>onAction({action:'return',note})}>Devolver al equipo</button></>:<>
     <button type="button" className="cv-button" onClick={()=>setReturning(true)} disabled={busy}>Devolver con comentario</button>
     <button type="button" className="cv-button cv-primary" disabled={busy||(details.format===2&&details.benefits.some(benefit=>benefit.mode==='gift'&&!benefit.code))} onClick={()=>onAction({action:'approve'})}><Check size={17}/>Aprobar versión</button>
    </>}
   </div>
  </section>}
  <section className="cv-panel">
   <dl className="cv-facts">
    <div><dt>PDV participantes</dt><dd>{targets.length===1?targets[0].name:targets.length+' locales'}</dd></div>
    {details.notes&&<div className="cv-wide"><dt>Observaciones para TI</dt><dd>{details.notes}</dd></div>}
   </dl>
   {targets.length>1&&<details className="cv-disclosure cv-targets"><summary>Ver locales</summary><ul>{targets.map(pdv=><li key={pdv.id}>{pdv.name}</li>)}</ul></details>}
  </section>
  {details.benefits.filter(benefit=>benefit.mode==='consumption'&&benefit.beneficiaries?.length).map(benefit=><BeneficiaryList key={benefit.id} benefit={benefit}/>)}
  {writable&&coordinator&&['approved','sent','confirmed'].includes(state)&&<Email version={version} directory={directory} busy={busy} onAction={onAction}/>}
  {writable&&coordinator&&['sent','confirmed'].includes(state)&&<ConfirmLocations key={record.revision} version={version} directory={directory} busy={busy} onAction={onAction}/>}
  <OfferContents offer={version} directory={directory}/>
  {writable&&['approved','sent','confirmed'].includes(state)&&<div className="cv-actions"><button type="button" className="cv-button" onClick={()=>onAction({action:'revise'})} disabled={busy}>Crear versión para cambios</button></div>}
 </>;
}

function Activity({record}){
 return <details className="cv-panel cv-disclosure">
  <summary>Historial</summary>
  <ol className="cv-history">{record.activity.map((event,index)=><li key={index}>
   <strong>{offerEvents[event.action]}</strong>
   <span>Versión {event.version} · {displayTime.format(new Date(event.at))} · {event.actor}{event.pdvIds.length?' · '+event.pdvIds.length+' PDV':''}</span>
   {event.note&&<p>{event.note}</p>}
  </li>)}</ol>
 </details>;
}

const archivedStatus={status:'archived',label:'Archivada'};
function OfferCard({record,published,open}){
 const details=published?record.details:record.current.details;
 const version=record.current;
 const available=published?record.availability:record.archived?archivedStatus:version.state==='confirmed'&&details.format!==2?offerAvailability(details):{status:version.state,label:offerStates[version.state]};
 const expired=published&&available.status==='expired';
 const locations=publishedLocations(record);
 const locationSummary=locations.length===1?locations[0]:locations.length+' PDV '+(expired?'participantes':'habilitados');
 const period=expired?'Venció el '+formatOfferDate(details.endsOn):'Hasta '+formatOfferDate(details.endsOn)+(details.opens?' · '+formatOfferHours(details):'');
 return <button type="button" className={'cv-card'+(published?' cv-card-live':'')} onClick={open}>
  <div className="cv-card-top"><span className={'cv-card-type cv-kind-'+(caseType(details)==='Convenio'?'agreement':'promotion')}><TicketPercent size={14}/>{caseType(details)}</span><Availability available={available}/></div>
  <h2>{details.title}</h2>
  {record.archiveKey&&details.benefits[0].title!==details.title&&<span className="cv-card-meta">{details.benefits[0].title}</span>}
  {details.partner&&<span className="cv-card-meta">{details.partner}</span>}
  {published&&locations.length>0&&<span className="cv-card-place"><Store size={14}/>{locationSummary}</span>}
  <span className="cv-card-meta cv-card-period">{published?period:details.pdvIds.length+' PDV · Versión '+version.number}</span>
  <span className="cv-card-link">{published&&!expired?'Ver cómo aplicar':'Ver ficha'} <ArrowRight size={16}/></span>
 </button>;
}

function ActiveBenefits({offers,searching,onOpen}){
 const agreements=offers.filter(offer=>caseType(offer.details)==='Convenio');
 const promotions=offers.filter(offer=>caseType(offer.details)==='Promoción');
 return <div className="cv-active-board">
  <section className="cv-active-section" aria-labelledby="cv-active-agreements">
   <h2 id="cv-active-agreements">Convenios</h2>
   {agreements.length?<div className="cv-agreement-grid">
    {agreements.map(offer=><AgreementCard key={offer.id+':'+offer.version} details={offer.details} onOpen={()=>onOpen(offer)}/>)}
   </div>:<p className="cv-section-empty">{searching?'No hay convenios que coincidan.':'No hay convenios activos.'}</p>}
  </section>
  <section className="cv-active-section" aria-labelledby="cv-active-promotions">
   <h2 id="cv-active-promotions">Promociones y descuentos</h2>
   {promotions.length?<div className="cv-promotion-grid">
    {promotions.map(offer=><button type="button" className="cv-active-promotion" key={offer.id+':'+offer.version} onClick={()=>onOpen(offer)}><span>{offer.details.title}</span></button>)}
   </div>:<p className="cv-section-empty">{searching?'No hay promociones ni descuentos que coincidan.':'No hay promociones ni descuentos activos.'}</p>}
  </section>
 </div>;
}

function ExpiredFilters({offers,directory,month,pdvId,onMonth,onPdv}){
 const pdvs=new Map(directory.map(pdv=>[pdv.id,pdv]));
 for(const offer of offers)for(const pdv of offer.pdvs)pdvs.set(pdv.id,pdv);
 const choices=[...pdvs.values()].sort((a,b)=>a.name.localeCompare(b.name,'es'));
 const months=[...new Set(offers.map(offer=>offer.details.endsOn.slice(0,7)))].sort().reverse();
 return <div className="cv-expired-filters">
  {choices.length>1&&<label>PDV<select value={pdvId} onChange={event=>onPdv(event.target.value)}>
   <option value="">Todos los PDV</option>{choices.map(pdv=><option key={pdv.id} value={pdv.id}>{pdv.name}</option>)}
  </select></label>}
  <label>Mes de vencimiento<select value={month} onChange={event=>onMonth(event.target.value)}>
   <option value="">Todos los meses</option>{months.map(value=><option key={value} value={value}>{formatOfferMonth(value)}</option>)}
  </select></label>
 </div>;
}

function ReplicateOffer({details,directory,busy,error,onClose,onSave}){
 const [pdvIds,setPdvIds]=useState([]);
 return <QuickDialog title="Replicar a otros PDV" onClose={onClose}>
  <p className="cv-muted">Elige los locales para el nuevo borrador. Podrás revisar las condiciones y fechas antes de enviarlo.</p>
  <Locations directory={directory} selected={pdvIds} onChange={setPdvIds} legend="PDV del nuevo borrador" allowPaste/>
  {error&&<p role="alert" className="cv-error">{error}</p>}
  <div className="cv-actions">
   <button type="button" className="cv-button" onClick={onClose} disabled={busy}>Cancelar</button>
   <button type="button" className="cv-button cv-primary" disabled={busy||!pdvIds.length} onClick={()=>{
    const fields={...editableOffer(details)};
    delete fields.artwork;
    const benefits=fields.benefits.map(benefit=>({...benefit,scope:'selected',pdvIds,code:''}));
    onSave({action:'create',copyArtwork:true,replica:true,details:{...fields,benefits}});
   }}>{busy?'Guardando…':'Crear borrador'}</button>
  </div>
 </QuickDialog>;
}

function ManageOffer({record,action,busy,error,onClose,onAction}){
 const label={archive:'Archivar ficha',restore:'Restaurar ficha',delete:'Eliminar borrador'}[action];
 return <QuickDialog title={label} onClose={onClose}>
  <p><strong>{record.current.details.title}</strong></p>
  {action==='delete'?<p>El borrador y sus datos se eliminarán definitivamente.</p>:
   action==='archive'?<><p>La ficha pasará a Archivadas con sus versiones y su historial.</p>
    {record.hasPublished&&<p>Dejará de aparecer en Vigentes cuando los PDV actualicen. Para retirar la promoción de caja, coordina la desactivación en el POS con TI.</p>}</>:
    <><p>La ficha volverá a Solicitudes con su estado anterior.</p>
     {record.hasPublished&&<p>Si sigue vigente, los PDV confirmados podrán verla de nuevo al actualizar.</p>}</>}
  {error&&<p role="alert" className="cv-error">{error}</p>}
  <div className="cv-actions">
   <button type="button" className="cv-button" data-dialog-focus onClick={onClose} disabled={busy}>Cancelar</button>
   <button type="button" className={'cv-button '+(action==='delete'?'cv-danger':'cv-primary')} disabled={busy} onClick={()=>onAction({action})}>{busy?'Guardando…':label}</button>
  </div>
 </QuickDialog>;
}

export default function ConveniosWorkspace({permission,actor}){
 const [data,setData]=useState(null),[selected,setSelected]=useState(null),[query,setQuery]=useState('');
 const [preview,setPreview]=useState(false);
 const [replicating,setReplicating]=useState(false);
 const [management,setManagement]=useState('');
 const [registerFilters,setRegisterFilters]=useState({});
 const [staffState,setStaffState]=useState('');
 const [list,setList]=useState('active'),[kind,setKind]=useState('all'),[retry,setRetry]=useState(0);
 const [loading,setLoading]=useState(true),[clock,setClock]=useState(()=>Date.now());
 const [expiryMonth,setExpiryMonth]=useState(''),[historicPdv,setHistoricPdv]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const workspace=useRef(null);
 const selectedId=selected?.id;
 const access=data?.permission??permission;
 const isPdv=access==='pdv',coordinator=access==='coordinator';
 function receive(result){
  const received=Date.now();
  setClock(received);
  setData({...result,clockOffset:result.checkedAt?Date.parse(result.checkedAt)-received:0});
 }
 useEffect(()=>{
  const controller=new AbortController();
  request({signal:controller.signal}).then(result=>{if(!controller.signal.aborted)receive(result);})
   .catch(failure=>{
    if(controller.signal.aborted)return;
    if(failure.status===401||failure.status===403)setData(null);
    setError(failure.message);
   }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[retry]);
 const clockOffset=data?.clockOffset??0;
 useEffect(()=>{
  let timer;
  function tick(){
   clearTimeout(timer);
   const now=Date.now();
   setClock(now);
   // Only the clock changes here. The browser never requests new data on a timer.
   timer=setTimeout(tick,60_000-(now+clockOffset)%60_000);
  }
  timer=setTimeout(tick,60_000-(Date.now()+clockOffset)%60_000);
  document.addEventListener('visibilitychange',tick);
  return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',tick);};
 },[clockOffset]);
 useEffect(()=>{workspace.current?.scrollTo(0,0);},[selectedId]);
 function refresh(){
  if(loading||busy)return;
  setLoading(true);setError('');setNotice('');setRetry(value=>value+1);
 }
 function pick(selection){setSelected(selection);setPreview(false);setReplicating(false);setManagement('');setError('');setNotice('');}
 const activeList=list==='active';
 const expiredList=list==='expired';
 const registerList=!isPdv&&list==='register';
 const archivedList=!isPdv&&list==='archived';
 const publishedList=activeList||expiredList;
 const staffList=!publishedList&&!registerList;
 const records=data?.records||[];
 const ecuadorClock=offerClock(new Date(clock+clockOffset));
 const active=(isPdv?records:data?.active||[]).map(offer=>currentPublishedOffer(offer,ecuadorClock)).filter(Boolean);
 const expired=data?.expired||[];
 const newOffer=selected?.id==='new';
 const expiredDetail=selected?.view==='expired';
 const publishedDetail=selected?.view==='active'||expiredDetail;
 const selectedList=expiredDetail?expired:publishedDetail?active:records;
 const record=selected&&selectedList.find(item=>item.id===selected.id&&(!publishedDetail||item.version===selected.version)&&(!expiredDetail||item.archiveKey===selected.archiveKey))
  ||(selected?.view==='active'?active.find(item=>item.id===selected.id):null);
 const staffRecord=record&&!publishedDetail&&!isPdv?record:null;
 const publishedStaffRecord=publishedDetail&&!isPdv&&record?records.find(item=>item.id===record.id):null;
 const editing=!isPdv&&(newOffer||!staffRecord?.archived&&['draft','returned'].includes(staffRecord?.current.state));
 const deletable=staffRecord&&unsubmittedOffer(staffRecord);
 const canArchive=staffRecord&&(coordinator||deletable);
 const defaultStaffList=coordinator?'follow':'mine';
 function manage(action){setError('');setManagement(action);}
 async function act(body){
  if(busy||loading)return;
  setBusy(true);setError('');setNotice('');
  try{
   const {id,...result}=await request({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,id:staffRecord?.id,revision:staffRecord?.revision})});
   receive(result);
   setSelected(body.action==='delete'?null:{id});
   setReplicating(false);
   setManagement('');
   if(body.action==='archive'||body.action==='restore'||body.action==='delete'){
    setList(body.action==='archive'||body.action==='delete'&&archivedList?'archived':defaultStaffList);
    setStaffState('');
   }
   if(body.action==='create')setList(coordinator&&body.submitNow?'review':coordinator?'follow':'mine');
   setNotice(offerEvents[body.submitNow?'submit':body.action]+'.');
  }catch(failure){setError(failure.message);}
  finally{setBusy(false);}
 }
 const approvals=coordinator?records.filter(item=>!item.archived&&item.current.state==='review'):[];
 const listings=expiredList?expired:publishedList?active:list==='review'?approvals:
  records.filter(item=>Boolean(item.archived)===archivedList&&(list!=='mine'||item.author===actor));
 const searchText=searchable(query);
 const showStaffState=staffList&&!archivedList&&list!=='review';
 const filtered=Boolean(searchText)||(!activeList&&kind!=='all')||Boolean(expiredList&&(historicPdv||expiryMonth))||Boolean(showStaffState&&staffState);
 const shown=listings.filter(item=>{
  const details=publishedList?item.details:item.current.details;
  if(expiredList&&expiryMonth&&details.endsOn.slice(0,7)!==expiryMonth)return false;
  if(expiredList&&historicPdv&&!item.pdvs.some(pdv=>pdv.id===historicPdv))return false;
  if(showStaffState&&staffState==='activation'&&(!['approved','sent','confirmed'].includes(item.current.state)||
   item.current.confirmations.length===details.pdvIds.length))return false;
  return (activeList||kind==='all'||caseType(details)===kind)&&matches(details,searchText);
 });
 const details=publishedDetail?record?.details:staffRecord?.current.details;
 const returned=staffRecord?.current.state==='returned'?staffRecord.activity.find(event=>event.action==='return'&&event.version===staffRecord.current.number):null;
 const tabs=[['active','Vigentes'],...(isPdv?[]:coordinator?
  [['review','Pendientes de aprobación'],['follow','Solicitudes'],['register','Registro por PDV']]:
  [['mine','Mis solicitudes'],['register','Registro por PDV']]),['expired','Historial'],...(isPdv?[]:[['archived','Archivadas']])];
 const emptyTitle=archivedList?'Aún no hay fichas archivadas.':expiredList?'Aún no hay beneficios vencidos.':list==='review'?'No hay solicitudes por revisar.':'Aún no hay fichas en esta vista.';
 return <section ref={workspace} className="cv-workspace" aria-label="Convenios y promociones" tabIndex={0}>
  {selected&&<button type="button" className="cv-back" onClick={()=>pick(null)} disabled={busy}><ArrowLeft size={16}/>Volver a convenios</button>}
  <header className="cv-header">
   <div>
    <h1>{newOffer?(selected.type==='Convenio'?'Nuevo convenio':'Nueva promoción'):details?.title||'Convenios y promociones'}</h1>
    {details&&<div className="cv-subtitle">{caseType(details)}{details.partner?' · '+details.partner:''}{staffRecord&&' · Versión '+staffRecord.current.number}</div>}
    {(newOffer||staffRecord&&!preview)&&<p className="cv-subtitle cv-requester">Solicitante · {staffRecord?.author??actor}</p>}
    {staffRecord?.replicatedFrom&&!preview&&<p className="cv-subtitle">Replicada de {staffRecord.replicatedFrom.title}</p>}
    {isPdv&&data?.pdv&&!selected&&<p className="cv-place"><Store size={17}/>{data.pdv.name}</p>}
   </div>
   {!isPdv&&data&&!selected&&<div className="cv-actions">
    <button className="cv-button" type="button" onClick={()=>pick({id:'new',type:'Promoción'})}><Plus size={16}/>Nueva promoción</button>
    <button className="cv-button cv-primary" type="button" onClick={()=>pick({id:'new',type:'Convenio'})}><Plus size={16}/>Nuevo convenio</button>
   </div>}
   {details&&<div className="cv-actions">
    {!preview&&<Availability available={publishedDetail?record.availability:staffRecord.archived?archivedStatus:{status:staffRecord.current.state,label:offerStates[staffRecord.current.state]}}/>}
    {publishedStaffRecord&&<button type="button" className="cv-button" onClick={()=>pick({id:publishedStaffRecord.id})}>Abrir ficha interna</button>}
    {staffRecord&&!editing&&<button type="button" className="cv-button" onClick={()=>setPreview(value=>!value)} disabled={busy}><Eye size={16}/>{preview?'Volver a la ficha':'Vista PDV'}</button>}
    {!preview&&canArchive&&<button type="button" className="cv-button" onClick={()=>manage(staffRecord.archived?'restore':'archive')} disabled={busy}>
     {staffRecord.archived?<><ArchiveRestore size={16}/>Restaurar</>:<><Archive size={16}/>Archivar</>}
    </button>}
    {!preview&&deletable&&<button type="button" className="cv-button cv-danger-outline" onClick={()=>manage('delete')} disabled={busy}><Trash2 size={16}/>Eliminar borrador</button>}
   </div>}
   {(!selected||publishedDetail)&&<div className="cv-refresh">
    {data?.checkedAt&&<span className="cv-muted" role="status">Última consulta {checkedTime.format(new Date(data.checkedAt))}</span>}
    <button type="button" className="cv-button" onClick={refresh} disabled={loading||busy}><RefreshCw size={16}/>{loading?'Actualizando…':'Actualizar ahora'}</button>
   </div>}
  </header>
  {notice&&<p className="cv-notice" role="status">{notice}</p>}
  {error&&<div className="cv-error" role="alert">{error}</div>}
  {!data&&!error&&<p className="cv-muted" role="status">Cargando convenios…</p>}
  {data&&!selected&&<>
   <div className="cv-toolbar">
    <div className="cv-tabs" role="group" aria-label="Vistas de convenios">
     {tabs.map(([value,label])=><button type="button" key={value} aria-pressed={list===value} onClick={()=>setList(value)}>
      {label}{value==='review'&&<span className="cv-tab-count">{approvals.length}</span>}
     </button>)}
    </div>
    {!registerList&&<div className="cv-filters">
     <label className="cv-search"><Search size={17}/><input type="search" aria-label="Buscar convenios y promociones" placeholder="Buscar empresa, producto o código" value={query} onChange={event=>setQuery(event.target.value)}/></label>
     {!activeList&&<select aria-label="Filtrar por tipo" value={kind} onChange={event=>setKind(event.target.value)}>
      {types.map(([value,label])=><option key={value} value={value}>{label}</option>)}
     </select>}
     {showStaffState&&<select aria-label="Filtrar por estado" value={staffState} onChange={event=>setStaffState(event.target.value)}>
      <option value="">Todos los estados</option><option value="activation">Por activar</option>
     </select>}
    </div>}
   </div>
   {viewHelp[list]&&<p className="cv-view-help">{viewHelp[list]}</p>}
   {expiredList&&<ExpiredFilters offers={expired} directory={data.directory??[]} month={expiryMonth} pdvId={historicPdv} onMonth={setExpiryMonth} onPdv={setHistoricPdv}/>}
   {registerList?<PdvRegister records={data.register||[]} directory={data.directory} actor={actor} date={ecuadorClock.date}
    filters={registerFilters} setFilters={setRegisterFilters} openable={new Set(records.map(item=>item.id))} onOpen={id=>pick({id})}/>
    :activeList?<ActiveBenefits offers={shown} searching={Boolean(searchText)} onOpen={offer=>pick({id:offer.id,version:offer.version,view:'active'})}/>:shown.length?<div className="cv-cards">
    {shown.map(item=><OfferCard key={expiredList?[item.id,item.version,item.archiveKey].join(':'):item.id} record={item} published={publishedList} open={()=>pick({id:item.id,version:item.version,archiveKey:item.archiveKey,view:expiredList?'expired':'staff'})}/>)}
   </div>:<div className="cv-empty">
    <TicketPercent size={25}/>
    <p>{filtered?'Sin coincidencias.':emptyTitle}</p>
    {filtered&&<button type="button" className="cv-text-button" onClick={()=>{setQuery('');setKind('all');setStaffState('');if(expiredList){setExpiryMonth('');setHistoricPdv('');}}}>Limpiar filtros</button>}
   </div>}
  </>}
  {data&&selected&&<>
   {returned&&<p className="cv-error"><strong>Corrección solicitada</strong> · {returned.note}</p>}
   {editing&&<div hidden={preview}><OfferEditor key={staffRecord?staffRecord.id+':'+staffRecord.revision:'new'} record={staffRecord} directory={data.directory} coordinator={coordinator} newType={selected.type} onSave={act} busy={busy}/></div>}
   {record&&publishedDetail&&<OfferContents offer={record} locations={isPdv?[data.pdv.name]:publishedLocations(record)}/>}
   {staffRecord&&preview&&<><p className="cv-notice">Vista PDV de la versión guardada.</p><OfferContents offer={staffRecord.current} directory={data.directory}/></>}
   {staffRecord&&!editing&&!preview&&<>
    <StaffDetails key={staffRecord.id+':'+staffRecord.revision} record={staffRecord} directory={data.directory} coordinator={coordinator} onAction={act} busy={busy}/>
    {!staffRecord.archived&&<div className="cv-actions cv-duplicate">{details.benefits.length>0&&details.benefits.every(benefit=>benefitMode(details,benefit)!=='consumption')&&
     <button type="button" className="cv-button" disabled={busy} onClick={()=>{setError('');setReplicating(true);}}><Store size={15}/>Replicar a otros PDV</button>}
     <button type="button" className="cv-button" disabled={busy} onClick={()=>{
     const {artwork,...fields}=details;
     act({action:'create',copyArtwork:Boolean(artwork),details:{...fields,title:'Copia de '+details.title.slice(0,141),benefits:details.benefits.map(benefit=>({
     ...benefit,
     ...(['gift','pick'].includes(benefitMode(details,benefit))?{code:''}:{}),
     ...(benefit.mode==='consumption'?{beneficiaries:[]}:{}),
    }))}});
    }}><Copy size={15}/>Duplicar como borrador</button></div>}
   </>}
   {staffRecord&&replicating&&<ReplicateOffer details={details} directory={data.directory} busy={busy} error={error} onClose={()=>setReplicating(false)} onSave={act}/>}
   {staffRecord&&management&&<ManageOffer record={staffRecord} action={management} busy={busy} error={error} onClose={()=>{setManagement('');setError('');}} onAction={act}/>}
   {staffRecord&&!preview&&<Activity record={staffRecord}/>}
   {!record&&!newOffer&&<p className="cv-empty">Esta ficha ya no está disponible.</p>}
  </>}
 </section>;
}
