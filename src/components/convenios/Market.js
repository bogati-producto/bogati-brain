import {createPortal} from 'react-dom';
import {MapPin,CalendarDays,Columns2,RotateCcw,Info} from 'lucide-react';
import {useId,useState,useMemo,useEffect,useRef,lazy,Suspense} from 'react';
import {aggregate,indexSales,months,norm,requiredCombos} from '../../lib/market.mjs';
import {campaignMoney} from '../../lib/convenio-costing.mjs';
import './market.css';
const Admin=lazy(()=>import('./MarketImport'));
const fmt=n=>n==null?'—':n.toLocaleString('es-EC',{maximumFractionDigits:1});
const money=n=>n==null?'—':campaignMoney.format(n);
const unique=xs=>[...new Set(xs)].filter(Boolean).sort();
const empty={rows:[],strings:[],directory:[],links:{},stores:{}};
async function request(body){
 const res=await fetch('/api/recipes/market',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 const payload=await res.json();
 if(!res.ok)throw Error(payload.error||'No se pudieron cargar las ventas.');
 return payload;
}
export function useMarket(products){
 const [data,set]=useState(empty),[error,warn]=useState('');
 const [a,A]=useState([]),[b,B]=useState(null),[from,start]=useState(1),[to,end]=useState(12),[type,filter]=useState('');
 useEffect(()=>{let alive=true;request().then(d=>{if(alive){set(d);if(d.rows.length)end(d.rows.reduce((max,row)=>Math.max(row[0],max),1))}}).catch(e=>{if(alive)warn(e.message)});return()=>{alive=false}},[]);
 const index=useMemo(()=>indexSales(data,products||[]),[data,products]);
 const stats=useMemo(()=>aggregate(index.rows,a,from,to,type),[index,a,from,to,type]);
 const other=useMemo(()=>b&&aggregate(index.rows,b,from,to,type),[index,b,from,to,type]);
 const types=useMemo(()=>unique(index.rows.map(r=>r.type)),[index]);
 async function update(body){const next=await request({...body,revision:data.revision});set(next);end(next.rows.reduce((max,row)=>Math.max(row[0],max),1));A([]);B(null);filter('')}
 return {data,products,index,error,a,A,b,B,stats,other,from,start,to,end,type,filter,types,update};
}

function Location({places,ids,change,label}){
 const [q,search]=useState(''),[paste,write]=useState(''),[miss,report]=useState('');
 const selected=places.filter(p=>ids.includes(p.key));
 const title=!ids.length?'Todos los PDV':selected.length===1?selected[0].name+(selected[0].mobile?' · '+selected[0].city:''):selected.length+' PDV · '+unique(selected.map(p=>p.city)).slice(0,2).join(', ');
 const add=rows=>change([...new Set([...ids,...rows.map(p=>p.key)])]);
 function read(){
  const lines=paste.split(/[\n\t]+/).map(x=>x.trim()).filter(Boolean);
  const rows=[],errors=[];
  for(const line of lines){
   const matches=places.filter(p=>[p.name,p.source].some(x=>norm(x)===norm(line)));
   if(matches.length&&new Set(matches.map(p=>p.id)).size===1)rows.push(...matches);else errors.push(line);
  }
  if(rows.length)add(rows);
  report(errors.length?'Revisa estos nombres antes de continuar · '+errors.join(', '):'Lista aplicada');
 }
 return <details className="mk-pick"><summary><MapPin size={15}/>{label} · {title}</summary>
 <div><button className="cv-button" onClick={()=>change([])}>Todos los PDV</button>
 {['province','city'].map(key=><select key={key} value="" aria-label={label+' '+key} onChange={e=>add(places.filter(p=>p[key]===e.target.value))}><option value="">{key==='province'?'＋ Provincia':'＋ Ciudad'}</option>{unique(places.map(p=>p[key])).map(x=><option key={x}>{x}</option>)}</select>)}
 <input type="search" placeholder="Buscar establecimiento…" value={q} onChange={e=>search(e.target.value)}/>
 <section>{places.filter(p=>norm(p.name+' '+p.city).includes(norm(q))).map(p=><label key={p.key}><input type="checkbox" checked={ids.includes(p.key)} onChange={e=>e.target.checked?add([p]):change(ids.filter(id=>id!==p.key))}/> {p.name} · {p.city}{p.inactive&&<small> · Cerrado</small>}</label>)}</section>
 <textarea placeholder="Pega los nombres de Excel" value={paste} onChange={e=>write(e.target.value)}/><button className="cv-button" onClick={read}>Aplicar lista</button><small>{miss}</small>
 <button className="cv-button cv-primary" onClick={e=>e.target.closest('details').open=false}>Listo · {ids.length||places.length} PDV</button></div></details>
}
export function SalesSettings({products}){
 const m=useMarket(products);
 const dialog=useRef(null);
 const [notice,notify]=useState('');
 return <section className="cv-workspace">
 <header className="cv-header"><h1>Reportería</h1><button className="cv-button cv-primary" disabled={!m.data.admin||!products} onClick={()=>dialog.current.showModal()}>＋ Añadir archivos</button></header>
 {m.error&&<p role="alert">{m.error}</p>}{notice&&<p role="status">{notice}</p>}
 <dialog className="mk-dialog" ref={dialog}><header><h2>Ventas de 2026</h2><button aria-label="Cerrar" onClick={()=>dialog.current.close()}>×</button></header>
 <div className="mk"><small>{fmt(m.index.rows.length)} registros · {[...m.stats.months].sort((a,b)=>a-b).map(i=>months[i-1]).join(' · ')||'Sin meses cargados'}</small>
 {m.data.admin&&<Suspense fallback="Cargando…"><Admin key={m.data.revision} {...m} products={products||[]} update={async body=>{await m.update(body);notify(body.rows?'Ventas actualizadas':'Equivalencias guardadas');dialog.current.close()}}/></Suspense>}
 </div></dialog></section>;
}

export function MarketHeader({market:m}){
 const {a,A,b,B,stats,other,from,start,to,end,type,filter,types,index}=m;
 return <div className="mk mk-market">
 {m.error&&<p role="alert">{m.error}</p>}
 {!index.rows.length?null:<>
 <div className="mk-bar"><Location label={b?'A':'Ubicación'} ids={a} change={A} places={index.places}/>
 {b&&<Location label="B" ids={b} change={B} places={index.places}/>}
 <button className="cv-button" onClick={()=>B(b?null:[])}><Columns2 size={15}/>{b?'Quitar comparación':'Comparar'}</button>
 <span className="mk-year"><CalendarDays size={15}/>2026</span><div className="mk-months">{[from,to].map((v,i)=><select key={i} aria-label={i?'Hasta':'Desde'} value={v} onChange={e=>(i?end:start)(+e.target.value)}>{months.map((x,j)=><option key={x} disabled={i?j+1<from:j+1>to} value={j+1}>{x}</option>)}</select>)}</div>
 {!!types.length&&<select value={type} onChange={e=>filter(e.target.value)}><option value="">Todos los tipos</option>{types.map(t=><option key={t}>{t}</option>)}</select>}
 <button className="cv-button" onClick={()=>{A([]);B(null);start(1);end(Math.max(...Array.from(new Set(index.rows.map(r=>r.m)))));filter('')}}><RotateCcw size={14}/>Limpiar filtros</button></div>
 {[stats,other].filter(Boolean).map((r,i)=><div key={i} className={'mk-kpis '+(i?'blue':'')}>
 {other&&<strong>{i?'B':'A'}</strong>}
 {Object.entries({'Ventas':money(r.sales/100),'Unidades':fmt(r.units),'PDV con ventas':r.stores,'Unidades / PDV':fmt(r.stores?r.units/r.stores:null),'Unidades / PDV y mes':fmt(r.exposure?r.units/r.exposure:null),'Líder':r.list[0]?.name||'—'}).map(([k,v])=><div key={k}>{k}<strong>{v}</strong></div>)}</div>)}
 <small>Meses con registros · {[stats,other].filter(Boolean).map(r=>[...r.months].sort((a,b)=>a-b).map(n=>months[n-1]).join(', ')||'Ninguno').join(' / ')}. Incluye históricos de locales cerrados.</small>
 </>}
 </div>
}

export function Projection({result}){
 const [base,set]=useState(100),[target,change]=useState(100);
 if(result?.promoProfit==null||result.normalProfit==null)return null;
 const {normalProfit:x,promoProfit:y,rows}=result;
 const n=requiredCombos(x,y,+base),units=rows.reduce((s,r)=>s+r.quantity,0);
 const diff=y*target-x*base;
 return <div className="mk mk-projection"><h3>¿Cuánto necesitas vender?</h3>
 <label>Combos habituales <input type="number" min="1" step="1" value={base} onChange={e=>set(e.target.value)}/></label>
 {Number.isSafeInteger(+base)&&+base>0?<><p>Hoy, por {fmt(base*units)} unidades vendidas por separado, te quedan <b>{money(x*base)}</b>.</p>
 {n?<p>Para igualar ese monto vende <b>{fmt(n)} combos</b> ({fmt(n*units)} unidades). {n>base?'Necesitas '+fmt((n-base)*units)+' unidades adicionales.':'No necesitas vender más unidades.'}</p>:<p>{y<=0?'La promoción no deja ganancia por combo. Revisa el precio.':'La venta habitual no tiene ganancia positiva para comparar.'}</p>}
 <label>¿Cuántos combos esperas vender? <input type="number" min="0" value={target} onChange={e=>change(e.target.value)}/></label>
 <input type="range" aria-label="Combos proyectados" min="0" max={Math.max(300,Math.ceil(n*1.4),+base*2)} value={target} onChange={e=>change(e.target.value)}/>
 {target!==''&&Number.isSafeInteger(+target)&&+target>=0&&<p>Te quedarían <b>{money(y*target)}</b> · {money(Math.abs(diff))} {diff>=0?'más':'menos'} que hoy.</p>}
 <small>Ejemplo editable para el mismo período. Cada combo habitual reúne las mismas cantidades a precio regular. Antes de gastos operativos y comisiones.</small></>:<p>Indica una cantidad entera mayor que cero.</p>}</div>
}

function Insight({note}){
 const id=useId();
 const [position,show]=useState(null);
 const close=()=>show(null);
 function reveal(e){
  const box=e.currentTarget.getBoundingClientRect();
  const width=Math.min(330,window.innerWidth-24);
  const top=box.top>210;
  show({width,left:Math.max(12,Math.min(window.innerWidth-width-12,box.left+box.width/2-width/2)),...(top?{bottom:window.innerHeight-box.top+8}:{top:box.bottom+8})});
 }
 useEffect(()=>{
  if(!position)return;
  const escape=e=>{if(e.key==='Escape')close()};
  window.addEventListener('scroll',close,true);window.addEventListener('resize',close);window.addEventListener('keydown',escape);
  return ()=>{window.removeEventListener('scroll',close,true);window.removeEventListener('resize',close);window.removeEventListener('keydown',escape)};
 },[position]);
 return <button className={'mk-note-chip '+note.kind} type="button" aria-describedby={position?id:undefined}
  onMouseEnter={reveal} onMouseLeave={close} onFocus={reveal} onBlur={close} onClick={reveal}>
  {note.label}<Info size={13} aria-hidden="true"/>
  {position&&createPortal(<div className="mk-explain" style={position} role="tooltip" id={id}>
   <strong>{note.title}</strong>{note.lines.map(line=><div key={line}>{line}</div>)}
  </div>,document.body)}
 </button>
}

export function MarketTables({market:m,items,add}){
 const [metric,choose]=useState('units'),[limit,size]=useState(10),[avg,average]=useState(false);
 const {stats:a,other:b}=m;
 if(!m.index.rows.length)return null;
 const selected=new Set(items.map(i=>i.id));
 const score=(p,r)=>p?.[metric]==null?null:p[metric]/(avg?r.stores:1);
 const format=x=>x==null?'—':metric==='sales'?money(x/100):metric==='margin'?fmt(x)+'%':metric==='profit'?money(x):fmt(x);
 const sorted=a.list.filter(p=>p[metric]!=null).sort((x,y)=>y[metric]-x[metric]);
 const names=x=><td><button disabled={!x.product} title={x.product?'Añadir al combo':'Falta vincular la receta'} onClick={()=>add(x.product)}>{x.product&&<span className="mk-plus">＋</span>}{x.name}</button></td>;
 const marked=x=>selected.has(x.product?.id)?'chosen':'';
 const line=x=>{
  const v=score(x,a),w=score(b?.products.get(x.name),b);
  return <tr key={x.name} className={marked(x)}>{names(x)}<td className="mk-amount" style={{'--width':(v>0?Math.min(100,100*v/(score(sorted[0],a)||1)):0)+'%'}}>{format(v)}</td>{b&&<><td>{format(w)}</td><td>{w&&metric!=='margin'?fmt((v/w-1)*100)+'%':'—'}</td></>}<td>{x.margin==null?'—':fmt(x.margin)+'%'}</td></tr>
 };
 const numeric=metric==='units'||metric==='sales';
 const rank=(title,rows)=><section className="cv-panel mk-ranking"><h2>{title}</h2><div className="mk-scroll"><table><thead><tr><th>Producto</th><th>{b?'A':'Valor'}</th>{b&&<><th>B</th><th>A vs. B</th></>}<th>Margen</th></tr></thead><tbody>{rows.map(line)}</tbody></table></div></section>;
 const max=Math.max(1,...sorted.flatMap(p=>Object.values(p.monthly).map(o=>o[metric]||0)));
 const cats=a.categories.slice().sort((x,y)=>y[metric]-x[metric]);
 const recommendations=[];
 for(const x of a.list){
  const notes=[];
  const group=a.list.filter(p=>p.category===x.category&&p.profit!=null);
  if(group.length>=3&&x.profit!=null){
   const meanProfit=group.reduce((s,p)=>s+p.profit,0)/group.length;
   const meanUnits=group.reduce((s,p)=>s+p.units,0)/group.length;
   const high=x.profit>meanProfit,popular=x.units>=meanUnits;
   const label=popular?(high?'Estrella':'Alto volumen'):(high?'Oportunidad':'Por revisar');
   notes.push({label,kind:high?'good':'neutral',title:x.name+' · '+x.category,lines:[
    popular?(high?'Vende al menos el promedio y deja más por unidad.':'Vende al menos el promedio, pero su ganancia por unidad no lo supera.'):(high?'Vende menos que el promedio, pero deja más por unidad. Puede convenir impulsarlo.':'Vende menos que el promedio y su ganancia por unidad no lo supera.'),
    'Unidades · '+fmt(x.units)+' frente a '+fmt(meanUnits),
    'Ganancia por unidad · '+money(x.profit)+' frente a '+money(meanProfit),
    'Promedios de '+group.length+' productos de la categoría.' ]});
  }
  const last=x.monthly[m.to]?.units,prior=x.monthly[m.to-1]?.units;
  if(prior&&last&&last<prior){
   const drop=fmt((prior-last)*100/prior)+'%';
   notes.push({kind:'decline',label:'↓ '+drop+' en '+months[m.to-1],title:'Caída de '+drop+' en unidades',lines:[
    months[m.to-2]+' · '+fmt(prior)+' uds. → '+months[m.to-1]+' · '+fmt(last)+' uds.',
    fmt(prior-last)+' unidades menos que en '+months[m.to-2]+'.',
    'La caída se calcula sobre las '+fmt(prior)+' unidades del mes anterior.']});
  }
  const y=b?.products.get(x.name);
  if(y&&x.units/a.exposure<y.units/b.exposure)notes.push({kind:'compare',label:'Mayor venta en B',title:'Unidades por PDV y mes',lines:['A · '+fmt(x.units/a.exposure)+' uds. frente a B · '+fmt(y.units/b.exposure)+' uds.','Dividimos las unidades entre los meses con ventas de cada local, sumados por grupo.']});
  if(notes.length)recommendations.push([x,notes]);
 }
 const matrix=limit?sorted.slice(0,limit):sorted;
 return <div className="mk mk-tables">
 <div className="mk-bar"><h2>Ventas del mercado</h2><select aria-label="Ordenar por" value={metric} onChange={e=>{choose(e.target.value);average(false)}}><option value="units">Unidades</option><option value="sales">Ventas en dólares</option><option value="margin">Margen actual</option><option value="profit">Rentabilidad por unidad</option></select>
 {numeric&&<label><input type="checkbox" checked={avg} onChange={e=>average(e.target.checked)}/> Promedio por PDV</label>}</div>
 <small>El naranja identifica tu combo. {b?'Los rankings siguen el grupo A.':''} El margen y la rentabilidad usan la receta actual para servir. «—» indica que falta información.</small>
 <div className="mk-pair">{rank(numeric?'Más vendidos':'10 valores más altos',sorted.slice(0,10))}{rank(numeric?'Menos vendidos':'10 valores más bajos',sorted.slice(-10).reverse())}</div>
 {b&&rank('Todos los productos · A vs. B',[...sorted,...b.list.filter(x=>!a.products.has(x.name)&&x[metric]!=null).map(x=>({...x,[metric]:null}))])}
 <section className="cv-panel"><h2>Oportunidades comerciales</h2>
 <p>Pasa el cursor o toca una observación para ver las cifras. La clasificación compara al menos tres productos con costo por categoría{b?' del grupo A':''}.</p>
 <div className="mk-scroll"><table className="mk-insights"><thead><tr><th>Producto</th><th>Observaciones</th><th>Unidades</th><th>Ganancia por unidad</th></tr></thead><tbody>{recommendations.sort((x,y)=>Number(y[1].some(n=>n.label==='Oportunidad'))-Number(x[1].some(n=>n.label==='Oportunidad'))).map(([p,notes])=><tr key={p.name} className={marked(p)}>{names(p)}<td><div>{notes.map(note=><Insight key={note.label} note={note}/>)}</div></td><td>{fmt(p.units)}</td><td>{money(p.profit)}</td></tr>)}</tbody></table>{!recommendations.length&&'Faltan ventas comparables o recetas vinculadas.'}</div></section>
 {numeric&&<><section className="cv-panel"><h2>Categorías · {metric==='units'?'Unidades':'Ventas'}</h2>{cats.map(c=><div key={c.name} className={'mk-cat '+(a.list.some(x=>x.category===c.name&&marked(x))?'chosen':'')}><span>{c.name}</span><div className="mk-track"><div style={{width:(100*c[metric]/(cats[0][metric]||1))+'%'}}/></div><b>{format(score(c,a))}</b><small>{fmt(100*c[metric]/(a[metric]||1))}%</small>{b&&<span>B · {format(score(b.categories.find(y=>y.name===c.name),b))}</span>}</div>)}</section>
 <section className="cv-panel"><div className="mk-bar"><h2>Evolución mensual · 2026</h2><select aria-label="Productos en la matriz" value={limit} onChange={e=>size(+e.target.value)}><option value="10">Top 10</option><option value="20">Top 20</option><option value="0">Todos</option></select></div>
 <small>Totales mensuales. Un tono más intenso indica más ventas. Los seleccionados fuera del ranking aparecen al final.</small>
 <div className="mk-scroll"><table><thead><tr><th>Producto</th>{months.map(x=><th key={x}>{x}</th>)}<th>Total</th></tr></thead><tbody>
 {[...matrix,...sorted.filter(x=>marked(x)&&!matrix.includes(x))].map(p=><tr className={marked(p)} key={p.name}>{names(p)}{months.map((x,i)=>{
 const value=p.monthly[i+1]?.[metric];
 return <td key={x} style={{background:value?'rgb(245 135 49 / '+(.06+.46*value/max)+')':undefined}}>{format(value)}</td>
 })}<td>{format(p[metric])}</td></tr>)}</tbody></table></div></section></>}
 </div>
}
