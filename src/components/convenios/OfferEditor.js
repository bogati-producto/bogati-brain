"use client";

import {useEffect,useId,useRef,useState} from 'react';
import {ClipboardPaste,Copy,Info,Plus,Search,Trash2,X} from 'lucide-react';
import {billingModes,duplicateBenefit,editableOffer,matchPastedPdvs,redemptionScopes,searchable} from '../../lib/convenio-display.mjs';
import RecipePhotoField from '../product/RecipePhotoField';
import AgreementCard from './AgreementCard';

const emptyBenefit=()=>({id:crypto.randomUUID(),mode:'',scope:'selected',pdvIds:[],title:''});
const emptyOffer=type=>({format:2,title:'',type,partner:'',notes:'',benefits:[emptyBenefit()]});

const fieldGuide={
 title:['Nombre del beneficio','Es el título que el PDV verá en la lista. Describe el beneficio en una frase corta.','2 Tuli Bogati por $5,50'],
 products:['Producto y cantidad','Indica qué debe registrar el cajero y cuántas unidades necesita.','2 Tuli Bogati'],
 discountValue:['Condición del descuento','Indica el precio especial o el porcentaje que se aplica al producto o a la factura.','$5,50 por los dos'],
};
const billingGuide={
 discount:['El descuento se selecciona en el POS y puede aplicarse a la factura o a un producto.','En Billingsof, pulsa DESCUENTO y selecciona BGT10.'],
 gift:['La tarjeta tiene un saldo definido. Caja sigue el procedimiento que TI confirmó para el POS.','Tarjeta con $15 de saldo.'],
 pick:['El cupón da un beneficio sobre un producto determinado. Caja registra el producto y aplica el canje.','Canje de una Copa Mágica.'],
 consumption:['Se asigna un saldo a una persona. Caja consulta el saldo por cédula en el POS.','Busca la cédula y confirma si tiene $15 disponibles.'],
};

function QuickDialog({title,onClose,side=false,children}){
 const dialog=useRef(null);
 const heading=useId();
 useEffect(()=>{
  const element=dialog.current;
  element.showModal();
  element.querySelector('[data-dialog-focus]')?.focus();
  return ()=>element.close();
 },[]);
 return <dialog ref={dialog} aria-labelledby={heading} className={'cv-quick-dialog'+(side?' cv-guide-drawer':'')} onClose={event=>{if(!event.currentTarget.open)onClose();}}>
  <div className="cv-panel-head">
   <h2 id={heading}>{title}</h2>
   <button type="button" className="cv-icon-button" aria-label="Cerrar" onClick={()=>dialog.current.close()}><X size={17}/></button>
  </div>
  {children}
 </dialog>;
}

function PdvPaste({directory,selected,onApply,onClose}){
 const [value,setValue]=useState('');
 const {ids,unmatched}=matchPastedPdvs(value,directory);
 const added=ids.filter(id=>!selected.includes(id));
 return <QuickDialog title="Pegar PDV" onClose={onClose}>
  <label>Pega los nombres de los locales
   <textarea data-dialog-focus value={value} onChange={event=>setValue(event.target.value)} rows={5} placeholder="PICH QUITO NORTE LA COLON" spellCheck={false}/>
  </label>
  {value.trim()&&<p className="cv-muted" role="status">{ids.length} reconocidos{ids.length>added.length?' · '+(ids.length-added.length)+' ya seleccionados':''}</p>}
  {unmatched.length>0&&<div className="cv-paste-unmatched"><strong>Revisa estos nombres</strong><ul>{unmatched.map(name=><li key={name}>{name}</li>)}</ul></div>}
  <div className="cv-actions">
   <button type="button" className="cv-button" onClick={onClose}>Cancelar</button>
   <button type="button" className="cv-button cv-primary" disabled={!added.length} onClick={()=>onApply(added)}>Añadir {added.length||''} PDV</button>
  </div>
 </QuickDialog>;
}

