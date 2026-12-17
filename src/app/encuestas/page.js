'use client';
import {useState,useEffect,useCallback} from 'react';
import {send} from '@/components/survey-client';
import {pathFor,answered} from '@/lib/study-config.mjs';
import {ranges} from '@/lib/survey.mjs';
import '@/components/survey.css';

export default function Portal(){
 const [data,set]=useState(),[id,pick]=useState(''),[age,type]=useState(''),[busy,wait]=useState(false),[error,warn]=useState(''),[done,finish]=useState(false);
 const refresh=useCallback(async()=>{
  try{const d=await send('status');set(d);if(d.current)pick(d.current.store);}
  catch(e){if(e.status===401)set(null);else warn('Sin conexión. Vuelve a actualizar.');}
 },[]);
 const polling=!!data&&!data.current&&!busy;
 useEffect(()=>{const t=setTimeout(refresh,0);return()=>clearTimeout(t)},[refresh]);
 useEffect(()=>{const poll=setInterval(()=>{if(polling&&!document.hidden)refresh()},20000);return()=>clearInterval(poll)},[refresh,polling]);
 async function act(action,params){
  wait(true);warn('');
  try{
   await send(action,params);
   if(action==='logout'){set(null);pick('');return;}
   if(action==='finish'||action==='cancel')sessionStorage.removeItem('study-'+params.id);
   finish(action==='finish');type('');
   await refresh();return true;
  }catch(e){warn(e.message);if(e.status===409||e.status===401)await refresh();}
  finally{wait(false);}
 }
 const p=data?.stores.find(x=>x.id===id);
 const band=Math.floor((Number(age)-25)/5);
 const allowed=/^\d{2}$/.test(age)&&band>=0&&band<5;
 const available=!data?.config.ages||(allowed&&p?.bands[band].left>0);
 return <main className="survey"><div className="field">
 <header><small>Bogati · {data?.config.title||'Encuestas'}</small><h2>{p?'📍 '+p.name:'Portal de encuestadores'}</h2>{p&&<span>{p.city} · {p.time} · {p.done} de {p.goal} completas</span>}</header>
 {error&&<p role="alert">{error} <button onClick={refresh}>Actualizar</button></p>}
 {data===undefined?'Consultando…':!data?<form onSubmit={e=>{e.preventDefault();act('login',Object.fromEntries(new FormData(e.target)))}}>
 <h1>Inicia tu jornada</h1><label>Cédula<input required name="code" inputMode="numeric" pattern="[0-9]{10}" maxLength={10}/></label>
 <label>PIN personal<input required type="password" name="pin" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}/></label>
 <button className="go" disabled={busy}>Ingresar</button></form>:<>
 {!data.active&&<p role="alert">Campaña en pausa</p>}
 {!p?<><h1>Hola, {data.name}</h1><p>Elige el establecimiento donde estás trabajando.</p>{data.stores.map(x=><button key={x.id} onClick={()=>{pick(x.id);finish(false);warn('')}}><b>{x.name}</b><br/>{x.time} · {x.done} de {x.goal} completas <progress value={x.done} max={x.goal}/></button>)}</>:
 data.current?<Interview config={data.config} key={data.current.id} entry={data.current} now={data.now} act={act} busy={busy} refresh={refresh}/>:<>
 {done&&<article><h2>✓ Encuesta registrada</h2>{data.config.reward} <b>{data.config.coupon}</b></article>}
 <button onClick={()=>{pick('');type('');warn('')}}>← Cambiar establecimiento</button>
 <progress max={p.goal} value={p.done}/><p>{p.left} cupos libres en este local · {p.reserved} en curso</p>
 {data.config.ages&&<article><h2>Edades disponibles en {p.city}</h2>{p.bands.map((b,i)=><div className="band" key={i}>{ranges[i]} años <b>{b.left?b.left+' disponibles':b.done===b.goal?'Completo':'Reservado'}</b></div>)}<button onClick={refresh}>Actualizar cupos</button></article>}
 <form onSubmit={e=>{e.preventDefault();act('start',{store:id,age:Number(age)})}}>
 {data.config.ages&&<label>¿Qué edad tiene el participante?<input inputMode="numeric" maxLength={2} value={age} onChange={e=>type(e.target.value)}/></label>}
 {age&&<p>{!allowed?'Solo participan personas de 25 a 49 años.':available?ranges[band]+' años · Disponible':'Este rango ya no tiene cupos.'}</p>}
 <button className="go" disabled={!available||busy||!p.left||!data.active}>Iniciar encuesta · {data.config.minutes} min</button></form></>}
 {!data.current&&<button onClick={()=>act('logout')}>Cerrar sesión</button>}
 </>}
 </div></main>
}

