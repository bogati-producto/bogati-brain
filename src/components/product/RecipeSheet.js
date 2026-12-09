"use client";

import {useState} from 'react';
import Markdown from 'react-markdown';
import RecipePhotoField from './RecipePhotoField';
import {keyOf} from '../../lib/recipe-catalog.mjs';
import {historicalSale,marketPriceKey,recipeSaleMetrics,salesSummary} from '../../lib/recipe-workflow.mjs';
import {breakdownRows,presentationPack} from '../../lib/recipe-breakdown.mjs';
import {projectMarket} from '../../lib/material-hub.mjs';

const modes=[['servir','Para servir'],['pickup','Pickup'],['delivery','Para llevar']];
const units=['unidad','porción','g','kg','ml','L'];
const countryNames={EC:'Ecuador',US:'EE. UU.',ES:'España'};
const numberOrNull=value=>value===''?null:Number(value);
const textValue=value=>value??'';
const notes=(value,fallback)=><div className="rc-prose">{value?<Markdown>{value}</Markdown>:<p className="rc-muted">{fallback}</p>}</div>;
const preparationSteps=value=>value?.replace(/^(\s*\d+)\s*[.)]\s*-?\s+(?=\S)/gm,'$1. ');
const field=(label,control)=><label className="rc-field"><span>{label}</span>{control}</label>;

function EditGroup({title,section,values,recipe,save,busy,children}){
 const [draft,setDraft]=useState(values);
 const [reason,setReason]=useState('');
 const [baseline,setBaseline]=useState(values);
 const [savedOnce,setSavedOnce]=useState(false);
 const dirty=JSON.stringify(draft)!==JSON.stringify(baseline);
 async function submit(event){
  event.preventDefault();
  const next=await save({type:'saveRecipeSection',id:recipe.id,section,values:draft,reason});
  if(!next)return;
  const saved=next.recipes.find(item=>item.id===recipe.id);
  const updated=Object.fromEntries(Object.keys(draft).map(key=>[key,saved[key]??draft[key]]));
  setDraft(updated);setBaseline(updated);setReason('');setSavedOnce(true);
 }
 return <section className="rc-card recipe-sheet-group">
  <h2>{title}</h2>
  <form onSubmit={submit}><fieldset disabled={busy}>
   {children(draft,(key,value)=>setDraft(previous=>({...previous,[key]:value})))}
   {dirty&&field('Motivo del cambio',<input value={reason} onChange={event=>setReason(event.target.value)} required maxLength={1000}/>)}
   <button type="submit" className="rc-primary" disabled={!dirty||busy}>Guardar {title.toLowerCase()}</button>
   {savedOnce&&!dirty&&<small role="status" className="recipe-sheet-saved">Guardado en el borrador</small>}
  </fieldset></form>
 </section>;
}

function ReadGroup({title,children}){
 return <section className="rc-card recipe-sheet-group"><h2>{title}</h2>{children}</section>;
}

