import SurveyResults from './SurveyResults';
import {useEffect,useState} from 'react';
import {send} from './survey-client';
import StudyEditor,{Preview} from './StudyEditor';
import {issues} from '@/lib/study-config.mjs';
import {Copy,Plus,ArrowLeft,ChevronRight,ClipboardList} from 'lucide-react';
import {ranges} from '@/lib/survey.mjs';
import './survey.css';

function Duplicate({uid,title,busy,load}){
 const [editing,toggle]=useState(false);
 return editing?<form className="duplicate-form" onSubmit={e=>{
  e.preventDefault();
  const name=new FormData(e.currentTarget).get('title').trim();
  if(name&&!busy)load('copy',{uid,title:name},'Avance');
 }}>
 <label>Nombre de la nueva campaña<input autoFocus required pattern=".*\S.*" name="title" defaultValue={title+' · Copia'}/></label>
 <p>El borrador conserva preguntas, saltos, PDV, horarios, cuotas e incentivo. Empieza sin fechas, equipo ni respuestas.</p>
 <nav><button type="button" disabled={busy} onClick={()=>toggle(false)}>Cancelar</button><button className="go" disabled={busy}>Crear copia</button></nav>
 </form>:<button disabled={busy} onClick={()=>toggle(true)}><Copy size={16}/> Duplicar</button>;
}

