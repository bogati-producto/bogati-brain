"use client";

import {useEffect,useId,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Check,ClipboardPaste,Copy,CreditCard,Info,Plus,Search,Store,TicketPercent,Trash2,UserRound,X} from 'lucide-react';
import {benefitEmojis,billingModes,duplicateBenefit,editableOffer,formatOfferDate,formatOfferHours,matchPastedPdvs,redemptionScopes,searchable} from '../../lib/convenio-display.mjs';
import {campaignDiscountText,campaignMoney,campaignScenario} from '../../lib/convenio-costing.mjs';
import RecipePhotoField from '../product/RecipePhotoField';
import AgreementCard from './AgreementCard';
import CampaignCosting,{useCampaignProducts} from './CampaignCosting';

const emptyBenefit=()=>({id:crypto.randomUUID(),mode:'',scope:'selected',pdvIds:[],title:''});
const emptyOffer=type=>({format:2,title:'',type,partner:'',notes:'',benefits:[emptyBenefit()]});

export function BenefitEmojiField({value,onChange,label='Emoji del beneficio'}){
 return <label>{label}<select value={value||''} onChange={event=>onChange(event.target.value)}>
  <option value="">Sin emoji</option>
  {benefitEmojis.map(([emoji,name])=><option key={emoji} value={emoji}>{emoji} {name}</option>)}
 </select></label>;
}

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
const steps=['Modalidad','Beneficio','PDV y vigencia','Revisar y enviar'];
const methods=[
 ['card','Tarjeta con código','Gift Card o Pick & Gift',CreditCard],
 ['discount','Descuento directo','En productos o en toda la factura',TicketPercent],
 ['consumption','Orden de consumo','Cupo asignado por cédula',UserRound],
];
const scheduleFields=['scope','pdvIds','startsOn','endsOn','opens','closes'];
const scheduleOf=benefit=>Object.fromEntries(scheduleFields.map(key=>[key,benefit[key]]));
const cardAmount=value=>{
 const normalized=value?.trim().replace(/^\$\s*/,'').replace(',','.');
 return /^\d+(\.\d{1,2})?$/.test(normalized)?Number(normalized):null;
};
const percentageOf=text=>{
 const value=text?.match(/^(\d+(?:[.,]\d+)?)\s*%(?:\s|$)/)?.[1];
 return value?Number(value.replace(',','.')):null;
};

function BillingChoice({mode,update}){
 const [help,setHelp]=useState(false);
 const family=['gift','pick'].includes(mode)?'card':mode;
 return <>
  <div className="cv-panel-head"><h3>¿Cómo se aplica en caja?</h3><button type="button" className="cv-help-button" aria-label="Ayuda sobre modalidad de facturación" onClick={()=>setHelp(true)}><Info size={16}/></button></div>
  <div className="cv-methods" role="group" aria-label="Modalidad de facturación">
   {methods.map(([key,title,description,Icon])=><button type="button" key={key} className="cv-method" aria-pressed={family===key} onClick={()=>{
    if(family!==key)update({mode:key,code:'',discountTarget:'',discountValue:'',allowance:'',scenario:null});
   }}><Icon size={20}/><strong>{title}</strong><small>{description}</small></button>)}
  </div>
  {family==='card'&&<div className="cv-choice" role="group" aria-label="Tipo de tarjeta">
   {['gift','pick'].map(key=><button key={key} type="button" className="cv-button" aria-pressed={mode===key} onClick={()=>{
    if(mode!==key)update({mode:key,code:'',discountValue:'',allowance:'',scenario:null});
   }}>{billingModes[key]}</button>)}
  </div>}
  {help&&<QuickDialog title="Modalidad de facturación" side onClose={()=>setHelp(false)}>
   {Object.entries(billingGuide).map(([key,[description,example]])=><section className="cv-guide-entry" key={key}><h3>{billingModes[key]}</h3><p>{description}</p><p className="cv-guide-example"><strong>Ejemplo</strong> {example}</p></section>)}
  </QuickDialog>}
 </>;
}

