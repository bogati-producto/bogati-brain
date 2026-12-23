import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {cloudEnabled,supabaseRows} from './recipe-cloud.mjs';
import {RecipeError} from './recipe-errors.mjs';

const directoryFile=()=>process.env.BOGATI_PDV_DIRECTORY||'.local-data/convenios-pdvs.txt';
const master='producto@bogati.ec';
const provinces={
 AZUY:['Azuay','CUENCA|GUALACEO|PAUTE|SIGSIG'],BOLI:['Bolívar','GUARANDA'],
 CAÑR:['Cañar','AZOGUES|BIBLIAN|CAÑAR'],CHIM:['Chimborazo','CAJABAMBA|CUMANDA|GUANO|RIOBAMBA'],
 COTX:['Cotopaxi','LA MANA|LATACUNGA|SALCEDO|SAQUISILI'],ELORO:['El Oro','EL GUABO|HUAQUILLAS|MACHALA|PASAJE|PIÑAS|SANTA ROSA'],
 ESME:['Esmeraldas','ATACAMES|LAS PALMAS|QUININDE'],GUAY:['Guayas','PLAZA TIA DURAN|DURAN|GYE|JUJAN|MILAGRO|NARANJAL|PEDRO CARBO|SALITRE|SAMBORONDON|SANTA LUCIA|VILLAMIL'],
 IMBA:['Imbabura','IBARRA|OTAVALO'],LOJA:['Loja','CATAMAYO'],
 LRIO:['Los Ríos','BABAHOYO|BUENA FE|MONTALVO|QUEVEDO|QUINSALOMA|VENTANAS|VINCES'],
 MANB:['Manabí','MANTA|PORTOVIEJO'],MORO:['Morona Santiago','MACAS|SUCUA'],
 NAPO:['Napo','TENA'],OREL:['Orellana','EL COCA|JOYA DE LOS SACHAS|LORETO'],PAST:['Pastaza','PUYO'],
 PICH:['Pichincha','CAYAMBE|LOS BANCOS|MEJIA MACHACHI|PUERTO QUITO|QUITO|SANGOLQUI'],
 STAEL:['Santa Elena','LA LIBERTAD|SALINAS|SANTA ELENA'],SUCU:['Sucumbíos','LAGO AGRIO|SHUSHUFINDI'],
 TSAC:['Santo Domingo de los Tsáchilas','LA CONCORDIA|SANTO DOMINGO'],TUNG:['Tungurahua','AMBATO|PELILEO|PILLARO'],
 ZAMR:['Zamora Chinchipe','YANTZAZA|ZAMORA'],
};
const cityNames={GYE:'Guayaquil','PLAZA TIA DURAN':'Durán',DURAN:'Durán','LAS PALMAS':'Esmeraldas','MEJIA MACHACHI':'Machachi',VILLAMIL:'General Villamil Playas',SANGOLQUI:'Sangolquí',SIGSIG:'Sígsig',BIBLIAN:'Biblián',CUMANDA:'Cumandá',SAQUISILI:'Saquisilí','LA MANA':'La Maná',QUININDE:'Quinindé',JUJAN:'Jujan',SAMBORONDON:'Samborondón',SUCUA:'Sucúa',PILLARO:'Píllaro'};
const pdvId=name=>name.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'');
export const conveniosEnabled=()=>cloudEnabled()?process.env.BOGATI_CONVENIOS_ENABLED==='1':existsSync(directoryFile());

function parseDirectory(source){
 const locations=new Map();
 for(const line of source.split(/\r?\n/)){
  const name=line.trim().replace(/\s+/g,' ').toUpperCase();
  if(!name)continue;
  const firstSpace=name.indexOf(' ');
  const prefix=name.slice(0,firstSpace);
  const location=name.slice(firstSpace+1);
  const [province,cities]=provinces[prefix]||[];
  if(!province)throw new RecipeError('Hay un PDV con provincia sin identificar.',503,'convenios_directory');
  const place=cities.split('|').find(city=>location===city||location.startsWith(city+' '))||prefix;
  const city=cityNames[place]||place.toLowerCase().replace(/(^|\s)\p{L}/gu,letter=>letter.toUpperCase());
  const id=pdvId(name);
  locations.set(id,{id,name,province,city});
 }
 return [...locations.values()].sort((a,b)=>a.name.localeCompare(b.name,'es'));
}


