import {useRef,useState} from 'react';
import {Plus,Search,Trash2} from 'lucide-react';
import {campaignMoney,offersSaleMode,saleModes,simulationTotals} from '../../lib/convenio-costing.mjs';
import {searchable} from '../../lib/convenio-display.mjs';
import {RefreshCosts,useCampaignProducts} from './CampaignCosting';
import './convenios.css';
import {SalesSettings,useMarket,MarketHeader,MarketTables,Projection} from './Market';

const money=value=>value==null?'—':campaignMoney.format(value);
const percent=value=>value==null?'—':value.toLocaleString('es-EC',{maximumFractionDigits:1})+' %';
const presentations=Object.keys(saleModes);

function Comparison({result,priceEntered,invalidPrice}){
 const savings=result?.habitual==null||result.promo==null?null:result.habitual-result.promo;
 const profit=result?.promoProfit;
 const rows=[
  ['Cliente paga',result?.habitual,result?.promo],
  ['Prepararlo te cuesta',result?.cost,result?.cost],
  ['Te queda por venta',result?.normalProfit,profit],
  ['Margen',result?.normalMargin,result?.promoMargin,percent],
 ];
 return <section className="cv-panel cv-simulation-results" aria-labelledby="simulation-comparison">
  <h2 id="simulation-comparison">¿Cómo queda tu promoción?</h2>
  <p className="cv-muted">Compara lo que ganas por vender los mismos productos al precio habitual y al precio que propongas.</p>
  <div className="cv-cost-comparison">
   <table aria-labelledby="simulation-comparison">
    <thead><tr><th scope="col">Por combo</th><th scope="col">Venta habitual</th><th scope="col">Tu promoción</th></tr></thead>
    <tbody>{rows.map(([label,normal,promo,format=money])=><tr key={label}>
     <th scope="row">{label}</th><td>{format(normal)}</td><td>{format(promo)}</td>
    </tr>)}</tbody>
   </table>
  </div>
  <div className="cv-simulation-feedback" role="status">
   {result?.rows.some(row=>row.available!==false&&row.pvp==null)&&<p>Falta el PVP habitual de algún producto en la presentación elegida. Con el precio del combo puedes calcular la ganancia y el margen de tu promoción.</p>}
   {!result?<p>Agrega un producto para empezar.</p>:!priceEntered?<p>Escribe el precio del combo para ver cuánto te queda.</p>:invalidPrice?<p>Ingresa un precio válido para el combo.</p>:<>
    {savings!=null&&<p>{savings>0.005?<>El cliente ahorra <strong>{money(savings)}</strong>.</>:savings<-0.005?<>El cliente paga <strong>{money(-savings)}</strong> más que por separado.</>:'El cliente paga lo mismo que por separado.'}</p>}
    {profit==null?<p>La ganancia queda pendiente hasta completar el costo y la cantidad de cada producto.</p>:
     <p className={profit<-0.005?'cv-simulation-loss':''}>{profit<-0.005?<>El PDV pierde <strong>{money(-profit)}</strong> por combo.</>:profit>0.005?<>Al PDV le quedan <strong>{money(profit)}</strong> por combo.</>:'El PDV queda en punto de equilibrio.'}</p>}
    {result.promo===0&&<p>El margen se muestra cuando hay un precio de venta mayor a cero.</p>}
   </>}
  </div>
 </section>;
}

export function CommercialSettings(){
 const {products,error}=useCampaignProducts(true);
 return error?<p role="alert">{error}</p>:<SalesSettings products={products}/>;
}