export function QuickDialog({title,onClose,side=false,children}){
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

function BeneficiaryEditor({rows,onChange,allowance}){
 function edit(index,field,value){
  onChange(rows.map((row,i)=>i===index?{...row,[field]:value}:row));
 }
 return <section className="cv-beneficiaries" aria-label="Beneficiarios de la orden">
  <div className="cv-panel-head"><h3>Beneficiarios</h3><button type="button" className="cv-button" onClick={()=>onChange([...rows,{name:'',cedula:''}])}><Plus size={16}/>Agregar beneficiario</button></div>
  <p className="cv-muted cv-hint">Lista interna para la preparación y revisión de la orden. Caja consulta en el POS.</p>
  {rows.map((row,index)=><div className="cv-beneficiary-row" key={index}>
   <label>Nombre completo<input aria-label={'Nombre completo del beneficiario '+(index+1)} value={row.name} maxLength={160} autoComplete="off" onChange={event=>edit(index,'name',event.target.value)}/></label>
   <label>Cédula<input aria-label={'Cédula del beneficiario '+(index+1)} value={row.cedula} maxLength={32} inputMode="numeric" autoComplete="off" onChange={event=>edit(index,'cedula',event.target.value)}/></label>
   <label>Cupo especial<input aria-label={'Cupo especial del beneficiario '+(index+1)} value={row.allowance??''} placeholder={allowance||'Cupo común'} maxLength={40} onChange={event=>edit(index,'allowance',event.target.value)}/></label>
   <button type="button" className="cv-icon-button" aria-label={'Quitar beneficiario '+(index+1)} onClick={()=>onChange(rows.filter((_,i)=>i!==index))}><Trash2 size={16}/></button>
  </div>)}
 </section>;
}

function DirectDiscount({benefit,update,source,onNeedProducts}){
 const {discountTarget,scenario,discountValue,products}=benefit;
 const [example,setExample]=useState(Boolean(scenario?.items?.length&&discountTarget==='invoice'));
 const percent=scenario?.kind==='percent'?scenario.value:percentageOf(discountValue);
 function choose(target){
  if(target===discountTarget)return;
  setExample(false);
  update({discountTarget:target,products:'',discountValue:'',
   scenario:{kind:target==='invoice'?'percent':'price',presentation:scenario?.presentation??'servir',items:[],value:null,reimbursement:null}});
 }
 function updatePercentage(value){
  update({discountValue:'',scenario:{presentation:'servir',items:[],...scenario,kind:'percent',value,reimbursement:null}});
 }
 return <section className="cv-direct-discount" aria-label="Configuración del descuento directo">
  <h4>¿Dónde se aplica el descuento?</h4>
  <div className="cv-choice" role="group" aria-label="Alcance del descuento">
   <button type="button" className="cv-button" aria-pressed={discountTarget==='invoice'} onClick={()=>choose('invoice')}>Toda la factura</button>
   <button type="button" className="cv-button" aria-pressed={discountTarget==='product'} onClick={()=>choose('product')}>Productos o combos</button>
  </div>
  {discountTarget==='invoice'&&<>
   <label className="cv-percent-field">Porcentaje de descuento (%)<input type="number" min="0.01" max="100" step="0.01" value={percent??''} onChange={event=>updatePercentage(event.target.value===''?null:event.target.valueAsNumber)}/></label>
   {percent==null&&discountValue&&<p className="cv-muted cv-hint">Condición registrada · {discountValue}</p>}
   <button type="button" className="cv-text-button" aria-expanded={example} onClick={()=>{if(!example)onNeedProducts();setExample(!example);}}>
    {example?'Ocultar compra de ejemplo':'Simular una compra (opcional)'}
   </button>
   {example&&<CampaignCosting benefit={{...benefit,scenario:{presentation:'servir',items:[],...scenario,kind:'percent',value:percent}}} update={update} source={source} exampleOnly/>}
  </>}
  {discountTarget==='product'&&<>
   <CampaignCosting benefit={benefit} update={update} source={source}/>
   <details className="cv-disclosure cv-benefit-extra">
    <summary>Detalle manual para TI</summary>
    <div className="cv-grid">
     <label>Producto y cantidad<input value={products??''} onChange={event=>update({products:event.target.value})} maxLength={350} placeholder="Se completa al vincular productos"/></label>
     <label>Condición del descuento<input value={discountValue??''} onChange={event=>update({discountValue:event.target.value})} maxLength={160} placeholder={campaignDiscountText(scenario)||'Ej. $4,50 por el combo'}/></label>
    </div>
   </details>
  </>}
 </section>;
}

function BenefitEditor({benefit,update,directory,coordinator,requiresTitle,step,source,onNeedProducts}){
 const {mode}=benefit;
 const [help,setHelp]=useState('');
 const fieldId=useId();
 const national=mode==='consumption'||benefit.scope==='national';
 const field=key=>({value:benefit[key]??'',onChange:event=>update({[key]:event.target.value})});
 function heading(key,label){
  return <div className="cv-help-label">
   <label htmlFor={fieldId+key}>{label}</label>
   <button type="button" className="cv-help-button" title={'Ayuda sobre '+label} aria-label={'Ayuda sobre '+label} onClick={()=>setHelp(key)}><Info size={16}/></button>
  </div>;
 }
 if(step===2)return <>
  {mode==='consumption'?<p className="cv-place"><Store size={18}/><strong>Nacional</strong> · Todos los PDV habilitados</p>:<div className="cv-choice" role="group" aria-label="Alcance">
   <button type="button" className="cv-button" aria-pressed={!national} onClick={()=>update({scope:'selected'})}>PDV seleccionados</button>
   <button type="button" className="cv-button" aria-pressed={national} onClick={()=>update({scope:'national'})}>Nacional</button>
  </div>}
  {!national&&<Locations directory={directory} selected={benefit.pdvIds??[]} onChange={pdvIds=>update({pdvIds})} allowPaste/>}
  <div className="cv-grid cv-dates">
   <label>Fecha de inicio<input type="date" {...field('startsOn')}/></label>
   <label>Fecha de fin<input type="date" min={benefit.startsOn||undefined} {...field('endsOn')}/></label>
   <label>Horario<select value={(benefit.scheduled??Boolean(benefit.opens||benefit.closes))?'timed':'all'} onChange={event=>update(event.target.value==='timed'?{scheduled:true}:{scheduled:false,opens:'',closes:''})}>
    <option value="all">Todo el día</option><option value="timed">Por horario</option>
   </select></label>
   {(benefit.scheduled??Boolean(benefit.opens||benefit.closes))&&<><label>Desde<input type="time" {...field('opens')}/></label><label>Hasta<input type="time" {...field('closes')}/></label></>}
  </div>
  <p className="cv-muted cv-hint">Las fechas son inclusivas. Horario de Ecuador continental.</p>
 </>;
 if(step===3)return <details className="cv-disclosure cv-benefit-extra">
  <summary>Instrucciones y material de apoyo</summary>
  <div className="cv-grid">
   <label>Qué pedir al cliente<input {...field('validation')} maxLength={600}/></label>
   <label>Cobro al cliente<input {...field('charge')} maxLength={160}/></label>
   <label className="cv-wide">Pasos en caja<textarea {...field('instructions')} rows={3} maxLength={1600}/></label>
   <label>Reembolso al PDV<input {...field('reimbursement')} maxLength={160}/></label>
   <label>Enlace al ticket de ejemplo<input type="url" {...field('exampleUrl')} maxLength={500}/></label>
   <label>Enlace al tutorial<input type="url" {...field('tutorialUrl')} maxLength={500}/></label>
  </div>
 </details>;
 return <>
  {step===1?<div className="cv-grid">
   <div>{heading('title','Nombre del beneficio')}<input id={fieldId+'title'} {...field('title')} maxLength={160} placeholder={requiresTitle?'Ej. Sorteo en la radio o 2 Copas Mágicas por $4,99':undefined}/></div>
   <BenefitEmojiField value={benefit.emoji} onChange={emoji=>update({emoji})}/>
  </div>:<>
   <BillingChoice mode={mode} update={changes=>update({...changes,
    ...(changes.mode==='consumption'&&!benefit.beneficiaries?.length?{beneficiaries:[{name:'',cedula:''}]}:{})})}/>
   {mode==='discount'&&<DirectDiscount benefit={benefit} update={update} source={source} onNeedProducts={onNeedProducts}/>}
   {['gift','pick','consumption'].includes(mode)&&<section className="cv-direct-discount" aria-label={'Configuración de '+billingModes[mode]}>
   <h4>{billingModes[mode]}</h4>
  <div className="cv-grid">
   {mode==='gift'&&<>
    <label>Monto de la tarjeta<input {...field('allowance')} maxLength={160} placeholder="$12" onChange={event=>{
     const allowance=event.target.value;
     update({allowance,scenario:{presentation:'servir',items:[],...benefit.scenario,kind:'amount',value:cardAmount(allowance)}});
    }}/></label>
    {coordinator?<label>Código de descuento<input {...field('code')} maxLength={80}/><span className="cv-muted">Código único entre Gift Card y Pick &amp; Gift.</span></label>:<p className="cv-muted">Coordinación de Producto asigna el código durante la revisión.</p>}
    <p className="cv-muted">La Gift Card se aplica al total de la factura.</p>
   </>}
   {mode==='pick'&&<>
    <label>Código de canje<input {...field('code')} maxLength={80} spellCheck={false}/><span className="cv-muted">Código único entre Gift Card y Pick &amp; Gift.</span></label>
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
  {mode==='consumption'&&<BeneficiaryEditor allowance={benefit.allowance} rows={benefit.beneficiaries||[]} onChange={beneficiaries=>update({beneficiaries})}/>}
  {mode==='pick'?<CampaignCosting benefit={benefit} update={update} source={source}/>:<details className="cv-disclosure cv-benefit-extra" onToggle={event=>{
   if(event.currentTarget.open)onNeedProducts();
  }}>
   <summary>Simular una compra (opcional)</summary>
   <CampaignCosting benefit={benefit} update={update} source={source}/>
  </details>}
  {mode==='pick'&&<details className="cv-disclosure cv-benefit-extra"><summary>Detalle para TI y caja</summary>
   <div className="cv-grid">
    <div>{heading('discountValue','Condición del descuento')}<input id={fieldId+'discountValue'} {...field('discountValue')} maxLength={160} placeholder={campaignDiscountText(benefit.scenario)||'Ej. $5,50 por los dos'}/></div>
    <div>{heading('products','Producto y cantidad')}<input id={fieldId+'products'} {...field('products')} maxLength={350} placeholder="Se completa al vincular productos"/></div>
   </div>
  </details>}
   </section>}
  </>}
  {help&&<QuickDialog title={fieldGuide[help][0]} side onClose={()=>setHelp('')}>
   <section className="cv-guide-entry">
    <p>{fieldGuide[help][1]}</p><p className="cv-guide-example"><strong>Ejemplo</strong> {fieldGuide[help][2]}</p>
   </section>
  </QuickDialog>}
 </>;
}

function proposal(benefit,products){
 if(benefit.mode==='card')return {...benefit,mode:''};
 const scenario=campaignScenario(benefit.mode==='gift'&&benefit.scenario?{...benefit.scenario,kind:'amount',value:cardAmount(benefit.allowance)}:benefit.scenario);
 const linked=(scenario?.items??[]).map(({id,quantity})=>{
  const name=products?.find(product=>product.id===id)?.name;
  return name?quantity+' '+name:'';
 }).filter(Boolean).join(' + ');
 const targetsProduct=benefit.mode==='pick'||benefit.mode==='discount'&&benefit.discountTarget==='product';
 const productsLabel=targetsProduct?(linked||benefit.products):benefit.products;
 const pricing=campaignDiscountText(scenario);
 const discountValue=benefit.mode==='discount'||benefit.mode==='pick'?(pricing||benefit.discountValue):benefit.discountValue;
 const title=benefit.title?.trim()||(targetsProduct&&linked&&pricing?
  (linked+' '+(scenario.kind==='price'?'por '+campaignMoney.format(scenario.value):'· '+pricing)).slice(0,150):'');
 const steps={
  discount:targetsProduct&&productsLabel&&discountValue?'Registra '+productsLabel+' y aplica el descuento configurado en el POS. Verifica '+discountValue+'.':'Selecciona el descuento configurado en el POS y verifica el total.',
  gift:'Aplica en el POS la Gift Card configurada por TI y verifica el monto cubierto.',
  pick:'Registra '+(productsLabel||'el producto indicado')+', ingresa el código de la tarjeta y verifica el beneficio.',
  consumption:'Pide la cédula y verifica el cupo, la vigencia y el saldo disponible en el POS.',
 };
 return {...benefit,scenario,products:productsLabel?.slice(0,350),discountValue,title,instructions:benefit.instructions||steps[benefit.mode]};
}

function StepPreview({details,benefits,directory}){
 return <aside className="cv-wizard-preview" aria-label="Vista previa para el PDV">
  <strong>Vista previa para el PDV</strong>
  {details.partner&&<h3>{details.partner}</h3>}
  {benefits.map(benefit=>{
   const locations=directory.filter(pdv=>benefit.pdvIds?.includes(pdv.id));
   return <section key={benefit.id}>
    <h3>{benefit.emoji&&<span aria-hidden="true">{benefit.emoji} </span>}{benefit.title||'Nombre del beneficio'}</h3>
    {benefit.mode&&<span className="cv-card-type">{billingModes[benefit.mode]}</span>}
    <p className="cv-place"><Store size={15}/>{benefit.mode==='consumption'||benefit.scope==='national'?'Nacional':locations.length===1?locations[0].name:locations.length?locations.length+' PDV':'PDV por definir'}</p>
    {benefit.startsOn&&benefit.endsOn&&<p>{formatOfferDate(benefit.startsOn)} – {formatOfferDate(benefit.endsOn)} · {formatOfferHours(benefit)}</p>}
    {benefit.allowance&&<p>Cupo de referencia · {benefit.allowance}</p>}
    {benefit.instructions&&<p>{benefit.instructions}</p>}
   </section>;
  })}
 </aside>;
}

function stepError(step,details,benefits,campaignName){
 if(step===0){
  if(details.benefits.some(benefit=>benefit.mode==='card'))return 'Elige Gift Card o Pick & Gift para la tarjeta con código.';
  if(benefits.some(benefit=>!benefit.mode))return 'Elige una modalidad para cada beneficio.';
  for(const benefit of benefits){
   if(benefit.mode==='gift'&&!benefit.allowance?.trim())return 'Indica el monto de la Gift Card.';
   if(benefit.mode==='consumption'&&(!benefit.allowance?.trim()||!benefit.beneficiaries?.some(row=>row.name?.trim()&&row.cedula?.trim())))return 'Indica el cupo y agrega al menos un beneficiario con nombre y cédula.';
   if(benefit.mode==='pick'&&!benefit.products?.trim())return 'Indica el producto y la cantidad.';
   if(benefit.mode==='pick'&&!benefit.discountValue?.trim())return 'Indica el cobro del canje o la condición del descuento.';
  }
  for(const benefit of benefits.filter(item=>item.mode==='discount')){
   const source=details.benefits.find(item=>item.id===benefit.id);
   if(source?.scenario?.items?.some(({quantity})=>!Number.isSafeInteger(quantity)||quantity<1||quantity>10000))return 'Revisa la cantidad de cada producto.';
   if(!benefit.discountTarget)return 'Indica dónde se aplica el descuento directo.';
   if(benefit.discountTarget==='invoice'){
    const percent=benefit.scenario?.kind==='percent'?benefit.scenario.value:percentageOf(benefit.discountValue);
    if(benefit.scenario?.kind==='percent'||!benefit.discountValue?.trim()||percent!=null){
     if(!(percent>0&&percent<=100))return 'Indica un porcentaje de descuento mayor a 0 y de hasta 100 %.';
    }
   }else{
    if(!benefit.products?.trim())return 'Agrega el producto o los productos del combo.';
    if(!benefit.discountValue?.trim())return 'Indica el precio o el descuento del producto o combo.';
   }
  }
 }
 if(step===1){
  if(details.type==='Convenio'&&!details.partner?.trim())return 'Indica la institución del convenio.';
  if(campaignName&&!details.title?.trim())return 'Indica el nombre de la campaña.';
  if(benefits.some(benefit=>!benefit.title))return 'Escribe un nombre para cada beneficio.';
 }
 if(step===2){
  for(const benefit of benefits){
   if(!benefit.startsOn||!benefit.endsOn||benefit.endsOn<benefit.startsOn)return 'Selecciona las fechas de inicio y fin de cada beneficio.';
   if(benefit.mode!=='consumption'&&benefit.scope!=='national'&&!benefit.pdvIds?.length)return 'Selecciona al menos un PDV o el alcance nacional.';
   if((benefit.scheduled||benefit.opens||benefit.closes)&&(!benefit.opens||!benefit.closes||benefit.opens>=benefit.closes))return 'Indica un horario con hora de inicio y cierre.';
  }
 }
 return '';
}

export default function OfferEditor({record,directory,coordinator,newType,onSave,busy}){
 const [details,setDetails]=useState(()=>record?editableOffer(record.current.details):emptyOffer(newType));
 const revision=record?.current.number>1;
 const [reason,setReason]=useState(record?.current.reason||'');
 const [effectiveAt,setEffectiveAt]=useState(record?.current.effectiveAt||'');
 const [previewLogo,setPreviewLogo]=useState(()=>details.partnerLogoUrl||'');
 const [step,setStep]=useState(0),[furthest,setFurthest]=useState(0),[warning,setWarning]=useState('');
 const heading=useRef(null);
 const [needsProducts,setNeedsProducts]=useState(false);
 const source=useCampaignProducts(needsProducts||details.benefits.some(benefit=>benefit.scenario?.items?.length||
  step===0&&(benefit.mode==='pick'||benefit.mode==='discount'&&benefit.discountTarget==='product')));
 const set=(key,value)=>setDetails(current=>({...current,[key]:value}));
 const changeBenefit=(id,changes)=>setDetails(current=>({...current,benefits:current.benefits.map(benefit=>benefit.id===id?{...benefit,...changes}:benefit)}));
 const value=key=>({value:details[key]??'',onChange:event=>set(key,event.target.value)});
 const agreement=details.type==='Convenio';
 const saved=record?.current.details;
 const hasCustomTitle=saved?.benefits.length===1&&saved.benefits[0].title&&saved.title!==saved.benefits[0].title;
 const campaignName=!agreement&&(details.benefits.length>1||hasCustomTitle);
 const benefits=details.benefits.map(benefit=>proposal(benefit,source.products));
 function go(next){
  setWarning('');setStep(next);setFurthest(current=>Math.max(current,next));
  requestAnimationFrame(()=>heading.current?.focus());
 }
 function submit(sending,approveNow=false){
  if(revision&&(!reason.trim()||!effectiveAt)){setWarning('Completa el motivo, la fecha y la hora del cambio.');heading.current?.focus();return;}
  if(sending){
   for(let index=0;index<3;index++){
    const error=stepError(index,details,benefits,campaignName);
    if(error){go(index);setWarning(error);return;}
   }
  }
  const {artwork,...fields}=details;
  const title=agreement?(details.title||details.partner):campaignName?details.title:benefits[0]?.title;
  const carryArtwork=artwork?.startsWith('/api/recipes/convenios?');
  onSave({reason,effectiveAt,approveNow,action:record?(sending?'submit':'save'):'create',submitNow:!record&&sending,
   details:{...fields,benefits,title:(title?.trim()||'Borrador de '+(agreement?'convenio':'promoción')).slice(0,150),...(!carryArtwork?{artwork}:{})}});
 }
 return <form onSubmit={event=>{
  event.preventDefault();
  if(step===3)submit(true);
  else{
   const error=stepError(step,details,benefits,campaignName);
   if(error)setWarning(error);else go(step+1);
  }
 }}>
  <fieldset className="cv-form-fieldset" disabled={busy}>
   {revision&&<section className="cv-panel cv-plan">
    <strong>Modificación · Versión {record.current.number}</strong>
    <p>Los PDV conservan las condiciones anteriores mientras estén vigentes. Cada cambio requiere confirmación de TI y se aplica desde la fecha indicada.</p>
    <div className="cv-grid">
     <label>Motivo del cambio *<textarea required maxLength={600} rows={2} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Ej. Ampliar la promoción a tres locales de Quito"/></label>
     <label>Fecha y hora del cambio *<input required type="datetime-local" value={effectiveAt} onChange={e=>setEffectiveAt(e.target.value)}/><small>Hora de Ecuador continental. Revisa también la vigencia de cada beneficio.</small></label>
    </div>
   </section>}
   <ol className="cv-wizard-steps" aria-label="Pasos de la ficha">
    {steps.map((label,index)=><li key={label}><button type="button" aria-current={step===index?'step':undefined} disabled={index>furthest} onClick={()=>go(index)}>
     <span>{index<step?<Check size={15}/>:index+1}</span>{label}</button></li>)}
   </ol>
   <div className="cv-wizard-layout">
   <div className="cv-wizard-main">
   <h2 ref={heading} tabIndex={-1} className="cv-wizard-heading">{steps[step]}</h2>
   {warning&&<p className="cv-error" role="alert">{warning}</p>}
   {step===1&&campaignName&&<label className="cv-editor-title">Nombre de la campaña<input {...value('title')} maxLength={150} placeholder="Promociones Quito"/></label>}
   {step===1&&<label className="cv-editor-title">Cómo facturar en el POS <span className="cv-muted">(opcional · para todos los beneficios)</span><textarea {...value('checkoutGuide')} rows={3} maxLength={1600} placeholder="Escribe un paso por línea."/></label>}
   {step===1&&agreement&&<>
    <label className="cv-editor-title">Institución<input {...value('partner')} maxLength={120}/></label>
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
    {step===0&&<div className="cv-panel-head"><h3>{details.benefits.length>1?'Modalidades de la ficha':'Modalidad de facturación'}</h3>
     <button type="button" className="cv-button" disabled={details.benefits.length>=20} onClick={()=>set('benefits',[...details.benefits,{...emptyBenefit(),...scheduleOf(details.benefits[0])}])}><Plus size={16}/>Agregar beneficio</button></div>}
    {step===2&&details.benefits.length>1&&<button type="button" className="cv-button" onClick={()=>set('benefits',details.benefits.map(benefit=>({...benefit,...scheduleOf(details.benefits[0]),scheduled:details.benefits[0].scheduled})))}>Usar PDV y vigencia del primer beneficio</button>}
    {details.benefits.map((benefit,index)=><section className="cv-benefit-editor" key={benefit.id}>
     {(details.benefits.length>1||step===0)&&<div className="cv-panel-head"><h3>{benefits[index].title||'Beneficio '+(index+1)}</h3>{step===0&&<div className="cv-benefit-actions">
      <button type="button" className="cv-text-button" disabled={details.benefits.length>=20} onClick={()=>{
       const copy=duplicateBenefit(benefit,crypto.randomUUID());
       set('benefits',[...details.benefits.slice(0,index+1),copy,...details.benefits.slice(index+1)]);
      }}><Copy size={15}/>Duplicar beneficio</button>
      {details.benefits.length>1&&<button type="button" className="cv-icon-button" aria-label={'Quitar beneficio '+(index+1)} onClick={()=>set('benefits',details.benefits.filter(item=>item.id!==benefit.id))}><Trash2 size={16}/></button>}
     </div>}</div>}
     <BenefitEditor key={step} benefit={benefit} update={changes=>changeBenefit(benefit.id,changes)} directory={directory} coordinator={coordinator} requiresTitle={!agreement&&!campaignName} step={step} source={source} onNeedProducts={()=>setNeedsProducts(true)}/>
    </section>)}
   </section>
   {step===3&&<section className="cv-panel"><label>Observaciones<textarea {...value('notes')} maxLength={1500} rows={3}/></label></section>}
   </div>
   <StepPreview details={details} benefits={benefits} directory={directory}/>
   </div>
   <div className="cv-actions cv-save-bar">
    {step>0&&<button type="button" className="cv-button" onClick={()=>go(step-1)}><ArrowLeft size={16}/>Atrás</button>}
    <button type="button" className="cv-button" onClick={()=>submit(false)}>{busy?'Guardando…':'Guardar borrador'}</button>
    {coordinator&&revision&&step===3&&<button type="button" className="cv-button cv-primary" onClick={()=>submit(true,true)}>Guardar y aprobar cambio</button>}
    <button type="submit" className="cv-button cv-primary">{step===3?'Enviar a aprobación':<>Continuar<ArrowRight size={16}/></>}</button>
   </div>
  </fieldset>
 </form>;
}