export default function SurveyAdmin(){
 const [d,set]=useState(),[err,warn]=useState(''),[tab,show]=useState('Avance'),[edit,open]=useState(null),[busy,wait]=useState(false);
 const [home,showHome]=useState(null),[editor,editConfig]=useState(null),[filter,search]=useState('');
 async function load(action,params={},nextTab){
  wait(true);warn('');
  try{
   if(action==='list'){
    showHome(await send('list'));set(null);open(null);editConfig(null);return;
   }
   let uid=params.uid||d?.uid||'testeo';
   if(action&&action!=='dashboard'){
    const result=await send(action,{...params,uid});
    uid=result.uid||uid;open(null);if(action==='copy')search('');
   }
   const data=await send('dashboard',{uid});
   set({...data,uid});editConfig(null);if(nextTab)show(nextTab);
  }catch(e){warn(e.message)}
  finally{wait(false)}
 }
 useEffect(()=>{let active=true;send('list').then(v=>{if(active)showHome(v)}).catch(e=>{if(active)warn(e.message)});return()=>{active=false}},[]);
 const error=err&&<p role="alert">{err}</p>;
 const create=async()=>{
  try{const {directory}=home;
   editConfig({directory,create:true,initial:{title:'',goal:100,minutes:15,ages:false,stores:[],quotas:{},items:[]}});
  }catch(e){warn(e.message)}
 };
 if(editor)return <div className="survey admin">{error}<StudyEditor {...editor} busy={busy} cancel={()=>editConfig(null)} save={(config,next)=>load('save',{config,create:editor.create,version:d?.version},next)}/>{error}</div>;
 if(!d){
  if(!home)return <div className="survey">{err||'Consultando campañas…'}</div>;
  const list=home.list;
  const active=list.filter(x=>x.status==='Activa');
  const order=['Activa','En pausa','Borrador','Finalizada','Archivada'];
  return <div className="survey admin">{error}<nav><div><small>Producto / Formularios</small><h1>Campañas</h1></div>{home.admin&&<button className="go" onClick={create}><Plus size={18}/> Nueva campaña</button>}</nav>
  <div className="summary">{[['Activas',active.length],['Entrevistas completas',list.reduce((n,x)=>n+x.total,0)],['Borradores',list.filter(x=>x.status==='Borrador').length]].map(([label,n])=><div key={label}><small>{label}</small><h1>{n}</h1></div>)}</div>
  <input placeholder="Buscar una campaña" value={filter} onChange={e=>search(e.target.value)}/>
  {list.filter(x=>x.title.toLowerCase().includes(filter.toLowerCase())).sort((a,b)=>order.indexOf(a.status)-order.indexOf(b.status)).map(x=><div className="study-row" key={x.uid}><button className="campaign" onClick={()=>load('dashboard',{uid:x.uid},'Avance')}>
  <ClipboardList size={26}/><div><strong>{x.title}</strong><br/><small>{x.status} · {x.count} PDV · {x.ownerName}</small></div><div>{x.total} de {x.goal} entrevistas<progress value={x.total} max={x.goal||1}/></div><ChevronRight size={20}/></button>{x.canManage&&<Duplicate uid={x.uid} title={x.title} busy={busy} load={load}/>}</div>)}</div>
 }
 const {title,goal,items}=d.config;
 const problems=issues(d.config);
 const url=path=>'/'+path+'?campaña='+encodeURIComponent(d.uid);
 const find=id=>d.stores.find(p=>p.id===id)?.name;
 const name=id=>d.team.find(p=>p.id===id)?.name;
 const cities=[...new Set(d.stores.map(p=>p.city))];
 const stamp=n=>new Date(n).toLocaleString('es-EC',{timeZone:'America/Guayaquil'});
 const answer=(e,k)=>[e.answers[k]].flat().map(j=>( ['single','multiple'].includes(items.find(x=>x.id===k)?.type)?items.find(x=>x.id===k)?.options[j]:j)??j).join(', ')||'—';
 async function download(){
  wait(true);warn('');
  try{
   const response=await fetch('/api/recipes/encuestas',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'export',uid:d.uid})});
   if(!response.ok)throw Error((await response.json()).error);
   const link=document.createElement('a');
   link.href=URL.createObjectURL(await response.blob());
   link.download='Encuestas-'+title.replace(/[^a-z0-9áéíóúñ-]+/gi,'-')+'.csv';
   link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }catch(e){warn(e.message)}finally{wait(false)}
 }
 return <div className="survey admin"><nav><button onClick={()=>load('list')}><ArrowLeft size={16}/> Campañas</button>{d.admin&&<><button disabled={d.locked||d.active} onClick={()=>editConfig({initial:d.config,directory:d.directory})}>Configurar</button><Duplicate key={d.uid} uid={d.uid} title={title} busy={busy} load={load}/></>}</nav><h1>{title}</h1>
 <p>{d.status||(d.active?'En curso':'En pausa')} · {d.stores.reduce((n,p)=>n+p.done,0)} de {goal} entrevistas · {d.stores.length} PDV</p>
 <nav>{['Avance','Cuestionario',...(d.read?['Resultados']:[]),...(d.admin?['Encuestadores','Supervisores']:[])].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>show(t)}>{t}</button>)}
 <button disabled={busy} onClick={()=>load()}>Actualizar</button>
 {d.admin&&!d.active&&['Finalizada','Archivada'].map(status=><button key={status} disabled={busy} onClick={()=>load('campaign',{status})}>{status==='Finalizada'?'Finalizar':'Archivar'}</button>)}
 {d.admin&&<button className="go" disabled={busy||!d.active&&!!problems.length} onClick={()=>load('campaign',{active:!d.active})}>{d.active?'Pausar campaña':'Activar campaña'}</button>}</nav>
 {error}
 {d.admin&&d.locked&&<p>Ya hay entrevistas. Duplica la campaña para cambiar las preguntas sin alterar los resultados.</p>}
 {d.admin&&!d.active&&problems.map((x,i)=><p key={i}>{x}</p>)}
 {tab==='Cuestionario'&&<Preview items={items}/>}
 {tab==='Avance'&&<div className="areas">{cities.map(c=>{
 const group=d.stores.filter(p=>p.city===c);
 return <article key={c}><h2>{c} · {group.reduce((n,p)=>n+p.done,0)} / {group.reduce((n,p)=>n+p.goal,0)}</h2>
 {d.config.ages&&<small>Edad · Completas / meta · Cupos libres</small>}
 {d.config.ages&&group[0].bands.map((b,i)=><div className="band" key={i}>{ranges[i]} años <span>{b.done} / {b.goal}</span><b>{b.left} libres</b></div>)}
 <h3>Establecimientos</h3>{group.map(p=><div className="band" key={p.id}><div>{p.name}<br/><small>{p.time} · {p.reserved} en curso</small></div><b>{p.done}/{p.goal}</b></div>)}</article>})}</div>}
 {tab==='Encuestadores'&&<><a href={url('encuestas')} target="_blank" rel="noreferrer">Abrir portal de encuestadores ↗</a>
 {edit?<form key={edit.id||'new'} onSubmit={e=>{e.preventDefault();const f=new FormData(e.target);load('team',{...Object.fromEntries(f),id:edit.id,ids:f.getAll('ids')})}}>
 <label>Nombre<input required name="name" defaultValue={edit.name}/></label>
 {!edit.id&&<label>Cédula<input required pattern="[0-9]{10}" name="code" inputMode="numeric"/></label>}
 <label>PIN de 6 dígitos {edit.id&&'· Deja vacío para conservarlo'}<input type="password" autoComplete="new-password" required={!edit.id} name="pin" pattern="[0-9]{6}"/></label>
 <h2>PDV asignados</h2>{d.stores.map(p=><label key={p.id}><input type="checkbox" name="ids" value={p.id} defaultChecked={edit.ids?.includes(p.id)}/> {p.name} · {p.time}</label>)}
 <button disabled={busy} className="go">Guardar</button><button type="button" onClick={()=>open(null)}>← Volver a encuestadores</button></form>:<>
 <button className="go" onClick={()=>open({})}>+ Nuevo encuestador</button>
 {d.team.map(p=><article key={p.id}><h2>{p.name}</h2>{p.ids.map(find).join(' · ')}
 <button onClick={()=>open(p)}>Editar asignaciones o PIN</button><button disabled={busy} onClick={()=>load('toggle',{id:p.id})}>{p.active?'Desactivar':'Activar'}</button></article>)}</>}</>}
 {tab==='Supervisores'&&<><article><h2>Supervisores externos</h2><p>Solo verán el avance de esta campaña. Para cambiar el PIN vuelve a registrar el mismo correo.</p>
 <a href={url('supervision')} target="_blank" rel="noreferrer">Abrir portal de supervisión ↗</a>
 <form onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;await load('external',Object.fromEntries(new FormData(f)));f.reset()}}>
 <label>Correo electrónico<input type="email" required name="email"/></label><label>PIN de seis dígitos<input type="password" name="pin" pattern="[0-9]{6}" required autoComplete="new-password"/></label>
 <button className="go" disabled={busy}>Guardar acceso externo</button></form>
 {d.external.map(email=><nav key={email}>{email}<button disabled={busy} onClick={()=>load('external',{email,remove:true})}>Revocar acceso</button></nav>)}</article>
 <article><h2>Supervisores internos</h2><p>Asigna una cuenta con permiso de Supervisor o Editor en Configuración → Acceso → Producto → Formularios. Puedes autorizar otras acciones por campaña.</p>{d.options.map(o=>{
 const assigned=d.supervisors.includes(o.id);
 const rights=d.rights[o.id]||{read:true};
 return <div key={o.id}><label><input type="checkbox" disabled={busy} checked={assigned} onChange={()=>load('supervise',{id:o.id})}/> <strong>{o.name}</strong></label>
 {assigned&&<nav>{[['read','Ver respuestas'],['download','Descargar CSV'],['void','Anular respuestas']].map(([key,label])=><label key={key}><input type="checkbox" checked={!!rights[key]} disabled={busy||key!=='read'&&!rights.read} onChange={()=>load('rights',{id:o.id,...rights,[key]:!rights[key]})}/> {label}</label>)}</nav>}</div>})}</article></>}
 {tab==='Resultados'&&d.read&&<SurveyResults key={d.uid} data={d} busy={busy} download={download} renderRow={e=><article key={e.id}><details><summary>{e.cancelled?'Anulada · ':''}{find(e.store)} · {d.config.ages?ranges[e.band]:'—'} · {name(e.user)} · {stamp(e.end)}</summary>
 <p>Inicio {stamp(e.start)} · {Math.round((e.end-e.start)/1000)} segundos</p>
 {Object.keys(e.answers).map(k=><p key={k}><b>{items.find(q=>q.id===k)?.text}</b><br/>{answer(e,k)}</p>)}
 {d.canVoid&&!e.cancelled&&<button disabled={busy} onClick={()=>{if(confirm('¿Anular esta respuesta y liberar su cupo?'))load('void',{id:e.id})}}>Anular respuesta</button>}</details></article>}/> }
 </div>
}
