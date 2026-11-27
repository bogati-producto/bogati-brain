"use client";
import {useState,useEffect,useMemo} from 'react';
import {Brain,BookOpen,Network,ChevronDown,FileText,PanelLeftClose,PanelLeftOpen,Boxes,FlaskConical,ChartNoAxesCombined,UtensilsCrossed,Package,FilePlus,Tags,History,ContactRound} from 'lucide-react';
import Image from 'next/image';
import AccessSettings,{AccountPassword} from '@/components/product/AccessSettings';
import {KeyRound,Settings,ShieldCheck,LogOut} from 'lucide-react';
import ProductSection from '@/components/product/ProductSection';
import HorecaSection from '@/components/horeca/HorecaSection';
import '@/components/soft-theme.css';
import '@/components/brain.css';
import LoginForm from '@/components/LoginForm';
import BrainGraph from '@/components/BrainGraph';
import SearchBar from '@/components/SearchBar';
import NodeSidebar from '@/components/NodeSidebar';
import {neuralMap,regionColors} from '@/lib/neural-map.mjs';
export default function Home(){
 const [section,setSection]=useState('recipes');
 const [session,setSession]=useState(null);
 const role=session?.role;
 const canEditHoreca=session?.horeca==='edit';
 const canUseHoreca=canEditHoreca||session?.horeca==='basic';
 const [settingsOpen,setSettingsOpen]=useState(false);
 const [horecaOpen,setHorecaOpen]=useState(false),[horecaView,setHorecaView]=useState('quote'),[horecaRequest,setHorecaRequest]=useState(null);
 async function logout(){
  try{await fetch('/api/recipes/session',{method:'DELETE'});}
  finally{setAuthenticated(false);setSession(null);setSection('recipes');setSettingsOpen(false);setHorecaOpen(false);setHorecaRequest(null);}
 }
 function updateAccountPermissions(users){
  setSession(current=>{
   const own=users?.find(user=>user.email===current?.email);
   return own?{...current,canChangePassword:own.canChangePassword,horeca:own.horeca}:current;
  });
 }
 const [navCollapsed,setNavCollapsed]=useState(false);
 const [productView,setProductView]=useState('materials'),[productOpen,setProductOpen]=useState(true);
 const [authenticated,setAuthenticated]=useState(false),[data,setData]=useState(null),[selected,setSelected]=useState(null),[active,setActive]=useState([]),[error,setError]=useState(false),[explorerOpen,setExplorerOpen]=useState(true);
 useEffect(()=>{
  if(role!=='admin'||section!=='brain'||data)return;
  const controller=new AbortController();
  fetch('/brain-data.json',{signal:controller.signal}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(setData)
   .catch(error=>{if(error.name!=='AbortError')setError(true);});
  return ()=>controller.abort();
 },[role,section,data]);
 const map=useMemo(()=>data?neuralMap(data):null,[data]);
 return <div className="app-layout">
 {!authenticated&&<LoginForm onLogin={next=>{setSession(next);setProductView(next.role==='viewer'?'recipes':'materials');setAuthenticated(true);}}/>}
 {authenticated&&<>
 <nav className={`main-navigation section-navigation ${navCollapsed?'nav-collapsed':''}`} aria-label="Menú principal">
 <div className="nav-logo"><Image src="/bogati-logo-login.png" alt="Bogati" width={3958} height={3217} sizes="100px"/></div>
 <button className="nav-collapse-toggle" aria-label={navCollapsed?'Expandir menú':'Contraer menú'} title={navCollapsed?'Expandir menú':'Contraer menú'} aria-expanded={!navCollapsed} onClick={()=>setNavCollapsed(v=>!v)}>{navCollapsed?<PanelLeftOpen size={20}/>:<PanelLeftClose size={20}/>}<span className="nav-label">Contraer menú</span></button>
 {role==='admin'&&<button title="Cerebro" aria-label="Cerebro" className={section==='brain'?'active':''} onClick={()=>setSection('brain')}><Brain size={20}/><span className="nav-label">Cerebro</span></button>}
 <div className="product-navigation"><button title="Producto" aria-label="Producto" className={section==='recipes'?'active':''} aria-expanded={productOpen} aria-controls="product-submenu" onClick={()=>{setProductOpen(section==='recipes'?!productOpen:true);setSettingsOpen(false);setHorecaOpen(false);setSection('recipes');}}><Package size={20}/><span className="nav-label">Producto</span><ChevronDown size={15} className={productOpen?'submenu-chevron open':'submenu-chevron'}/></button>
 {productOpen&&<div id="product-submenu" className="product-submenu">{[['materials','Materia Prima',Boxes],['recipes','Recetas',BookOpen],['reports','Reportería',ChartNoAxesCombined],['development','Desarrollo de Producto',FlaskConical]].filter(([id])=>role==='admin'||id==='recipes').map(([id,label,Icon])=><button key={id} title={label} aria-label={label} aria-current={section==='recipes'&&productView===id?'page':undefined} onClick={()=>{setProductView(id);setSection('recipes');}}><Icon size={18}/><span className="nav-label">{label}</span></button>)}</div>}
 </div>
 {canUseHoreca&&<div className="product-navigation">
  <button type="button" title="Horeca" aria-label="Horeca" aria-expanded={horecaOpen} aria-controls="horeca-submenu" className={section==='horeca'&&horecaView!=='config'?'active':''} onClick={()=>{
   setHorecaOpen(section==='horeca'&&horecaView!=='config'?!horecaOpen:true);setProductOpen(false);setSettingsOpen(false);
   if(section!=='horeca'){setHorecaRequest(null);setHorecaView('quote');setSection('horeca');}
   else if(horecaView==='config')setHorecaRequest({view:'quote'});
  }}><UtensilsCrossed size={20}/><span className="nav-label">Horeca</span><ChevronDown size={15} className={horecaOpen?'submenu-chevron open':'submenu-chevron'}/></button>
  {horecaOpen&&<div id="horeca-submenu" className="product-submenu horeca-submenu">
   {[['quote','Nueva cotización',FilePlus],['catalog','Lista de precios',Tags],['history','Historial',History]].map(([view,label,Icon])=>
    <button type="button" key={view} title={label} aria-label={label} aria-current={section==='horeca'&&horecaView===view?'page':undefined} onClick={()=>{setHorecaRequest({view});setSection('horeca');}}>
     <Icon size={18}/><span className="nav-label">{label}</span>
    </button>)}
   <button type="button" disabled title="CRM · Próximamente" aria-label="CRM, próximamente"><ContactRound size={18}/><span className="nav-label">CRM <small>Próximamente</small></span></button>
  </div>}
 </div>}
 {(role==='admin'||session?.canChangePassword||canEditHoreca)&&<div className="product-navigation">
  <button type="button" onClick={()=>{setSettingsOpen(value=>!value);setProductOpen(false);setHorecaOpen(false);}} title="Configuración" aria-label="Configuración" aria-expanded={settingsOpen} aria-controls="settings-submenu" className={section==='access'||section==='password'||(section==='horeca'&&horecaView==='config')?'active':''}><Settings size={20}/><span className="nav-label">Configuración</span><ChevronDown size={15} className={settingsOpen?'submenu-chevron open':'submenu-chevron'}/></button>
  {settingsOpen&&<div id="settings-submenu" className="product-submenu">
   {role==='admin'&&<button type="button" onClick={()=>setSection('access')} title="Acceso" aria-label="Acceso" aria-current={section==='access'?'page':undefined}><ShieldCheck size={18}/><span className="nav-label">Acceso</span></button>}
   {canEditHoreca&&<button type="button" onClick={()=>{setHorecaRequest({view:'config'});setSection('horeca');}} title="Cotizador Horeca" aria-label="Cotizador Horeca" aria-current={section==='horeca'&&horecaView==='config'?'page':undefined}><UtensilsCrossed size={18}/><span className="nav-label">Cotizador Horeca</span></button>}
   {session?.canChangePassword&&<button type="button" onClick={()=>setSection('password')} title="Cambiar mi contraseña" aria-label="Cambiar mi contraseña" aria-current={section==='password'?'page':undefined}><KeyRound size={18}/><span className="nav-label">Cambiar mi contraseña</span></button>}
  </div>}
 </div>}
 <button onClick={logout} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={20}/><span className="nav-label">Cerrar sesión</span></button><span className="nav-foot">BOGATI</span></nav>
 <div className="app-panel">{section==='access'&&role==='admin'?<AccessSettings onLogout={logout} onUsersChange={updateAccountPermissions}/>:section==='password'&&session?.canChangePassword?<AccountPassword onLogout={logout}/>:section==='horeca'&&canUseHoreca?<HorecaSection view={horecaView} request={horecaRequest} onViewChange={setHorecaView}/>:section!=='brain'||role!=='admin'?<ProductSection section={role==='viewer'?'recipes':productView} setSection={setProductView}/>:<main className="brain-app">
 {explorerOpen&&<aside className="knowledge-panel" id="brain-explorer" aria-label="Archivos del Cerebro">
  <header><h1>Archivos</h1><p>{map?.nodes.length??'—'} archivos · {map?.links.length??'—'} relaciones</p></header>
  <div className="category-list">{map?.groups.map((g,i)=><details key={g}><summary><i style={{background:regionColors[i%regionColors.length]}}/><span>{g==='root'?'Marco central':g}</span><small>{map.nodes.filter(n=>n.group===g).length}</small><ChevronDown size={12}/></summary>{map.nodes.filter(n=>n.group===g).map(n=><button key={n.id} onClick={()=>setSelected(n)} aria-current={selected?.id===n.id?'true':undefined}><FileText size={12}/>{n.label.replaceAll('_',' ')}</button>)}</details>)}</div>
  <div className="relation-key"><Network size={15}/><span>Las líneas indican relaciones. Los nodos iluminados muestran las fuentes consultadas.</span></div>
 </aside>}
 <button className={`explorer-toggle ${explorerOpen?'is-open':''}`} onClick={()=>setExplorerOpen(v=>!v)} aria-expanded={explorerOpen} aria-controls={explorerOpen?'brain-explorer':undefined} aria-label={explorerOpen?'Ocultar documentos':'Mostrar documentos'}>{explorerOpen?<PanelLeftClose size={17}/>:<PanelLeftOpen size={17}/>}<span>Archivos</span></button>
 {map?<BrainGraph map={map} onNodeClick={setSelected} activeFiles={active}/>:<div className="webgl-notice">{error?'No se pudieron cargar los archivos. Recarga la página.':'Preparando el cerebro…'}</div>}
 <SearchBar onActivity={setActive} onSource={id=>setSelected(data?.nodes.find(n=>n.id===id)||null)}/><NodeSidebar node={selected} onClose={()=>setSelected(null)}/>
 </main>}</div>
 </>}
 </div>;
}
