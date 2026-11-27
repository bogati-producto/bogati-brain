import {seedPacks} from './recipe-packs.mjs';
import {projectMarket} from './material-hub.mjs';
export const keyOf=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const slug=s=>keyOf(s).replaceAll(' ','-');
const clean=s=>s.replaceAll('**','').trim();
const decimal=s=>{const m=clean(s).replaceAll('$','').match(/-?\d+(?:[.,]\d+)?/);return m?Number(m[0].replace(',','.')):null;};
const quantity=s=>s.includes('/')?s.split('/').map(Number).reduce((a,b)=>a/b):Number(s.replace(',','.'));
const unitOf=s=>/gram|^g$/i.test(s)?'g':/mililit|^ml$/i.test(s)?'ml':/porcion/i.test(keyOf(s))?'porción':/unidad/i.test(s)?'unidad':keyOf(s);
const packaging=s=>/servilleta|vaso|tapa|envase|funda|kit |sorbete|sticker|plastico|tarrina|paleta degustacion/.test(keyOf(s));
const canonical=s=>s.replace(/\s*\(Cód\.[^)]+\)/gi,'').replace(/\s*\(sabor\s*\d\)/gi,'').replace(/\s+sabor\s*\d/gi,'').replace(/servilleta bogati/i,'Servilleta').trim();
const costKey=s=>keyOf(s).replace(/\bde\b/g,'').replace(/\bbogati\b/g,'').replace(/\s+/g,' ').trim();
function sections(content){return [...content.matchAll(/^### RECETA No\.\s*(\d+)\s*-\s*(.+)\r?$/gm)].map((m,i,all)=>({number:m[1],name:m[2].replace(/\s*\(Categoría:.*$/,'').trim(),content:content.slice(m.index,all[i+1]?.index??content.length),category:content.slice(0,m.index).match(/## CATEGORÍA: ([^\r\n]+)/g)?.at(-1)?.split(': ')[1]||'Otros'}));}
function preparationOf(content){
 return content.split(/^\*\*2\.\s+PREPARACI[ÓO]N(?: PARA SERVIR)?\*\*\s*$/im)[1]?.split(/^\*\*\d+\.\s+|^---\s*$/m)[0]?.trim()||'';
}
function parseIngredient(line){
 const m=line.match(/^\* ([^:]+):\s*([\d.,]+(?:\/\d+)?)\s+([^($=]+)(?:\([^)]*\))?\s*(?:=\s*\$([\d.,]+))?/);
 if(!m)return null;
 const unit=unitOf(m[3].trim());
 const issue=/^a\s+\d/.test(m[3].trim())?'Cantidad en rango; confirmar una cantidad antes de costear.':!['g','ml','unidad','porción'].includes(unit)||m[3].includes('/')?'Unidad por confirmar y convertir.':null;
 return {name:m[1].trim(),quantity:quantity(m[2]),unit,subtotal:m[4]?decimal(m[4]):null,raw:line,issue};
}
export function buildRecipeCatalog(nodes){
 const costFile='finanzas/fichas_tecnicas_costos_recetas.md',costDoc=nodes.find(n=>n.id===costFile)?.content||'';
 const summaries=costDoc.split('\n').filter(l=>/^\| \*\*\d/.test(l)).map(l=>l.split('|').slice(1,-1).map(clean)).map(c=>({number:c[0],category:c[1],name:c[2],raw:decimal(c[c.length===9?3:4]),waste:decimal(c[c.length===9?4:5]),total:decimal(c[c.length===9?5:6]),pvp:c.length===9?decimal(c[6]):null,profit:c.length===9?decimal(c[7]):null,margin:c.length===9?decimal(c[8]):null,yield:c.length===8?c[3]:'Sin rendimiento explícito',source:costFile}));
 const details=sections(costDoc);
 const recipes=[],usedSummaries=new Set();
 for(const node of nodes.filter(n=>/^procesos\/recetas.*\.md$/.test(n.id)))for(const section of sections(node.content)){
  const summary=summaries.find(s=>costKey(s.name)===costKey(section.name)&&(s.number===section.number||keyOf(s.name)==='michelado'));
  if(summary)usedSummaries.add(summary);
  const detail=details.find(s=>costKey(s.name)===costKey(section.name));
  const prepIngredients=section.content.split('**2.')[0].split('\n').map(parseIngredient).filter(Boolean);
  const costIngredients=detail?.content.split('\n').filter(l=>/^\* /.test(l)&&!l.startsWith('* **')).map(l=>parseIngredient(l)||{name:l.replace(/^\* /,''),quantity:1,unit:'por validar',subtotal:null,raw:l,issue:'Cantidad y unidad no interpretadas; vincular manualmente.'})||[];
  recipes.push({id:`rec-${slug(section.name)}`,name:section.name,number:section.number,category:summary?.category||section.category,type:/masa|premezcla|crema$|mayonesa/.test(keyOf(section.name))?'base':'venta',ingredients:costIngredients.length?costIngredients:prepIngredients,prepIngredients,preparation:preparationOf(section.content),presentation:section.content.split('**3. PRESENTACIÓN**')[1]?.replace(/\n---\s*$/,'').trim()||'',source:node.id,sourceDate:'2026-09-14',costSource:summary?.source||null,costDate:summary?'2026-09-19':null,official:summary||null,merma:summary?.waste??null,mermaMethod:null,pvp:summary?.pvp??null,yieldLabel:summary?.yield||'Sin rendimiento explícito',yieldQuantity:null,yieldUnit:null,approved:null,packIds:{},notes:costIngredients.length?'El desglose de costes y la preparación son fuentes distintas; revisa sus cantidades.':'Precios por ingrediente pendientes de validación.'});
 }
 for(const s of summaries)if(!usedSummaries.has(s))recipes.push({id:`cost-${s.number}-${slug(s.name)}`,name:s.name,number:s.number,category:s.category,type:/masa|premezcla/.test(keyOf(s.name))?'base':'venta',ingredients:[],prepIngredients:[],preparation:'',presentation:'',source:costFile,sourceDate:'2026-09-19',costSource:costFile,costDate:'2026-09-19',official:s,merma:s.waste,mermaMethod:null,pvp:s.pvp,yieldLabel:s.yield,yieldQuantity:null,yieldUnit:null,approved:null,packIds:{},notes:'Ficha resumida: falta vincular o incorporar la preparación correspondiente. No se asume equivalencia con variantes.'});
 // Complete ingredient costs supplied explicitly by the user, preserved as a separate source.
 const michelado=recipes.find(r=>keyOf(r.name)==='michelado');
 if(michelado){michelado.ingredients=[['Helado',160,'g',.5858],['Piña',15,'g',.0112],['Mango',15,'g',.0345],['Piña',25,'unidad',.0187],['Limón',.5,'unidad',.01],['Limón',.25,'unidad',.005],['Tajín',3,'g',.1127],['Servilleta',1,'unidad',.0083],['Cerveza',110,'g',.33],['Hielo',40,'g',.0155],['Vaso Pet',1,'unidad',.1051],['Tapa Pet',1,'unidad',.0691]].map(([name,quantity,unit,subtotal])=>({name,quantity,unit,subtotal,issue:name==='Piña'&&unit==='unidad'?'Validar: 25 unidades de piña en la ficha original.':null}));michelado.costSource='Ficha Michelado aportada por Eduardo · conversación';michelado.notes='Preparación y costeo tienen cantidades distintas; se conservan ambas fuentes. Validar la unidad de piña.';}
 const materials=new Map();
 for(const recipe of recipes){
  const categoryNames={cafeteria:'Cafetería',copas:'Copas',crocantes:'Crocantes',postres:'Postres',otros:'Preparaciones base','otros bases y especialidades':'Preparaciones base','helado soft':'Helado Soft'};
  recipe.category=categoryNames[keyOf(recipe.category)]||recipe.category;
  recipe.type=/^(masa|premezcla|mayonesa)\b|^crema$/.test(keyOf(recipe.name))?'base':'venta';
  recipe.ingredients=recipe.ingredients.map((row,i)=>{
   const name=canonical(row.name),id=`mat-${slug(name)}-${slug(row.unit)}`;
   if(!materials.has(id))materials.set(id,{id,name,unit:row.unit,type:packaging(name)?'empaque':'ingrediente',price:null,revision:1,updatedAt:null,source:'Importación de fichas; precio pendiente de validar',candidates:[]});
   const material=materials.get(id);
   if(row.subtotal!==null&&row.subtotal!==undefined&&row.quantity>0)material.candidates.push({price:row.subtotal/row.quantity,source:recipe.costSource||recipe.source});
   return {...row,id:`${recipe.id}-line-${i}`,materialId:row.issue?null:id,baseId:null,approvedPrice:row.subtotal!=null?row.subtotal/row.quantity:null};
  });
 }
 const packs=seedPacks(slug);
 for(const pack of packs)for(const row of pack.items)if(!materials.has(row.materialId))materials.set(row.materialId,{id:row.materialId,name:row.name,unit:'unidad',type:'empaque',price:null,revision:1,updatedAt:null,source:pack.source,candidates:[]});
 for(const material of materials.values()){
  const prices=material.candidates.map(c=>c.price);
  if(prices.length&&Math.max(...prices)-Math.min(...prices)<=.000001){material.price=prices[0];material.source=material.candidates[0].source;}
  else if(prices.length)material.source='Precios distintos en las fichas: seleccionar el precio maestro vigente.';
 }
 for(const recipe of recipes){
  const matching=packs.filter(p=>p.products.some(n=>keyOf(n)===keyOf(recipe.name)));
  if(matching.length===1)recipe.packIds.delivery=matching[0].id;
 }
 return {version:2,revision:0,recipes,materials:[...materials.values()],packs,history:[]};
}

export function recipeCost(state,recipe,trail=[]){
 if(state.hubVersion&&!state.marketProjected)state={...projectMarket(state,recipe.market||{country:'EC',region:''}),marketProjected:true};
 if(trail.includes(recipe.id))return {complete:false,issues:['Dependencia circular entre preparaciones.'],rows:[],total:null};
 const issues=[],rows=recipe.ingredients.map(row=>{
  if(row.packId){const pack=state.packs.find(p=>p.id===row.packId);if(!pack)return {...row,price:null,cost:null,issue:'Pack ausente'};const calc=packCost(state,pack,'all'),price=calc.complete?calc.total:null;return {...row,price,cost:price===null?null:price*row.quantity,pending:price!==null&&(row.approvedPackRevision!=null?row.approvedPackRevision!==pack.revision:row.approvedPrice!=null?Math.abs(price-row.approvedPrice)>.000001:pack.revision>1),issue:price===null?'Validar precios del pack':null};}
  if(row.baseId){const base=state.recipes.find(r=>r.id===row.baseId);if(!base)return {...row,cost:null,issue:'Preparación base ausente'};
   const calc=recipeCost(state,base,[...trail,recipe.id]);
   const price=calc.complete&&base.yieldQuantity>0&&base.yieldUnit===row.unit?calc.total/base.yieldQuantity:null;
   return {...row,price,cost:price===null?null:price*row.quantity,pending:price!==null&&Math.abs(price-(row.approvedPrice??-1))>.000001,issue:price===null?'Validar coste y rendimiento de la preparación base':null};
  }
  const m=state.materials.find(m=>m.id===row.materialId),price=m?.unit===row.unit?m.price:null;
  return {...row,price,cost:price==null?null:price*row.quantity,pending:price!=null&&(row.approvedPrice==null?m.revision>1:Math.abs(price-row.approvedPrice)>.000001),issue:row.issue||m?.costIssue||(!m?'Vincular materia prima':m.unit!==row.unit?'Unidad incompatible':price==null?'Precio maestro pendiente':null)};
 });
 if(!rows.length)issues.push('Falta el desglose de ingredientes.');
 if(rows.some(r=>r.issue||r.cost===null))issues.push('Hay ingredientes sin precio o sin vincular.');
 const includedInAdjustment=recipe.mermaMethod==='ajuste';
 if(includedInAdjustment){
  if(!Number.isFinite(recipe.costErrorPercent))issues.push('Confirma el ajuste que cubre merma y variación de precios.');
 }else if(recipe.merma===null||!['recargo','rendimiento'].includes(recipe.mermaMethod))issues.push('Confirmar porcentaje y método de merma.');
 const food=rows.filter(r=>!r.packId&&state.materials.find(m=>m.id===r.materialId)?.type!=='empaque').reduce((s,r)=>s+(r.cost||0),0);
 const packaging=rows.reduce((s,r)=>s+(r.cost||0),0)-food;
 const wasteBase=rows.filter(r=>!r.baseId&&!r.packId&&state.materials.find(m=>m.id===r.materialId)?.type!=='empaque').reduce((s,r)=>s+(r.cost||0),0);
 const waste=includedInAdjustment?0:recipe.mermaMethod==='rendimiento'?wasteBase/(1-recipe.merma/100)-wasteBase:wasteBase*(recipe.merma||0)/100;
 const subtotal=food+packaging+waste,error=(subtotal*(Number(recipe.costErrorPercent)||0))/100,total=subtotal+error;
 return {rows,issues,complete:issues.length===0,total:issues.length?null:total,food,packaging,waste,error,costErrorPercent:recipe.costErrorPercent??null,pending:rows.some(r=>r.pending)||Boolean(recipe.approved&&(Math.abs(total-recipe.approved.total)>.000001||(recipe.approved.currency||'USD')!==(recipe.market?.country==='ES'?'EUR':'USD'))),status:issues.length?'blocked':rows.some(r=>r.pending)||!recipe.approved?'pending':'current'};
}
export function packCost(state,pack,mode='delivery'){
 const items=pack.items.filter(r=>mode==='all'||mode!=='pickup'||!/^tapa|^funda/.test(keyOf(r.name))).map(r=>{const m=state.materials.find(m=>m.id===r.materialId);return {...r,cost:m?.unit===r.unit&&m.price!=null?m.price*r.quantity:null};});
 return {items,complete:items.every(r=>r.cost!==null),total:items.every(r=>r.cost!==null)?items.reduce((s,r)=>s+r.cost,0):null};
}
