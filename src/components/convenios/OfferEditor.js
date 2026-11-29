"use client";

import {useState} from 'react';
import {Plus,Search,Trash2} from 'lucide-react';
import {billingModes,editableOffer,redemptionScopes,searchable} from '../../lib/convenio-display.mjs';
import RecipePhotoField from '../product/RecipePhotoField';
import AgreementCard from './AgreementCard';

const emptyBenefit=()=>({id:crypto.randomUUID(),mode:'',scope:'selected',pdvIds:[],title:''});
const emptyOffer=(requester,type)=>({format:2,title:'',type,partner:'',requester,notes:'',benefits:[emptyBenefit()]});

export function Locations({directory,selected,onChange,legend='PDV participantes',compact=false}){
 const [province,setProvince]=useState(''),[city,setCity]=useState(''),[query,setQuery]=useState('');
 const [limit,setLimit]=useState(12);
 const provinces=[...new Set(directory.map(pdv=>pdv.province))].sort((a,b)=>a.localeCompare(b,'es'));
 const cities=[...new Set(directory.filter(pdv=>!province||pdv.province===province).map(pdv=>pdv.city))].sort((a,b)=>a.localeCompare(b,'es'));
 const searchText=searchable(query);
 const shown=directory.filter(pdv=>(!province||pdv.province===province)&&(!city||pdv.city===city)&&searchable(pdv.name).includes(searchText));
 const chosen=new Set(selected);
 const allShown=shown.length>0&&shown.every(pdv=>chosen.has(pdv.id));
 const visible=[...shown.filter(pdv=>chosen.has(pdv.id)),...shown.filter(pdv=>!chosen.has(pdv.id))].slice(0,limit);
 function toggleGroup(){
  const ids=new Set(shown.map(pdv=>pdv.id));
  onChange(allShown?selected.filter(id=>!ids.has(id)):[...new Set([...selected,...ids])]);
 }
 return <div className="cv-locations">
  <div className="cv-location-head"><strong>{legend}</strong><span>{selected.length} seleccionados</span></div>
  {!compact&&<div className="cv-location-filters">
   <label className="cv-search"><Search size={16}/><input type="search" aria-label="Buscar PDV" placeholder="Buscar PDV" value={query} onChange={event=>setQuery(event.target.value)}/></label>
   <select aria-label="Provincia" value={province} onChange={event=>{setProvince(event.target.value);setCity('');}}>
    <option value="">Todas las provincias</option>{provinces.map(name=><option key={name}>{name}</option>)}
   </select>
   <select aria-label="Ciudad" value={city} onChange={event=>setCity(event.target.value)}>
    <option value="">Todas las ciudades</option>{cities.map(name=><option key={name}>{name}</option>)}
   </select>
  </div>}
  <div className="cv-location-tools">
   <button type="button" className="cv-text-button" onClick={toggleGroup} disabled={!shown.length}>{allShown?'Quitar selección':shown.length===directory.length?'Seleccionar todos':'Seleccionar resultados'}</button>
   <span>{shown.length} PDV</span>
  </div>
  <div className="cv-location-list">
   {visible.map(pdv=><label key={pdv.id} className="cv-option"><input type="checkbox" checked={chosen.has(pdv.id)} onChange={event=>onChange(event.target.checked?[...selected,pdv.id]:selected.filter(id=>id!==pdv.id))}/><span>{pdv.name}<small>{pdv.city}, {pdv.province}</small></span></label>)}
   {shown.length>visible.length&&<button type="button" className="cv-text-button cv-more" onClick={()=>setLimit(value=>value+24)}>Mostrar más PDV</button>}
   {shown.length===0&&<p className="cv-muted">Sin coincidencias.</p>}
  </div>
 </div>;
}

function BeneficiaryEditor({rows,onChange}){
 function edit(index,field,value){
  onChange(rows.map((row,i)=>i===index?{...row,[field]:value}:row));
 }
 return <section className="cv-beneficiaries" aria-label="Beneficiarios de la orden">
  <div className="cv-panel-head"><h3>Beneficiarios</h3><button type="button" className="cv-button" onClick={()=>onChange([...rows,{name:'',cedula:''}])}><Plus size={16}/>Agregar beneficiario</button></div>
  <p className="cv-muted cv-hint">Lista interna para la preparación y revisión de la orden. Caja consulta en el POS.</p>
  {rows.map((row,index)=><div className="cv-beneficiary-row" key={index}>
   <label>Nombre completo<input aria-label={'Nombre completo del beneficiario '+(index+1)} value={row.name} maxLength={160} autoComplete="off" onChange={event=>edit(index,'name',event.target.value)}/></label>
   <label>Cédula<input aria-label={'Cédula del beneficiario '+(index+1)} value={row.cedula} maxLength={32} inputMode="numeric" autoComplete="off" onChange={event=>edit(index,'cedula',event.target.value)}/></label>
   <button type="button" className="cv-icon-button" aria-label={'Quitar beneficiario '+(index+1)} onClick={()=>onChange(rows.filter((_,i)=>i!==index))}><Trash2 size={16}/></button>
  </div>)}
 </section>;
}

