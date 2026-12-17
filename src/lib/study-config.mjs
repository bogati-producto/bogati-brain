import {stores,quotas,questions} from './survey.mjs';
export const initialStudy={
 title:'Nuevo sabor – Naranjilla y Canguil',goal:400,minutes:15,stores,quotas,ages:true,
 reward:'Cono Max de un sabor',coupon:'ENC1226',start:'',end:'',
 items:Object.entries(questions).map(([id,[text,options]])=>({
 id,text,options:options||[],type:id==='6'?'multiple':options?'single':'text',limit:2,required:id!=='12',
 section:+id<9?'Naranjilla':'Canguil',
 note:id==='4'?'Sirve naranjilla A, ofrece agua y sirve B. Guarda los helados antes de preguntar.':id==='9'?'Sirve el helado de canguil y guárdalo antes de preguntar.':'',
 next:id==='5'?'9':'',jumps:id==='4'?['6','6','5','6','6']:[]
 }))};
export function pathFor(items,a){
 const out=[];
 for(let i=0;i<items.length;i++){
  const q=items[i];out.push(q);
  const target=(q.type==='single'&&q.jumps?.[a[q.id]])||q.next;
  if(target==='end')break;
  if(target){const j=items.findIndex(x=>x.id===target);if(j<=i)break;i=j-1;}
 }
 return out;
}
export function answered(q,v){
 if(v==null||v===''||Array.isArray(v)&&!v.length)return !q.required;
 if(q.type==='text')return typeof v==='string'&&v.trim().length>0&&v.length<=600;
 if(q.type==='number')return typeof v==='string'&&v.length<=20&&Number.isFinite(Number(v))&&v.trim()!=='';
 const values=q.type==='single'?[v]:v;
 return Array.isArray(values)&&values.length<=(q.type==='single'?1:q.limit)&&new Set(values).size===values.length&&values.every(i=>Number.isInteger(i)&&i>=0&&i<q.options.length);
}
export function issues(c){
 const errors=[];
 const positive=n=>Number.isSafeInteger(n)&&n>0&&n<=100000;
 if(!c.title?.trim()||!positive(c.goal)||!positive(c.minutes)||c.minutes>120)errors.push('Completa nombre, meta y reserva de 1 a 120 minutos.');
 if(c.start&&c.end&&c.start>c.end)errors.push('Revisa las fechas.');
 if(!c.items.length)errors.push('Añade al menos una pregunta.');
 c.items.forEach((q,i)=>{
  const options=['single','multiple'].includes(q.type);
  if(!q.text.trim()||!['single','multiple','text','number'].includes(q.type)||options&&(q.options.length<2||q.options.some(x=>!x.trim())||new Set(q.options).size!==q.options.length)||q.type==='multiple'&&(!positive(q.limit)||q.limit>q.options.length))errors.push('Revisa la pregunta '+(i+1)+' y sus opciones.');
  if([q.next,...(q.jumps||[])].some(t=>t&&t!=='end'&&!c.items.slice(i+1).some(x=>x.id===t)))errors.push('Revisa los saltos de la pregunta '+(i+1)+'.');
 });
 if(!c.stores.length||c.stores.some(x=>!positive(x.goal))||c.stores.reduce((a,p)=>a+p.goal,0)!==c.goal)errors.push('La suma de metas de los PDV debe coincidir con el objetivo.');
 if(c.ages)for(const city of new Set(c.stores.map(x=>x.city))){
  const total=c.stores.filter(p=>p.city===city).reduce((n,p)=>n+p.goal,0);
  const q=c.quotas[city]||[];
  if(q.length!==5||q.some(n=>!Number.isSafeInteger(n)||n<0)||q.reduce((a,b)=>a+b,0)!==total)errors.push(city+' debe distribuir '+total+' entrevistas entre las edades.');
 }
 return errors;
}
