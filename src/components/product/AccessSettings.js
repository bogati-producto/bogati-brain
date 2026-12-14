"use client";

import {useEffect,useId,useRef,useState} from 'react';
import {ArrowLeft,Check,Eye,EyeOff,History,KeyRound,MapPin,Pencil,Search,ShieldCheck,UserPlus,UserRound} from 'lucide-react';
import {searchable} from '../../lib/convenio-display.mjs';
import {announcementRoles} from '../../lib/announcement-access.mjs';
import './access.css';

const roleLabels={admin:'Edición',viewer:'Solo consulta'};
const horecaLabels={none:'Sin acceso',basic:'Básico',edit:'Editar'};
const convenioLabels={none:'Sin acceso',author:'Crea solicitudes',coordinator:'Coordinación de Producto',pdv:'Consulta PDV'};
const convenioDescriptions={
 none:'El módulo queda oculto para esta cuenta.',
 author:'Puede crear fichas, enviarlas a revisión y consultar sus solicitudes y los beneficios activos.',
 coordinator:'Puede aprobar o devolver fichas, registrar el envío a TI, confirmar la activación por PDV y consultar Vencidos. Este permiso pertenece a la cuenta de Coordinación.',
 pdv:'Puede consultar los beneficios vigentes confirmados para el local asignado.',
};

async function accessRequest(body){
 const response=await fetch('/api/recipes/access',body?{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
 }:{cache:'no-store'});
 const result=await response.json();
 if(!response.ok)throw new Error(result.error||'No se pudo completar la operación.');
 return result;
}

function RoleField({label='Rol',role='viewer',onChange,requiresViewer=false}){
 const selection=onChange?{value:role,onChange:event=>onChange(event.target.value)}:{defaultValue:role};
 return <label>{label}<select name="role" {...selection}>
  <option value="viewer">Solo consulta</option>
  <option value="admin" disabled={requiresViewer}>Edición</option>
 </select></label>;
}

function PasswordFields({label='Contraseña nueva',minimum=8,showToggle=false}){
 const [visible,setVisible]=useState(false);
 const passwordId=useId();
 const type=visible?'text':'password';
 return <>
  <div className="access-password-field"><label htmlFor={passwordId}>{label}</label><div className="access-password-input">
   <input id={passwordId} name="password" type={type} autoComplete="new-password" minLength={minimum} maxLength={200} required/>
   {showToggle&&<button type="button" className="access-icon" aria-label={visible?'Ocultar contraseñas':'Mostrar contraseñas'} onClick={()=>setVisible(value=>!value)}>{visible?<EyeOff size={17}/>:<Eye size={17}/>}</button>}
  </div></div>
  <label>Confirmar contraseña<input name="confirm" type={type} autoComplete="new-password" minLength={minimum} maxLength={200} required/></label>
 </>;
}

