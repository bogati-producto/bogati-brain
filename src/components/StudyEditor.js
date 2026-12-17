import {useState} from 'react';
import {issues,pathFor,answered} from '@/lib/study-config.mjs';
import {ranges} from '@/lib/survey.mjs';

export function Preview({items}){
 const [a,set]=useState({}),[index,go]=useState(0);
 const steps=pathFor(items,a),q=steps[index];
 if(!q)return <article>Fin de la vista previa.<button onClick={()=>{set({});go(0)}}>Volver a probar</button></article>;
 const v=a[q.id];
 function choose(j){
  const next={...a};
  if(q.type==='multiple')next[q.id]=v?.includes(j)?v.filter(x=>x!==j):[...v||[],j];
  else next[q.id]=j;
  for(const k of steps.slice(index+1))delete next[k.id];
  set(next);
 }
 return <article><small>Vista previa · Sin registrar respuestas</small><p>{q.note}</p><h2>{q.text}</h2>
 {['single','multiple'].includes(q.type)?q.options.map((o,i)=><button key={i} aria-pressed={Array.isArray(v)?v.includes(i):v===i} onClick={()=>choose(i)}>{o}</button>):<input type={q.type} value={v||''} onChange={e=>choose(e.target.value)}/>}
 <nav><button disabled={!index} onClick={()=>go(index-1)}>Anterior</button><button className="go" disabled={!answered(q,v)} onClick={()=>go(index+1)}>Siguiente</button></nav></article>
}
export default function StudyEditor({initial,directory,save,cancel,busy}){
 const [c,set]=useState(initial),[step,go]=useState(0),[filter,search]=useState('');
 const patch=x=>set({...c,...x});
 const field=(label,key,type='text')=><label>{label}<input type={type} value={c[key]??''} onChange={e=>patch({[key]:type==='number'?Number(e.target.value):e.target.value})}/></label>;
 const total=c.stores.reduce((n,p)=>n+p.goal,0);
 const steps=['General','Cuestionario','Distribución','Cuotas','Equipo','Publicación'];
 const errors=issues(c);
 return <><h1>{c.title||'Nueva campaña'}</h1><nav>{steps.map((t,i)=><button key={i} aria-pressed={step===i} onClick={()=>go(i)}>{i+1} · {t}</button>)}</nav>
 {step===0&&<article><h2>¿Qué quieres investigar?</h2>{field('Nombre de campaña','title')}{field('Descripción','description')}
 <div className="areas">{field('Objetivo de entrevistas','goal','number')}{field('Reserva en minutos','minutes','number')}{field('Inicio opcional','start','date')}{field('Fin opcional','end','date')}{field('Incentivo','reward')}{field('Código','coupon')}</div></article>}
 {step===1&&<>
 {c.items.map((q,i)=>{
 const update=x=>patch({items:c.items.map(k=>k===q?{...q,...x}:k)});
 const jump=(v,change)=><select aria-label="Ir a" value={v||''} onChange={e=>change(e.target.value)}><option value="">Continuar</option>{c.items.slice(i+1).map((k,j)=><option key={k.id} value={k.id}>Ir a {i+j+2} · {k.text.slice(0,23)}</option>)}<option value="end">Finalizar</option></select>;
 return <article key={q.id}><small>Pregunta {i+1}</small>
 <input placeholder="Escribe la pregunta" value={q.text} onChange={e=>update({text:e.target.value})}/>
 <input placeholder="Instrucción para el encuestador (opcional)" value={q.note||''} onChange={e=>update({note:e.target.value})}/>
 <select value={q.type} onChange={e=>update({type:e.target.value,jumps:[],options:['','']})}><option value="single">Una respuesta</option><option value="multiple">Varias respuestas</option><option value="text">Texto</option><option value="number">Número</option></select>
 {q.type==='multiple'&&<label>Máximo de opciones<input type="number" value={q.limit} onChange={e=>update({limit:+e.target.value})}/></label>}
 {['single','multiple'].includes(q.type)&&<>{q.options.map((o,j)=><div className="band" key={j}><input placeholder={'Opción '+(j+1)} value={o} onChange={e=>update({options:q.options.with(j,e.target.value)})}/>
 {q.type==='single'&&jump(q.jumps[j],v=>{const jumps=[...q.jumps];jumps[j]=v;update({jumps})})}
 <button aria-label="Quitar opción" onClick={()=>update({options:q.options.filter((_,k)=>k!==j),jumps:q.jumps.filter((_,k)=>k!==j)})}>×</button></div>)}
 <button onClick={()=>update({options:[...q.options,'']})}>+ Opción</button></>}
 <nav><label><input type="checkbox" checked={q.required} onChange={()=>update({required:!q.required})}/> Obligatoria</label>Después {jump(q.next,next=>update({next}))}
 <button onClick={()=>patch({items:c.items.filter(k=>k!==q).map(k=>({...k,next:k.next===q.id?'':k.next,jumps:k.jumps.map(t=>t===q.id?'':t)}))})}>Eliminar pregunta</button></nav></article>})}
 <button onClick={()=>patch({items:[...c.items,{id:crypto.randomUUID(),text:'',type:'single',required:true,options:['',''],limit:2,jumps:[]}]})}>+ Añadir pregunta</button></>}
 {step===2&&<article><h2>{total} de {c.goal} entrevistas asignadas</h2>
 <p>Busca por ciudad o local. Los horarios son informativos.</p><input placeholder="Buscar PDV" value={filter} onChange={e=>search(e.target.value)}/>
 {directory.filter(p=>!c.stores.some(x=>x.id===p.id)&&p.name.toLowerCase().includes(filter.toLowerCase())).slice(0,6).map(p=><button key={p.id} onClick={()=>patch({stores:[...c.stores,{...p,goal:1,time:''}]})}>+ {p.name}</button>)}
 {c.stores.map(p=>{const update=x=>patch({stores:c.stores.map(k=>k===p?{...p,...x}:k)});return <div key={p.id} className="band"><strong>{directory.find(k=>k.id===p.id)?.name}</strong><label>Meta<input type="number" value={p.goal} onChange={e=>update({goal:+e.target.value})}/></label><label>Horario<input value={p.time} onChange={e=>update({time:e.target.value})}/></label><button onClick={()=>patch({stores:c.stores.filter(k=>k!==p)})}>Quitar</button></div>})}</article>}
 {step===3&&<article><label><input type="checkbox" checked={c.ages} onChange={()=>patch({ages:!c.ages})}/> Controlar edades de 25 a 49 años por ciudad</label>
 {c.ages&&[...new Set(c.stores.map(p=>p.city))].map(city=>{
 const row=c.quotas[city]||[0,0,0,0,0];
 return <div key={city}><h2>{city} · {row.reduce((a,b)=>a+b,0)} de {c.stores.filter(p=>p.city===city).reduce((a,b)=>a+b.goal,0)}</h2><nav>{ranges.map((r,i)=><label key={r}>{r}<input type="number" value={row[i]} onChange={e=>patch({quotas:{...c.quotas,[city]:row.with(i,+e.target.value)}})}/></label>)}</nav></div>})}</article>}
 {step===4&&<article><h2>Asignaciones por establecimiento</h2><p>Guarda la configuración para asignar encuestadores y supervisores desde la ficha de esta campaña.</p><button disabled={busy||!c.title.trim()} onClick={()=>save(c,'Encuestadores')}>Guardar y asignar equipo</button></article>}
 {step===5&&<article><h2>{c.items.length} preguntas · {c.stores.length} PDV · {total} entrevistas</h2>{errors.length?errors.map((x,i)=><p key={i}>{x}</p>):<p>Configuración lista. Guarda y revisa el equipo antes de activar desde la ficha.</p>}</article>}
 <nav>{step>0&&<button onClick={()=>go(step-1)}>← Anterior</button>}<button onClick={cancel}>Cancelar</button><button disabled={busy||!c.title.trim()} onClick={()=>save(c,'Avance')}>Guardar configuración</button>{step<5&&<button className="go" onClick={()=>go(step+1)}>Siguiente →</button>}</nav></>
}
