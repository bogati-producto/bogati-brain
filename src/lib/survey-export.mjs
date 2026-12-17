import {ranges} from './survey.mjs';
const stamp=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Guayaquil',dateStyle:'short',timeStyle:'medium'});
const escapeCell=value=>'"'+String(value??'').replace(/^(\s*[=+@-])/,"'$1").replaceAll('"','""')+'"';
export function surveyCsv({config,uid,team,results},directory){
 const labels=['Campaña','ID campaña','ID respuesta','Estado','Inicio Ecuador','Fin Ecuador','Duración (s)','Encuestador','ID encuestador','Ciudad','PDV','ID PDV','Horario previsto','Rango de edad','Anulada el','ID de quien anuló'];
 const rows=[labels.concat(config.items.map((q,i)=>(i+1)+'. '+q.text))];
 for(const e of results){
  const answers=config.items.map(q=>{
   if(!Object.hasOwn(e.answers,q.id))return 'No aplica';
   const v=e.answers[q.id];
   if(v===''||v==null)return 'Sin respuesta';
   if(q.type==='multiple'||q.type==='single')return [v].flat().map(j=>q.options[j]).join(' | ')||'Sin respuesta';
   return v;
  });
  rows.push([config.title,uid,e.id,e.cancelled?'Anulada':'Completa',stamp.format(e.start),stamp.format(e.end),
   (e.end-e.start)/1000,team.find(u=>u.id===e.user)?.name,e.user,e.city,directory.find(p=>p.id===e.store)?.name,e.store,
   config.stores.find(p=>p.id===e.store)?.time,config.ages?ranges[e.band]:'No aplica',e.cancelled?stamp.format(e.cancelled):'',e.voidBy,...answers]);
 }
 return '\uFEFF'+rows.map(row=>row.map(escapeCell).join(';')).join('\r\n');
}
