'use client'
import {useEffect,useState,useRef} from 'react'
import {Sparkles,Minus,Plus,Copy,X,Hash,IdCard,CheckCircle2} from 'lucide-react'
import './pass.css'
const sum=q=>q.reduce((a,b)=>a+b,0)
const date=d=>d?.split('-').reverse().join('/')
const url=t=>t?location.origin+'/pass/'+t:location.hostname.endsWith('localhost')||location.hostname==='127.0.0.1'?location.protocol+'//giftcard.localhost:'+location.port+'/':'https://giftcard.bogati.ec/'
async function api(body){
 const res=await fetch('/api/recipes/pass',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const data=await res.json().catch(()=>({error:'Recarga Brain y vuelve a ingresar.'}))
 if(!res.ok)throw Error(data.error)
 return data
}
function Quantities({data,q,set}){
 return data.labels.map((l,i)=><div className="bpRow" key={i}><strong>{l}</strong>
 {data.options[i]?<><button aria-label={'Quitar '+l} disabled={!q[i]} onClick={()=>set(q.map((n,j)=>n-Number(i===j)))}><Minus size={15}/></button>{q[i]}<button aria-label={'Añadir '+l} disabled={sum(q)>=data.available} onClick={()=>set(q.map((n,j)=>n+Number(i===j)))}><Plus size={15}/></button></>:<small>Sin disponibilidad</small>}</div>)
}
export function Wallet({link}){
 const [pin,P]=useState(''),[d,D]=useState(null),[q,Q]=useState([]),[error,E]=useState(''),[clock,T]=useState(0)
 async function run(op){
 try{
 E('')
 const x=await api({op,link,pin,q})
 D(x);Q(x.code?.q||x.options.map((_,i)=>Number(x.available>0&&i===x.options.indexOf(true))))
 T(Math.ceil(((x.code?.until||0)-x.now)/1000))
 }catch(e){E(e.message)}
 }
 useEffect(()=>{if(!d?.code)return
 const t=setInterval(()=>T(n=>Math.max(n-1,0)),1000)
 return ()=>clearInterval(t)},[d])
 return <main className={d?"bpWallet bpOpened":"bpWallet"}><div className="bp">
 <div className="bpArt"><header>bogati <span>✦ PASS</span></header>
 <div className="bpSwirl" aria-hidden="true"/>
 <footer><small>{d?.id||'BOGATI  /  GIFT CARD'}</small><h1>{d?.title||'Tu Gift Card Bogati'}</h1>
 {d&&<div>{d.name||'Al portador'} · Hasta {date(d.end)}</div>}</footer></div>
 {!d?<form onSubmit={e=>{e.preventDefault();run('view')}}><h2>Abre tu tarjeta</h2><input aria-label="PIN" autoComplete="off" type="password" placeholder={link?"PIN de 4 dígitos":"PIN de 8 dígitos"} inputMode="numeric" pattern={link?"[0-9]{4}":"[0-9]{8}"} required maxLength={link?4:9} value={pin} onChange={e=>P(e.target.value.replace(/\D/g,"").slice(0,link?4:8))}/><button className="bpCTA">Ver mi beneficio</button></form>:<>
 <section><div className="bpMetrics">{[[d.available,'Hoy'],[d.remaining,'Restantes'],[d.spent,'Canjeados'],[d.lost,'Perdidos']].map(([n,l])=><div key={l}><b>{n}</b>{l}</div>)}</div>
 <small>{d.name?'Presenta tu cédula física. ':'Comparte el PIN solo con quien pueda usar la tarjeta. '}{d.expire?'Los cupos diarios vencen cada noche.':'El saldo se conserva hasta el vencimiento.'}</small></section>
 <section className="bpActions">{d.code?<><h2>{d.code.reserved?'En validación en caja':clock>0?'Muestra este código en caja':'Código vencido'}</h2>
 {clock>0?<div className="bpNumber">{d.code.value} <small>{clock} s</small></div>:<button className="bpCTA" onClick={()=>run('generate')}>Generar otro código</button>}
 {q.map((n,i)=>n>0&&<p key={i}>{n} × {d.labels[i]}</p>)}
 <button className="bpCTA" onClick={()=>run('view')}>Actualizar saldo</button>
 {!d.code.reserved&&<button onClick={()=>run('cancel')}>Cancelar código</button>}</>:<>
 <h2>{d.available?'¿Qué quieres disfrutar?':d.reason||'Sin canjes disponibles ahora'}</h2>
 {!!d.available&&<><Quantities data={d} q={q} set={Q}/><button className="bpCTA" disabled={!sum(q)} onClick={()=>run('generate')}>Generar código · {sum(q)} de {d.available}</button></>}
 <button onClick={()=>run('view')}>Actualizar</button>
 </>}</section>
 <section className="bpTools"><details><summary>Historial de canjes</summary>{!d.history.length&&<p>Aún no tienes canjes.</p>}{d.history.map((x,i)=><p key={i}>{date(x.date)} · {x.store} · {x.cancelled?'Anulado':x.q.map((n,j)=>n?n+' × '+d.labels[j]:'').filter(Boolean).join(', ')}</p>)}</details>
 {!d.name&&<button onClick={()=>navigator.share?navigator.share({url:url(link)}).catch(()=>{}):navigator.clipboard.writeText(url(link))}><Copy size={14}/> Compartir enlace</button>}
 <button onClick={()=>{P('');D(null)}}>Cerrar tarjeta</button></section></>}
 {error&&<p role="alert">{error}</p>}
 </div></main>
}
export function Validate({cashier=false}){
 const dialog=useRef(null), field=useRef(null)
 const [places,setPlaces]=useState([]),[place,setPlace]=useState('')
 const [station,A]=useState(''),[d,D]=useState(null),[q,Q]=useState([]),[dni,N]=useState(false),[error,E]=useState(''),[receipt,R]=useState(''),[value,V]=useState(''),[choices,C]=useState([]),[busy,B]=useState(false)
 function reset(personal=false){
  N(personal);V('');C([]);E('');R('');D(null)
  requestAnimationFrame(()=>field.current?.focus())
 }
 async function run(op,extra={}){
  if(busy)return
  B(true);E('')
  try{
   const x=await api({op,lock:d?.lock,q,place,...extra})
   if(x.choices){C(x.choices);return}
   if(x.labels){D(x);Q(x.q);return}
   reset()
   if(op==='release')dialog.current.close()
   else R(x.receipt)
  }catch(e){E(e.message)}finally{B(false)}
 }
 function close(){
  if(busy)return
  if(d)run('release')
  else dialog.current.close()
 }
 const selected=places.find(p=>p.id===place)
 return <><button type="button" className="bpCTA" onClick={()=>{
  reset();setPlace('');setPlaces([]);dialog.current.showModal()
  api({op:'station'}).then(x=>{A(x.station);setPlaces(x.places||[])}).catch(()=>E('No se pudo cargar el PDV. Cierra y vuelve a intentar.'))
 }}><Sparkles size={19}/> Validar canje ✦</button>
 <dialog ref={dialog} className="bp bpRedeem" aria-label="Validar canje" onCancel={e=>{e.preventDefault();close()}}>
 <header><div><h2>{receipt?'Canje registrado':d?'Verifica el beneficio':'Validar canje'}</h2><small>{cashier?station:selected?.name}</small></div>
 <button type="button" aria-label="Cerrar" disabled={busy} onClick={close}><X size={18}/></button></header>
 {receipt?<div role="status"><CheckCircle2 size={40} color="#198458"/> Registro · {receipt}
 <button className="bpCTA" onClick={()=>reset()}>Nuevo canje</button></div>:!d?<form onSubmit={e=>{
  e.preventDefault()
  if(!choices.length)run('lookup',dni?{dni:value}:{code:value})
 }}>
 {!cashier&&<label>Punto de venta del canje<select required disabled={busy} value={place} onChange={e=>{setPlace(e.target.value);reset(dni)}}><option value="">Selecciona un PDV</option>{places.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
 <div className="bpModes">{['Código','Cédula'].map((label,i)=><button key={label} type="button" disabled={busy} aria-pressed={dni===!!i} onClick={()=>reset(!!i)}>{i?<IdCard size={17}/>:<Hash size={17}/>}{label}</button>)}</div>
 <label>{dni?'Cédula del titular · 10 dígitos':'Código de la tarjeta · 6 dígitos'}
 <input ref={field} className="bpDigits" required readOnly={busy} inputMode="numeric" autoComplete="off" maxLength={dni?10:6} pattern={dni?'[0-9]{10}':'[0-9]{6}'} placeholder={dni?'0000000000':'000000'} value={value} onChange={e=>{V(e.target.value.replace(/\D/g,''));C([]);E('')}}/></label>
 {dni&&<small>Solo para tarjetas con canje por cédula habilitado.</small>}
 {choices.length?choices.map(x=><button type="button" disabled={busy} key={x.id} onClick={()=>run('lookup',{dni:value,id:x.id})}>{x.id} · {x.title}</button>):<button disabled={busy||(!cashier&&!selected)} className="bpCTA">{busy?'Buscando…':'Ver beneficio ↵'}</button>}</form>:<>
 <div className="bpBenefits"><small>{d.title} · {d.name||'Al portador'}</small>
 {d.items.map((x,i)=>q[i]>0&&<div key={i}><strong>{q[i]} × {x.label}</strong>
 <div>{[x.code,x.discount,x.charge].filter(Boolean).join(' · ')}</div>{x.instructions&&<small>{x.instructions}</small>}</div>)}</div>
 {(d.available>1||d.options.filter(Boolean).length>1)&&<details open={dni}><summary>Ajustar productos y cantidades</summary><Quantities data={d} q={q} set={Q}/></details>}
 <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.target);run('confirm',{verified:f.has('verified'),invoice:f.get('invoice')})}}>
 {d.name&&<label className="bpIdentity"><input required type="checkbox" name="verified"/><span>Verifiqué la cédula física de <b>{d.name}</b> · •••• {d.last}</span></label>}
 <label>Número de factura <small>(opcional)</small><input name="invoice" maxLength={60} placeholder="Ej. 001-001-000123456"/></label>
 <button className="bpCTA" disabled={busy||!sum(q)}>{busy?'Registrando…':'Confirmar canje · '+sum(q)+(sum(q)===1?' consumo':' consumos')}</button></form></>}
 {error&&<p role="alert">{error}</p>}</dialog></>
}

export {api,date,url}