function SearchComponent({options,onSelect,label}){
 const [query,setQuery]=useState('');
 const matches=query.trim()?options.filter(item=>keyOf(item.name).includes(keyOf(query))).slice(0,8):[];
 return <div className="recipe-component-search">
  {field(label,<input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Escribe un nombre…"/>)}
  {query.trim()&&<ul>{matches.length?matches.map(item=><li key={item.key}><button type="button" onClick={()=>{onSelect(item);setQuery('');}}>{item.name} <small>· {item.unit}</small></button></li>):<li>Sin coincidencias</li>}</ul>}
 </div>;
}

function IngredientFields({draft,set,options}){
 return <>
  {draft.ingredients.map((row,index)=><div className="draft-ingredient" key={row.id}>
   <span>{row.name} <small>{row.unit}</small></span>
   <input type="number" min="0.000001" step="any" required aria-label={'Cantidad de '+row.name} value={row.quantity} onChange={event=>set('ingredients',draft.ingredients.map((item,i)=>i===index?{...item,quantity:event.target.value===''?'':Number(event.target.value)}:item))}/>
   <button type="button" aria-label={'Quitar '+row.name} onClick={()=>set('ingredients',draft.ingredients.filter((_,i)=>i!==index))}>×</button>
  </div>)}
  <SearchComponent options={options} label="Añadir materia prima o lista" onSelect={item=>set('ingredients',[...draft.ingredients,{id:crypto.randomUUID(),name:item.name,unit:item.unit,[item.field]:item.id,quantity:1}])}/>
 </>;
}

function PackField({label,id,options,onChange,allowNone=false}){
 const existing=options.find(item=>item.id===id);
 return <div className="recipe-pack-field">
  <strong>{label}</strong>
  <p>{existing?.name||(id===null&&allowNone?'Sin empaque':'Por definir')}</p>
  <SearchComponent label={'Buscar lista · '+label} options={options} onSelect={item=>onChange(item.id)}/>
  {id!==undefined&&<button type="button" className="rc-link" onClick={()=>onChange(undefined)}>Quitar asignación</button>}
  {allowNone&&id!==null&&<button type="button" className="rc-link" onClick={()=>onChange(null)}>Marcar sin empaque</button>}
 </div>;
}

function CommercialFields({state,recipe,market,mode,editable,save,busy,lists}){
 const primary=marketPriceKey(market)===marketPriceKey(recipe.market);
 const saved=recipe.marketPrices?.[marketPriceKey(market)]?.modes?.[mode];
 const summary=salesSummary(state,recipe,mode,market);
 const [pvp,setPvp]=useState(saved?.pvp??(summary.legacyPrice?summary.pvp:''));
 const [tax,setTax]=useState(saved?.priceIncludesTax===true?'included':saved?.priceIncludesTax===false?'excluded':'');
 const [rate,setRate]=useState(saved?.taxRate??'');
 const [packId,setPackId]=useState(saved?.packId);
 const [packCost,setPackCost]=useState(saved?.packPricing?.cost??'');
 const [packPvp,setPackPvp]=useState(saved?.packPricing?.pvp??'');
 const [packCode,setPackCode]=useState(saved?.packPricing?.code??'');
 const [reason,setReason]=useState('');
 const fingerprint=JSON.stringify([pvp,tax,rate,packId,packCost,packPvp,packCode]);
 const [baseline,setBaseline]=useState(fingerprint);
 const [savedOnce,setSavedOnce]=useState(false);
 const changed=baseline!==fingerprint;
 const historical=historicalSale(recipe,summary,market,mode);
 const metrics=recipeSaleMetrics(recipe,summary,market,mode);
 const money=(value,digits=2)=>value==null?'—':new Intl.NumberFormat('es-EC',{style:'currency',currency:market.country==='ES'?'EUR':'USD',minimumFractionDigits:digits,maximumFractionDigits:digits}).format(value);
 const showPackPricing=!summary.linkedPackPricing&&(mode==='delivery'||Boolean(saved?.packPricing));
 async function submit(event){
  event.preventDefault();
  const packPricing=showPackPricing?{cost:numberOrNull(packCost),pvp:numberOrNull(packPvp),code:packCode.trim()}:undefined;
  const next=await save({type:'setRecipeCommercial',id:recipe.id,...market,mode,pvp:numberOrNull(pvp),priceIncludesTax:tax===''?null:tax==='included',taxRate:tax==='included'?numberOrNull(rate):null,...(!primary?{packId,clearPack:packId===undefined}:{}),packPricing,reason});
  if(next){setBaseline(fingerprint);setReason('');setSavedOnce(true);}
 }
 return <>
  <dl className="recipe-sheet-metrics">
   <div><dt>{summary.legacyPrice?'PVP histórico':'PVP'}</dt><dd>{money(summary.pvp)}</dd></div>
   <div><dt>{metrics.costLabel}</dt><dd>{money(metrics.cost)}</dd></div>
   <div><dt>{metrics.profitLabel}</dt><dd>{money(metrics.profit)}</dd></div>
   <div><dt>{metrics.marginLabel}</dt><dd>{metrics.margin==null?'—':metrics.margin.toFixed(1)+' %'}</dd></div>
  </dl>
  {historical?.total!=null&&metrics.costLabel!=='Costo histórico'&&<p className="rc-muted">Costo en la ficha histórica · {money(historical.total)}</p>}
  {historical?.commercialConflict&&<p className="rc-muted">La ficha histórica tiene cifras de rentabilidad pendientes de conciliar con el PVP.</p>}
  {(summary.packPerUnit!=null||summary.packPvp!=null)&&<dl className="recipe-sheet-metrics">
   <div><dt>Pack{saved?.packPricing?.code?' · '+saved.packPricing.code:''}</dt><dd>{summary.packPerUnit==null?'Pendiente':money(summary.packPerUnit,4)} <small>costo PDV sin IVA</small></dd></div>
   <div><dt>PVP del pack con IVA</dt><dd>{money(summary.packPvp)}</dd></div>
  </dl>}
  {summary.legacyPrice&&<p className="rc-muted">Confirma el PVP y sus impuestos para calcular el margen vigente.</p>}
  {saved?.pvp!=null&&summary.net==null&&<p className="rc-muted">Indica si el PVP incluye IVA para calcular el margen.</p>}
  {recipe.type==='venta'&&summary.pvp==null&&<p className="rc-muted">{recipe.availableSaleModes&&!recipe.availableSaleModes.includes(mode)?'Esta presentación no se ofrece.':'Falta el PVP de esta presentación para calcular su margen habitual.'}</p>}
  {summary.basePerUnit!=null&&summary.perUnit==null&&summary.missing.length===0&&<p className="rc-muted">Confirma el empaque de esta presentación para calcular el costo por venta.</p>}
  {summary.missing.length>0&&<p className="rc-muted">Revisa precio o vínculo en Materia Prima: {summary.missing.join(', ')}.</p>}
  {editable&&<form onSubmit={submit}><fieldset disabled={busy}>
   {!primary&&<PackField label="Empaque local" id={packId} options={lists} onChange={setPackId} allowNone/>}
   <div className="rc-form-pair">
    {field('PVP',<input type="number" min="0" step="0.01" value={pvp} onChange={event=>setPvp(event.target.value)}/>)}
    {field('Impuestos',<select value={tax} onChange={event=>setTax(event.target.value)}><option value="">Por definir</option><option value="excluded">No incluidos en el PVP</option><option value="included">Incluidos en el PVP</option></select>)}
    {tax==='included'&&field('Tasa incluida (%)',<input type="number" min="0" max="100" step="any" required={pvp!==''} value={rate} onChange={event=>setRate(event.target.value)}/>)}
   </div>
   {showPackPricing&&<div className="rc-form-pair">
    {field('Código del envase',<input maxLength={40} value={packCode} onChange={event=>setPackCode(event.target.value)}/>)}
    {field('Costo del envase al PDV sin IVA',<input type="number" min="0" step="0.0001" value={packCost} onChange={event=>setPackCost(event.target.value)}/>)}
    {field('PVP del envase con IVA',<input type="number" min="0" step="0.01" value={packPvp} onChange={event=>setPackPvp(event.target.value)}/>)}
   </div>}
   {changed&&field('Motivo del cambio',<input required maxLength={1000} value={reason} onChange={event=>setReason(event.target.value)}/>)}
   <button type="submit" className="rc-primary" disabled={!changed||busy}>Guardar precio</button>
   {savedOnce&&!changed&&<small role="status" className="recipe-sheet-saved">Precio guardado para esta presentación</small>}
  </fieldset></form>}
 </>;
}

function AddLocation({onSelect}){
 const [open,setOpen]=useState(false);
 if(!open)return <button type="button" className="rc-link" onClick={()=>setOpen(true)}>＋ Agregar ubicación</button>;
 return <form className="recipe-location-form" onSubmit={event=>{
  event.preventDefault();
  const data=new FormData(event.currentTarget);
  const country=data.get('country');
  const region=String(data.get('region')||'').trim(),city=String(data.get('city')||'').trim();
  if(country==='US'&&!region&&!city)return;
  onSelect(country==='US'?{country,region,city}:{country,region:'',city:''});
  setOpen(false);
 }}>
  <LocationFields/>
  <button type="submit" className="rc-button">Usar ubicación</button>
  <button type="button" className="rc-link" onClick={()=>setOpen(false)}>Cancelar</button>
 </form>;
}

function LocationFields(){
 const [country,setCountry]=useState('US');
 return <div className="rc-form-pair">
  {field('País',<select name="country" value={country} onChange={event=>setCountry(event.target.value)}>{Object.entries(countryNames).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>)}
  {country==='US'&&<>{field('Estado',<input name="region" maxLength={100}/>)}{field('Ciudad o franquicia',<input name="city" maxLength={100}/>)}</>}
 </div>;
}

function MaterialBreakdown({rows,openRecipe,showCosts=false}){
 return <ul className="recipe-breakdown">{rows.map((row,index)=><li key={row.id??index}>
  {row.children.length?<details><summary><span>{row.nestedName||row.name}</span><b>{row.quantity} {row.unit}</b></summary>
   <small className="rc-muted">Cantidades de la receta vinculada</small>
   <MaterialBreakdown rows={row.children} showCosts={showCosts} openRecipe={openRecipe}/>
   {row.baseId&&openRecipe&&<button type="button" className="rc-link" onClick={()=>openRecipe(row.baseId)}>Abrir {row.nestedName}</button>}
  </details>:<div><span>{row.name}</span><b>{row.quantity} {row.unit}</b></div>}
  {showCosts&&row.cost!=null&&<small className="rc-muted">Subtotal {row.cost.toLocaleString('es-EC',{maximumFractionDigits:4,minimumFractionDigits:2})}</small>}
 </li>)}</ul>;
}

export default function RecipeSheet({state,recipe,editable,editor,save,busy,openRecipe,market,mode,onMarketChange}){
 const lists=[...state.recipes.filter(item=>item.id!==recipe.id&&!item.catalogHidden&&item.yieldQuantity>0).map(item=>({id:item.id,key:'list:'+item.id,name:item.name,unit:item.yieldUnit,field:'baseId'})),...state.packs.filter(item=>!item.migratedToLdm).map(item=>({id:item.id,key:'pack:'+item.id,name:item.name,unit:'unidad',field:'packId'}))];
 const options=[...state.materials.filter(item=>!item.archived).map(item=>({id:item.id,key:'material:'+item.id,name:item.name,unit:item.unit,field:'materialId'})),...lists];
 const common={recipe,save,busy};
 const selectedMarket=market||recipe.market||{country:'EC'};
 const primary=marketPriceKey(selectedMarket)===marketPriceKey(recipe.market);
 const ingredientRows=breakdownRows(state,recipe);
 const packContext=editor&&state.hubVersion?projectMarket(state,{...selectedMarket,localOnly:!primary}):state;
 return <div className="recipe-sheet">
  <div className="rc-quick-grid">
   {editable?<EditGroup {...common} title="Ingredientes" section="ingredients" values={{ingredients:recipe.ingredients}}>{(draft,set)=><IngredientFields draft={draft} set={set} options={options}/>}</EditGroup>:<ReadGroup title="Ingredientes">{ingredientRows.length?<MaterialBreakdown rows={ingredientRows} openRecipe={openRecipe}/>:<p className="rc-muted">Ingredientes por incorporar.</p>}</ReadGroup>}
   {editable?<EditGroup {...common} title="Preparación" section="preparation" values={{preparation:recipe.preparation||''}}>{(draft,set)=>field('Pasos de preparación',<textarea rows={8} value={draft.preparation} maxLength={20000} onChange={event=>set('preparation',event.target.value)}/>)}</EditGroup>:<ReadGroup title="Preparación">{notes(preparationSteps(recipe.preparation),'Preparación por incorporar.')}</ReadGroup>}
  </div>
  {editable&&primary?<EditGroup {...common} title="Presentación" section="presentation" values={{presentation:recipe.presentation||'',packIds:recipe.packIds||{}}}>{(draft,set)=><>
   {field('Servicio y conservación',<textarea rows={3} maxLength={5000} value={draft.presentation} onChange={event=>set('presentation',event.target.value)}/>)}
   {recipe.type==='venta'&&<div className="recipe-presentation-grid">{modes.map(([id,label])=><PackField key={id} label={label} id={draft.packIds[id]} options={lists} allowNone onChange={value=>set('packIds',{...draft.packIds,[id]:value})}/>)}</div>}
  </>}</EditGroup>:primary&&recipe.presentation&&<ReadGroup title="Presentación">{notes(recipe.presentation,'')}</ReadGroup>}
  {recipe.type==='venta'&&<ReadGroup title="Packs por presentación">
   <div className="recipe-presentation-grid">{modes.map(([id,label])=>{
    const {id:link,list,available}=presentationPack(state,recipe,selectedMarket,id);
    const cost=editor&&available&&list?salesSummary(state,recipe,id,selectedMarket).packPerUnit:null;
    return <article key={id} className="recipe-presentation-card">
     <h3>{label}</h3>
     {!available?<p>No se ofrece</p>:list?<><strong className="recipe-pack-name">{list.name}</strong>
      <MaterialBreakdown rows={breakdownRows(packContext,list,{mode:id,costs:editor})} showCosts={editor} openRecipe={openRecipe}/>
      {editor&&<small>Costo del pack {cost==null?'pendiente':new Intl.NumberFormat('es-EC',{style:'currency',currency:selectedMarket.country==='ES'?'EUR':'USD',maximumFractionDigits:4}).format(cost)}</small>}
     </>:<p>{link===null?'Sin pack adicional':'Pack por definir'}</p>}
    </article>;
   })}</div>
  </ReadGroup>}
  {editor&&<div className="rc-quick-grid">
   {editable?<EditGroup {...common} title="Rendimiento y costeo" section="yield" values={{yieldQuantity:recipe.yieldQuantity??null,yieldUnit:recipe.yieldUnit||'unidad',merma:recipe.merma??null,mermaMethod:recipe.mermaMethod??null,costErrorPercent:recipe.costErrorPercent??null}}>{(draft,set)=><div className="rc-form-pair">
    {field('Cantidad que rinde',<input type="number" min="0.000001" step="any" value={textValue(draft.yieldQuantity)} onChange={event=>set('yieldQuantity',numberOrNull(event.target.value))}/>)}
    {field('Unidad',<select value={draft.yieldUnit} onChange={event=>set('yieldUnit',event.target.value)}>{units.map(unit=><option key={unit}>{unit}</option>)}</select>)}
    {draft.mermaMethod!=='ajuste'&&field('Merma física (%)',<input type="number" min="0" max="99" step="any" value={textValue(draft.merma)} onChange={event=>set('merma',numberOrNull(event.target.value))}/>)}
    {field('Método de merma',<select value={textValue(draft.mermaMethod)} onChange={event=>set('mermaMethod',event.target.value||null)}><option value="">Por confirmar</option><option value="ajuste">Incluida en el ajuste de costeo</option><option value="recargo">Recargo sobre el costo</option><option value="rendimiento">Pérdida de rendimiento</option></select>)}
    {field('Ajuste de costeo (%)',<input type="number" min="0" max="99" step="any" value={textValue(draft.costErrorPercent)} onChange={event=>set('costErrorPercent',numberOrNull(event.target.value))}/>)}
   </div>}</EditGroup>:<ReadGroup title="Rendimiento y costeo"><p>{recipe.yieldQuantity==null?'Rendimiento por confirmar':recipe.yieldQuantity+' '+recipe.yieldUnit}</p><p>Merma {recipe.mermaMethod==='ajuste'?'incluida en el ajuste de costeo':recipe.merma==null?'por confirmar':recipe.merma+' %'}</p><p>Ajuste de costeo {recipe.costErrorPercent==null?'por confirmar':recipe.costErrorPercent+' %'}</p>{recipe.official?.total!=null&&<small className="rc-muted">Costo en la ficha histórica: {new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD'}).format(recipe.official.total)}</small>}</ReadGroup>}
   {editable?<EditGroup {...common} title="Datos de la receta" section="identity" values={{name:recipe.name,categoryId:recipe.categoryId,type:recipe.type,tags:recipe.tags||[],media:recipe.media||[]}}>{(draft,set)=><>
    {field('Nombre',<input value={draft.name} required maxLength={200} onChange={event=>set('name',event.target.value)}/>)}
    {field('Categoría',<select value={draft.categoryId||''} required onChange={event=>set('categoryId',event.target.value)}><option value="">Seleccionar</option>{state.categories.filter(item=>!item.archived).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select>)}
    {field('Venta al cliente',<select value={draft.type} onChange={event=>set('type',event.target.value)}><option value="venta">Sí</option><option value="base">No</option></select>)}
    {field('Etiquetas separadas por comas',<input value={draft.tags.join(',')} onChange={event=>set('tags',event.target.value.split(','))}/>)}
    <RecipePhotoField photo={draft.media.find(item=>item.type==="image")} onChange={photo=>set("media",photo?[photo,...draft.media.filter(item=>item.type!=="image")]:draft.media.filter(item=>item.type!=="image"))}/>
    {draft.media.map((item,index)=>item.type!=="image"&&<div key={index} className="draft-media-row"><select aria-label={'Tipo de enlace '+(index+1)} value={item.type} onChange={event=>set('media',draft.media.map((link,i)=>i===index?{...link,type:event.target.value}:link))}><option value="video">Video</option><option value="link">Enlace</option></select><input type="url" required aria-label={'Enlace '+(index+1)} value={item.url} onChange={event=>set('media',draft.media.map((link,i)=>i===index?{...link,url:event.target.value}:link))}/><button type="button" onClick={()=>set('media',draft.media.filter((_,i)=>i!==index))}>Quitar</button></div>)}
    <button type="button" className="rc-link" disabled={draft.media.filter(item=>item.type!=="image").length>=5} onClick={()=>set('media',[...draft.media,{type:'link',url:''}])}>Añadir enlace</button>
   </>}</EditGroup>:<ReadGroup title="Datos de la receta"><p>{recipe.name} · {recipe.category}</p><p>{recipe.type==='venta'?'Producto de venta':'Lista reutilizable'}</p>{Boolean(recipe.tags?.length)&&<p>{recipe.tags.join(' · ')}</p>}{recipe.media?.filter(link=>link.type!=="image").map(link=><a key={link.url} href={link.url} target="_blank" rel="noreferrer">{link.type==='image'?'Ver foto':link.type==='video'?'Ver video':'Abrir enlace'}</a>)}</ReadGroup>}
  </div>}
  {editor&&recipe.costReferenceNote&&<ReadGroup title="Nota de costeo"><p>{recipe.costReferenceNote}</p></ReadGroup>}
  {editor&&(recipe.type==='venta'||recipe.packPresentation)&&<section id="recipe-commercial" className="rc-card recipe-sheet-group">
   <h2>Precios e impuestos</h2>
   {editable&&<AddLocation onSelect={onMarketChange}/>}
   {selectedMarket.country==='US'&&!selectedMarket.city&&!selectedMarket.region?<p>Selecciona una franquicia en la cabecera.</p>:<>
    <p className="recipe-sheet-context">{[countryNames[selectedMarket.country],selectedMarket.city||selectedMarket.region,modes.find(([id])=>id===mode)?.[1]].filter(Boolean).join(' · ')}</p>
    <CommercialFields key={marketPriceKey(selectedMarket)+':'+mode} state={state} recipe={recipe} market={selectedMarket} mode={recipe.packPresentation?'servir':mode} editable={editable} save={save} busy={busy} lists={lists.filter(item=>item.field==='baseId')}/>
   </>}
  </section>}
 </div>;
}
