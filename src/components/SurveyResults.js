import {useState} from 'react';
import {ChartColumn, List, Download} from 'lucide-react';
import {ranges,questions} from '@/lib/survey.mjs';
import {questionStats} from '@/lib/survey-stats.mjs';

const number=new Intl.NumberFormat('es-EC',{maximumFractionDigits:2});
const pct=n=>n.toLocaleString('es-EC',{style:'percent',maximumFractionDigits:1});
const colors=['#ce5616','#08776d','#7751a6','#b87a12','#4167ad'];

function Bars({bars,total}){
 return bars.map(({label,count},i)=><div className="sr-bar" key={i}>
  <div><span>{label}</span><strong>{count} · {pct(count/total)}</strong></div>
  <div className="sr-track" aria-hidden="true"><div style={{width:count/total*100+'%',background:colors[i%colors.length]}}/></div>
 </div>);
}

function Chart({item,index,rows}){
 const {bars,total,skipped,blank,average,scale,comments}=questionStats(item,rows);
 return <article className="sr-question">
  <small>{item.section||'Pregunta'} · {index+1}</small>
  <h2>{item.text}</h2>
  <p>{total} {total===1?'respuesta':'respuestas'}{skipped?' · '+skipped+' sin aplicar':''}{blank?' · '+blank+' sin responder':''}</p>
  {!total?<p>Aún no hay respuestas para esta pregunta.</p>:comments?
   <details><summary>Leer comentarios ({total})</summary>{comments.map((text,i)=><blockquote key={i}>{text}</blockquote>)}</details>:
   <>
    {average!=null&&<strong className="sr-score">Promedio {number.format(average)}{scale?' / '+bars.length:''}</strong>}
    {scale?<div className="sr-scale">{bars.map(({label,count})=><div key={label}>
     <strong>{count}</strong><div className="sr-column"><div style={{height:count/total*100+'%'}}/></div>
     <b>{label}</b><span>{pct(count/total)}</span></div>)}</div>:
     <Bars bars={bars} total={total}/>}
    {item.type==='multiple'&&<p>Se podían elegir varias opciones. Los porcentajes pueden sumar más del 100 %.</p>}
   </>}
 </article>;
}

export default function SurveyResults({data,download,busy,renderRow}){
 const [city,chooseCity]=useState(''),[store,pick]=useState(''),[age,band]=useState(''),[list,toggle]=useState(false);
 const locations=data.stores.filter(p=>!city||p.city===city);
 const all=data.results.filter(e=>(!city||e.city===city)&&(!store||e.store===store)&&(!age||String(e.band)===age));
 const rows=all.filter(e=>!e.cancelled);
 const items=data.config.items;
 const comparison=items.find(q=>q.type==='single'&&JSON.stringify(q.options)===JSON.stringify(questions[4][1]));
 const stats=comparison&&questionStats(comparison,rows);
 const counts=stats?.bars.map(b=>b.count);
 const groups=counts&&[counts[0]+counts[1],counts[2],counts[3]+counts[4]];
 return <section className="sr-panel">
  <div className="sr-actions">
   <button aria-pressed={!list} onClick={()=>toggle(false)}><ChartColumn size={17}/> Gráficos</button>
   <button aria-pressed={list} onClick={()=>toggle(true)}><List size={17}/> Respuestas ({all.length})</button>
   {data.canExport&&<button disabled={busy} onClick={download} title="Incluye toda la campaña, también las anuladas"><Download size={17}/> Descargar toda la campaña · CSV</button>}
  </div>
  <div className="sr-filters">
   <label>Ciudad<select value={city} onChange={e=>{chooseCity(e.target.value);pick('')}}><option value="">Todas las ciudades</option>{[...new Set(data.stores.map(p=>p.city))].map(c=><option key={c}>{c}</option>)}</select></label>
   <label>Establecimiento<select value={store} onChange={e=>pick(e.target.value)}><option value="">Todos los PDV</option>{locations.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   {data.config.ages&&<label>Edad<select value={age} onChange={e=>band(e.target.value)}><option value="">Todas las edades</option>{ranges.map((r,i)=><option key={i} value={i}>{r} años</option>)}</select></label>}
   {(city||store||age)&&<button onClick={()=>{chooseCity('');pick('');band('')}}>Limpiar filtros</button>}
  </div>
  <p aria-live="polite"><b>{rows.length} entrevistas válidas</b> · {all.length-rows.length} anuladas · Los gráficos excluyen las anuladas.</p>
  {list?(all.length?all.slice().reverse().map(renderRow):<p>No hay respuestas para esta selección.</p>):!rows.length?<article>Sin entrevistas válidas para graficar con estos filtros.</article>:<>
   {stats?.total>0&&<article className="sr-feature"><small>Preferencia de naranjilla · {stats.total} respuestas</small>
    <h2>¿Qué muestra prefieren?</h2>
    <div className="sr-stack" aria-hidden="true">{groups.map((n,i)=><div key={i} style={{width:n/stats.total*100+'%',background:colors[i]}}/>)}</div>
    <div className="sr-legend">{['Muestra A','Por igual','Muestra B'].map((label,i)=><div key={label}><strong style={{color:colors[i]}}>{pct(groups[i]/stats.total)}</strong><br/>{label} · {groups[i]}</div>)}</div>
   </article>}
   <div className="sr-grid">{items.map((q,i)=><Chart key={q.id} item={q} index={i} rows={rows}/>)}</div>
  </>}
 </section>
}
