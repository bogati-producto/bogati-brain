'use client'
import {useEffect,useState} from 'react'
import {Sparkles,Minus,Plus,Copy} from 'lucide-react'
import './pass.css'
const sum=q=>q.reduce((a,b)=>a+b,0)
const date=d=>d?.split('-').reverse().join('/')
const url=t=>location.origin+'/pass/'+t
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
 <div className="bpSwirl"><i/><i/><i/><b>✦</b><b>✧</b><b>✦</b><div/></div>
 <footer><small>{d?.id||'BOGATI  /  GIFT CARD'}</small><h2>{d?.title||'Un regalo para ti'}</h2>
 {d&&<div>{d.name||'Al portador'} · Hasta {date(d.end)}</div>}</footer></div>
 {!d?<form onSubmit={e=>{e.preventDefault();run('view')}}><h2>Abre tu tarjeta</h2><input aria-label="PIN" autoComplete="off" type="password" placeholder="PIN de 4 dígitos" inputMode="numeric" pattern="[0-9]{4}" required maxLength={4} value={pin} onChange={e=>P(e.target.value)}/><button className="bpCTA">Ver mi beneficio</button></form>:<>
 <section><div className="bpMetrics">{[[d.available,'Hoy'],[d.remaining,'Restantes'],[d.spent,'Canjeados'],[d.lost,'Perdidos']].map(([n,l])=><div key={l}><b>{n}</b>{l}</div>)}</div>
 <small>{d.name?'Presenta tu cédula física. ':'Puedes compartir el enlace y el PIN por separado. '}{d.expire?'Los cupos diarios vencen cada noche.':'El saldo se conserva hasta el vencimiento.'}</small></section>
 <section className="bpActions">{d.code?<><h2>{d.code.reserved?'En validación en caja':clock>0?'Muestra este código en caja':'Código vencido'}</h2>
 {clock>0?<div className="bpNumber">{d.code.value} <small>{clock} s</small></div>:<button className="bpCTA" onClick={()=>run('generate')}>Generar otro código</button>}
 {q.map((n,i)=>n>0&&<p key={i}>{n} × {d.labels[i]}</p>)}
 <button className="bpCTA" onClick={()=>run('view')}>Actualizar saldo</button>
 {!d.code.reserved&&<button onClick={()=>run('cancel')}>Cancelar código</button>}</>:<>
 <h2>{d.available?'¿Qué quieres disfrutar?':d.paused?'Tarjeta suspendida':'Sin canjes disponibles ahora'}</h2>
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
 const [open,O]=useState(false),[station,A]=useState(''),[d,D]=useState(null),[q,Q]=useState([]),[dni,N]=useState(false),[error,E]=useState(''),[receipt,R]=useState(''),[value,V]=useState(''),[choices,C]=useState([])
 async function run(op,extra={}){
 try{E('')
 const x=await api({op,lock:d?.lock,q,...extra})
 if(x.choices){C(x.choices);return}
 if(x.labels){D(x);Q(x.q)}
 else if(op==='station')A(x.station)
 else{R(x.receipt||'');D(null);V('');C([]);if(op==='release')O(false)}
 }catch(e){E(e.message)}
 }
 if(!cashier&&process.env.NODE_ENV!=='development')return null
 return <><button className="bpCTA" onClick={()=>{O(true);R('');run('station')}}><Sparkles size={19}/> Validar canje ✦</button>
 {open&&<div className="bpShade"><div className="bp" role="dialog" aria-label="Validar canje"><section>
 <div className="bpRow"><h2>Validar canje</h2><button onClick={()=>{if(d)run('release');O(false);D(null);V('');C([])}}>Cerrar</button></div>
 {receipt?<h2>✓ Canje registrado · {receipt}</h2>:!d?<form onSubmit={e=>{e.preventDefault();run('lookup',dni?{dni:value}:{code:value})}}>
 <strong>{station}</strong>
 <label><input type="checkbox" checked={dni} onChange={()=>{N(!dni);V('');C([])}}/> Buscar por cédula si se permite</label>
 {!dni&&<small>Ingresa los 6 dígitos que muestra la tarjeta. El PIN de 4 dígitos solo sirve para abrirla.</small>}
 <input autoFocus required inputMode="numeric" maxLength={dni?10:6} pattern={dni?'[0-9]{10}':'[0-9]{6}'} placeholder={dni?'Cédula':'Código de 6 dígitos'} value={value} onChange={e=>{V(e.target.value.replace(/\D/g,''));C([])}}/>
 {choices.map(x=><button type="button" key={x.id} onClick={()=>run('lookup',{dni:value,id:x.id})}>{x.id} · {x.title}</button>)}
 <button className="bpCTA">Validar</button></form>:<>
 <h3>{d.title}</h3><p>{d.name?d.name+' · ••••'+d.last:'Al portador'} · {d.available} disponibles hoy</p>
 <Quantities data={d} q={q} set={Q}/>
 {d.items.map((x,i)=>q[i]>0&&<p key={i}><b>{q[i]} × {x.label} · {x.code}</b> {x.discount} {x.charge} {x.instructions}</p>)}
 <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.target);run('confirm',{verified:f.has('verified'),invoice:f.get('invoice')})}}>
 {d.name&&<label><input required type="checkbox" name="verified"/> Verifiqué la cédula física</label>}
 <input name="invoice" placeholder="Número de factura (opcional)"/>
 <button className="bpCTA" disabled={!sum(q)}>Confirmar {sum(q)} consumo(s)</button></form></>}
 {error&&<p role="alert">{error}</p>}</section></div></div>}</>
}

export {api,date,url}