export default function PromotionSimulator(){
 const {products,loading,error,retry}=useCampaignProducts(true);
 const market=useMarket(products);
 const [items,setItems]=useState([]);
 const [query,setQuery]=useState('');
 const [price,setPrice]=useState('');
 const searchInput=useRef(null);
 const nextRow=useRef(0);
 const search=searchable(query);
 const matches=search&&products?products.filter(product=>searchable(product.name).includes(search)).slice(0,8):[];
 const priceEntered=price!=='';
 const value=priceEntered?Number(price.replace(',','.')):null;
 const invalidPrice=priceEntered&&(!/^\d*(?:[.,]\d{1,2})?$/.test(price)||!Number.isFinite(value)||value<0||value>1000000);
 const result=products&&!error?simulationTotals(items,products,invalidPrice?null:value):null;

 function addProduct(product){
  const key=nextRow.current++;
  const presentation=presentations.find(mode=>offersSaleMode(product,mode));
  if(!presentation)return;
  setItems(current=>[...current,{key,id:product.id,quantity:1,presentation}]);
  setQuery('');
  searchInput.current?.focus();
 }

 function updateProduct(key,fields){
  setItems(current=>current.map(item=>item.key===key?{...item,...fields}:item));
 }

 return <section className="cv-workspace" aria-label="Simulador de promociones" tabIndex={0}>
  <header className="cv-header">
   <div>
    <h1>Simulador de promociones</h1>
    <p className="cv-subtitle">Combina productos y prueba cuánto ganaría el PDV con distintos precios.</p>
   </div>
  </header>
  <div className="cv-simulation-layout">
   <section className="cv-panel cv-simulation-inputs" aria-labelledby="simulation-products">
    <div className="cv-panel-head">
     <h2 id="simulation-products">Arma tu combo</h2>
     {products&&!error&&<RefreshCosts loading={loading} onRefresh={retry}/>}
    </div>
    <p className="cv-muted">Agrega los productos y elige cómo se entregará cada uno. Los costos vienen de Producto.</p>
    {error?<div className="cv-error" role="alert">{error} <button type="button" className="cv-text-button" onClick={retry}>Reintentar</button></div>:
     !products?<p className="cv-muted" role="status">Consultando Producto…</p>:<>
      <label className="cv-search"><Search size={16}/><input ref={searchInput} type="search" aria-label="Buscar producto para el combo" placeholder="Busca Copa Mágica, Waffle Bogati…" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      {search&&<div className="cv-simulator-options">{matches.length?matches.map(product=><button type="button" className="cv-button" key={product.id} onClick={()=>addProduct(product)}><Plus size={14}/>{product.name}</button>):<p className="cv-muted">Sin coincidencias.</p>}</div>}
      {items.map((item,index)=>{
       const row=result.rows[index];
       const name=row.name;
       const product=products.find(product=>product.id===item.id);
       return <div className="cv-simulation-item" key={item.key}>
        <div className="cv-simulation-product">
         <strong>{name}</strong>
         {[market.stats,market.other].map((g,i)=>{
          const p=g?.products.get(name);
          return p?<small key={i}>{market.other?(i?'B · ':'A · '):''}#{p.rank} en unidades · {p.units} uds. · {money(p.sales/100/p.units)} en promedio</small>:null;
         })}
         <small>PVP {money(row.pvp)} · Costo {money(row.cost)} por unidad</small>
         {row.cost==null&&<small className="cv-simulation-loss">{saleModes[item.presentation]} · {row.issue||'Costo pendiente en Producto'}</small>}
         {row.available!==false&&row.pvp==null&&<small>{saleModes[item.presentation]} · PVP pendiente en Producto</small>}
        </div>
        <label>Cantidad<input type="number" min="1" max="10000" step="1" aria-label={'Cantidad de '+name} value={item.quantity} onChange={event=>updateProduct(item.key,{quantity:event.target.valueAsNumber>0&&event.target.valueAsNumber<=10000&&Number.isInteger(event.target.valueAsNumber)?event.target.valueAsNumber:''})}/></label>
        <label>Presentación<select aria-label={'Presentación de '+name} value={item.presentation} onChange={event=>updateProduct(item.key,{presentation:event.target.value})}>
         {presentations.filter(mode=>mode===item.presentation||offersSaleMode(product,mode)).map(mode=><option key={mode} value={mode} disabled={!offersSaleMode(product,mode)}>{saleModes[mode]}{!offersSaleMode(product,mode)&&' · No disponible'}</option>)}
        </select></label>
        <button type="button" className="cv-icon-button" aria-label={'Quitar '+name} onClick={()=>setItems(current=>current.filter(entry=>entry.key!==item.key))}><Trash2 size={16}/></button>
       </div>;
      })}
     </>}
    <div className="cv-simulation-price">
     <label>¿Cuánto pagará el cliente por todo el combo?
      <span className="cv-simulation-money"><span aria-hidden="true">$</span><input type="text" inputMode="decimal" placeholder="0,00" value={price} aria-invalid={invalidPrice} onChange={event=>setPrice(event.target.value)}/></span>
     </label>
     {result?.habitual!=null&&<p className="cv-muted">Por separado, el cliente pagaría <strong>{money(result.habitual)}</strong>.</p>}
    </div>
   </section>
   <Comparison result={result} priceEntered={priceEntered} invalidPrice={invalidPrice}/>
  </div>
  <Projection result={result}/>
  <MarketHeader market={market}/>
  <MarketTables market={market} items={items} add={addProduct}/>
 </section>;
}