export function Locations({directory,selected,onChange,legend='PDV participantes',compact=false,allowPaste=false}){
 const [province,setProvince]=useState(''),[city,setCity]=useState(''),[query,setQuery]=useState('');
 const [pasting,setPasting]=useState(false);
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
   {allowPaste&&<button type="button" className="cv-text-button" onClick={()=>setPasting(true)}><ClipboardPaste size={15}/>Pegar PDV</button>}
   <span>{shown.length} PDV</span>
  </div>
  <div className="cv-location-list">
   {visible.map(pdv=><label key={pdv.id} className="cv-option"><input type="checkbox" checked={chosen.has(pdv.id)} onChange={event=>onChange(event.target.checked?[...selected,pdv.id]:selected.filter(id=>id!==pdv.id))}/><span>{pdv.name}<small>{pdv.city}, {pdv.province}</small></span></label>)}
   {shown.length>visible.length&&<button type="button" className="cv-text-button cv-more" onClick={()=>setLimit(value=>value+24)}>Mostrar más PDV</button>}
   {shown.length===0&&<p className="cv-muted">Sin coincidencias.</p>}
  </div>
  {pasting&&<PdvPaste directory={directory} selected={selected} onClose={()=>setPasting(false)} onApply={added=>{
   onChange([...selected,...added]);
   setProvince('');setCity('');setQuery('');
   setPasting(false);
  }}/>}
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

function BenefitEditor({benefit,update,directory,coordinator,requiresTitle}){
 const {mode}=benefit;
 const [help,setHelp]=useState('');
 const fieldId=useId();
 const national=mode==='consumption'||benefit.scope==='national';
 const discounted=mode==='pick'||mode==='discount';
 const field=key=>({value:benefit[key]??'',onChange:event=>update({[key]:event.target.value})});
 function heading(key,label){
  return <div className="cv-help-label">
   <label htmlFor={fieldId+key}>{label}</label>
   <button type="button" className="cv-help-button" title={'Ayuda sobre '+label} aria-label={'Ayuda sobre '+label} onClick={()=>setHelp(key)}><Info size={16}/></button>
  </div>;
 }
 return <>
  <div className="cv-grid">
   <div>{heading('title','Nombre del beneficio')}<input id={fieldId+'title'} {...field('title')} maxLength={160} required={requiresTitle}/></div>
   <div>{heading('mode','Modalidad de facturación')}<select id={fieldId+'mode'} {...field('mode')} onChange={event=>update({mode:event.target.value,code:'',discountTarget:''})}>
    <option value="">Selecciona una modalidad</option>
    <optgroup label="Tarjeta con código"><option value="gift">Gift Card</option><option value="pick">Pick &amp; Gift</option></optgroup>
    <optgroup label="Descuento directo"><option value="discount">Descuento</option></optgroup>
    <optgroup label="Saldo por persona"><option value="consumption">Orden de consumo</option></optgroup>
   </select></div>
   {mode==='gift'&&<>
    {coordinator?<label>Código de descuento<input {...field('code')} maxLength={80}/></label>:<p className="cv-muted">Coordinación de Producto asigna el código durante la revisión.</p>}
    <p className="cv-muted">La Gift Card se aplica al total de la factura.</p>
   </>}
   {mode==='discount'&&<label>Aplica a<select {...field('discountTarget')}>
    <option value="">Selecciona cómo se aplica</option><option value="invoice">Total de la factura</option><option value="product">Producto específico</option>
   </select></label>}
   {discounted&&<div>{heading('discountValue','Condición del descuento')}<input id={fieldId+'discountValue'} {...field('discountValue')} maxLength={160} placeholder="Ej. $5,50 por los dos"/></div>}
   {mode&&mode!=='gift'&&<div className="cv-wide">{heading('products',mode==='pick'||benefit.discountTarget==='product'?'Producto y cantidad':'Productos incluidos')}<input id={fieldId+'products'} {...field('products')} maxLength={350}/></div>}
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
  {!national&&<Locations directory={directory} selected={benefit.pdvIds} onChange={pdvIds=>update({pdvIds})} allowPaste/>}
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
  {help&&<QuickDialog title={help==='mode'?'Modalidad de facturación':fieldGuide[help][0]} side onClose={()=>setHelp('')}>
   {help==='mode'?(mode?[mode]:Object.keys(billingGuide)).map(key=><section className="cv-guide-entry" key={key}>
    <h3>{billingModes[key]}</h3><p>{billingGuide[key][0]}</p><p className="cv-guide-example"><strong>Ejemplo</strong> {billingGuide[key][1]}</p>
   </section>):<section className="cv-guide-entry">
    <p>{fieldGuide[help][1]}</p><p className="cv-guide-example"><strong>Ejemplo</strong> {fieldGuide[help][2]}</p>
   </section>}
  </QuickDialog>}
 </>;
}

export default function OfferEditor({record,directory,coordinator,newType,onSave,busy}){
 const [details,setDetails]=useState(()=>record?editableOffer(record.current.details):emptyOffer(newType));
 const [previewLogo,setPreviewLogo]=useState(()=>details.partnerLogoUrl||'');
 const set=(key,value)=>setDetails(current=>({...current,[key]:value}));
 const changeBenefit=(id,changes)=>setDetails(current=>({...current,benefits:current.benefits.map(benefit=>benefit.id===id?{...benefit,...changes}:benefit)}));
 const value=key=>({value:details[key]??'',onChange:event=>set(key,event.target.value)});
 const agreement=details.type==='Convenio';
 const saved=record?.current.details;
 const hasCustomTitle=saved?.benefits.length===1&&saved.title!==saved.benefits[0].title;
 const campaignName=!agreement&&(details.benefits.length>1||hasCustomTitle);
 return <form onSubmit={event=>{
  event.preventDefault();
  const {artwork,...fields}=details;
  const title=agreement?(details.title||details.partner):campaignName?details.title:details.benefits[0]?.title;
  const carryArtwork=artwork?.startsWith('/api/recipes/convenios?');
  onSave({action:record?(event.nativeEvent.submitter?.value||'save'):'create',details:{...fields,title:title?.trim().slice(0,150),...(!carryArtwork?{artwork}:{})}});
 }}>
  <fieldset className="cv-form-fieldset" disabled={busy}>
   {campaignName&&<label className="cv-editor-title">Nombre de la campaña<input {...value('title')} maxLength={150} placeholder="Promociones Quito" required/></label>}
   {agreement&&<>
    <label className="cv-editor-title">Institución<input {...value('partner')} maxLength={120} required={!details.title}/></label>
    <details className="cv-panel cv-disclosure">
     <summary>Presentación del convenio</summary>
     <div className="cv-grid">
      <label>Logo de la institución <input {...value('partnerLogoUrl')} type="url" maxLength={500} placeholder="https://…" onBlur={event=>setPreviewLogo(event.currentTarget.value)}/>
       <span className="cv-muted">Opcional. Pega el enlace directo HTTPS a la imagen.</span>
      </label>
      <div className="cv-agreement-preview"><p className="cv-muted">Vista previa de la tarjeta</p><AgreementCard details={{...details,partnerLogoUrl:previewLogo}}/></div>
      <label>Cantidad de cupones<input type="number" min="1" step="1" value={details.couponQuantity??''} onChange={event=>set('couponQuantity',event.target.value===''?null:Number(event.target.value))}/><span className="cv-muted">Opcional. Cantidad emitida para la campaña.</span></label>
      <RecipePhotoField label="arte del convenio" preview={false} photo={details.artwork?{url:details.artwork}:null} onChange={photo=>set('artwork',photo?.url||'')}/>
     </div>
    </details>
   </>}
   <section className="cv-panel">
    <div className="cv-panel-head"><h2>Beneficios y facturación</h2><button type="button" className="cv-button" disabled={details.benefits.length>=20} onClick={()=>set('benefits',[...details.benefits,emptyBenefit()])}><Plus size={16}/>Agregar beneficio</button></div>
    {details.benefits.map((benefit,index)=><section className="cv-benefit-editor" key={benefit.id}>
     <div className="cv-panel-head"><h3>{benefit.title?.trim()||'Beneficio '+(index+1)}</h3><div className="cv-benefit-actions">
      <button type="button" className="cv-text-button" disabled={details.benefits.length>=20} onClick={()=>{
       const copy=duplicateBenefit(benefit,crypto.randomUUID());
       set('benefits',[...details.benefits.slice(0,index+1),copy,...details.benefits.slice(index+1)]);
      }}><Copy size={15}/>Duplicar beneficio</button>
      {details.benefits.length>1&&<button type="button" className="cv-icon-button" aria-label={'Quitar beneficio '+(index+1)} onClick={()=>set('benefits',details.benefits.filter(item=>item.id!==benefit.id))}><Trash2 size={16}/></button>}
     </div></div>
     <BenefitEditor benefit={benefit} update={changes=>changeBenefit(benefit.id,changes)} directory={directory} coordinator={coordinator} requiresTitle={!agreement&&!campaignName}/>
    </section>)}
   </section>
   <section className="cv-panel"><label>Observaciones<textarea {...value('notes')} maxLength={1500} rows={3}/></label></section>
   <div className="cv-actions cv-save-bar">
    <button type="submit" className={record?'cv-button':'cv-button cv-primary'} value="save">{busy?'Guardando…':'Guardar borrador'}</button>
    {record&&<button type="submit" className="cv-button cv-primary" value="submit">Enviar a revisión</button>}
   </div>
  </fieldset>
 </form>;
}
