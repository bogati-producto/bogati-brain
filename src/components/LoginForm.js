"use client";

import { useState } from 'react';
import Image from 'next/image';

import { Eye, EyeOff, ArrowRight } from 'lucide-react';

export default function LoginForm({ onLogin }) {
  const [password, setPassword] = useState('');
  const [email,setEmail]=useState(''),[shared,setShared]=useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(false);
  const [actor,setActor]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if(busy)return;setBusy(true);setError(false);
    try{const r=await fetch('/api/recipes/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(shared?{password,actor}:{password,email})});const d=await r.json();if(!r.ok)throw Error(d.error+(d.requestId?" · Código "+d.requestId:""));onLogin(d);}catch(e){setError(true);setMessage(e.message);}finally{setBusy(false);}
  };

  return (
    <div className="login-screen">
      <div className="login-panel">
        <header><Image className="login-logo" src="/bogati-logo-login.png" alt="Bogati" width={3958} height={3217} sizes="180px" priority/><h1>Bogati Brain</h1><p>Un espacio para crear, conocer y crecer.</p></header>
        <form onSubmit={handleSubmit}>
          {shared?<><label htmlFor="access-actor">Responsable (para edición)</label><div className="login-input-wrap"><input id="access-actor" value={actor} onChange={e=>setActor(e.target.value)} maxLength={100} placeholder="Tu nombre" autoComplete="name"/></div></>:<><label htmlFor="access-email">Correo electrónico</label><div className="login-input-wrap"><input id="access-email" type="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={254} autoComplete="username" required/></div></>}
          <label htmlFor="access-password">Clave de acceso</label>
          <div className="login-input-wrap">
            <input id="access-password" type={showPassword?'text':'password'} value={password} onChange={e=>{setPassword(e.target.value);setError(false);}} placeholder="Ingresa tu clave" autoComplete="current-password" required aria-invalid={error} aria-describedby={error?'login-error':undefined}/>
            <button type="button" className="login-reveal" aria-label={showPassword?'Ocultar clave':'Mostrar clave'} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={20}/>:<Eye size={20}/>}</button>
          </div>
          {error&&<p id="login-error" role="alert" className="login-error">{message}</p>}
          <button type="submit" disabled={busy} className="login-submit">{busy?'Ingresando…':'Ingresar'} <ArrowRight size={18}/></button>
        </form>
        <button type="button" className="login-access-option" onClick={()=>{setShared(!shared);setPassword('');setError(false);}}>{shared?'Ingresar con mi correo':'Ingresar con clave compartida'}</button>
        <p className="login-note">Cerebro · Producto · Horeca</p>
      </div>
    </div>
  );
}
