import {useEffect,useState} from 'react';
import {Plus,RefreshCw,Search,Trash2} from 'lucide-react';
import {campaignMoney,campaignTotals,discountKinds,offersSaleMode,saleModes} from '../../lib/convenio-costing.mjs';
import {searchable} from '../../lib/convenio-display.mjs';

export function useCampaignProducts(enabled){
 const [result,setResult]=useState({products:null,error:'',revision:-1});
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  const refresh=()=>setRevision(value=>value+1);
  const onStorage=event=>{if(event.key==='brain:catalog-revision')refresh();};
  window.addEventListener('brain:catalog-updated',refresh);
  window.addEventListener('storage',onStorage);
  return ()=>{
   window.removeEventListener('brain:catalog-updated',refresh);
   window.removeEventListener('storage',onStorage);
  };
 },[]);
 const loading=enabled&&result.revision!==revision;
 useEffect(()=>{
  if(!loading)return;
  const controller=new AbortController();
  fetch('/api/recipes/convenios?costing=1',{cache:'no-store',signal:controller.signal}).then(async response=>{
   const payload=await response.json();
   if(!response.ok)throw new Error(payload.error||'No se pudo consultar Producto.');
   if(!controller.signal.aborted)setResult({products:payload.products,error:'',revision});
  }).catch(failure=>{
   if(!controller.signal.aborted)setResult(current=>({...current,error:failure.message,revision}));
  });
  return ()=>controller.abort();
 },[loading,revision]);
 return {products:result.products,error:loading?'':result.error,loading,retry:()=>setRevision(value=>value+1)};
}

export function RefreshCosts({loading,onRefresh}){
 return <button type="button" className="cv-text-button" disabled={loading} onClick={onRefresh}>
  <RefreshCw size={14}/>{loading?'Actualizando costos…':'Actualizar costos'}
 </button>;
}

const money=value=>value==null?'—':campaignMoney.format(value);
const percent=value=>value==null?'—':value.toLocaleString('es-EC',{maximumFractionDigits:1})+' %';

export function CostComparison({result,label='Precio habitual y promocional',basketOnly=false}){
 if(!result)return null;
 const rows=[
  ['Precio al cliente con IVA',result.habitual,result.promo],
  ['Ingreso sin IVA',result.normalNet,result.promoNet],
  ['Costo real',result.cost,result.cost],
  ['Rentabilidad',result.normalProfit,result.promoProfit],
  ['Margen',result.normalMargin,result.promoMargin,percent],
 ];
 return <div className="cv-cost-comparison">
  <table aria-label={label}>
   <thead><tr><th scope="col">{label}</th><th scope="col">{basketOnly?'Compra de ejemplo':'Habitual'}</th>{!basketOnly&&<th scope="col">Con beneficio</th>}</tr></thead>
   <tbody>{(basketOnly?rows.slice(0,3):rows).map(([name,habitual,promo,format=money])=><tr key={name}><th scope="row">{name}</th><td>{format(habitual)}</td>{!basketOnly&&<td>{format(promo)}</td>}</tr>)}</tbody>
  </table>
  {result.rows.some(row=>row.cost==null||row.pvp==null)&&<p className="cv-muted cv-hint">{result.rows.filter(row=>row.cost==null||row.pvp==null)
   .map(row=>row.name+' · '+[row.cost==null&&(row.issue||'Costo pendiente'),row.available!==false&&row.pvp==null&&'PVP pendiente'].filter(Boolean).join(' · ')).join(' / ')}</p>}
 </div>;
}

