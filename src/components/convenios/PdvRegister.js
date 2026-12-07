import {useState} from 'react';
import {formatOfferDate,formatOfferMonth,offerClock} from '../../lib/convenio-display.mjs';
import {confirmationMonth,registerEntries} from '../../lib/convenio-register.mjs';

export default function PdvRegister({records,directory,actor,date,openable,onOpen,filters,setFilters}){
 const {month=date.slice(0,7),pdv='',city='',requester=''}=filters;
 const [expanded,setExpanded]=useState(false);
 const set=(key,value)=>{setExpanded(false);setFilters(current=>({...current,[key]:value}));};
 const cities=[...new Set(directory.map(place=>place.city))].sort((a,b)=>a.localeCompare(b,'es'));
 const locations=directory.filter(place=>!city||place.city===city);
 const selectedPdvs=locations.filter(place=>!pdv||place.id===pdv);
 const names=new Map(directory.map(place=>[place.id,place.name]));
 const requesters=[...new Set(records.map(item=>item.requester))].sort();
 const months=[...new Set([date.slice(0,7),...records.flatMap(item=>[...item.submissions,...item.confirmations].map(event=>confirmationMonth(event.at)))])].sort().reverse();
 const entries=registerEntries(records,{month,pdvIds:selectedPdvs.map(place=>place.id),requester})
  .sort((a,b)=>a.title.localeCompare(b.title,'es'));
 const activated=entries.filter(entry=>entry.confirmed.size);
 const directed=activated.filter(entry=>[...entry.confirmed.values()].some(event=>!event.national)).length;
 const covered=new Set(activated.flatMap(entry=>[...entry.confirmed.keys()])).size;
 return <section aria-label="Registro por PDV" className="cv-register">
  <div className="cv-register-filters">
   <label>Ciudad<select value={city} onChange={event=>{setExpanded(false);setFilters(current=>({...current,city:event.target.value,pdv:''}));}}>
    <option value="">Todas las ciudades</option>{cities.map(value=><option key={value}>{value}</option>)}
   </select></label>
   <label>PDV<select value={pdv} onChange={event=>set('pdv',event.target.value)}>
    <option value="">Todos los locales</option>{locations.map(place=><option value={place.id} key={place.id}>{place.name}</option>)}
   </select></label>
   <label>Mes<select value={month} onChange={event=>set('month',event.target.value)}>
    {months.map(value=><option key={value} value={value}>{formatOfferMonth(value)}</option>)}
   </select></label>
   <label>Solicitante<select value={requester} onChange={event=>set('requester',event.target.value)}>
    <option value="">Todo el equipo</option><option value={actor}>Mi cuenta</option>
    {requesters.filter(value=>value!==actor).map(value=><option key={value}>{value}</option>)}
   </select></label>
  </div>
  <dl className="cv-register-totals">
   <div><dt>Solicitadas</dt><dd>{entries.filter(entry=>entry.requested).length}</dd></div>
   <div><dt>Activadas por TI</dt><dd>{activated.length}</dd></div>
   <div><dt>Con PDV pendientes</dt><dd>{entries.filter(entry=>entry.pending.size).length}</dd></div>
   <div><dt>PDV cubiertos</dt><dd>{covered}</dd></div>
  </dl>
  <p className="cv-view-help">Cada ficha cuenta una vez por indicador. Activaciones según la fecha de confirmación de TI{activated.length?' · '+directed+' dirigidas a locales · '+(activated.length-directed)+' solo nacionales':''}.</p>
  {entries.length?<div className="cv-register-table"><table>
   <thead><tr><th>Ficha</th><th>Solicitante</th><th>Cobertura en el mes</th></tr></thead>
   <tbody>{entries.slice(0,expanded?entries.length:30).map(entry=><tr key={entry.id}>
    <td>{openable.has(entry.id)?<button type="button" className="cv-text-button" onClick={()=>onOpen(entry.id)}>{entry.title}</button>:<strong>{entry.title}</strong>}<small>{entry.type}</small></td>
    <td>{entry.requester}</td>
    <td>{entry.confirmed.size>0&&<details className="cv-disclosure"><summary>{entry.confirmed.size} PDV confirmados</summary><ul>
     {[...entry.confirmed.values()].map(event=><li key={event.pdvId}>{names.get(event.pdvId)} · {formatOfferDate(offerClock(new Date(event.at)).date)}{event.national?' · Nacional':''}</li>)}
    </ul></details>}
    {entry.pending.size>0&&<details className="cv-disclosure"><summary>{entry.pending.size} PDV pendientes</summary><ul>
     {[...entry.pending].map(id=><li key={id}>{names.get(id)}</li>)}
    </ul></details>}
    {!entry.confirmed.size&&!entry.pending.size&&<span className="cv-muted">Solicitud registrada</span>}</td>
   </tr>)}</tbody>
  </table>{entries.length>30&&!expanded&&<button type="button" className="cv-button" onClick={()=>setExpanded(true)}>Mostrar las {entries.length} fichas</button>}</div>
  :<p className="cv-empty">No hay solicitudes ni activaciones con estos filtros.</p>}
 </section>;
}
