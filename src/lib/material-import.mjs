import list from '../data/material-price-list.json' with {type:'json'};
import {applyMaterialListUpdate} from './material-list-update.mjs';
const key=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function parsePrice(value){const clean=(value||'').replace(/[$\s]/g,'');if(!clean||clean==='-')return null;const n=Number(clean.includes(',')?clean.replaceAll('.','').replace(',','.'):clean);return Number.isFinite(n)&&n>=0?n:null;}
export function importedMaterials(){
 return list.rows.map(({row,cells:c})=>{
  const [code,name,presentation]=c,normalized=key(name),measure=key(presentation);
  const net=parsePrice(c[4]),amount=parsePrice(c[5]);
  let unit=/gram|kilo|libra/.test(measure)?'g':/mililit|^ml$/.test(measure)?'ml':measure==='unidad'&&amount===1?'unidad':'por validar';
  // Explicitly identified package weights; never infer slices, portions or liquid density.
  if(normalized==='helado')unit='g'; // The supplied list explicitly gives 760 grams per purchased litre.
  if(['crema de avellana','milano de chocolate','mayonesa bogati'].includes(normalized))unit='g';
  if(['leche','leche deslactosada'].includes(normalized)&&amount===1000)unit='ml';
  if(['vaso pet','tapa pet'].includes(normalized)&&amount===1)unit='unidad';
  if(['queso fresco','crema de leche','crema de leche batida','harina santa lucia sin polvo de hornear','polvo de hornear','mantequilla','colorante yelmo','sal','mayonesa marcellos','estragon','chispas de chocolate','lechuga crespa','tomate rinon','pepinillo agridulce','tomate cherry','queso crema','mayonesa alacena','arandano','crema chantilly','marjar','leche condenzada','matcha','hielo','nachos'].includes(normalized))unit='g';
  if(['sorbetes','brocheta de madera','galleta triangulo','galleta oreo'].includes(normalized))unit='unidad';
  const issues=[];
  if(unit==='por validar')issues.push('Confirmar si la cantidad corresponde a gramos, mililitros o unidades.');
  if(net===null||!amount)issues.push('Falta precio sin IVA o cantidad de la presentación.');
  if(['sandia','azucar','jalea de fresa'].includes(normalized))issues.push('La presentación y la cantidad indicada necesitan confirmación.');
  if(normalized==='limon')issues.push('Confirmar unidad: existe otra fila de limón en gramos.');
  const type=/vaso|tapa|tarrina|kit |funda|cuchar|paleta degust|portacono|servilleta|box|envoltura|sorbete|palillo|brocheta|sombrilla/.test(normalized)?'empaque':'ingrediente';
  return {id:`import-${list.id}-${row}`,name,code,unit,type,price:issues.length?null:net/amount,revision:2,updatedAt:null,source:list.source,candidates:[],purchasePrice:net,purchaseQuantity:amount,priceWithTax:parsePrice(c[3]),presentation,importIssue:issues.join(' '),importId:list.id,sourceRow:row,originalCells:c,importedAt:list.importedAt};
 });
}
function initialImport(original){
 if(original.imports?.includes(list.id))return original;
 const state=structuredClone(original),added=[],updated=[];
 for(const entry of importedMaterials()){
  const candidates=state.materials.filter(m=>key(m.name)===key(entry.name)&&m.unit===entry.unit);
  const repeated=list.rows.filter(r=>key(r.cells[1])===key(entry.name)).length>1;
  const target=!repeated&&candidates.length===1?candidates[0]:null;
  if(target&&!target.updatedAt){const old={...target};Object.assign(target,entry,{id:old.id,revision:old.revision+1,candidates:old.candidates});updated.push(old.id);}
  else {state.materials.push(entry);added.push(entry.id);}
 }
 state.imports=[...(state.imports||[]),list.id];state.revision++;
 state.history.unshift({id:`import-${list.id}`,type:'import',at:list.importedAt,actor:'Importación autorizada por Eduardo',target:list.id,affected:state.recipes.filter(r=>r.ingredients.some(i=>updated.includes(i.materialId))).map(r=>r.id),before:null,after:{added:added.length,updated:updated.length,rule:'Precio sin IVA / cantidad; sin aprobar costes de recetas'}});
 return state;
}

const relationVersion=`${list.id}-relations-v3`;
function materialKey(name){
 const normalized=key(name.replace(/\s+x unid.*$/i,''));
 const aliases={
  'cono pequeno max':'cono max','cono de galleta pequeno cono max':'cono max',
  'cono normal grande':'cono grande','cono de galleta grande bogati':'cono grande',
  'fundas pequenas':'funda pequena','fundas medianas':'funda mediana',
  'kit cuchara':'kit cucharas','kit de wafle':'kit waffle',
  'helado 1 sabor':'helado','helado 2 bolas de 30 gr c u':'helado',
  'fresas':'fresa','duraznos':'durazno','banano guineo':'banana',
  'barquillo':'barquillos','sorbetes':'sorbete',
  'crema de avellanas interna':'crema de avellana','crema de avellanas decoracion':'crema de avellana',
  'crema de avellana interna':'crema de avellana','crema de avellanas final':'crema de avellana',
  'crema de avellana sobre el helado':'crema de avellana',
 };
 return aliases[normalized]||normalized;
}
export function importMaterialList(original){
 const imported=initialImport(original);
 if(imported.imports?.includes(relationVersion))return applyMaterialListUpdate(imported);
 const state=structuredClone(imported),changes=[];
 for(const entry of importedMaterials()){
  const source=state.materials.find(m=>m.importId===list.id&&m.sourceRow===entry.sourceRow);
  if(!source||source.updatedAt)continue;
  // Repair imported metadata without replacing manually maintained prices.
  Object.assign(source,entry,{id:source.id,revision:source.revision,candidates:source.candidates});
  if(entry.price===null||list.rows.filter(r=>key(r.cells[1])===key(entry.name)).length>1)continue;
  const matches=state.materials.filter(m=>m.id!==source.id&&!m.updatedAt&&m.unit===entry.unit&&materialKey(m.name)===materialKey(entry.name)&&(!m.importId||m.sourceRow===entry.sourceRow));
  if(!matches.length)continue;
  const target=matches[0],removed=new Set([source.id,...matches.slice(1).map(m=>m.id)]);
  const before=matches.map(m=>({id:m.id,price:m.price}));
  Object.assign(target,entry,{id:target.id,name:target.name,revision:target.revision+1,candidates:target.candidates});
  for(const recipe of state.recipes)for(const row of recipe.ingredients)if(removed.has(row.materialId))row.materialId=target.id;
  for(const pack of state.packs)for(const row of pack.items)if(removed.has(row.materialId))row.materialId=target.id;
  state.materials=state.materials.filter(m=>!removed.has(m.id));
  changes.push({target:target.id,sourceRow:entry.sourceRow,before,price:entry.price,merged:[...removed]});
 }
 state.imports.push(relationVersion);state.revision++;
 state.history.unshift({id:relationVersion,type:'import-relations',at:new Date().toISOString(),actor:'Corrección de relaciones de la lista autorizada',target:list.id,affected:state.recipes.filter(r=>r.ingredients.some(i=>changes.some(c=>c.target===i.materialId))).map(r=>r.id),before:null,after:changes});
 return applyMaterialListUpdate(state);
}
