'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {Bell,Volume2,X} from 'lucide-react';
import {crmDate,crmRequest} from './crm-client';
import './crm.css';

export default function CrmNotifications({email,onOpen}) {
  const [alerts,setAlerts]=useState([]), [banner,setBanner]=useState(null), [open,setOpen]=useState(false);
  const [sound,setSound]=useState(false);
  const [soundPlayed,setSoundPlayed]=useState(null);
  const audio=useRef(null), seen=useRef(new Set()), played=useRef(new Set());
  const key=`bogati-crm-sound:${email}`;

  const beep=useCallback((alertId=null)=>{
    const context=audio.current;
    if (context?.state!=='running') return false;
    const tone=context.createOscillator(), gain=context.createGain(), now=context.currentTime;
    tone.frequency.setValueAtTime(660,now);tone.frequency.setValueAtTime(880,now+.12);
    gain.gain.setValueAtTime(.075,now);gain.gain.exponentialRampToValueAtTime(.001,now+.3);
    tone.connect(gain);gain.connect(context.destination);tone.start(now);tone.stop(now+.3);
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
        setBanner(current=>current && unread.some(item=>item.id===current.id)?current:fresh||null);
        const unsounded=unread.find(item=>!played.current.has(item.id));
        if (sound && unsounded && beep(unsounded.id)) {
          played.current.add(unsounded.id);
        }
      } catch(error) {
        if (error.status===403) {setAlerts([]);setBanner(null);}
      } finally {loading=false;}
    }
    void refresh();
    const timer=window.setInterval(refresh,8000);
    window.addEventListener('focus',refresh);
    window.addEventListener('crm:changed',refresh);
    return ()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('crm:changed',refresh);};
  },[sound,beep,banner]);

  async function visit(item) {
    setOpen(false);setBanner(null);onOpen(item.taskId);
    try {const {alerts}=await crmRequest('',{type:'readAlert',id:item.id});setAlerts(alerts);}
    catch { /* The task remains reachable from the CRM. */ }
  }

  async function toggleSound(){
    if(sound){localStorage.setItem(key,'off');setSound(false);return;}
    const Audio=window.AudioContext || window.webkitAudioContext;
    if(!Audio)return;
    audio.current ||= new Audio();
    await audio.current.resume().catch(()=>{});
    if(beep()){localStorage.setItem(key,'on');setSound(true);}
  }

  const count=alerts.filter(item=>!item.read).length;
  return <div className="crm-notifications" data-sound-played={soundPlayed||undefined}>
    <button type="button" className="crm-bell" aria-label={`Avisos de Horeca (${count})`} aria-expanded={open} onClick={()=>setOpen(value=>!value)}><Bell size={19}/>{count>0&&<b>{count}</b>}</button>
    {open&&<section className="crm-alert-list" aria-label="Avisos de Horeca"><header><h2>Avisos de Horeca</h2><button aria-label="Cerrar bandeja de avisos" onClick={()=>setOpen(false)}><X size={17}/></button></header><button className="crm-quiet" aria-pressed={sound} onClick={toggleSound}><Volume2 size={15}/>{sound?'Sonido activado · Silenciar':'Sonido desactivado · Activar y probar'}</button>
      {alerts.length?alerts.map(item=><button key={item.id} className="crm-alert-item" onClick={()=>visit(item)}><strong>{item.title}</strong><small>{item.contact} · {crmDate(item.dueAt)}{item.read?'':' · Nuevo'}</small></button>):<p>Sin tareas por avisar.</p>}
    </section>}
    {banner&&<aside className="crm-alert-banner" role="alert"><Bell size={19}/><div><small>Horeca · Recordatorio</small><strong>{banner.title}</strong><span>{banner.contact}</span><button onClick={()=>visit(banner)}>Ir a la tarea</button></div><button aria-label="Cerrar aviso" onClick={()=>setBanner(null)}><X size={16}/></button></aside>}
  </div>;
}