function BenefitEditor({benefit,update,directory,coordinator}){
 const {mode}=benefit;
 const national=mode==='consumption'||benefit.scope==='national';
 const discounted=mode==='pick'||mode==='discount';
 const field=key=>({value:benefit[key]??'',onChange:event=>update({[key]:event.target.value})});
 return <>
  <div className="cv-grid">
   <label>Nombre del beneficio<input {...field('title')} maxLength={160}/></label>
   <label>Modalidad de facturación<select {...field('mode')} onChange={event=>update({mode:event.target.value,code:'',discountTarget:''})}>
    <option value="">Selecciona una modalidad</option>
    <optgroup label="Tarjeta con código"><option value="gift">Gift Card</option><option value="pick">Pick &amp; Gift</option></optgroup>
    <optgroup label="Descuento directo"><option value="discount">Descuento</option></optgroup>
    <optgroup label="Saldo por persona"><option value="consumption">Orden de consumo</option></optgroup>
   </select></label>
   {mode==='gift'&&<>
    {coordinator?<label>Código de descuento<input {...field('code')} maxLength={80}/></label>:<p className="cv-muted">Coordinación de Producto asigna el código durante la revisión.</p>}
    <p className="cv-muted">La Gift Card se aplica al total de la factura.</p>
   </>}
   {mode==='discount'&&<label>Aplica a<select {...field('discountTarget')}>
    <option value="">Selecciona cómo se aplica</option><option value="invoice">Total de la factura</option><option value="product">Producto específico</option>
   </select></label>}
   {discounted&&<label>Condición del descuento<input {...field('discountValue')} maxLength={160} placeholder="Ej. 2 por $5,50 o 15%"/></label>}
   {mode&&mode!=='gift'&&<label className="cv-wide">{mode==='pick'||benefit.discountTarget==='product'?'Producto y cantidad':'Productos incluidos'}<input {...field('products')} maxLength={350}/></label>}
   {mode==='pick'&&<>
    <label>Código de canje<input {...field('code')} maxLength={80} spellCheck={false}/></label>
    <label>Máximo de canjes<input type="number" min="1" step="1" value={benefit.redemptionLimit??''} onChange={event=>{
     const count=event.target.valueAsNumber;
     update(Number.isNaN(count)?{redemptionLimit:null,redemptionScope:''}:{redemptionLimit:count});
    }}/></label>
    {benefit.redemptionLimit!=null&&<label className="cv-wide">Alcance del límite<select {...field('redemptionScope')}>
     <option value="">Selecciona un alcance</option>{Object.entries(redemptionScopes).map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </select><span className="cv-muted">El POS controla el límite de este código.</span></label>}
   </>}
   {mode==='consumption'&&<>
    <label>Cupo inicial de referencia<input {...field('allowance')} maxLength={160} placeholder="$15. Órdenes especiales de $30."/></label>
    <p className="cv-muted">Caja consulta el saldo por cédula. Los beneficiarios y sus cupos se registran en el ERP/POS.</p>
   </>}
  </div>
  {mode==='consumption'&&<BeneficiaryEditor rows={benefit.beneficiaries||[]} onChange={beneficiaries=>update({beneficiaries})}/>}
  <div className="cv-grid cv-dates">
   <label>Fecha de inicio<input type="date" {...field('startsOn')}/></label>
   <label>Fecha de fin<input type="date" {...field('endsOn')}/></label>
   <label>Desde<input type="time" {...field('opens')}/></label>
   <label>Hasta<input type="time" {...field('closes')}/></label>
  </div>
  <p className="cv-muted cv-hint">Horario de Ecuador continental. Deja las horas vacías si aplica todo el día.</p>
  <div className="cv-grid">
   {mode==='consumption'?<p className="cv-muted"><strong>Alcance nacional</strong> · Disponible en cualquier PDV habilitado.</p>:
    <label>Alcance<select {...field('scope')}><option value="selected">PDV seleccionados</option><option value="national">Nacional · Todos los PDV</option></select></label>}
  </div>
  {!national&&<Locations directory={directory} selected={benefit.pdvIds} onChange={pdvIds=>update({pdvIds})}/>}
  <details className="cv-disclosure cv-benefit-extra">
   <summary>Instrucciones y material de apoyo</summary>
   <div className="cv-grid">
    <label>Qué pedir al cliente<input {...field('validation')} maxLength={600}/></label>
    <label>Cobro al cliente<input {...field('charge')} maxLength={160}/></label>
    <label className="cv-wide">Pasos en caja<textarea {...field('instructions')} rows={3} maxLength={1600}/></label>
    <label>Reembolso al PDV<input {...field('reimbursement')} maxLength={160}/></label>
    <label>Enlace al ticket de ejemplo<input type="url" {...field('exampleUrl')} maxLength={500}/></label>
    <label>Enlace al tutorial<input type="url" {...field('tutorialUrl')} maxLength={500}/></label>
   </div>
  </details>
 </>;
}

export default function OfferEditor({record,directory,actor,coordinator,newType,onSave,busy}){
 const [details,setDetails]=useState(()=>record?editableOffer(record.current.details):emptyOffer(actor,newType));
 const [previewLogo,setPreviewLogo]=useState(()=>details.partnerLogoUrl||'');
 const set=(key,value)=>setDetails(current=>({...current,[key]:value}));
 const changeBenefit=(id,changes)=>setDetails(current=>({...current,benefits:current.benefits.map(benefit=>benefit.id===id?{...benefit,...changes}:benefit)}));
 const value=key=>({value:details[key]??'',onChange:event=>set(key,event.target.value)});
 return <form onSubmit={event=>{event.preventDefault();onSave({action:record?(event.nativeEvent.submitter?.value||'save'):'create',details});}}>
  <fieldset className="cv-form-fieldset" disabled={busy}>
   <section className="cv-panel">
    <h2>Información general</h2>
    <div className="cv-grid">
     <label className="cv-wide">Nombre<input {...value('title')} maxLength={150} placeholder="2 Tuli Bogati por $5,50" required/></label>
     <label>Clase de ficha<select {...value('type')}><option value="Convenio">Convenio institucional</option><option value="Promoción">Promoción o descuento</option></select></label>
     {details.type==='Convenio'&&<>
      <label>Institución<input {...value('partner')} maxLength={120}/></label>
      <label>Logo de la institución <input {...value('partnerLogoUrl')} type="url" maxLength={500} placeholder="https://…" onBlur={event=>setPreviewLogo(event.currentTarget.value)}/>
       <span className="cv-muted">Opcional. Pega el enlace directo HTTPS a la imagen.</span>
      </label>
      <div className="cv-agreement-preview"><p className="cv-muted">Vista previa de la tarjeta</p><AgreementCard details={{...details,partnerLogoUrl:previewLogo}}/></div>
      <label>Cantidad de cupones<input type="number" min="1" step="1" value={details.couponQuantity??''} onChange={event=>set('couponQuantity',event.target.value===''?null:Number(event.target.value))}/><span className="cv-muted">Opcional. Cantidad emitida para la campaña.</span></label>
      <RecipePhotoField label="arte del convenio" preview={false} photo={details.artwork?{url:details.artwork}:null} onChange={photo=>set('artwork',photo?.url||'')}/>
     </>}
     <label className="cv-wide">Solicitante<input {...value('requester')} maxLength={120}/></label>
    </div>
   </section>
   <section className="cv-panel">
    <div className="cv-panel-head"><h2>Beneficios y facturación</h2><button type="button" className="cv-button" disabled={details.benefits.length>=20} onClick={()=>set('benefits',[...details.benefits,emptyBenefit()])}><Plus size={16}/>Agregar beneficio</button></div>
    {details.benefits.map((benefit,index)=><div className="cv-benefit-editor" key={benefit.id}>
     {details.benefits.length>1&&<div className="cv-panel-head"><h3>Beneficio {index+1}</h3><button type="button" className="cv-icon-button" aria-label={'Quitar beneficio '+(index+1)} onClick={()=>set('benefits',details.benefits.filter(item=>item.id!==benefit.id))}><Trash2 size={16}/></button></div>}
     <BenefitEditor benefit={benefit} update={changes=>changeBenefit(benefit.id,changes)} directory={directory} coordinator={coordinator}/>
    </div>)}
   </section>
   <section className="cv-panel"><label>Observaciones internas para TI<textarea {...value('notes')} maxLength={1500} rows={3} placeholder="Detalles de parametrización"/></label></section>
   <div className="cv-actions cv-save-bar">
    <button type="submit" className={record?'cv-button':'cv-button cv-primary'} value="save">{busy?'Guardando…':'Guardar borrador'}</button>
    {record&&<button type="submit" className="cv-button cv-primary" value="submit">Enviar a revisión</button>}
   </div>
  </fieldset>
 </form>;
}
