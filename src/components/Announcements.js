'use client';

import {useEffect,useState} from 'react';
import {ArrowUpRight,Check,Megaphone,X} from 'lucide-react';
import {announcementAudiences,announcementStyles} from '../lib/announcements.mjs';
import {matchPastedPdvs} from '../lib/convenio-display.mjs';
import {announcementDestinations} from '../lib/announcement-destinations.mjs';
import './announcements.css';

const dateFormat=new Intl.DateTimeFormat('es-EC',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Guayaquil'});
const localFormat=new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeStyle:'short',timeZone:'America/Guayaquil'});
const toLocal=value=>value?localFormat.format(new Date(value)).replace(' ','T'):'';
const newDraft=()=>({title:'',message:'',audience:'all',pdvIds:[],template:0,colorStart:announcementStyles[0][1],
 colorEnd:announcementStyles[0][2],buttonLabel:'',buttonUrl:'',priority:false,startsAt:'',endsAt:''});
const receiveAction=item=>({type:'receive',id:item.id,bannerVersion:item.bannerVersion});

const destinationEndpoints={
 product:'/api/recipes?announcementDestination=product',material:'/api/recipes?announcementDestination=material',
 convenio:'/api/recipes/convenios?announcementDestination=1',contact:'/api/recipes/horeca-crm?view=announcementContacts',
 campaign:'/api/recipes/horeca-crm?view=announcementCampaigns',
};

function DestinationPicker({draft,onChange}){
 const [type,setType]=useState(draft.destination?.type||(draft.buttonUrl?'external':''));
 const [result,setResult]=useState(null),[query,setQuery]=useState('');
 useEffect(()=>{
  if(!destinationEndpoints[type])return;
  const controller=new AbortController();
  fetch(destinationEndpoints[type],{cache:'no-store',signal:controller.signal}).then(async response=>{
   const data=await response.json();
   if(!controller.signal.aborted)setResult({type,options:data.options||[],error:response.ok?'':data.error||'No se pudo cargar la lista.'});
  }).catch(()=>{if(!controller.signal.aborted)setResult({type,options:[],error:'No se pudo cargar la lista.'});});
  return ()=>controller.abort();
 },[type]);
 const selected=draft.destination?.id||'';
 const search=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const current=result?.type===type?result:null;
 const options=(current?.options||[]).filter(row=>row.id===selected||search([row.name,row.detail].join(' ')).includes(search(query.trim())))
  .sort((a,b)=>a.name.localeCompare(b.name,'es'));
 return <fieldset className="announcement-destination"><legend>Botón del anuncio</legend>
  <label>Tipo de destino<select value={type} onChange={event=>{
   setType(event.target.value);setQuery('');setResult(null);
   onChange({destination:null,buttonUrl:'',buttonLabel:event.target.value?draft.buttonLabel:''});
  }}><option value="">Sin botón</option>{Object.entries(announcementDestinations).map(([key,label])=><option key={key} value={key}>{label}</option>)}<option value="external">Enlace externo</option></select></label>
  {destinationEndpoints[type]&&<>
   <label>Buscar {announcementDestinations[type].toLowerCase()}<input type="search" value={query} onChange={event=>setQuery(event.target.value)}/></label>
   <label>Registro<select required value={selected} onChange={event=>{
    const row=options.find(option=>option.id===event.target.value);
    onChange({destination:row?{type,id:row.id}:null,buttonUrl:'',buttonLabel:draft.buttonLabel||(row?'Ver '+announcementDestinations[type].toLowerCase():'')});
   }}><option value="">{current?'Seleccionar registro':'Cargando registros…'}</option>
    {selected&&!options.some(row=>row.id===selected)&&<option value={selected}>Destino guardado</option>}
    {options.map(row=><option key={row.id} value={row.id}>{row.name}{row.detail?' · '+row.detail:''}</option>)}
   </select></label>
   {current?.error?<p role="status">{current.error}</p>:current&&!options.length&&<p>No hay coincidencias.</p>}
  </>}
  {type==='external'&&<label>Enlace externo<input type="url" required placeholder="https://" value={draft.buttonUrl} onChange={event=>onChange({buttonUrl:event.target.value})}/></label>}
  {type&&<label>Texto del botón<input required maxLength={35} value={draft.buttonLabel} onChange={event=>onChange({buttonLabel:event.target.value})}/></label>}
 </fieldset>;
}

