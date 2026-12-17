'use client';
import {useState,useEffect} from 'react';
import {send} from '@/components/survey-client';
import {ranges} from '@/lib/survey.mjs';
import '@/components/survey.css';

export default function Monitor(){
 const [d,set]=useState(),[error,warn]=useState(''),[busy,wait]=useState(false);
 async function refresh(action,params){
  wait(true);warn('');
  try{
   if(action)await send(action,{...params,monitor:true});
   if(action==='logout')set(null);
   else set(await send('monitor',{monitor:true}));
  }catch(e){if(e.status===401)set(null);if(action||e.status!==401)warn(e.message)}
  finally{wait(false)}
 }
 useEffect(()=>{const t=setTimeout(()=>refresh(),0);return()=>clearTimeout(t)},[]);
 return <main className="survey"><div className="field"><header><small>Bogati · Supervisión externa</small><h2>{d?.title||'Avance de campaña'}</h2></header>
 {error&&<p role="alert">{error}</p>}
 {!d?<form onSubmit={e=>{e.preventDefault();refresh('monitorLogin',Object.fromEntries(new FormData(e.target)))}}>
 <label>Correo electrónico<input name="code" type="email" required/></label><label>PIN personal<input type="password" name="pin" inputMode="numeric" pattern="[0-9]{6}" required/></label><button className="go" disabled={busy}>Ingresar</button></form>:<>
 <h1>{d.stores.reduce((n,p)=>n+p.done,0)} de {d.goal} entrevistas</h1>
 <button onClick={()=>refresh()} disabled={busy}>Actualizar avance</button><button onClick={()=>refresh('logout')}>Cerrar sesión</button>
 {[...new Set(d.stores.map(p=>p.city))].map(city=>{
 const group=d.stores.filter(p=>p.city===city);
 return <article key={city}><h2>{city}</h2>
 {d.ages&&group[0].bands.map((b,i)=><div key={i} className="band">{ranges[i]} años <b>{b.left} libres</b></div>)}
 {group.map(p=><div key={p.id} className="band">{p.name} <b>{p.done}/{p.goal}</b></div>)}</article>})}</>}
 </div></main>
}