function Interview({config,entry,now,act,busy,refresh}){
 const [back,showBack]=useState(false),[age,type]=useState('');
 const key='study-'+entry.id;
 const [{a,i},set]=useState(()=>JSON.parse(sessionStorage.getItem(key)||'null')||{a:{},i:0});
 const [seconds,tick]=useState(Math.ceil((entry.until-now)/1000));
 useEffect(()=>{const end=Date.now()+entry.until-now;const timer=setInterval(()=>tick(Math.max(0,Math.ceil((end-Date.now())/1000))),1000);return()=>clearInterval(timer)},[entry.until,now]);
 const steps=pathFor(config.items,a),item=steps[i],q=item.id,text=item.text,choices=['single','multiple'].includes(item.type)?item.options:null;
 const multiple=item.type==='multiple';
 function save(a,i){sessionStorage.setItem(key,JSON.stringify({a,i}));set({a,i});window.scrollTo(0,0)}
 function choose(j){
  const next={...a};

  const prev=a[q]||[];
  next[q]=multiple?(prev.includes(j)?prev.filter(v=>v!==j):[...prev,j]):j;
  const visible=new Set(pathFor(config.items,next).map(k=>k.id));
  for(const k of Object.keys(next))if(!visible.has(k))delete next[k];
  save(next,i);
 }
 if(seconds<=0)return <article>Se terminó la reserva. Comprueba el estado antes de iniciar otra entrevista.<button onClick={refresh}>Ver cupos</button></article>;
 return <article><b>{config.ages?ranges[entry.band]+" años":"En curso"} · {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')} restantes</b>
 {back?<><h2>Revisar antes de continuar</h2><p>Conservas tus respuestas y el tiempo restante.</p>
 {config.ages&&<form onSubmit={async e=>{e.preventDefault();if(await act('age',{id:entry.id,age:Number(age)}))showBack(false)}}>
 <label>Corregir edad<input type="number" min="25" max="49" required value={age} onChange={e=>type(e.target.value)}/></label><button disabled={busy}>Confirmar edad</button></form>}
 <button className="go" disabled={busy} onClick={()=>showBack(false)}>Volver a las preguntas</button>
 <button disabled={busy} onClick={()=>{if(confirm('¿Descartar las respuestas de esta entrevista y liberar el cupo?'))act('cancel',{id:entry.id})}}>Salir y liberar cupo</button></>:<>
 <button disabled={busy} onClick={()=>i>0?save(a,i-1):showBack(true)}>← Atrás</button>
 {item.note&&<p>{item.note}</p>}
 <small>{item.section} · Pregunta {i+1}</small><h2>{text}</h2>
 {choices?choices.map((label,j)=>{const checked=multiple?a[q]?.includes(j):a[q]===j;return <button key={j} aria-pressed={!!checked} disabled={busy||multiple&&!checked&&a[q]?.length===item.limit} onClick={()=>choose(j)}>{checked?'✓ ':''}{label}</button>}):item.type==="number"?<input aria-label={text} type="number" value={a[q]??""} onChange={e=>save({...a,[q]:e.target.value},i)}/>:<textarea maxLength={600} aria-label={text} placeholder="Evita nombres y datos personales" value={a[q]||''} onChange={e=>save({...a,[q]:e.target.value},i)}/>}
 <button className="go" disabled={busy||!answered(item,a[q])} onClick={()=>i===steps.length-1?act('finish',{id:entry.id,answers:a}):save(a,i+1)}>{i===steps.length-1?'Enviar encuesta':'Siguiente →'}</button>
 <button disabled={busy} onClick={()=>{if(confirm('¿Abandonar la entrevista y liberar el cupo?'))act('cancel',{id:entry.id})}}>Abandonar entrevista</button></>}</article>
}