function HorecaField({permission='none'}){
 return <label>Horeca<select name="horeca" defaultValue={permission}>
  {Object.entries(horecaLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
 </select></label>;
}

function PdvPicker({pdvs,pdvId,onChange}){
 const [query,setQuery]=useState('');
 const search=searchable(query);
 const matching=pdvs.filter(pdv=>{
  const name=searchable([pdv.name,pdv.city].join(' '));
  return search.split(' ').every(word=>name.includes(word));
 });
 const selected=pdvs.find(pdv=>pdv.id===pdvId);
 const searchInput=useRef(null),changeButton=useRef(null),moveFocus=useRef(false);
 useEffect(()=>{
  if(!moveFocus.current)return;
  (selected?changeButton:searchInput).current?.focus();
  moveFocus.current=false;
 },[selected]);
 function choose(id){moveFocus.current=true;setQuery('');onChange(id);}
 return <section className="access-pdv-picker" aria-label="PDV de la cuenta">
  <input type="hidden" name="pdvId" value={selected?.id||''}/>
  {selected?<div className="access-pdv-selected">
   <MapPin size={19} aria-hidden="true"/><div><span>PDV asignado</span><strong>{selected.name}</strong></div>
   <button type="button" ref={changeButton} className="access-secondary" onClick={()=>choose('')}>Cambiar PDV</button>
  </div>:<>
   <label>PDV de la cuenta<span className="access-pdv-search">
    <Search size={17} aria-hidden="true"/><input ref={searchInput} type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Busca por nombre o ciudad"/>
   </span></label>
   {search&&<div className="access-pdv-results" aria-label="Locales encontrados">
    {matching.slice(0,10).map(pdv=><button type="button" key={pdv.id} onClick={()=>choose(pdv.id)}><span>{pdv.name}</span><Check size={16} aria-hidden="true"/></button>)}
    {!matching.length&&<p className="access-help" role="status">Sin coincidencias.</p>}
    {matching.length>10&&<p className="access-help">Escribe más del nombre para encontrar el local exacto.</p>}
   </div>}
  </>}
 </section>;
}

function ConvenioField({role,permission,onPermissionChange}){
 const canAssignPdv=role==='viewer';
 return <div className="access-convenio-setting">
  {permission==='coordinator'?<div className="access-module-label">Convenios y promociones<span className="access-role admin">{convenioLabels.coordinator}</span></div>:
   <label>Convenios y promociones<select name="convenios" value={permission} onChange={event=>onPermissionChange(event.target.value)} aria-describedby="convenio-permission-help">
    <option value="none">{convenioLabels.none}</option>
    <option value="author">{convenioLabels.author}</option>
    <option value="pdv" disabled={!canAssignPdv}>{convenioLabels.pdv}</option>
   </select></label>}
  <p id="convenio-permission-help" className="access-help">{convenioDescriptions[permission]}{permission!=='coordinator'&&!canAssignPdv&&' Para asignar Consulta PDV, elige el rol Solo consulta.'}</p>
 </div>;
}

function formValues(event){
 const form=new FormData(event.currentTarget);
 if(form.has('confirm')&&form.get('password')!==form.get('confirm'))throw new Error('Las contraseñas no coinciden.');
 form.delete('confirm');
 return Object.fromEntries(form);
}

function RecipeDownloadHistory(){
 const [offset,setOffset]=useState(0),[page,setPage]=useState(null),[error,setError]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/recipes/export?offset='+offset,{cache:'no-store',signal:controller.signal}).then(async response=>{
   const data=await response.json();
   if(!response.ok)throw Error(data.error);
   if(!controller.signal.aborted)setPage({...data,offset});
  }).catch(failure=>{if(!controller.signal.aborted)setError(failure.message);});
  return ()=>controller.abort();
 },[offset]);
 return <>
  {error?<p className="access-error" role="alert">{error}</p>:page?.offset!==offset?<p role="status">Cargando registro…</p>:page.total===0?<p>Aún no hay exportaciones.</p>:<>
   <div className="access-table"><table><thead><tr><th>Fecha y hora</th><th>Cuenta</th><th>Descarga</th><th>Recetas</th></tr></thead>
    <tbody>{page.events.map(event=><tr key={event.id}>
     <td>{new Date(event.at).toLocaleString('es-EC',{timeZone:'America/Guayaquil'})}</td><td>{event.email}</td>
     <td>{event.scope==='all'?'Catálogo completo':event.scope==='pickup'?<details><summary>LDM Pickup</summary>{event.recipeNames?.join(', ')}</details>:event.recipeName}</td><td>{event.count}</td>
    </tr>)}</tbody>
   </table></div>
   <div className="access-editor-actions">
    <button type="button" className="access-secondary" disabled={!offset} onClick={()=>setOffset(offset-50)}>Anterior</button>
    <button type="button" className="access-secondary" disabled={offset+50>=page.total} onClick={()=>setOffset(offset+50)}>Siguiente</button>
   </div>
  </>}
 </>;
}

