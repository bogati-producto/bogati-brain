import {useEffect,useRef,useState} from 'react';
import {X} from 'lucide-react';
import {crmDate,crmMoney,crmRequest} from './crm-client';

export default function CrmQuotePreview({number,quoteId,dealId,onClose}) {
  const [saving,setSaving]=useState(false);
  async function download(){
    setSaving(true);setError('');
    try{
      const [{downloadPdf},lib]=await Promise.all([import('../../../apps/cotizador-horeca/public/pdf.mjs'),import('pdf-lib')]);
      await downloadPdf({quote:{...quote,number}},lib,'/api/recipes/horeca/');
    }catch{setError('No se pudo descargar el PDF. Vuelve a intentarlo.')}
    finally{setSaving(false)}
  }
  const dialog=useRef(null);
  const [quote,setQuote]=useState(null);
  const [error,setError]=useState('');

  useEffect(()=>{
    const node=dialog.current;
    node.showModal();
    const controller=new AbortController();
    const params=new URLSearchParams({view:'quote',quoteId,dealId});
    crmRequest('?'+params,null,controller.signal).then(({quote})=>{
      if(!controller.signal.aborted)setQuote(quote);
    }).catch(error=>{
      if(!controller.signal.aborted)setError(error.message);
    });
    return ()=>{controller.abort();node.close();};
  },[dealId,quoteId]);

  return <dialog ref={dialog} className="crm-dialog crm-quote-dialog" aria-labelledby="crm-quote-title" onCancel={event=>{event.preventDefault();onClose();}}>
    <header><h2 id="crm-quote-title">Cotización {number}</h2>{quote&&<button type="button" disabled={saving} onClick={download}>{saving?'Generando…':'Descargar PDF'}</button>}<button type="button" aria-label="Cerrar cotización" onClick={onClose}><X size={18}/></button></header>
    {error&&<p role="alert" className="crm-error">{error}</p>}
    {!quote&&!error&&<p role="status">Cargando cotización…</p>}
    {quote&&<QuoteDocument quote={quote}/>}
  </dialog>;
}

function QuoteDocument({quote:{business,createdAt,details,result}}) {
  const expires=new Date(createdAt);
  expires.setUTCDate(expires.getUTCDate()+details.validity);
  return <div className="crm-quote-document">
    <div className="crm-quote-meta">
      <div><strong>{business}</strong>{!details.anonymous&&<><p>{details.client}</p>{details.taxId&&<p>RUC / cédula {details.taxId}</p>}</>}</div>
      <div><p>Emitida {crmDate(createdAt).slice(0,10)}</p><p>Válida hasta {crmDate(expires).slice(0,10)}</p></div>
    </div>
    <p>{result.volume} L en total{result.city&&result.mode!=='none'?' · Entrega en '+result.city:''}</p>
    <div className="crm-table">
      <table><thead><tr><th scope="col">Producto</th><th scope="col">Presentación</th><th scope="col">Cantidad</th><th scope="col">Precio unitario</th><th scope="col">Subtotal con IVA</th></tr></thead>
        <tbody>
          {result.rows.map((row,index)=><tr key={index}><td>{row.flavor}<small>{row.category}</small></td><td>{row.liters} L</td><td>{row.qty}</td><td>{crmMoney(row.unit)}</td><td>{crmMoney(row.gross)}</td></tr>)}
          {result.mode==='fixed'&&<tr><td colSpan={4}>Envío · {result.city}</td><td>{crmMoney(result.freight)}</td></tr>}
          {result.packagingMode==='fixed'&&result.packaging?.map(pack=><tr key={pack.presentation}><td>{pack.name}</td><td>{pack.liters} L</td><td>{pack.qty}</td><td>{crmMoney(pack.unit)}</td><td>{crmMoney(pack.gross)}</td></tr>)}
        </tbody>
      </table>
    </div>
    <dl className="crm-quote-totals">
      <div><dt>Subtotal sin IVA</dt><dd>{crmMoney(result.net)}</dd></div>
      <div><dt>IVA {result.iva}%</dt><dd>{crmMoney(result.tax)}</dd></div>
      <div><dt>Total con IVA</dt><dd>{crmMoney(result.total)}</dd></div>
    </dl>
    {details.payment&&<p><strong>Condiciones de pago</strong><br/>{details.payment}</p>}
    {details.notes&&<p><strong>Observaciones</strong><br/>{details.notes}</p>}
    {(details.seller||details.contact)&&<p>{[details.seller,details.contact].filter(Boolean).join(' · ')}</p>}
  </div>;
}
