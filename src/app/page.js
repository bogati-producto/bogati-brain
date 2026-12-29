"use client";
import {useState,useEffect,useCallback} from 'react';
import {BookOpen,ChevronDown,PanelLeftClose,PanelLeftOpen,Boxes,FlaskConical,ChartNoAxesCombined,UtensilsCrossed,Package,FilePlus,Tags,History,ContactRound} from 'lucide-react';
import Image from 'next/image';
import AccessSettings,{AccountPassword,Profile} from '@/components/product/AccessSettings';
import {Calculator,KeyRound,Megaphone,Settings,ShieldCheck,TicketPercent} from 'lucide-react';
import ProductSection from '@/components/product/ProductSection';
import HorecaSection from '@/components/horeca/HorecaSection';
import '@/components/soft-theme.css';
import LoginForm from '@/components/LoginForm';
import ConveniosWorkspace from '@/components/convenios/ConveniosWorkspace';
import PassAdmin from '@/components/convenios/PassAdmin';
import PromotionSimulator,{CommercialSettings} from '@/components/convenios/PromotionSimulator';
import HorecaCrm from '@/components/horeca/HorecaCrm';
import CrmNotifications from '@/components/horeca/CrmNotifications';
import SurveyAdmin from '@/components/SurveyAdmin';
import {send as surveyRequest} from '@/components/survey-client';
import Announcements from '@/components/Announcements';
import {parseAnnouncementDestination} from '@/lib/announcement-destinations.mjs';
export default function Home(){
 const [section,setSection]=useState('recipes');
 const [session,setSession]=useState(null);
 const [destination,setDestination]=useState(null);
 const [destinationError,setDestinationError]=useState('');
 const [announcementCount,setAnnouncementCount]=useState(0);
 const [surveyEmail,allowSurvey]=useState('');
 useEffect(()=>{
  let valid=true;
  if(session?.email)surveyRequest('permission').then(d=>{if(valid)allowSurvey(d.allowed?session.email:'')}).catch(()=>{});
  return()=>{valid=false};
 },[session?.email]);
 const role=session?.role;
 const canDevelop=session?.development===true;
 const canEditHoreca=session?.horeca==='edit';
 const canUseHoreca=canEditHoreca||session?.horeca==='basic';
 const canUseCrm=canUseHoreca&&['seller','manager'].includes(session?.crmRole);
 const [crmTarget,setCrmTarget]=useState({task:null,sequence:0});
 function openCrm(task=null){setCrmTarget(current=>({task,sequence:current.sequence+1}));setHorecaOpen(true);setProductOpen(false);setSettingsOpen(false);setSection('horeca-crm');}
 const canUseConvenios=Boolean(session?.convenios&&session.convenios!=='none');
 const canSimulate=canUseConvenios&&session.convenios!=='pdv';
 const inConvenios=section==='pass'||section==='convenios'||section==='convenios-simulator';
 const [conveniosOpen,setConveniosOpen]=useState(false);
 const [passEmail,setPassEmail]=useState('');
 const canPass=canUseConvenios&&(session.convenios!=='author'||!!session.email&&passEmail===session.email);
 useEffect(()=>{
  if(!conveniosOpen||session?.convenios!=='author')return;
  let valid=true;
  fetch('/api/recipes/pass',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'permission'})}).then(r=>r.json()).then(x=>{if(valid)setPassEmail(x.allowed?session.email:'')}).catch(()=>{if(valid)setPassEmail('')});
  return ()=>{valid=false};
 },[session,conveniosOpen]);
 const [settingsOpen,setSettingsOpen]=useState(false);
 const [horecaOpen,setHorecaOpen]=useState(false),[horecaView,setHorecaView]=useState('quote'),[horecaRequest,setHorecaRequest]=useState(null);
 async function logout(){
  try{
   const registration=await navigator.serviceWorker?.getRegistration('/');
   const sub=await registration?.pushManager?.getSubscription();
   if(sub&&registration.active?.scriptURL===location.origin+'/brain-alerts.js'){
    const body=JSON.stringify({subscription:sub,remove:true});
    await sub.unsubscribe();
    await fetch('/api/recipes/convenios?alerts=1',{method:'POST',headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(3000)});
   }
  }catch{/* Signing out must work offline. */}
  try{await fetch('/api/recipes/session',{method:'DELETE'});}
  finally{setDestination(null);setSession(null);setSection('recipes');setSettingsOpen(false);setHorecaOpen(false);setHorecaRequest(null);setConveniosOpen(false);}
 }
 function updateAccountPermissions(users){
  setSession(current=>{
   const own=users?.find(user=>user.email===current?.email);
   return own?{...current,name:own.name,development:own.development,canChangePassword:own.canChangePassword,horeca:own.horeca,crmRole:own.crmRole,crmCampaigns:own.crmCampaigns,...(current.convenios?{convenios:own.convenios||'none',pdvId:own.pdvId}: {})}:current;
  });
 }
 const [navCollapsed,setNavCollapsed]=useState(false);
 const [productView,setProductView]=useState('materials'),[productOpen,setProductOpen]=useState(true);
 const onLogin=useCallback(next=>{
  setSession(next);
  setDestinationError('');
  const target=parseAnnouncementDestination(new URLSearchParams(window.location.search));
  if(!target){setProductView(next.role==='viewer'?'recipes':'materials');return;}
  setDestination(target);
  if(target.type==='product'||target.type==='material'){
   const allowed=target.type==='product'||next.role==='admin';
   setSection(allowed?'recipes':'announcements');
   if(!allowed)setDestinationError('Tu cuenta no tiene acceso a la ficha enlazada.');
   setProductView(target.type==='material'&&allowed?'materials':'recipes');
  }else if(target.type==='convenio'&&next.convenios&&next.convenios!=='none'){
   setSection('convenios');
  }else if((target.type==='contact'||target.type==='campaign')&&['seller','manager'].includes(next.crmRole)&&(target.type!=='campaign'||next.crmCampaigns)){
   setSection('horeca-crm');setHorecaOpen(true);
  }else{
   setSection('announcements');
   setDestinationError('Tu cuenta no tiene acceso a la ficha enlazada.');
  }
  window.history.replaceState(window.history.state,'',window.location.pathname);
 },[setProductView,setSession,setHorecaOpen]);
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/recipes/session',{cache:'no-store',signal:controller.signal})
   .then(response=>response.ok?response.json():null)
   .then(session=>{if(session?.role&&!controller.signal.aborted)onLogin(session);})
   .catch(()=>{});
  return ()=>controller.abort();
 },[onLogin]);
 return <div className="app-layout">
 {!session&&<LoginForm onLogin={onLogin}/>}
 {session&&<>
 <nav className={`main-navigation section-navigation ${navCollapsed?'nav-collapsed':''}`} aria-label="Menú principal">
 <div className="nav-logo"><Image src="/bogati-brain.png" alt="Bogati Brain" width={1102} height={896} sizes="(max-width: 700px) 38px, 132px"/></div>
 <button className="nav-collapse-toggle" aria-label={navCollapsed?'Expandir menú':'Contraer menú'} title={navCollapsed?'Expandir menú':'Contraer menú'} aria-expanded={!navCollapsed} onClick={()=>setNavCollapsed(v=>!v)}>{navCollapsed?<PanelLeftOpen size={20}/>:<PanelLeftClose size={20}/>}<span className="nav-label">Contraer menú</span></button>
 <div className="product-navigation"><button title="Producto" aria-label="Producto" className={section==='recipes'?'active':''} aria-expanded={productOpen} aria-controls="product-submenu" onClick={()=>{setProductOpen(section==='recipes'?!productOpen:true);setSettingsOpen(false);setHorecaOpen(false);setSection('recipes');}}><Package size={20}/><span className="nav-label">Producto</span><ChevronDown size={15} className={productOpen?'submenu-chevron open':'submenu-chevron'}/></button>
 {productOpen&&<div id="product-submenu" className="product-submenu">{[['materials','Materia Prima',Boxes],['recipes','Recetas',BookOpen],['reports','Reportería',ChartNoAxesCombined],['development','Desarrollo de Producto',FlaskConical]].filter(([id])=>id==='development'?canDevelop:id==='reports'?role==='admin'&&session.email==='producto@bogati.ec':role==='admin'||id==='recipes').map(([id,label,Icon])=><button key={id} title={label} aria-label={label} aria-current={section==='recipes'&&productView===id?'page':undefined} onClick={()=>{setProductView(id);setSection('recipes');}}><Icon size={18}/><span className="nav-label">{label}</span></button>)} {surveyEmail&&surveyEmail===session.email&&<button type="button" title="Formularios" className={section==='forms'?'active':''} onClick={()=>{setSection('forms');setProductOpen(true);setSettingsOpen(false);setConveniosOpen(false);setHorecaOpen(false)}}><BookOpen size={20}/><span className="nav-label">Formularios</span></button>}</div>}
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
   {canUseCrm&&<button type="button" title="CRM Horeca" aria-label="CRM Horeca" aria-current={section==='horeca-crm'?'page':undefined} onClick={()=>openCrm()}><ContactRound size={18}/><span className="nav-label">CRM</span></button>}
  </div>}
 </div>}
 {canUseConvenios&&<div className="product-navigation">
  <button type="button" title="Convenios y promociones" aria-label="Convenios y promociones" className={inConvenios?'active':''}
   aria-current={section==='convenios'?'page':undefined} aria-expanded={canUseConvenios?conveniosOpen:undefined}
   aria-controls={canUseConvenios?'convenios-submenu':undefined} onClick={()=>{
    setConveniosOpen(section==='convenios'?!conveniosOpen:true);
    setSection('convenios');setProductOpen(false);setHorecaOpen(false);setSettingsOpen(false);
   }}>
   <TicketPercent size={20}/><span className="nav-label">Convenios</span>
   {canUseConvenios&&<ChevronDown size={15} className={conveniosOpen?'submenu-chevron open':'submenu-chevron'}/>}
  </button>
  {canUseConvenios&&conveniosOpen&&<div id="convenios-submenu" className="product-submenu">
   {canSimulate&&<button type="button" title="Simulador de promociones" aria-label="Simulador de promociones"
    aria-current={section==='convenios-simulator'?'page':undefined} onClick={()=>{
     setSection('convenios-simulator');setProductOpen(false);setHorecaOpen(false);setSettingsOpen(false);
    }}><Calculator size={18}/><span className="nav-label">Simulador</span></button>}
{canPass&&<button title='Bogati Pass' aria-current={section==='pass'?'page':undefined} onClick={()=>setSection('pass')}>✦ <span className='nav-label'>Bogati Pass</span></button>}
  </div>}
 </div>}

 <button type="button" title="Anuncios" aria-label={announcementCount?'Anuncios · '+announcementCount+' pendientes':'Anuncios'} className={section==='announcements'?'active':''} aria-current={section==='announcements'?'page':undefined} onClick={()=>{setSection('announcements');setProductOpen(false);setHorecaOpen(false);setConveniosOpen(false);setSettingsOpen(false);}}><Megaphone size={20}/><span className="nav-label">Anuncios</span>{announcementCount>0&&<span className="announcement-count">{announcementCount}</span>}</button>
 {(role==='admin'||session.convenios==='operations'||session?.canChangePassword||canEditHoreca)&&<div className="product-navigation">
  <button type="button" onClick={()=>{setSettingsOpen(value=>!value);setProductOpen(false);setHorecaOpen(false);}} title="Configuración" aria-label="Configuración" aria-expanded={settingsOpen} aria-controls="settings-submenu" className={section==='access'||section==='password'||(section==='horeca'&&horecaView==='config')?'active':''}><Settings size={20}/><span className="nav-label">Configuración</span><ChevronDown size={15} className={settingsOpen?'submenu-chevron open':'submenu-chevron'}/></button>
  {settingsOpen&&<div id="settings-submenu" className="product-submenu">
   {(role==='admin'||session.convenios==='operations')&&<button type="button" onClick={()=>setSection('access')} title="Acceso" aria-label="Acceso" aria-current={section==='access'?'page':undefined}><ShieldCheck size={18}/><span className="nav-label">Acceso</span></button>}
  {canEditHoreca&&<button type="button" onClick={()=>{setHorecaRequest({view:'config'});setSection('horeca');}} title="Cotizador Horeca" aria-label="Cotizador Horeca" aria-current={section==='horeca'&&horecaView==='config'?'page':undefined}><UtensilsCrossed size={18}/><span className="nav-label">Cotizador Horeca</span></button>}
   {session?.canChangePassword&&<button type="button" onClick={()=>setSection('password')} title="Cambiar mi contraseña" aria-label="Cambiar mi contraseña" aria-current={section==='password'?'page':undefined}><KeyRound size={18}/><span className="nav-label">Cambiar mi contraseña</span></button>}
  </div>}
 </div>}
 <span className="nav-foot">BOGATI</span></nav>
 <div className="app-panel"><Announcements key={session.email||session.actor} account={session.email||session.actor} open={section==='announcements'} destinationError={destinationError} onCount={setAnnouncementCount}/>{section!=='announcements'&&<div className="announcement-module-content">{section==='recipes'&&productView==='reports'&&role==='admin'&&session.email==='producto@bogati.ec'?<CommercialSettings/>:section==='forms'&&surveyEmail===session.email?<SurveyAdmin/>:section==='horeca-crm'&&canUseCrm?<HorecaCrm key={crmTarget.sequence} focusTask={crmTarget.task} focusContact={crmTarget.sequence===0&&destination?.type==='contact'?destination.id:null} focusCampaign={crmTarget.sequence===0&&destination?.type==='campaign'?destination.id:null}/>:section==='access'&&(role==='admin'||session.convenios==='operations')?<AccessSettings onLogout={logout} onUsersChange={updateAccountPermissions}/>:section==='password'&&session?.canChangePassword?<AccountPassword onLogout={logout}/>:section==='horeca'&&canUseHoreca?<HorecaSection canUseCrm={canUseCrm} request={horecaRequest} onViewChange={setHorecaView}/>:section==='convenios-simulator'&&canSimulate?<PromotionSimulator/>:section==='pass'&&canPass?<PassAdmin/>:inConvenios&&canUseConvenios?<ConveniosWorkspace key={destination?.noticeId} initialInternal={destination?.internal} initialVersion={destination?.version} initialOfferId={section==='convenios'&&destination?.type==='convenio'?destination.id:null} permission={session.convenios} actor={session.actor}/>:<ProductSection initialRecordId={(destination?.type==='product'&&productView==='recipes')||(destination?.type==='material'&&productView==='materials')?destination.id:null} section={productView==='development'?(canDevelop?'development':'recipes'):role==='viewer'?'recipes':productView} setSection={setProductView}/>}</div>}</div>
 <Profile session={session} logout={logout} password={()=>setSection("password")}/>
 {(canUseCrm||canUseConvenios)&&<CrmNotifications key={session.email} email={session.email} crm={canUseCrm} offers={canUseConvenios} onOpen={openCrm} onOffer={item=>{
  setDestination(item.removed?null:{type:'convenio',id:item.offerId,internal:!item.active,version:item.version,noticeId:item.id+Date.now()});
  setSection('convenios');setConveniosOpen(true);setSettingsOpen(false);setHorecaOpen(false);
 }}/>}
 </>}
 </div>;
}
