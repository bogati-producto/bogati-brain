"use client";

import {useState} from 'react';
import {marketPriceKey,recipeSaleMetrics,salesSummary} from '../../lib/recipe-workflow.mjs';

const countries=[['EC','🇪🇨','Ecuador'],['US','🇺🇸','EE. UU.'],['ES','🇪🇸','España']];
const modes=[['servir','Para servir'],['pickup','Pickup'],['delivery','Para llevar']];
const defaultUS=[
 {country:'US',region:'Minnesota',city:''},
 ...['Waterbury','Orange','Plainfield'].map(city=>({country:'US',region:'',city})),
];
const locationLabel=location=>location.label?.replace(/^EE\. UU\. · /,'')||[location.city,location.region].filter(Boolean).join(' · ');

export default function RecipePriceHeader({state,recipe,selectedMarket,onMarketChange,onModeChange,showCosts=true}){
 const primary=recipe.market||{country:'EC'};
 const [mode,setMode]=useState('servir');
 const [usOpen,setUSOpen]=useState(false);
 const country=(selectedMarket||primary).country;
 const usKey=country==='US'?marketPriceKey(selectedMarket||primary):'';
 const localOffers=state.materials.flatMap(item=>item.offers||[]).filter(offer=>offer.country==='US'&&offer.active!==false&&(offer.city||offer.region));
 const locations=[...localOffers.map(({country,region,city})=>({country,region,city})),...(state.commercialLocations||[]),...Object.values(recipe.marketPrices||{}),primary,...(selectedMarket?[selectedMarket]:[])];
 const configuredUS=locations.filter(location=>location.country==='US'&&(location.region||location.city));
 const defaults=defaultUS.filter(location=>!configuredUS.some(saved=>(location.city?saved.city:saved.region)?.toLowerCase()===(location.city||location.region).toLowerCase()));
 const usLocations=[...new Map([...defaults,...configuredUS].map(location=>[marketPriceKey(location),location])).values()];
 const market=country==='US'?usLocations.find(location=>marketPriceKey(location)===usKey):locations.find(location=>location.country===country)||{country};
 const sellable=recipe.type!=='base';
 const summary=market?salesSummary(state,recipe,sellable?mode:'base',market):null;
 const metrics=recipeSaleMetrics(recipe,summary,market,mode);
 const money=value=>value==null?'—':new Intl.NumberFormat('es-EC',{style:'currency',currency:country==='ES'?'EUR':'USD'}).format(value);

 return <section className="recipe-price-header" aria-label="Precio y costo de la receta">
  {sellable&&<div className="recipe-price-main"><strong>{money(summary?.pvp)}</strong><small>{summary?.legacyPrice?'PVP histórico':summary?.pvp==null?'PVP por definir':'PVP'}</small></div>}
  {showCosts&&<dl className="recipe-price-metrics">
   <div><dt>{sellable?metrics.costLabel:'Costo por unidad'}</dt><dd>{money(metrics.cost)}</dd></div>
   {sellable&&<div><dt>{metrics.marginLabel}</dt><dd>{metrics.margin==null?'—':new Intl.NumberFormat('es-EC',{maximumFractionDigits:1}).format(metrics.margin)+' %'}</dd></div>}
  </dl>}
  <div className="recipe-price-selectors">
   <div role="group" aria-label="País">{countries.map(([id,flag,label])=>id==='US'?(
    <div className="recipe-us-picker" key={id} onKeyDown={event=>{if(event.key==='Escape'&&usOpen){event.preventDefault();event.currentTarget.querySelector('button')?.focus();setUSOpen(false);}}} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setUSOpen(false);}}>
     <button type="button" aria-pressed={country===id} aria-expanded={usOpen} onClick={()=>setUSOpen(!usOpen)}><span aria-hidden="true">{flag}</span> {label}{country===id&&market? ' · '+locationLabel(market):''} <span aria-hidden="true">▾</span></button>
     {usOpen&&<div className="recipe-us-options" role="group" aria-label="Franquicias de EE. UU.">{usLocations.map(location=>{const key=marketPriceKey(location);return <button type="button" key={key} aria-pressed={country==='US'&&usKey===key} onClick={event=>{event.currentTarget.closest('.recipe-us-picker')?.querySelector('button')?.focus();onMarketChange?.(location);setUSOpen(false);}}>{locationLabel(location)}</button>;})}</div>}
    </div>
   ):<button type="button" key={id} aria-pressed={country===id} onClick={()=>{onMarketChange?.(locations.find(location=>location.country===id)||{country:id});setUSOpen(false);}}><span aria-hidden="true">{flag}</span> {label}</button>)}</div>
   {sellable&&<select aria-label="Presentación" value={mode} onChange={event=>{setMode(event.target.value);onModeChange?.(event.target.value);}}>{modes.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>}
  </div>
 </section>;
}
