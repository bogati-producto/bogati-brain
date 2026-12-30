'use client'
import {passPlan} from '@/lib/pass-plan.mjs'
import {useState,useEffect} from 'react'
import {Validate,api,url,date} from './Pass'
async function download(rows,pins=false){
 const {default:Excel}=await import('exceljs')
 const book=new Excel.Workbook(),sheet=book.addWorksheet('Bogati Pass')
 sheet.columns=(pins?['ID','PIN de acceso']:['ID','Desde','Hasta','Consumos','Portal de acceso']).map((header,i)=>({header,width:i===4?85:20}))
 for(const x of rows)sheet.addRow(pins?[x.id,x.pin]:[x.id,x.start,x.end,x.total,{text:url(x.link),hyperlink:url(x.link)}])
 sheet.getRow(1).font={bold:true}
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));a.download=pins?'PIN.xlsx':'BogatiPass.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
export default function PassAdmin(){
 const [d,D]=useState(),[key,K]=useState(''),[personal,P]=useState(true),[batch,B]=useState([]),[error,E]=useState(''),[busy,S]=useState(false)
 const [reset,setReset]=useState(null)
 const [query,setQuery]=useState('')
 const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 const describe=x=>[x.title,...new Set(x.items.flatMap(i=>[i.title,i.code]).filter(v=>v&&v!==x.title)),x.status].filter(Boolean).join(' · ')
 const matches=d?.offers.filter(x=>normalize(describe(x)).includes(normalize(query.trim())))
 const o=d?.offers.find(x=>x.key===key)
 async function run(op,body={}){
 S(true);E('')
 try{
 const x=await api({op,...body})
 if(op==='resetPin'){setReset(x);D(prev=>({...prev,cards:prev.cards.map(c=>c.id===x.id?{...c,link:null}:c)}));return}
 if(x.issued){B(x.issued);K('')}
 D(op==='list'?x:await api({op:'list'}))
 }catch(e){if(op==='resetPin')setReset({id:body.id,error:e.message});else E(e.message)}finally{S(false)}
 }
 useEffect(()=>{api({op:'list'}).then(D).catch(e=>E(e.message))},[])
 function issue(e){
 e.preventDefault()
 const f=new FormData(e.target)
 run('issue',{key,personal,ids:f.getAll('item').map(i=>o.items[i].id),name:f.get('name'),dni:f.get('dni'),total:+f.get('total'),count:personal?1:+f.get('count'),limit:+f.get('limit'),start:f.get('start'),end:f.get('end'),expire:f.has('expire'),fallback:f.has('fallback')})
 }
 return <div className="bp bpAdmin"><div className="bpRow"><h1>Bogati Pass</h1>{d?.master&&<Validate/>}{d?.cashier&&<Validate cashier/>}</div>
 {d?.admin&&<>
 {batch.length>0&&<section><h2>Guarda los PIN antes de salir</h2>
 <button onClick={()=>download(batch)}>Excel de enlaces</button><button onClick={()=>download(batch,true)}>Excel de PIN</button>
 {batch.length===1&&<p>{batch[0].id} · PIN {batch[0].pin}</p>}
 <button onClick={()=>B([])}>Ya los guardé</button></section>}
 {!batch.length&&<section><h2>Emitir tarjetas</h2><p>Un solo enlace para todas las tarjetas nuevas. Cada una recibe su propio PIN de 8 dígitos.</p><button onClick={()=>navigator.clipboard.writeText(url())}>Copiar enlace común</button>
 <input type="search" aria-label="Buscar promoción o Gift Card" placeholder="Buscar por nombre, beneficio o código" value={query} onChange={e=>{setQuery(e.target.value);K('')}}/>
 <select aria-label="Origen de la eCard" value={key} onChange={e=>K(e.target.value)}><option value="">{matches.length?'Elige una promoción, Gift Card o convenio':'Sin coincidencias'}</option>{matches.map(x=><option disabled={!!x.reason} key={x.key} value={x.key}>{describe(x)}</option>)}</select>
 {o?.status&&<p>El canje estará disponible cuando se active en el PDV y comience la vigencia.</p>}
 {o&&<form key={key} onSubmit={issue}><select value={String(personal)} onChange={e=>P(e.target.value==='true')}><option value="true">Personal</option><option value="false">Al portador</option></select>
 {personal?<><input required name="name" placeholder="Nombre y apellido"/><input required name="dni" pattern="[0-9]{10}" placeholder="Cédula"/><label><input type="checkbox" name="fallback"/> Permitir canje con cédula sin código</label></>:<label>Tarjetas a emitir<input name="count" type="number" min="1" max="500" defaultValue="1"/></label>}
 <b>Un consumo entrega un beneficio completo</b>
 {o.items.map((x,i)=><label key={i}><input disabled={!x.places.length||x.endsOn<o.start} defaultChecked={!!x.places.length&&x.endsOn>=o.start} name="item" type="checkbox" value={i}/> {x.label} · {x.title} {x.code} · {x.places.length} PDV</label>)}
 <Limits offer={o} busy={busy}/></form>}</section>}
 <section><div className="bpRow"><h2>Tarjetas · {d.cards.length}</h2><button onClick={()=>download(d.cards)}>Excel de enlaces</button></div>
 {d.cards.map(c=><div className="bpRow" key={c.id}><strong><a href={url(c.link)} target="_blank" rel="noreferrer">{c.id} · {c.name||'Al portador'} ↗</a><br/>{c.title}<br/><small>{date(c.start)} – {date(c.end)} · {c.by} · {c.link?'Enlace anterior · 4 dígitos':'Portal común · 8 dígitos'}</small></strong><span>{c.remaining}/{c.total} restantes</span><button onClick={()=>navigator.clipboard.writeText(url(c.link))}>Copiar enlace</button>{d.master&&<button disabled={busy||!!reset||!!batch.length} onClick={()=>setReset({id:c.id})}>Restablecer PIN</button>}<button disabled={busy} onClick={()=>run('pause',{id:c.id})}>{c.paused?'Reactivar':'Suspender'}</button>
 {reset?.id===c.id&&<div className="bpReset" role="status">
 <strong>{c.id} · {reset.pin?'Nuevo PIN':'¿Restablecer el PIN?'}</strong>
 {reset.pin?<><output>{reset.pin}</output><p>Guárdalo ahora. No volverá a mostrarse. Usa el enlace común de Bogati Pass.</p></>:<>
 <p>Recibirás un PIN de 8 dígitos para el portal común. El acceso anterior y cualquier código de canje pendiente dejarán de funcionar. El saldo y el historial se conservan.</p>
 {reset.error&&<p role="alert">{reset.error}</p>}
 <button className="bpCTA" disabled={busy} onClick={()=>run('resetPin',{id:c.id})}>Generar nuevo PIN</button></>}
 <button disabled={busy} onClick={()=>setReset(null)}>{reset.pin?'Ya lo guardé':'Cancelar'}</button>
 </div>}</div>)}</section></>}
 {error&&<p role="alert">{error}</p>}
 {d&&<section><div className="bpRow"><h2>Historial de canjes</h2><button onClick={()=>run('list')}>Actualizar</button></div>
 {!d.history.length&&'Todavía no hay canjes.'}
 {d.history.map(x=><div className="bpRow" key={x.id}><strong>{x.card} · {x.store} · {new Date(x.at).toLocaleString('es-EC')}<br/>{x.q.map((n,i)=>n?n+' × '+x.items[i]:'').filter(Boolean).join(', ')} · {x.email} {x.invoice}</strong>{x.voided?'Anulado · '+x.voided.reason:d.master&&<button onClick={()=>{const reason=prompt('Motivo de anulación');if(reason)run('void',{id:x.card,event:x.id,reason})}}>Anular</button>}</div>)}</section>}
 {d?.master&&<section><details><summary>Permisos de emisión y gestión</summary>{d.users.map(email=><label key={email}><input type="checkbox" checked={d.grants.includes(email)} onChange={()=>run('grant',{email})}/> {email}</label>)}</details></section>}</div>
}