export default function AccessSettings({onLogout,onUsersChange}){
 const [users,setUsers]=useState(null),[panel,setPanel]=useState(null);
 const [pdvs,setPdvs]=useState(null);
 const [role,setRole]=useState('viewer'),[convenioPermission,setConvenioPermission]=useState('none');
 const [pdvId,setPdvId]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [retry,setRetry]=useState(0);
 const [managesExports,setManagesExports]=useState(false),[historyOpen,setHistoryOpen]=useState(false);
 const page=useRef(null),heading=useRef(null),formError=useRef(null);
 useEffect(()=>{
  let active=true;
  accessRequest().then(result=>{if(active){setUsers(result.users);setPdvs(result.pdvs??null);setManagesExports(result.managesRecipeExports===true);setError('');}})
   .catch(error=>{if(active)setError(error.message);});
  return ()=>{active=false;};
 },[retry]);
 useEffect(()=>{
  page.current?.scrollTo(0,0);
  heading.current?.focus({preventScroll:true});
 },[panel]);
 useEffect(()=>{if(panel&&error)formError.current?.focus();},[error,panel]);
 function open(next){
  setPanel(next);
  setRole(next?.user?.role||'viewer');
  setConvenioPermission(next?.user?.convenios||'none');
  setPdvId(next?.user?.pdvId||'');
  setError('');
  setNotice('');
 }
 async function submit(event){
  event.preventDefault();
  if(busy)return;
  setError('');setNotice('');
  let body;
  try{body=formValues(event);}catch(error){setError(error.message);return;}
  const action=panel?.action||'changeSharedPassword';
  if(action==='createUser'||action==='updateUser')body.canChangePassword=body.canChangePassword==='on';
  if(body.crmRole!==undefined)body.crmCampaigns=body.crmCampaigns==='on';
  if(managesExports&&(action==='createUser'||action==='updateUser'))body.canExportRecipes=body.canExportRecipes==='on';
  if(managesExports&&(action==='createUser'||action==='updateUser'))body.development=body.development==='on';
  if(body.convenios==='pdv'&&!body.pdvId){setError('Busca y selecciona el PDV de esta cuenta.');return;}
  setBusy(true);
  try{
   const result=await accessRequest({...body,action,...(panel?.user?{id:panel.user.id}:{})});
   if(result.reauthenticate){await onLogout();return;}
   setUsers(result.users);
   onUsersChange?.(result.users);
   setPanel(null);
   setNotice({createUser:'Usuario creado.',updateUser:'Acceso actualizado.',resetUserPassword:'Contraseña restablecida. Las sesiones anteriores de este usuario se cerraron.'}[action]);
  }catch(error){setError(error.message);}
  finally{setBusy(false);}
 }

 if(panel){
  const {user,action}=panel;
  const isCreate=action==='createUser',isReset=action==='resetUserPassword';
  const title=isCreate?'Nuevo usuario':isReset?'Restablecer contraseña':'Editar acceso';
  return <section className="access-page access-editor" ref={page}>
   <div className="access-editor-inner">
    <button type="button" className="access-back" onClick={()=>open(null)} disabled={busy}><ArrowLeft size={17}/>Volver a usuarios</button>
    <header className="access-heading"><div><h1 tabIndex={-1} ref={heading}>{title}</h1>{user&&<p>{user.email}</p>}</div></header>
    <form key={action+(user?.id||'')} onSubmit={submit}>
     <fieldset className="access-editor-fields" disabled={busy}>
      <section className="access-form-section" aria-labelledby="access-account-heading">
       <h2 id="access-account-heading">{isReset?<KeyRound size={18}/>:<UserRound size={18}/>} {isReset?'Nueva contraseña':'Datos de la cuenta'}</h2>
       <div className="access-fields access-account-grid">
        {isCreate&&<label>Correo electrónico<input name="email" type="email" autoComplete="off" placeholder="correo@ejemplo.com" maxLength={254} required/></label>}
        {!isReset&&<label>Teléfono<input name="phone" type="tel" autoComplete="off" maxLength={30} defaultValue={user?.phone||''} required={isCreate||Boolean(user?.phone)}/></label>}
        {(isCreate||isReset)&&<PasswordFields label={isCreate?'Contraseña inicial':'Contraseña nueva'} showToggle/>}
       </div>
       {!isReset&&<label className="access-checkbox"><input type="checkbox" name="canChangePassword" defaultChecked={user?.canChangePassword===true}/>Permitir que el usuario cambie su contraseña</label>}
       {isReset&&<p className="access-help">Al guardar, se cerrarán las sesiones anteriores de esta cuenta.</p>}
      </section>
      {!isReset&&<section className="access-form-section" aria-labelledby="access-permissions-heading">
       <h2 id="access-permissions-heading"><ShieldCheck size={18}/>Permisos por módulo</h2>
       <div className="access-fields access-module-grid">
        <RoleField label="Producto" role={role} onChange={setRole} requiresViewer={convenioPermission==='pdv'}/>
        <HorecaField permission={user?.horeca}/>
        {managesExports&&<>
         <label>CRM Horeca<select name="crmRole" defaultValue={user?.crmRole||'none'}><option value="none">Sin acceso</option><option value="seller">Vendedor · cartera propia y compartida</option><option value="manager">Supervisión · toda la cartera</option></select></label>
         <label className="access-checkbox"><input type="checkbox" name="crmCampaigns" defaultChecked={user?.crmCampaigns===true}/>Ver campañas y sus resultados</label>
        </>}
        {pdvs&&<ConvenioField role={role} permission={convenioPermission} onPermissionChange={setConvenioPermission}/>}
        {managesExports&&<label>Anuncios<select key={convenioPermission==='pdv'?'pdv':'internal'} name="announcementRole"
         defaultValue={convenioPermission==='pdv'?'none':user?.announcementRole||'none'}
         disabled={convenioPermission==='pdv'||user?.email==='producto@bogati.ec'}>
         {Object.entries(announcementRoles).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>}
       </div>
       {pdvs&&convenioPermission==='pdv'&&<PdvPicker pdvs={pdvs} pdvId={pdvId} onChange={setPdvId}/>}
       {managesExports&&<label className="access-checkbox"><input type="checkbox" name="canExportRecipes" defaultChecked={user?.canExportRecipes===true}/>Permitir exportar recetas a Excel, incluidos costos y catálogo completo</label>}
       {managesExports&&<label className="access-checkbox"><input type="checkbox" name="development" defaultChecked={user?.development===true} disabled={convenioPermission==='pdv'}/>Permitir acceso a Documentos de Desarrollo de Producto</label>}
      </section>}
      <footer className="access-editor-footer">
       {error&&<p className="access-error" role="alert" ref={formError} tabIndex={-1}>{error}</p>}
       <div className="access-editor-actions">
        <button className="access-secondary" type="button" onClick={()=>open(null)}>Cancelar</button>
        <button className="access-primary" type="submit">{busy?'Guardando…':isCreate?'Crear usuario':isReset?'Restablecer contraseña':'Guardar acceso'}</button>
       </div>
      </footer>
     </fieldset>
    </form>
   </div>
  </section>;
 }
 return <section className="access-page" ref={page}>
  <header className="access-heading"><div><h1 tabIndex={-1} ref={heading}>Acceso</h1><p>Usuarios y permisos</p></div>
   {users&&<button type="button" className="access-primary" onClick={()=>open({action:'createUser'})} disabled={busy}><UserPlus size={17}/>Nuevo usuario</button>}
  </header>
  {notice&&<p className="access-notice" role="status">{notice}</p>}
  {error&&<p className="access-error" role="alert">{error}</p>}
  {users==null?(error?<button type="button" className="access-secondary" onClick={()=>setRetry(value=>value+1)}>Reintentar</button>:<p role="status" className="access-help">Cargando usuarios…</p>)
   :users.length===0?<p className="access-empty">Todavía no hay usuarios con correo registrado.</p>
   :<div className="access-table"><table><thead><tr><th>Correo</th><th>Teléfono</th><th>Producto</th><th>Horeca</th>{pdvs&&<th>Convenios</th>}<th>Cambio de contraseña</th><th><span className="access-sr">Acciones</span></th></tr></thead>
    <tbody>{[...users].sort((a,b)=>a.email.localeCompare(b.email)).map(user=><tr key={user.id}>
     <th scope="row">{user.email}</th><td>{user.phone}</td><td><span className={'access-role '+user.role}>{roleLabels[user.role]}</span>{managesExports&&user.canExportRecipes&&<small className="access-pdv-name">Exporta recetas</small>}</td><td>{horecaLabels[user.horeca||'none']}</td>
     {pdvs&&<td><span className="access-role">{convenioLabels[user.convenios||'none']}</span>{user.pdvId&&<small className="access-pdv-name">{pdvs.find(pdv=>pdv.id===user.pdvId)?.name||'PDV por reasignar'}</small>}</td>}
     <td>{user.canChangePassword?'Permitido':'Solo Edición'}</td>
     <td><div className="access-row-actions"><button type="button" className="access-icon" aria-label={`Editar acceso de ${user.email}`} title="Editar acceso" onClick={()=>open({action:'updateUser',user})} disabled={busy}><Pencil size={17}/></button>
      <button type="button" className="access-icon" aria-label={`Restablecer contraseña de ${user.email}`} title="Restablecer contraseña" onClick={()=>open({action:'resetUserPassword',user})} disabled={busy}><KeyRound size={17}/></button></div></td>
    </tr>)}</tbody></table></div>}
  {managesExports&&<details className="access-shared" onToggle={event=>setHistoryOpen(event.currentTarget.open)}>
   <summary><History size={16}/> Registro de descargas de recetas</summary>
   {historyOpen&&<RecipeDownloadHistory/>}
  </details>}
  <details className="access-shared">
   <summary>Claves compartidas</summary>
   <p className="access-help">Al cambiar una clave compartida se cierran todas las sesiones.</p>
   <form onSubmit={submit}><fieldset disabled={busy}>
    <div className="access-fields">
     <label>Clave compartida actual de Edición<input name="currentPassword" type="password" autoComplete="current-password" required maxLength={200}/></label>
     <RoleField/>
     <PasswordFields minimum={3}/>
    </div>
    <button className="access-secondary" type="submit">Actualizar clave compartida</button>
   </fieldset></form>
  </details>
 </section>;
}

export function AccountPassword({onLogout}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(event){
  event.preventDefault();
  if(busy)return;
  setError('');
  let body;
  try{body=formValues(event);}catch(error){setError(error.message);return;}
  setBusy(true);
  try{await accessRequest({...body,action:'changeOwnPassword'});await onLogout();}
  catch(error){setError(error.message);}
  finally{setBusy(false);}
 }
 return <section className="access-page">
  <header className="access-heading"><div><h1>Cambiar mi contraseña</h1><p>Vuelve a ingresar con tu contraseña nueva después de guardar.</p></div></header>
  <section className="access-panel"><form onSubmit={submit}><fieldset disabled={busy}>
   <div className="access-fields"><label>Contraseña actual<input name="currentPassword" type="password" autoComplete="current-password" maxLength={200} required/></label><PasswordFields/></div>
   {error&&<p className="access-error" role="alert">{error}</p>}
   <button className="access-primary" type="submit">{busy?'Guardando…':'Guardar contraseña'}</button>
  </fieldset></form></section>
 </section>;
}
