import {DatabaseSync} from 'node:sqlite';
import {randomUUID,randomBytes,createHmac,scryptSync,timingSafeEqual} from 'node:crypto';
import {initialStudy,issues,pathFor,answered} from './study-config.mjs';
import {supabaseRows} from './recipe-cloud.mjs';
import {pdvDirectory} from './convenio-directory.mjs';
import {RecipeError} from './recipe-errors.mjs';
const check=(ok,msg='Acceso restringido.',status=403)=>{if(!ok)throw new RecipeError(msg,status)};
export function runSurvey(file,body,token='',account={},now=Date.now(),directory=pdvDirectory){
 const db=new DatabaseSync(file);
 try{
 db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS study(id INTEGER PRIMARY KEY,data TEXT); BEGIN IMMEDIATE');

 db.exec('CREATE TABLE IF NOT EXISTS campaigns(uid TEXT PRIMARY KEY,data TEXT)');
 const legacy=db.prepare('SELECT data FROM study WHERE id=1').get();
 db.prepare('INSERT OR IGNORE INTO campaigns VALUES(?,?)').run('testeo',legacy?.data||JSON.stringify(fresh()));

 const write=(k,v)=>db.prepare('INSERT OR REPLACE INTO campaigns VALUES(?,?)').run(k,JSON.stringify(v));
 const result=applySurvey(body,token,account,now,{
  write,all:()=>db.prepare('SELECT * FROM campaigns').all(),
  get:uid=>db.prepare('SELECT data FROM campaigns WHERE uid=?').get(uid),
  directory
 });
 db.exec('COMMIT');return result;
 }finally{db.close();}
}
const fresh=()=>({key:randomBytes(32).toString('hex'),team:[],sessions:{},entries:[],supervisors:[],active:false});
function applySurvey(body,token,account,now,{write,all,get,directory:directorySource}){
 const {action}=body;
 const uid=body.uid??'testeo';
 const staff=Boolean(account.userId&&account.convenios!=='pdv');
 const globalAdmin=(account.role==='admin'&&account.email==='producto@bogati.ec')||(staff&&account.surveyRole==='admin');
 const editor=staff&&account.surveyRole==='editor';
 const canCreate=globalAdmin||editor;
 const manages=v=>globalAdmin||(editor&&v.ownerId===account.userId);
 const supervises=v=>staff&&[undefined,'supervisor','editor'].includes(account.surveyRole)&&v.supervisors.includes(account.userId);
 const allowed=v=>manages(v)||supervises(v);
 if(action==='permission'||action==='list'){
  const list=all().map(row=>{
   const v=JSON.parse(row.data),c=v.config||initialStudy;
   if(!allowed(v))return null;
   return {canManage:manages(v),ownerName:v.ownerName||"Coordinación de Producto",uid:row.uid,title:c.title,goal:c.goal,total:v.total??v.entries.filter(e=>e.end&&!e.cancelled).length,count:c.stores.length,status:v.status||(v.active?'Activa':'En pausa'),start:c.start,end:c.end};
  }).filter(Boolean);
  return action==='permission'?{allowed:canCreate||!!list.length||staff&&account.surveyRole==="supervisor"}:{admin:canCreate,list};
 }
 const record=get(uid);
 check(record,'Campaña no disponible.',404);
 const s=JSON.parse(record.data);
 const config=s.config||initialStudy;
 const {stores}=config;
 const quotas=config.ages?config.quotas:Object.fromEntries(stores.map(p=>[p.city,[config.goal]]));
 s.external??=[];
 s.rights??={};
 const admin=manages(s);
 const internal=supervises(s);
 const grants=s.rights[account.userId]||{read:true};
 const read=admin||internal&&grants.read===true;
 const canExport=admin||read&&grants.download===true;
 const canVoid=admin||read&&grants.void===true;
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Guayaquil'}).format(now);
 const running=s.active&&(!config.start||today>=config.start)&&(!config.end||today<=config.end);
 const hash=x=>createHmac('sha256',s.key).update(x).digest('hex');
 const commit=result=>{
  write(uid,s);
  return result;
 };
 const key=hash(token);
 const session=s.sessions[key];
 const person=session?.expires>now?s.team.find(p=>p.id===session.id&&p.active):null;
 const active=e=>!e.cancelled&&(e.end||e.until>now);
 const live=s.entries.filter(active);
 function stats(store){
  const rows=live.filter(e=>e.store===store.id);
  const done=rows.filter(e=>e.end).length;
  const city=live.filter(e=>e.city===store.city);
  return {...store,done,reserved:rows.length-done,left:store.goal-rows.length,
   bands:quotas[store.city].map((goal,i)=>{
    const group=city.filter(e=>e.band===i);
    return {goal,done:group.filter(e=>e.end).length,left:goal-group.length};
   })};
 }
 if(action==='save'||action==='copy'){
  check(action==='save'&&body.create===true?canCreate:admin);
  if(action==='copy'&&body.title!==undefined)check(typeof body.title==='string'&&body.title.trim(),'Escribe el nombre de la copia.',400);
  const c=action==='copy'?{...config,title:body.title?.trim()??(config.title+' · Copia'),start:'',end:''}:body.config;
  check(c&&typeof c.title==='string'&&c.title.trim()&&Array.isArray(c.stores)&&Array.isArray(c.items)&&new Set(c.items.map(q=>q.id)).size===c.items.length&&c.items.every(q=>/^[a-z0-9-]+$/i.test(q.id)&&!Object.hasOwn(Object.prototype,q.id)),'Revisa el nombre y las preguntas.',400);
  const directory=directorySource();
  check(new Set(c.stores.map(p=>p.id)).size===c.stores.length&&c.stores.every(p=>directory.some(x=>x.id===p.id&&x.city===p.city)),'Revisa los establecimientos.',400);
  if(body.create===true||action==='copy'){
   const id=randomUUID();write(id,{...fresh(),ownerId:account.userId,ownerName:account.name||account.email,createdAt:now,config:c,status:'Borrador',version:1});return {uid:id};
  }
  check(!s.active&&!s.entries.some(e=>e.end||active(e)),'Pausa la campaña o duplica si ya tiene entrevistas.',409);
  check(body.version===(s.version||0),'Hay cambios recientes. Actualiza antes de editar.',409);
  s.version=(s.version||0)+1;s.config=c;
  for(const p of s.team)p.ids=p.ids.filter(id=>c.stores.some(x=>x.id===id));
  return commit({uid});
 }
 if(action==='external'){
  check(admin);
  const email=String(body.email).trim().toLowerCase();
  check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email),'Revisa el correo.',400);
  s.external=s.external.filter(x=>x.email!==email);
  if(!body.remove){
   check(typeof body.pin==='string'&&/^\d{6}$/.test(body.pin),'PIN de seis dígitos requerido.',400);
   const id=randomUUID();s.external.push({email,id,pin:scryptSync(body.pin,id,32).toString('hex')});
  }
  return commit({});
 }
 if(action==='monitor'){
  check(session?.expires>now&&s.external.some(u=>u.id===session.id),'Ingresa con correo y PIN.',401);
  return {title:config.title,goal:config.goal,ages:config.ages,active:running,stores:stores.map(stats)};
 }
 if(action==='login'||action==='monitorLogin'){
  const monitor=action==='monitorLogin';const failure='Revisa tu identificación y PIN.';
  check(typeof body.code==='string'&&(monitor||/^\d{10}$/.test(body.code))&&typeof body.pin==='string'&&/^\d{6}$/.test(body.pin),failure,401);
  const user=monitor?s.external.find(u=>u.email===body.code.trim().toLowerCase()):s.team.find(p=>p.code===hash(body.code));
  const digest=scryptSync(body.pin,user?.id||s.key,32);
  check(user&&(monitor||user.active)&&timingSafeEqual(digest,Buffer.from(user.pin,'hex')),failure,401);
  const secret=randomBytes(32).toString('hex');
  for(const [k,v] of Object.entries(s.sessions))if(v.expires<=now||v.id===user.id)delete s.sessions[k];
  s.sessions[hash(secret)]={id:user.id,expires:now+43200000};
  return commit({secret});
 }
 if(action==='logout'){delete s.sessions[key];return commit({});}
 if(action==='export'){
  check(canExport,'No tienes permiso para descargar esta campaña.');
  return {config,uid,team:s.team.map(({id,name})=>({id,name})),results:s.entries.filter(e=>e.end)};
 }
 if(action==='rights'){
  check(admin&&s.supervisors.includes(body.id)&&account.eligible?.includes(body.id));
  const read=body.read===true;
  s.rights[body.id]={read,download:read&&body.download===true,void:read&&body.void===true};
  return commit({});
 }
 if(['dashboard','team','toggle','supervise','void','campaign'].includes(action)){
  check(admin||action==='dashboard'&&internal||action==='void'&&canVoid);
  if(action==='team'){
   const {name,ids,code,pin,id}=body;
   check(typeof name==='string'&&name.trim()&&name.length<=80&&Array.isArray(ids)&&ids.length&&ids.every(k=>stores.some(p=>p.id===k)),'Revisa nombre y PDV.',400);
   const user=id?s.team.find(p=>p.id===id):{id:randomUUID(),active:true};
   check(user);
   if(!id){
    check(typeof code==='string'&&/^\d{10}$/.test(code)&&!s.team.some(p=>p.code===hash(code)),'Cédula inválida o ya registrada.',400);
    user.code=hash(code);s.team.push(user);
   }
   if(!id||pin){
    check(typeof pin==='string'&&/^\d{6}$/.test(pin),'El PIN debe tener seis dígitos.',400);
    user.pin=scryptSync(pin,user.id,32).toString('hex');
    for(const [k,v] of Object.entries(s.sessions))if(v.id===user.id)delete s.sessions[k];
   }
   Object.assign(user,{name:name.trim(),ids:[...new Set(ids)]});
   for(const e of live)if(!e.end&&e.user===user.id&&!ids.includes(e.store))e.cancelled=now;
  }
  if(action==='toggle'){
   const p=s.team.find(p=>p.id===body.id);check(p);p.active=!p.active;
   for(const [k,v] of Object.entries(s.sessions))if(v.id===p.id)delete s.sessions[k];
   for(const e of live)if(!e.end&&e.user===p.id)e.cancelled=now;
  }
  if(action==='supervise'){
   check(account.eligible?.includes(body.id)||s.supervisors.includes(body.id));
   delete s.rights[body.id];
   s.supervisors=s.supervisors.includes(body.id)?s.supervisors.filter(v=>v!==body.id):[...s.supervisors,body.id];
  }
  if(action==='campaign'){
   if(body.active){const errors=issues(config);check(!errors.length,errors.join(' '),400);
    if(s.config)check(stores.every(x=>s.team.some(p=>p.active&&p.ids.includes(x.id))),'Asigna un encuestador activo a cada PDV.',400);
   }
   s.active=body.active===true;s.status=s.active?'Activa':['Archivada','Finalizada'].includes(body.status)?body.status:'En pausa';
  }
  if(action==='void'){
   const e=live.find(e=>e.id===body.id&&e.end);check(e);
   e.cancelled=now;e.voidBy=account.userId;
  }
  if(action!=='dashboard')return commit({});
  return {admin,read,canExport,canVoid,rights:admin?s.rights:{},config,status:s.status,version:s.version||0,locked:s.entries.some(e=>e.end||active(e)),external:admin?s.external.map(p=>p.email):[],active:s.active,stores:stores.map(stats),team:read?s.team.map(({id,name,ids,active})=>({id,name,ids,active})):[],supervisors:admin?s.supervisors:[],results:read?s.entries.filter(e=>e.end):[]};
 }
 check(person,'Ingresa con tu cédula y PIN.',401);
 const assigned=stores.filter(p=>person.ids.includes(p.id));
 const mine=live.find(e=>!e.end&&e.user===person.id);
 if(action==='status')return {config,name:person.name,active:running,now,stores:assigned.map(stats),current:mine};
 if(action==='finish'&&live.some(e=>e.user===person.id&&e.id===body.id&&e.end))return {ok:true};
 if(action==='cancel'){
  check(mine&&mine.id===body.id);mine.cancelled=now;return commit({});
 }
 check(running,'Campaña en pausa o fuera de fechas.',409);
 if(action==='age'){
  check(config.ages&&mine&&mine.id===body.id&&assigned.some(p=>p.id===mine.store),'Reserva no disponible.',409);
  check(Number.isInteger(body.age)&&body.age>=25&&body.age<=49,'Edad fuera del rango de 25 a 49 años.',400);
  const band=Math.floor((body.age-25)/5);
  check(band===mine.band||stats(assigned.find(p=>p.id===mine.store)).bands[band].left>0,'No hay cupo en ese rango. Conservas la reserva anterior.',409);
  mine.band=band;
  return commit({});
 }
 if(action==='start'){
  const store=assigned.find(p=>p.id===body.store);check(store);
  check(!mine,'Ya tienes una entrevista en curso.',409);
  check(!config.ages||Number.isInteger(body.age)&&body.age>=25&&body.age<=49,'Edad fuera del rango de 25 a 49 años.',400);
  const band=config.ages?Math.floor((body.age-25)/5):0,counts=stats(store);
  check(counts.left>0&&counts.bands[band].left>0,'Cupo agotado. Revisa los perfiles disponibles.',409);
  s.entries=s.entries.filter(e=>e.end||active(e));
  s.entries.push({id:randomUUID(),user:person.id,store:store.id,city:store.city,band,start:now,until:now+config.minutes*60000});
  return commit({});
 }
 check(action==='finish'&&mine&&mine.id===body.id&&assigned.some(p=>p.id===mine.store),'Reserva vencida o no disponible.',409);
 const a=body.answers;
 check(a&&pathFor(config.items,a).every(q=>answered(q,a[q.id])),'Revisa las respuestas obligatorias.',400);
 mine.answers=Object.fromEntries(pathFor(config.items,a).map(q=>[q.id,a[q.id]??'']));
 mine.end=now;
 return commit({ok:true});
}