export default function CampaignCosting({benefit,update,source,exampleOnly=false}){
 const {products,error,loading,retry}=source;
 const [query,setQuery]=useState('');
 const {mode}=benefit;
 const scenario=benefit.scenario??{presentation:'servir',kind:mode==='gift'?'amount':'price',items:[],value:null,reimbursement:null};
 const patch=fields=>update({scenario:{...scenario,...fields}});
 const search=searchable(query);
 const list=products?.filter(product=>offersSaleMode(product,scenario.presentation)&&searchable(product.name).includes(search)&&!scenario.items.some(item=>item.id===product.id)).slice(0,8);
 const result=products&&campaignTotals(scenario,products,mode);
 const checkoutExample=mode==='consumption'||mode==='gift'||benefit.discountTarget==='invoice';
 const amountField=(label,value,change,max)=> <label>{label}<input type="number" min="0" max={max??1000000} step="0.01" value={value??''}
  onChange={event=>change(event.target.value===''?null:Number(event.target.value))}/></label>;
 return <section className="cv-simulator">
  <h4>{checkoutExample?'Simular una compra':'Productos y rentabilidad'}</h4>
  <div className="cv-panel-head">
   <p className="cv-muted cv-hint">Costos y precios de Producto para Ecuador. IVA 15 %.</p>
   {products&&<RefreshCosts loading={loading} onRefresh={retry}/>}
  </div>
  <div className="cv-grid">
   <label>Presentación<select value={scenario.presentation} onChange={event=>patch({presentation:event.target.value})}>{Object.entries(saleModes).map(([key,label])=><option key={key} value={key} disabled={key!==scenario.presentation&&scenario.items.some(item=>products?.find(product=>product.id===item.id)?.modes[key]?.available===false)}>{label}</option>)}</select></label>
   {mode==='discount'&&!exampleOnly&&<label>Mecánica<select value={scenario.kind} onChange={event=>patch({kind:event.target.value,value:null})}>{Object.entries(discountKinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}
   {!exampleOnly&&(mode==='discount'||mode==='pick')&&amountField(mode==='pick'?'Cobro en el canje':scenario.kind==='percent'?'Descuento (%)':scenario.kind==='price'?'Precio promocional total (USD)':'Descuento (USD)',
    scenario.value,value=>patch({value,...(mode==='pick'?{kind:'price'}:{})}),scenario.kind==='percent'?100:undefined)}
   {(mode==='gift'||mode==='pick')&&amountField('Reembolso sin IVA (opcional)',scenario.reimbursement,reimbursement=>patch({reimbursement}))}
  </div>
  {error?<div className="cv-error" role="alert">{error} <button type="button" className="cv-text-button" onClick={retry}>Reintentar</button></div>:!products?<p role="status" className="cv-muted">Consultando Producto…</p>:<>
   <label className="cv-search"><Search size={16}/><input type="search" aria-label={exampleOnly?'Buscar producto para la compra de ejemplo':'Buscar producto para el beneficio'} placeholder="Busca Waffle Bogati, Tosttini…" value={query} onChange={event=>setQuery(event.target.value)}/></label>
   {search&&<div className="cv-simulator-options">{list.length?list.map(product=><button type="button" className="cv-button" key={product.id} onClick={()=>{
    patch({items:[...scenario.items,{id:product.id,quantity:1}]});setQuery('');
   }} disabled={scenario.items.length>=20}><Plus size={14}/>{product.name}</button>):<span className="cv-muted">Sin coincidencias para esta presentación.</span>}</div>}
   {scenario.items.map((item,index)=>{
    const row=result?.rows[index];
    return <div className="cv-simulator-item" key={item.id}>
     <div><strong>{row?.name}</strong><small>PVP {money(row?.pvp)} · Costo {money(row?.cost)} por unidad</small></div>
     <label>Cantidad<input type="number" min="1" max="10000" step="1" value={item.quantity??''} onChange={event=>patch({items:scenario.items.map((entry,i)=>i===index?{...entry,quantity:event.target.valueAsNumber||null}:entry)})}/></label>
     <button type="button" className="cv-icon-button" aria-label={'Quitar '+row?.name} onClick={()=>patch({items:scenario.items.filter((_,i)=>i!==index)})}><Trash2 size={16}/></button>
    </div>;
   })}
   <CostComparison result={result} basketOnly={mode==='consumption'}/>
  </>}
 </section>;
}