function Banner({item,onClose,onReceive,preview=false,busy=false}){
 return <div className="announcement-banner" data-template={item.template} style={{'--announce-start':item.colorStart,'--announce-end':item.colorEnd}}>
  <Megaphone size={23} aria-hidden="true"/>
  <div className="announcement-copy"><strong>{item.title||'Título del anuncio'}</strong><p>{item.message||'El mensaje aparecerá aquí.'}</p></div>
  <div className="announcement-actions">
   {item.buttonLabel&&(preview?<span className="announcement-link">{item.buttonLabel}<ArrowUpRight size={15}/></span>:<a className="announcement-link" href={item.buttonUrl} target={item.destination?undefined:'_blank'} rel={item.destination?undefined:'noopener noreferrer'}>{item.buttonLabel}<ArrowUpRight size={15}/></a>)}
   {(preview||onReceive)&&<button type="button" disabled={preview||busy} onClick={onReceive}><Check size={16}/> Recibido</button>}
  </div>
  {(onClose||preview)&&<button type="button" className="announcement-close" aria-label="Ocultar anuncio" disabled={preview} onClick={onClose}><X size={20}/></button>}
 </div>;
}

export default function Announcements({open,account,onCount,destinationError}){
 const [feed,setFeed]=useState(null),[admin,setAdmin]=useState(null),[tab,setTab]=useState('inbox');
 const hideKey='bogati-announcements-hidden:'+account;
 const [hidden,setHidden]=useState(()=>{
  try{const saved=JSON.parse(localStorage.getItem(hideKey));if(Array.isArray(saved))return saved;}catch{}
  return [];
 });
 const [draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [filter,setFilter]=useState(''),[pasted,setPasted]=useState(''),[pasteResult,setPasteResult]=useState('');
 const [clock,setClock]=useState(Date.now);
 async function request(manage=false,action,signal){
  const response=await fetch('/api/recipes/announcements'+(manage?'?manage=1':''),{cache:'no-store',signal,
   ...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{})});
  const data=await response.json();
  if(!response.ok)throw Error(data.error+(data.requestId?' · '+data.requestId:''));
  return data;
 }
 useEffect(()=>{
  const controller=new AbortController();
  async function refresh(){
   try{
    const result=await request(false,null,controller.signal);
    if(!controller.signal.aborted){setFeed(result);setClock(Date.now());}
   }catch(error){if(!controller.signal.aborted)setError(error.message);}
  }
  void refresh();
  window.addEventListener('focus',refresh);
  const timer=setInterval(()=>{if(document.visibilityState==='visible')void refresh();},120000);
  return ()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[]);
 const nextChangeAt=feed?.nextChangeAt;
 useEffect(()=>{
  if(!nextChangeAt)return;
  const controller=new AbortController();
  const delay=Date.parse(nextChangeAt)-Date.now();
  if(delay>120000)return;
  const timer=setTimeout(async()=>{
   try{
    const result=await request(false,null,controller.signal);
    if(!controller.signal.aborted){setFeed(result);setClock(Date.now());}
   }catch(error){if(!controller.signal.aborted)setError(error.message);}
  },Math.max(0,delay)+300);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[nextChangeAt]);
 const items=feed?.items||[];
 const activeTab=(feed?.canPublish||feed?.canReadResults)?tab:'inbox';
 const count=items.filter(item=>item.active&&!item.receivedAt).length;
 useEffect(()=>{onCount(count);},[count,onCount]);
 const banner=items.find(item=>item.active&&!item.receivedAt&&!hidden.includes(item.bannerVersion)&&
  (!item.endsAt||Date.parse(item.endsAt)>clock));
 const change=(key,value)=>setDraft(current=>({...current,[key]:value}));
 async function mutate(action){
  if(busy)return;
  setBusy(true);setError('');
  try{
   const manage=action.type!=='receive';
   const result=await request(manage,action);
   if(manage){setAdmin(result);setDraft(null);setFeed(await request());setClock(Date.now());}
   else {setFeed(result);if(tab==='manage'&&admin)setAdmin(await request(true));}
  }catch(error){setError(error.message);}
  finally{setBusy(false);}
 }
 async function refreshManage(){
  setError('');setTab('manage');setAdmin(null);
  try{setAdmin(await request(true));}catch(error){setError(error.message);}
 }
 function hide(item){
  const next=[...hidden,item.bannerVersion].slice(-200);
  setHidden(next);
  try{localStorage.setItem(hideKey,JSON.stringify(next));}catch{}
 }
 function startEditor(item){
  setError('');setFilter('');setPasted('');setPasteResult('');
  setDraft(item?{...item,startsAt:toLocal(item.startsAt),endsAt:toLocal(item.endsAt)}:{...newDraft(),audience:admin?.restricted?'pdv':'all'});
 }
 function save(event){
  event.preventDefault();
  void mutate({...draft,type:'save',startsAt:draft.startsAt?draft.startsAt+'-05:00':'',endsAt:draft.endsAt?draft.endsAt+'-05:00':''});
 }
 function addPasted(){
  const {ids,unmatched}=matchPastedPdvs(pasted,admin.directory);
  change('pdvIds',[...new Set([...draft.pdvIds,...ids])]);
  setPasteResult(ids.length+' encontrados'+(unmatched.length?' · Sin coincidencia: '+unmatched.join(', '):''));
 }
 return <>
  {banner&&!open&&<div className="announcement-global"><Banner item={banner} busy={busy} onClose={()=>hide(banner)} onReceive={feed.canReceive?()=>mutate(receiveAction(banner)):null}/>{error&&<p className="announcement-error" role="alert">{error}</p>}</div>}
  {open&&<section className="announcements-page">
   {destinationError&&<p className="announcement-error" role="status">{destinationError}</p>}
   {banner&&<Banner item={banner} busy={busy} onClose={()=>hide(banner)} onReceive={feed.canReceive?()=>mutate(receiveAction(banner)):null}/>}
   <header className="announcement-header"><div><h1>Anuncios</h1></div>
    {activeTab==='manage'&&admin?.canPublish&&!draft&&<button className="announcement-primary" onClick={()=>startEditor()}>Nuevo anuncio</button>}</header>
   <nav className="announcement-tabs" aria-label="Secciones de anuncios">
    <button aria-pressed={activeTab==='inbox'} onClick={()=>{setTab('inbox');setError('');}}>Bandeja</button>
    {(feed?.canPublish||feed?.canReadResults)&&<button aria-pressed={activeTab==='manage'} onClick={refreshManage}>{feed.canPublish?'Publicación':'Resultados'}{feed.canPublish&&feed.canReadResults?' y confirmaciones':''}</button>}
   </nav>
   {error&&<p className="announcement-error" role="alert">{error}</p>}
   {activeTab==='inbox'&&<div className="announcement-list">
    {!feed&&!error&&<p role="status">Cargando anuncios…</p>}
    {feed&&!items.length&&<p>Aún no tienes anuncios.</p>}
    {items.map(item=><article className="announcement-record" key={item.id}>
     <Banner item={item} busy={busy} onReceive={feed.canReceive&&!item.receivedAt?()=>mutate(receiveAction(item)):null}/>
     <p>{item.receivedAt?'Recibido · '+dateFormat.format(new Date(item.receivedAt)):item.active?'Pendiente de confirmar':'Finalizado'}</p>
    </article>)}
   </div>}
   {activeTab==='manage'&&!admin&&!error&&<p role="status">Cargando publicaciones…</p>}
   {activeTab==='manage'&&admin&&!draft&&<div className="announcement-list">
    {!admin.items.length&&<p>Todavía no hay anuncios disponibles.</p>}
    {admin.items.map(item=>{
     const confirmed=item.recipients?.filter(row=>row.at).length;
     return <article className="announcement-record" key={item.id}>
      <Banner item={item} preview/>
      <div className="announcement-record-meta">
       <p>{item.createdByName&&item.createdByName+" · "}{announcementAudiences[item.audience]} · {item.archivedAt?'Archivado':item.active?'Activo':Date.parse(item.startsAt)>clock?'Programado':'Finalizado'}{item.recipients&&<> · {confirmed} de {item.recipients.length} confirmaron</>}</p>
       {!item.archivedAt&&!item.active&&Date.parse(item.startsAt)>clock&&<p>Se mostrará desde {dateFormat.format(new Date(item.startsAt))}.</p>}
       {admin.canPublish&&!item.archivedAt&&<div className="announcement-actions"><button onClick={()=>startEditor(item)}>Editar</button>
        <button disabled={busy} onClick={()=>{if(window.confirm('¿Archivar este anuncio? La barra dejará de mostrarse.'))void mutate({type:'archive',id:item.id});}}>Archivar</button></div>}
      </div>
      {item.recipients&&<details><summary>Ver confirmaciones</summary>
       <ul>{item.recipients.map(row=><li key={row.id}><strong>{row.label}</strong> · {row.at?['Recibido',dateFormat.format(new Date(row.at)),item.audience==='pdv'?row.by:null].filter(Boolean).join(' · '):row.noAccount?'Sin cuenta vinculada':'Pendiente'}</li>)}</ul>
      </details>}
     </article>;
    })}
   </div>}
   {activeTab==='manage'&&admin&&draft&&<form className="announcement-editor" onSubmit={save}>
    <div className="announcement-fields">
     <h2>{draft.id?'Editar anuncio':'Nuevo anuncio'}</h2>
     <label>Título<input required maxLength={90} value={draft.title} onChange={event=>change('title',event.target.value)}/></label>
     <label>Mensaje<textarea required maxLength={300} rows={3} value={draft.message} onChange={event=>change('message',event.target.value)}/></label>
     <label>Destinatarios<select value={draft.audience} onChange={event=>change('audience',event.target.value)}>{Object.entries(announcementAudiences).filter(([key])=>!admin.restricted||key==='pdv').map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
     {draft.audience==='pdv'&&<fieldset><legend>PDV seleccionados ({draft.pdvIds.length})</legend>
      <label>Buscar PDV<input type="search" value={filter} onChange={event=>setFilter(event.target.value)}/></label>
      <div className="announcement-pdvs">{admin.directory.filter(row=>row.name.toLowerCase().includes(filter.trim().toLowerCase())).map(row=><label key={row.id} className="announcement-check"><input type="checkbox" checked={draft.pdvIds.includes(row.id)} onChange={event=>change('pdvIds',event.target.checked?[...draft.pdvIds,row.id]:draft.pdvIds.filter(id=>id!==row.id))}/>{row.name}</label>)}</div>
      {!admin.directory.length&&<p>El directorio de PDV aún no está disponible.</p>}
      <label>Pegar lista de PDV<textarea rows={2} value={pasted} onChange={event=>setPasted(event.target.value)}/></label>
      <button type="button" disabled={!pasted.trim()} onClick={addPasted}>Añadir coincidencias</button>{pasteResult&&<p role="status">{pasteResult}</p>}
     </fieldset>}
     <DestinationPicker draft={draft} onChange={values=>setDraft(current=>({...current,...values}))}/>
     <div className="announcement-pair"><label>Inicio · Ecuador<input type="datetime-local" value={draft.startsAt} onChange={event=>change('startsAt',event.target.value)}/><small>Vacío para publicar ahora.</small></label>
     <label>Fin · Ecuador (opcional)<input type="datetime-local" value={draft.endsAt} onChange={event=>change('endsAt',event.target.value)}/></label></div>
     <label className="announcement-check"><input type="checkbox" checked={draft.priority} onChange={event=>change('priority',event.target.checked)}/> Mostrar antes que otros anuncios</label>
     <div className="announcement-actions"><button type="button" disabled={busy} onClick={()=>setDraft(null)}>Cancelar</button><button className="announcement-primary" disabled={busy}>{busy?'Guardando…':draft.id?'Guardar cambios':draft.startsAt?'Guardar publicación':'Publicar anuncio'}</button></div>
    </div>
    <div className="announcement-fields"><h2>Diseño de la barra</h2>
     <div className="announcement-palette" aria-label="Plantillas">{announcementStyles.map(([name,start,end],index)=><button type="button" aria-pressed={draft.template===index} key={name} onClick={()=>setDraft(current=>({...current,template:index,colorStart:start,colorEnd:end}))}>
      <span style={{background:`linear-gradient(110deg,${start},${end})`}}/>{name}</button>)}</div>
     <div className="announcement-pair"><label>Color inicial<input type="color" value={draft.colorStart} onChange={event=>change('colorStart',event.target.value)}/></label>
      <label>Color final<input type="color" value={draft.colorEnd} onChange={event=>change('colorEnd',event.target.value)}/></label></div>
     <h3>Vista previa</h3><Banner item={draft} preview/>
    </div>
   </form>}
  </section>}
 </>;
}
