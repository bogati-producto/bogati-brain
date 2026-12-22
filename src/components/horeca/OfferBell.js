'use client';
import {useState,useEffect} from 'react';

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

export function PushControl({publicKey,email}){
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
   if(!active&&await Notification.requestPermission()!=='granted')throw Error('Permite las notificaciones en tu navegador para recibirlas fuera de Brain.');
   await navigator.serviceWorker.register('/brain-alerts.js');
   const reg=await navigator.serviceWorker.ready;
   const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subscription:sub,remove:active})});
   if(!response.ok)throw Error('No se pudo guardar la preferencia.');
   if(active){await sub.unsubscribe();localStorage.removeItem(key)}
   else localStorage.setItem(key,sub.endpoint);
   setActive(!active);
  }catch(e){warn(e.message)}
  finally{wait(false)}
 }
 return publicKey?<><button className="crm-quiet" disabled={busy} aria-pressed={active} onClick={toggle}>{active?'Desactivar':'Activar'} avisos con Brain cerrado</button>{error&&<small role="alert">{error}</small>}</>:null;
}
