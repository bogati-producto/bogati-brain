'use client';
import {useState,useEffect,useRef} from 'react';

const endpoint='/api/recipes/convenios?alerts=1';
export function useOfferInbox(enabled,email){
 const [data,set]=useState({alerts:[]});
 useEffect(()=>{
  if(!enabled)return;
  const controller=new AbortController();
  let pending=false;
  async function refresh(){
   if(pending||document.hidden)return;
   pending=true;
   try{
    const res=await fetch(endpoint,{signal:controller.signal,cache:'no-store'});
    if(res.status===401||res.status===403){set({alerts:[]});return}
    if(!res.ok)return;
    const next=await res.json();
    if(!controller.signal.aborted)set(next);
   }catch{/* Keep the last inbox during short outages. */}
   finally{pending=false}
  }
  refresh();
  const timer=setInterval(refresh,60000);
  const events=['focus','convenios:changed','storage'];
  events.forEach(e=>window.addEventListener(e,refresh));
  document.addEventListener('visibilitychange',refresh);
  navigator.serviceWorker?.addEventListener('message',refresh);
  return ()=>{
   controller.abort();clearInterval(timer);
   events.forEach(e=>window.removeEventListener(e,refresh));
   document.removeEventListener('visibilitychange',refresh);
   navigator.serviceWorker?.removeEventListener('message',refresh);
  };
 },[enabled,email]);
 return [enabled?data:{alerts:[]},set];
}

export function PushControl({publicKey,email,open,onSound}){
 const dialog=useRef(null);
 const decision='brain:notification-prompt:v1:'+email;
 useEffect(()=>{
  if(!publicKey||!window.Notification||!navigator.serviceWorker||!window.PushManager)return;
  const node=dialog.current;
  if(Notification.permission==='default'&&!localStorage.getItem(decision)&&!document.querySelector('dialog[open]'))node.showModal();
  return ()=>node?.close();
 },[publicKey,decision]);
 function dismiss(){
  localStorage.setItem(decision,'dismissed');
  dialog.current?.close();
 }
 const [active,setActive]=useState(false),[error,warn]=useState(''),[busy,wait]=useState(false);
 const key='brain:push:'+email;
 useEffect(()=>{
  if(!publicKey||!navigator.serviceWorker||!window.PushManager)return;
  navigator.serviceWorker.getRegistration('/').then(r=>r?.pushManager.getSubscription()).then(sub=>setActive(Boolean(sub&&localStorage.getItem(key)===sub.endpoint))).catch(()=>{});
 },[publicKey,key]);
 async function toggle(){
  wait(true);warn('');
  try{
   if(!navigator.serviceWorker||!window.PushManager||!window.Notification)throw Error('Este navegador no admite avisos externos.');
   if(Notification.permission==='denied')throw Error('Abre los permisos del sitio en tu navegador y permite las notificaciones.');
   if(!active&&await Notification.requestPermission()!=='granted')throw Error('Permite las notificaciones en tu navegador para recibirlas fuera de Brain.');
   await navigator.serviceWorker.register('/brain-alerts.js');
   const reg=await navigator.serviceWorker.ready;
   const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subscription:sub,remove:active})});
   if(!response.ok)throw Error('No se pudo guardar la preferencia.');
   if(active){await sub.unsubscribe();localStorage.removeItem(key)}
   else localStorage.setItem(key,sub.endpoint);
   setActive(!active);dismiss();
  }catch(e){
   warn(e.message);
   if(window.Notification?.permission==='denied')localStorage.setItem(decision,'blocked');
  }
  finally{wait(false)}
 }
 return publicKey?<><dialog ref={dialog} className="brain-prompt" onCancel={dismiss} aria-labelledby="brain-prompt-title">
  <div className="brain-prompt-icon" aria-hidden="true">🔔</div>
  <h2 id="brain-prompt-title">¿Te avisamos cuando haya novedades?</h2>
  <p>Recibe avisos de convenios y promociones que te corresponden, incluso con Bogati Brain cerrado.</p>
  <small>También activaremos el sonido dentro de Brain. Puedes cambiar ambas opciones desde la campana.</small>
  {error&&<p role="alert">{error}</p>}
  <button className="brain-enable" disabled={busy} onClick={()=>{onSound();toggle()}}>{busy?'Activando…':'Activar notificaciones'}</button>
  <button disabled={busy} onClick={dismiss}>Ahora no</button>
 </dialog>
 {open&&<><button className="crm-quiet" disabled={busy} aria-pressed={active} onClick={toggle}>{active?'Desactivar':'Activar'} avisos con Brain cerrado</button>{error&&<small role="alert">{error}</small>}</>}
 </>:null;
}