// Re-evaluate quotas on the latest revision if two interviewers claim a slot.
export async function cloudSurvey(body,token,account,directory,request=supabaseRows){
 const uid=body.uid??'testeo';
 check(typeof uid==='string'&&/^(testeo|[a-f0-9-]{36})$/.test(uid),'Campaña inválida.',400);
 const table='survey_campaigns';
 if(['list','permission'].includes(body.action)){
  const summaries=await request(table,'select=uid,summary');
  return applySurvey(body,token,account,Date.now(),{all:()=>summaries.map(r=>({uid:r.uid,data:JSON.stringify(r.summary)}))});
 }
 const places=['copy','save'].includes(body.action)?await directory():[];
 for(let i=0;i<5;i++){
  const [row]=await request(table,'uid=eq.'+uid+'&select=value,revision');
  check(row,'Campaña no disponible.',404);
  let pending;
  const result=applySurvey(body,token,account,Date.now(),{
   get:()=>({data:JSON.stringify(row.value)}),directory:()=>places,
   write:(id,value)=>{pending={id,value}}
  });
  if(!pending)return result;
  const {id,value}=pending;
  const {title,goal,start,end,stores}=value.config||initialStudy;
  const summary={ownerId:value.ownerId,ownerName:value.ownerName,config:{title,goal,start,end,stores:stores.map(()=>null)},supervisors:value.supervisors,
   active:value.active,status:value.status,total:value.entries.filter(e=>e.end&&!e.cancelled).length};
  const create=id!==uid;
  const updated=await request(table,(create?'':'uid=eq.'+uid+'&revision=eq.'+row.revision+'&')+'select=uid',{
   method:create?'POST':'PATCH',body:{uid:id,value,summary,revision:create?0:row.revision+1}
  });
  if(updated.length===1)return result;
 }
 throw new RecipeError('Hubo varias actualizaciones simultáneas. Vuelve a intentar.',409);
}