const overrides=()=>directoryFile()+'.json';
export function pdvDirectory(all=false){
 const data=existsSync(overrides())?JSON.parse(readFileSync(overrides(),'utf8')):parseDirectory(readFileSync(directoryFile(),'utf8'));
 return data.filter(p=>all||!p.inactive);
}
export async function savePlace(user,body){
 if(user?.email!==master||user.role!=='admin')throw new RecipeError('Solo Producto gestiona locales.',403);
 const [row]=cloudEnabled()?await supabaseRows('convenios_store','id=eq.directory&select=revision,value'):[];
 if(cloudEnabled()&&!row)throw new RecipeError('Directorio no disponible.',503);
 const list=row?(row.value.places||parseDirectory(row.value.source)):pdvDirectory(true);
 const fields={};
 for(const key of ['name','city','province','erp','format','opening']){
  const value=body[key]??'';
  if(typeof value!=='string'||value.length>120)throw new RecipeError('Revisa los datos del PDV.');
  fields[key]=value.trim().replace(/\s+/g,' ');
 }
 fields.name=fields.name.toUpperCase();
 const id=body.id||pdvId(fields.name);
 const old=list.find(p=>p.id===id);
 if(!pdvId(fields.name)||body.id&&!old)throw new RecipeError('Revisa el nombre del PDV.');
 if(!body.id&&old||list.some(p=>p.id!==id&&(pdvId(p.name)===pdvId(fields.name)||fields.erp&&fields.erp===p.erp)))throw new RecipeError('Ya existe ese nombre o código ERP.',409);
 const place={...fields,id,inactive:body.inactive===true};
 if(old)Object.assign(old,place);else list.push(place);
 if(row){
  const saved=await supabaseRows('convenios_store','id=eq.directory&revision=eq.'+row.revision+'&select=id',{method:'PATCH',body:{revision:row.revision+1,value:{...row.value,places:list}}});
  if(!saved.length)throw new RecipeError('Actualiza el directorio antes de guardar.',409);
 }else{
  writeFileSync(overrides()+'.tmp',JSON.stringify(list));renameSync(overrides()+'.tmp',overrides());
 }
 return list;
}


export async function currentPdvDirectory(all=false){
 if(!cloudEnabled())return pdvDirectory(all);
 const [row]=await supabaseRows('convenios_store','id=eq.directory&select=value');
 if(typeof row?.value?.source!=='string'||!row.value.source.trim()){
  throw new RecipeError('Falta cargar el directorio de PDV en Supabase.',503,'convenios_directory_missing');
 }
 return (row.value.places||parseDirectory(row.value.source)).filter(p=>all||!p.inactive);
}

export function convenioIdentity(account){
 if(!account||!conveniosEnabled())return {convenios:'none',pdvId:null};
 if(account.email===master&&account.role==='admin')return {convenios:'coordinator',pdvId:null};
 if(account.storeRole)return {convenios:'operations',pdvId:null};
 if(account.convenios==='author')return {convenios:'author',pdvId:null};
 if(account.convenios==='pdv'&&account.role==='viewer'&&account.pdvId)return {convenios:'pdv',pdvId:account.pdvId};
 return {convenios:'none',pdvId:null};
}

export function convenioAccountFields(body,directory){
 if(body.convenios===undefined)return {};
 if(!conveniosEnabled())throw new RecipeError('Convenios aún no está habilitado en este entorno.',403);
 if(!['none','author','pdv'].includes(body.convenios))throw new RecipeError('Elige un permiso válido para Convenios.');
 if(body.convenios==='pdv'&&(body.role!=='viewer'||!(directory??pdvDirectory()).some(pdv=>pdv.id===body.pdvId))){
  throw new RecipeError('Asigna un PDV del directorio y el rol Solo consulta.');
 }
 return {convenios:body.convenios,pdvId:body.convenios==='pdv'?body.pdvId:null};
}
