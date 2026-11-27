"use client";
import {useEffect,useRef,useSyncExternalStore} from 'react';
import {ArrowUpRight} from 'lucide-react';
import '../sections.css';

const views=['quote','catalog','history','config'];
const subscribe=()=>()=>{};
const serverSnapshot=()=>'';
const browserOrigin=()=>window.location.origin;
const base='/api/recipes/horeca/index.html';

export default function HorecaSection({view,request,onViewChange}){
 const origin=useSyncExternalStore(subscribe,browserOrigin,serverSnapshot);
 const frame=useRef(null);

 useEffect(()=>{
  if(!origin)return;
  function receive(event){
   if(event.origin===origin&&event.source===frame.current?.contentWindow&&event.data?.type==='horeca:view'&&views.includes(event.data.view)){
    onViewChange(event.data.view);
   }
  }
  window.addEventListener('message',receive);
  return ()=>window.removeEventListener('message',receive);
 },[origin,onViewChange]);

 useEffect(()=>{
  if(origin&&request)frame.current?.contentWindow?.postMessage({type:'horeca:navigate',view:request.view},origin);
 },[origin,request]);

 function onLoad(){
  if(origin&&request)frame.current?.contentWindow?.postMessage({type:'horeca:navigate',view:request.view},origin);
 }
 return <section className="horeca-section">
  <div className="horeca-toolbar"><a href={base+'?view='+view} target="_blank" rel="noreferrer">Abrir en otra pestaña <ArrowUpRight size={14}/></a></div>
  {origin&&<iframe className="horeca-frame" ref={frame} title="Cotizador Horeca" src={base+'?embedded=1&parentOrigin='+encodeURIComponent(origin)} onLoad={onLoad}/>}
 </section>;
}
