'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {Bell,Volume2,X} from 'lucide-react';
import {crmDate,crmRequest} from './crm-client';
import {PushControl,useOfferInbox} from './OfferBell';
import './crm.css';

export default function CrmNotifications({email,onOpen,crm,offers,onOffer}) {
  const [tasks,setAlerts]=useState([]), [banner,setBanner]=useState(null), [open,setOpen]=useState(()=>typeof window!=='undefined'&&new URLSearchParams(window.location.search).has('notice'));
  const [feed,setFeed]=useOfferInbox(offers,email);
  const readKey='brain:read:'+email, playedKey='brain:played:'+email;
  const stored=k=>{try{return JSON.parse(localStorage.getItem(k)||'[]')}catch{return []}};
  const read=stored(readKey);
  const alerts=[...(crm?tasks:[]),...feed.alerts.map(item=>({...item,read:read.includes(item.id)}))].sort((a,b)=>Date.parse(b.dueAt)-Date.parse(a.dueAt));
  const [sound,setSound]=useState(false);
  const [soundPlayed,setSoundPlayed]=useState(null);
  const audio=useRef(null), seen=useRef(new Set()), played=useRef(new Set());
  const key=`bogati-crm-sound:${email}`;

  const beep=useCallback((alertId=null)=>{
    const context=audio.current;
    if (context?.state!=='running') return false;
    const tone=context.createOscillator(), gain=context.createGain(), now=context.currentTime;
    tone.frequency.setValueAtTime(784,now);tone.frequency.exponentialRampToValueAtTime(1174.66,now+.085);
    tone.frequency.setValueAtTime(1568,now+.13);
    gain.gain.setValueAtTime(.075,now);gain.gain.exponentialRampToValueAtTime(.001,now+.65);
    tone.connect(gain);gain.connect(context.destination);tone.start(now);tone.stop(now+.65);
    if(alertId)tone.onended=()=>setSoundPlayed(alertId);
    return true;
  },[]);

  useEffect(()=>{
    const unlock=()=>{
      if (localStorage.getItem(key)==='off') return;
      const Audio=window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audio.current ||= new Audio();
      audio.current.resume().then(()=>setSound(true)).catch(()=>{});
    };
    window.addEventListener('pointerdown',unlock,{once:true});
    return ()=>{
      window.removeEventListener('pointerdown',unlock);
      audio.current?.close().catch(()=>{});audio.current=null;
    };
  },[key]);

  useEffect(()=>{
    if(!crm)return;
    const controller=new AbortController();
    let loading=false;
    async function refresh(){
      if (loading) return;
      loading=true;
      try {
        const {alerts}=await crmRequest('?view=alerts',null,controller.signal);
        if (controller.signal.aborted) return;
        setAlerts(alerts);
        const unread=alerts.filter(item=>!item.read);
        const fresh=unread.find(item=>!seen.current.has(item.id));
        if (fresh && !unread.some(item=>item.id===banner?.id)) seen.current.add(fresh.id);
        setBanner(current=>current?.offerId?current:current && unread.some(item=>item.id===current.id)?current:fresh||null);
        const unsounded=unread.find(item=>!played.current.has(item.id));
        if (sound && unsounded && beep(unsounded.id)) {
          played.current.add(unsounded.id);
        }
      } catch(error) {
        if (error.status===403) {setAlerts([]);setBanner(current=>current?.offerId?current:null);}
      } finally {loading=false;}
    }
    void refresh();
    const timer=window.setInterval(refresh,8000);
    window.addEventListener('focus',refresh);
    window.addEventListener('crm:changed',refresh);
    return ()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('crm:changed',refresh);};
  },[sound,beep,banner,crm]);

  useEffect(()=>{
    const readIds=stored(readKey);
    const playedIds=stored(playedKey);
    const fresh=feed.alerts.filter(x=>!readIds.includes(x.id)&&!playedIds.includes(x.id));
    if(!fresh.length)return;
    const item=fresh[0];
    if(!seen.current.has(item.id)){
      fresh.forEach(x=>seen.current.add(x.id));
      setBanner(item);
    }
    if(sound&&beep(item.id)||localStorage.getItem(key)==='off'){
      localStorage.setItem(playedKey,JSON.stringify([...fresh.map(x=>x.id),...playedIds].slice(0,200)));
    }
  },[feed,sound,key,readKey,playedKey,beep]);

  useEffect(()=>{
    if(!banner?.offerId)return;
    const timer=setTimeout(()=>setBanner(null),8000);
    return ()=>clearTimeout(timer);
  },[banner]);

  useEffect(()=>{
    const url=new URL(window.location.href);
    if(!url.searchParams.has('notice'))return;
    url.searchParams.delete('notice');
    window.history.replaceState(null,'',url);
  },[feed]);

  async function visit(item) {
    if(item.offerId){
      localStorage.setItem(readKey,JSON.stringify([...new Set([item.id,...stored(readKey)])].slice(0,200)));
      setFeed(prev=>({...prev}));setBanner(null);setOpen(false);onOffer(item);return;
    }
    setOpen(false);setBanner(null);onOpen(item.taskId);
    try {const {alerts}=await crmRequest('',{type:'readAlert',id:item.id});setAlerts(alerts);}
    catch { /* The task remains reachable from the CRM. */ }
  }

  async function enableSound(){
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)return;
    audio.current ||=new Audio();
    await audio.current.resume().catch(()=>{});
    if(beep()){localStorage.setItem(key,'on');setSound(true);}
  }
  async function toggleSound(){
    if(sound){localStorage.setItem(key,'off');setSound(false);return;}
    await enableSound();
  }

  const count=alerts.filter(item=>!item.read).length;
  return <div className="crm-notifications" data-sound-played={soundPlayed||undefined}>
    <button type="button" className="crm-bell" aria-label={`Notificaciones (${count})`} aria-expanded={open} onClick={()=>setOpen(value=>!value)}><Bell key={banner?.id} className={banner?"brain-ring":undefined} size={19}/>{count>0&&<b>{count}</b>}</button>
    <section className={open?'crm-alert-list':'brain-hidden-panel'} aria-label="Notificaciones"><header><h2>Notificaciones</h2><button aria-label="Cerrar bandeja de avisos" onClick={()=>setOpen(false)}><X size={17}/></button></header><button className="crm-quiet" aria-pressed={sound} onClick={toggleSound}><Volume2 size={15}/>{sound?'Sonido activado · Silenciar':'Sonido desactivado · Activar y probar'}</button>
      <button className="crm-quiet" onClick={enableSound}>Probar sonido</button>{offers&&<PushControl open={open} publicKey={feed.key} email={email} onSound={enableSound}/>}
      {alerts.length?alerts.map(item=><button key={item.id} className="crm-alert-item" onClick={()=>visit(item)}><strong>{item.title}</strong><small>{item.contact} · {crmDate(item.dueAt)}{item.read?'':' · Nuevo'}</small></button>):<p>Sin notificaciones.</p>}
    </section>
    {banner&&<aside className="crm-alert-banner" role="alert"><Bell size={19}/><div><small>{banner.offerId?'Convenios y promociones':'Horeca · Recordatorio'}</small><strong>{banner.title}</strong><span>{banner.contact}</span><button onClick={()=>visit(banner)}>{banner.offerId?'Ver ficha':'Ir a la tarea'}</button></div><button aria-label="Cerrar aviso" onClick={()=>setBanner(null)}><X size={16}/></button></aside>}
  </div>;
}
