import {useState} from 'react';
import {csvParseRows} from 'd3';
import {parseRows,pack,months,norm} from '../../lib/market.mjs';

async function readFile(file){
 if(file.size>30000000)throw Error('El archivo supera los 30 MB.');
 if(/\.csv$/i.test(file.name))return parseRows(csvParseRows(await file.text()));
 const {default:Excel}=await import('exceljs');
 const book=new Excel.Workbook();
 await book.xlsx.load(await file.arrayBuffer());
 const rows=[];
 book.worksheets[0].eachRow(row=>rows.push(row.values.slice(1).map(v=>v?.result??v)));
 return parseRows(rows);
}
export default function MarketImport({data,products,index,update}){
 const [pending,preview]=useState({}),[error,warn]=useState(''),[busy,wait]=useState(false);
 const [links,link]=useState(data.links),[stores,match]=useState(data.stores);
 async function run(fn){
  wait(true);warn('');
  try{await fn()}catch(e){warn(e.message)}finally{wait(false)}
 }
 async function load(files){
  preview({});
  const out={};
  for(const f of files){
   const data=await readFile(f);
   for(const [m,rows] of Object.entries(data))(out[m]??=[]).push({file:f.name,rows});
  }
  preview(out);
 }
 const options=Object.entries(pending);
 const unknown=[...index.names.keys()].filter(name=>!data.labels?.[name]&&!products.some(p=>norm(p.name)===norm(name)));
 const raw=[...new Set(data.rows.map(r=>data.strings[r[1]]))].filter(name=>!data.directory.some(p=>norm(name)===norm(p.name)));
 const proposals={banana:'banana bogati',bananajr:'banana bogati jr',chococake:'copa chococake jr',superchococake:'copa chococake',conobogatinormal:'cono bogati',cakedechocolate:'torta de chocolate',tostini:'tosttini',lasana:'copa lasaña',lasanajr:'copa lasaña jr',copafresas:'copa fresas bogati',copafresasjr:'fresas bogati jr',copadurazno:'duraznos bogati',copaduraznojr:'duraznos bogati jr',ensaladadefrutashelado:'ensalada de frutas con helado'};
 return <div className="mk-admin">
 <p>Archivos mensuales de 2026 · CSV o primera hoja de Excel (.xlsx). Cada mes seleccionado reemplaza el mes completo.</p>
 <label className="mk-upload">Seleccionar archivos CSV o Excel<input hidden type="file" accept=".csv,.xlsx" multiple disabled={busy} onChange={e=>{const files=[...e.target.files];e.target.value='';run(()=>load(files))}}/></label>
 {options.map(([m,list])=><label key={m}>{months[m-1]} {data.rows.some(r=>r[0]===+m)?'· Reemplazar':'· Nuevo'}
 <select value={list.choice??(list.length===1?'0':'')} onChange={e=>preview({...pending,[m]:Object.assign([...list],{choice:e.target.value})})}>
 <option value="">Elige una fuente</option>{list.map(({file,rows},i)=><option key={i} value={i}>{file} · {rows.length} filas</option>)}</select></label>)}
 {!!options.length&&<button className="cv-button" disabled={busy} onClick={()=>run(async()=>{
 const result={};
 for(const [m,list] of options){const pick=list[list.choice??(list.length===1?0:-1)];if(!pick)throw Error('Selecciona un archivo por mes.');result[m]=pick.rows}
 if(confirm('¿Confirmas la carga de '+options.length+' meses y el reemplazo de los períodos coincidentes?'))await update(pack(result));
 })}>Confirmar carga</button>}
 {!!data.rows.length&&[['Productos',unknown,products,links,link],['Puntos de venta',raw,data.directory,stores,match]].map(([label,keys,choices,current,set])=><details key={label}><summary>{label} · {keys.filter(k=>!current[k]).length} por vincular</summary>
 {keys.map(k=>{
 const suggested=choices.find(p=>norm(p.name)===norm(proposals[norm(k)]));
 return <label key={k}>{k}<select value={current[k]||''} onChange={e=>set({...current,[k]:e.target.value})}><option value="">Sin vincular</option>{choices.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
 {current[k]?'✓ Elegido':suggested?<button className="cv-button" onClick={()=>set({...current,[k]:suggested.id})}>Confirmar {suggested.name}</button>:null}</label>
 })}</details>)}
 {(links!==data.links||stores!==data.stores)&&<button disabled={busy} className="cv-button" onClick={()=>run(()=>update({links,stores}))}>Guardar equivalencias</button>}
 {busy&&<p>Procesando…</p>}{error&&<p role="alert">{error}</p>}
 </div>
}