function Limits({offer,busy}){
 const [fields,set]=useState({start:offer.start,end:offer.end,total:1,limit:1,expire:false})
 const plan=passPlan({...fields,total:Number(fields.total),limit:Number(fields.limit)})
 const error=plan.error||(fields.start<offer.start||fields.end>offer.end?'Las fechas deben estar entre '+date(offer.start)+' y '+date(offer.end)+'.':'')
 return <>
 <div className="bpRow">{[['start','Inicio'],['end','Fin'],['total','Consumos'],['limit','Máximo diario']].map(([name,label])=>{
 const numeric=name==='total'||name==='limit'
 return <label key={name}>{label}<input required name={name} type={numeric?'number':'date'} min={numeric?1:offer.start} max={numeric?10000:offer.end} value={fields[name]} onChange={e=>set({...fields,[name]:e.target.value})}/></label>
 })}</div>
 <label><input type="checkbox" name="expire" checked={fields.expire} onChange={e=>set({...fields,expire:e.target.checked})}/> Perder cupos diarios sin usar</label>
 <div className="bpPlan" data-invalid={!!error} aria-live="polite">
 <strong>{plan.summary}</strong><p>{error||plan.message}</p>
 {plan.target&&plan.target!==fields.end&&plan.target<=offer.end&&plan.target>=offer.start&&<button type="button" onClick={()=>set({...fields,end:plan.target})}>Ajustar fin al {date(plan.target)}</button>}
 {plan.capacity&&plan.capacity<=10000&&plan.capacity!==Number(fields.total)&&<button type="button" onClick={()=>set({...fields,total:plan.capacity})}>Asignar {plan.capacity} consumos</button>}
 </div>
 <button disabled={busy||!!error} className="bpCTA">Generar Bogati Pass</button></>
}
