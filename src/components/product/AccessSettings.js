"use client";

import {useEffect,useState} from 'react';
import {KeyRound,Pencil,UserPlus,X} from 'lucide-react';
import './access.css';

const roleLabels={admin:'Edición',viewer:'Solo consulta'};
const horecaLabels={none:'Sin acceso',basic:'Básico',edit:'Editar'};

async function accessRequest(body){
 const response=await fetch('/api/recipes/access',body?{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
 }:{cache:'no-store'});
 const result=await response.json();
 if(!response.ok)throw new Error(result.error||'No se pudo completar la operación.');
 return result;
}

function RoleField({role='viewer'}){
 return <label>Rol<select name="role" defaultValue={role}>
  <option value="viewer">Solo consulta</option>
  <option value="admin">Edición</option>
 </select></label>;
}

function PasswordFields({label='Contraseña nueva',minimum=8}){
 return <>
  <label>{label}<input name="password" type="password" autoComplete="new-password" minLength={minimum} maxLength={200} required/></label>
  <label>Confirmar contraseña<input name="confirm" type="password" autoComplete="new-password" minLength={minimum} maxLength={200} required/></label>
 </>;
}

function HorecaField({permission='none'}){
 const [enabled,setEnabled]=useState(permission!=='none');
 return <div className="access-fields">
  <label className="access-checkbox"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Dar acceso a Horeca</label>
  {enabled?<label>Modo de Horeca<select name="horeca" defaultValue={permission==='edit'?'edit':'basic'}><option value="basic">Básico</option><option value="edit">Editar</option></select></label>:<input type="hidden" name="horeca" value="none"/>}
 </div>;
}

function formValues(event){
 const form=new FormData(event.currentTarget);
 if(form.has('confirm')&&form.get('password')!==form.get('confirm'))throw new Error('Las contraseñas no coinciden.');
 form.delete('confirm');
 return Object.fromEntries(form);
}

export default function AccessSettings({onLogout,onUsersChange}){
 const [users,setUsers]=useState(null),[panel,setPanel]=useState(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
  let active=true;
  accessRequest().then(result=>{if(active){setUsers(result.users);setError('');}})
   .catch(error=>{if(active)setError(error.message);});
  return ()=>{active=false;};
 },[retry]);
 function open(next){setPanel(next);setError('');setNotice('');}
 async function submit(event){
  event.preventDefault();
  if(busy)return;
  setError('');setNotice('');
  let body;
  try{body=formValues(event);}catch(error){setError(error.message);return;}
  const action=panel?.action||'changeSharedPassword';
  if(action==='createUser'||action==='updateUser')body.canChangePassword=body.canChangePassword==='on';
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

 const user=panel?.user,isCreate=panel?.action==='createUser',isReset=panel?.action==='resetUserPassword';
 return <section className="access-page">
  <header className="access-heading"><div><h1>Acceso</h1><p>Usuarios y permisos de Producto y Horeca</p></div>
   {users&&<button type="button" className="access-primary" onClick={()=>open({action:'createUser'})} disabled={busy}><UserPlus size={17}/>Nuevo usuario</button>}
  </header>
  {notice&&<p className="access-notice" role="status">{notice}</p>}
  {error&&!panel&&<p className="access-error" role="alert">{error}</p>}
  {panel&&<section className="access-panel">
   <header><div><h2>{isCreate?'Nuevo usuario':isReset?'Restablecer contraseña':'Editar acceso'}</h2>{user&&<p>{user.email}</p>}</div>
    <button type="button" className="access-icon" aria-label="Cerrar formulario" onClick={()=>open(null)} disabled={busy}><X size={19}/></button></header>
   <form key={panel.action+(user?.id||'')} onSubmit={submit}>
    <fieldset disabled={busy}>
     <div className="access-fields">
      {isCreate&&<label>Correo electrónico<input name="email" type="email" autoComplete="off" maxLength={254} required/></label>}
      {!isReset&&<><label>Teléfono<input name="phone" type="tel" autoComplete="off" maxLength={30} defaultValue={user?.phone||''} required={isCreate||Boolean(user?.phone)}/></label><RoleField role={user?.role}/></>}
      {(isCreate||isReset)&&<PasswordFields label={isCreate?'Contraseña inicial':'Contraseña nueva'}/>}
     </div>
     {!isReset&&<HorecaField permission={user?.horeca}/>}
     {!isReset&&<label className="access-checkbox"><input type="checkbox" name="canChangePassword" defaultChecked={user?.canChangePassword===true}/>Permitir que el usuario cambie su contraseña</label>}
     {isReset&&<p className="access-help">El usuario podrá ingresar con la nueva contraseña. Sus sesiones anteriores se cerrarán.</p>}
     {error&&<p className="access-error" role="alert">{error}</p>}
     <button className="access-primary" type="submit">{busy?'Guardando…':isCreate?'Crear usuario':isReset?'Restablecer contraseña':'Guardar acceso'}</button>
    </fieldset>
   </form>
  </section>}
  {users==null?(error?<button type="button" className="access-secondary" onClick={()=>setRetry(value=>value+1)}>Reintentar</button>:<p role="status" className="access-help">Cargando usuarios…</p>)
   :users.length===0?<p className="access-empty">Todavía no hay usuarios con correo registrado.</p>
   :<div className="access-table"><table><thead><tr><th>Correo</th><th>Teléfono</th><th>Producto</th><th>Horeca</th><th>Cambio de contraseña</th><th><span className="access-sr">Acciones</span></th></tr></thead>
    <tbody>{[...users].sort((a,b)=>a.email.localeCompare(b.email)).map(user=><tr key={user.id}>
     <th scope="row">{user.email}</th><td>{user.phone}</td><td><span className={'access-role '+user.role}>{roleLabels[user.role]}</span></td><td>{horecaLabels[user.horeca||'none']}</td><td>{user.canChangePassword?'Permitido':'Solo Edición'}</td>
     <td><div className="access-row-actions"><button type="button" className="access-icon" aria-label={`Editar acceso de ${user.email}`} title="Editar acceso" onClick={()=>open({action:'updateUser',user})} disabled={busy}><Pencil size={17}/></button>
      <button type="button" className="access-icon" aria-label={`Restablecer contraseña de ${user.email}`} title="Restablecer contraseña" onClick={()=>open({action:'resetUserPassword',user})} disabled={busy}><KeyRound size={17}/></button></div></td>
    </tr>)}</tbody></table></div>}
  <details className="access-shared" onToggle={event=>{if(event.currentTarget.open&&panel)open(null);}}>
   <summary>Claves compartidas</summary>
   <p className="access-help">Al cambiar una clave compartida se cierran todas las sesiones.</p>
   <form onSubmit={submit}><fieldset disabled={busy||Boolean(panel)}>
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
