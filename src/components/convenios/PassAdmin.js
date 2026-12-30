'use client'
import {useState,useEffect} from 'react'
import {Validate,api,url,date} from './Pass'
async function download(rows,pins=false){
 const {default:Excel}=await import('exceljs')
 const book=new Excel.Workbook(),sheet=book.addWorksheet('Bogati Pass')
 sheet.columns=(pins?['ID','PIN inicial']:['ID','Desde','Hasta','Consumos','Enlace privado']).map((header,i)=>({header,width:i===4?85:20}))
 for(const x of rows)sheet.addRow(pins?[x.id,x.pin]:[x.id,x.start,x.end,x.total,{text:url(x.link),hyperlink:url(x.link)}])
 sheet.getRow(1).font={bold:true}
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));a.download=pins?'PIN.xlsx':'BogatiPass.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
export default function PassAdmin(){
 const [d,D]=useState(),[key,K]=useState(''),[personal,P]=useState(true),[batch,B]=useState([]),[error,E]=useState(''),[busy,S]=useState(false)
 const [query,setQuery]=useState('')
 const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 const describe=x=>[x.title,...new Set(x.items.flatMap(i=>[i.title,i.code]).filter(v=>v&&v!==x.title)),x.status].filter(Boolean).join(' · ')
 const matches=d?.offers.filter(x=>normalize(describe(x)).includes(normalize(query.trim())))
 const o=d?.offers.find(x=>x.key===key)
 async function run(op,body={}){
 S(true);E('')
 try{
 const x=await api({op,...body})
 if(x.issued){B(x.issued);K('')}
 D(op==='list'?x:await api({op:'list'}))
 }catch(e){E(e.message)}finally{S(false)}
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
 {!batch.length&&<section><h2>Emitir tarjetas</h2>
 <input type="search" aria-label="Buscar promoción o Gift Card" placeholder="Buscar por nombre, beneficio o código" value={query} onChange={e=>{setQuery(e.target.value);K('')}}/>
 <select aria-label="Origen de la eCard" value={key} onChange={e=>K(e.target.value)}><option value="">{matches.length?'Elige una promoción, Gift Card o convenio':'Sin coincidencias'}</option>{matches.map(x=><option disabled={!!x.reason} key={x.key} value={x.key}>{describe(x)}</option>)}</select>
 {o?.status&&<p>El canje estará disponible cuando se active en el PDV y comience la vigencia.</p>}
 {o&&<form key={key} onSubmit={issue}><select value={String(personal)} onChange={e=>P(e.target.value==='true')}><option value="true">Personal</option><option value="false">Al portador</option></select>
 {personal?<><input required name="name" placeholder="Nombre y apellido"/><input required name="dni" pattern="[0-9]{10}" placeholder="Cédula"/><label><input type="checkbox" name="fallback"/> Permitir canje con cédula sin código</label></>:<label>Tarjetas a emitir<input name="count" type="number" min="1" max="500" defaultValue="1"/></label>}
 <b>Un consumo entrega un beneficio completo</b>
 {o.items.map((x,i)=><label key={i}><input disabled={!x.places.length||x.endsOn<o.start} defaultChecked={!!x.places.length&&x.endsOn>=o.start} name="item" type="checkbox" value={i}/> {x.label} · {x.title} {x.code} · {x.places.length} PDV</label>)}
 <div className="bpRow">{[['start','Inicio',o.start],['end','Fin',o.end],['total','Consumos',1],['limit','Máximo diario',1]].map(([name,label,v])=><label key={name}>{label}<input required name={name} type={typeof v==='number'?'number':'date'} min={typeof v==='number'?1:o.start} max={typeof v==='number'?10000:o.end} defaultValue={v}/></label>)}</div>
 <label><input type="checkbox" name="expire"/> Perder cupos diarios sin usar (un cupo completo por día)</label>
 <button disabled={busy} className="bpCTA">Generar Bogati Pass</button></form>}</section>}
 <section><div className="bpRow"><h2>Tarjetas · {d.cards.length}</h2><button onClick={()=>download(d.cards)}>Excel de enlaces</button></div>
 {d.cards.map(c=><div className="bpRow" key={c.id}><strong><a href={'/pass/'+c.link} target="_blank" rel="noreferrer">{c.id} · {c.name||'Al portador'} ↗</a><br/>{c.title}<br/><small>{date(c.start)} – {date(c.end)} · {c.by}</small></strong><span>{c.remaining}/{c.total} restantes</span><button onClick={()=>navigator.clipboard.writeText(url(c.link))}>Copiar enlace</button><button disabled={busy} onClick={()=>run('pause',{id:c.id})}>{c.paused?'Reactivar':'Suspender'}</button></div>)}</section></>}
 {error&&<p role="alert">{error}</p>}
 {d&&<section><div className="bpRow"><h2>Historial de canjes</h2><button onClick={()=>run('list')}>Actualizar</button></div>
 {!d.history.length&&'Todavía no hay canjes.'}
 {d.history.map(x=><div className="bpRow" key={x.id}><strong>{x.card} · {x.store} · {new Date(x.at).toLocaleString('es-EC')}<br/>{x.q.map((n,i)=>n?n+' × '+x.items[i]:'').filter(Boolean).join(', ')} · {x.email} {x.invoice}</strong>{x.voided?'Anulado · '+x.voided.reason:d.master&&<button onClick={()=>{const reason=prompt('Motivo de anulación');if(reason)run('void',{id:x.card,event:x.id,reason})}}>Anular</button>}</div>)}</section>}
 {d?.master&&<section><details><summary>Permisos de emisión y gestión</summary>{d.users.map(email=><label key={email}><input type="checkbox" checked={d.grants.includes(email)} onChange={()=>run('grant',{email})}/> {email}</label>)}</details></section>}</div>
}
