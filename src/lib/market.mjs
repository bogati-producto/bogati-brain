import {ecuadorVat} from './convenio-costing.mjs';
export const norm=x=>String(x||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export const months='Ene Feb Mar Abr May Jun Jul Ago Sep Oct Nov Dic'.split(' ');
export function parseRows(rows){
 const [head,...body]=rows, cols=['Año','Año Mes','Ciudad','Bodega','Producto Menú','Categoría Menú','Ventas','Unidades','Tipo Análisis'].map(h=>head.findIndex(x=>norm(x)===norm(h)));
 if(cols.slice(0,8).includes(-1))throw Error('Revisa las columnas del archivo de ventas.');
 const data={};
 body.forEach((row,i)=>{
  if(!row.some(x=>String(x??'').trim()))return;
  const [year,date,city,store,name,category,sales,units,type]=cols.map(j=>String(row[j]??'').trim());
  const m=Number(date.slice(-2)),v=Number(sales.replace(',','.'));
  if(year!=='2026'||!/^2026-(0[1-9]|1[012])$/.test(date)||!store||!name||!sales||!Number.isFinite(v)||v<0||!Number.isSafeInteger(+units)||+units<=0)throw Error('Revisa la fila '+(i+2)+' de ventas 2026.');
  (data[m]??=[]).push([store,city,name,category||'Sin categoría',Math.round(v*100),+units,type]);
 });
 return data;
}
export function pack(data){
 const strings=[],map=new Map(),id=x=>{if(!map.has(x)){map.set(x,strings.length);strings.push(x)}return map.get(x)};
 const rows=[];
 for(const [m,list] of Object.entries(data))for(const [store,city,name,category,cents,units,type] of list)rows.push([+m,id(store),id(city),id(name),id(category),cents,units,id(type)]);
 return {strings,rows};
}
export function unpack({strings:s,rows}){
 const result={};
 for(const [m,a,b,c,d,v,n,t] of rows)(result[m]??=[]).push([s[a],s[b],s[c],s[d],v,n,s[t]]);
 return result;
}
export function indexSales(data,products){
 const exact=new Map(products.map(p=>[norm(p.name),p])),directory=new Map(data.directory.map(p=>[norm(p.name),p]));
 const places=new Map(),names=new Map(),byId=new Map(products.map(p=>[p.id,p])),byStore=new Map(data.directory.map(p=>[p.id,p]));
 const s=data.strings;
 const excluded=new Set((data.excluded||[]).map(norm));
 const labels=new Map(Object.entries(data.labels||{}).map(([name,label])=>[norm(name),label]));
 const sites=new Map(data.directory.filter(p=>p.city&&p.province).map(p=>[norm(p.city),p.province]));
 const skip=new Set(s.map((v,i)=>excluded.has(norm(v))?i:-1));
 const rows=data.rows.map(([m,a,b,c,d,v,n,t],sourceIndex)=>{
  if(skip.has(c))return null;
  const k=a+'-'+b;
  if(!places.has(k)){
   const local=byStore.get(data.stores[s[a]])||directory.get(norm(s[a]));
   const mobile=local?.format==='Móvil';
   places.set(k,{id:local?.id||k,key:mobile?local.id+'@'+s[b]:local?.id||k,inactive:local?.inactive,mobile,name:local?.name||s[a],source:s[a],city:local?.city||s[b],province:local?.province||(mobile&&sites.get(norm(s[b])))||'Sin provincia',linked:!!local});
  }
  if(!names.has(s[c]))names.set(s[c],byId.get(data.links[s[c]])||exact.get(norm(labels.get(norm(s[c]))||s[c])));
  const product=names.get(s[c]);
  return {sourceIndex,m,place:places.get(k),name:product?.name||labels.get(norm(s[c]))||s[c],product,category:s[d],sales:v,units:n,type:s[t]};
 }).filter(Boolean);
 return {rows,names,places:[...new Map([...places.values()].map(p=>[p.key,p])).values()].sort((a,b)=>a.name.localeCompare(b.name))};
}
export function aggregate(rows,selection,start,end,type=''){
 const selected=new Set(selection),stores=new Set(),exposure=new Set(),products=new Map(),categories=new Map(),months=new Set();
 let units=0,sales=0;
 for(const r of rows){
  const {m,place,name,product,category}=r;
  if(m<start||m>end||selected.size&&!selected.has(place.key)||type&&r.type!==type)continue;
  months.add(m);stores.add(place.id);exposure.add(place.id+'/'+m);
  units+=r.units;sales+=r.sales;
  if(!products.has(name))products.set(name,{name,product,category,units:0,sales:0,monthly:{}});
  const item=products.get(name),mo=item.monthly[m]??={units:0,sales:0};
  if(!categories.has(category))categories.set(category,{name:category,units:0,sales:0});
  for(const o of [item,mo,categories.get(category)]){o.units+=r.units;o.sales+=r.sales}
 }
 const list=[...products.values()].sort((a,b)=>b.units-a.units);
 list.forEach((p,i)=>{
  p.rank=i+1;
  const {pvp,cost}=p.product?.modes.servir||{};
  if(pvp>0&&cost!=null){p.profit=pvp/(1+ecuadorVat)-cost;p.margin=p.profit*100*(1+ecuadorVat)/pvp}
 });
 return {list,products,units,sales,stores:stores.size,exposure:exposure.size,months,categories:[...categories.values()].sort((a,b)=>b.units-a.units)};
}
export function requiredCombos(normal,promo,n){
 if(!(normal>0&&promo>0&&n>0))return null;
 return Math.ceil(normal*n/promo-1e-9);
}
