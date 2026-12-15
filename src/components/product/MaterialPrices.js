"use client";
import {contextKey} from '../../lib/material-hub.mjs';
const countries={EC:'Ecuador',US:'EE. UU.',ES:'España'};
const money=(n,c)=>n==null?'—':new Intl.NumberFormat('es-EC',{style:'currency',currency:c,currencyDisplay:'code',maximumFractionDigits:6}).format(n);
export default function MaterialPrices({material,editable,edit,suppliers=[]}){

 const offers=(material.offers||[]);
 const legacy=Object.entries(material.rules||{}).filter(([,r])=>r.mode==='manual');
 return <section className="material-prices"><div className="hub-price-heading"><h3>Precios por ubicación</h3>{editable&&<button className="materials-add" onClick={()=>edit({type:'offer',material,location:{country:'EC',region:'',city:''}})}>+ Agregar ubicación</button>}</div>
 <div className="hub-price-scroll"><table><thead><tr><th>Ubicación</th><th>Presentación</th><th>Precio de compra</th><th>Costo por {material.unit}</th><th/></tr></thead><tbody>
 {offers.map(o=><tr key={o.id}><td><strong>{countries[o.country]}</strong><small>{[o.region,o.city].filter(Boolean).join(' · ')||'Nacional'}</small><small>{material.rules?.[contextKey(o)]?.offerId===o.id?'Usado en costeo':'Referencia'}</small></td><td>{o.purchaseQuantity??o.quantity} {o.purchaseUnit||material.unit}{o.purchaseUnit&&o.purchaseUnit!==material.unit&&<small>≈ {new Intl.NumberFormat('es-EC',{maximumFractionDigits:2}).format(o.quantity)} {material.unit}</small>}</td><td>{money(o.net,o.currency)}{o.supplierId&&<small>{suppliers.find(s=>s.id===o.supplierId)?.name||'Proveedor por confirmar'}</small>}<small>{o.date}</small></td><td><strong>{money(o.net/o.quantity,o.currency)}</strong></td><td>{editable&&<button onClick={()=>edit({type:'offer',material,offer:o})}>Editar</button>}</td></tr>)}
 {legacy.map(([key,r])=>{const [c,region,city]=key.split(':');return <tr key={key}><td><strong>{countries[c]}</strong><small>{[region,city].filter(Boolean).join(' · ')||'Nacional'}</small><small>{r.tub?'Tacho de helado':'Referencia manual'}</small></td><td colSpan={2}>{r.tub?<><strong>{money(r.tub.deliveredCost,r.currency)} · {r.tub.netGrams} g netos</strong><small>Incluye {r.tub.transportPercent} % de transporte</small></>:'Presentación de compra por completar'}</td><td>{money(r.price,r.currency)}</td><td>{editable&&<button onClick={()=>edit({type:r.tub?'tub':'offer',material,location:{country:c,region:region||'',city:city||''}})}>{r.tub?'Editar tacho':'Completar precio'}</button>}</td></tr>;})}
 </tbody></table></div><p className="hub-price-note">Precios sin impuestos · USD: dólares · EUR: euros.</p>{!offers.length&&!legacy.length&&<p>Aún no hay precios registrados. Agrega uno desde esta ficha.</p>}
 <details><summary>Opciones avanzadas de costeo</summary><p>Elegir proveedor, usar el precio de una región o tomar el mayor costo del país.</p>{editable&&<button onClick={()=>edit({type:'rule',material})}>Configurar regla</button>}</details>
 </section>;
}
