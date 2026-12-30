import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
import {randomBytes,randomInt,createHmac} from 'node:crypto'
import {offerClock,offerAvailability} from './convenio-display.mjs'
import {pdvOffers} from './convenio-workflow.mjs'

const token=()=>randomBytes(24).toString('hex')
const digits=n=>String(randomInt(10**n)).padStart(n,'0')
const sum=q=>q.reduce((a,b)=>a+b,0)
function check(ok,message='Datos inválidos'){if(!ok)throw new Error(message)}
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)
export function balance(c,date){
 const used=c.log.filter(x=>!x.voided)
 const spent=sum(used.map(x=>sum(x.q)))
 const today=sum(used.filter(x=>x.date===date).map(x=>sum(x.q)))
 const remaining=Math.max(0,Math.min(c.total-spent,c.expire?(days(date,c.end)+1)*c.limit-today:Infinity))
 return {spent,remaining,lost:c.total-spent-remaining,available:c.paused||date<c.start||date>c.end?0:Math.min(remaining,c.limit-today)}
}
export function catalog(records,directory,now){
 const map=new Map()
 for(const p of directory)for(const o of pdvOffers(records,p.id,now)){
 const d=o.details,key=o.id+'/'+o.version
 for(const b of d.benefits){
 const term=d.format===2?b:d
 if(!map.has(key))map.set(key,{key,title:d.title,start:d.startsOn,end:d.endsOn,items:[]})
 const items=map.get(key).items
 const fields={label:b.products||b.title,title:b.title,code:b.code,instructions:d.checkoutGuide||b.instructions,charge:b.charge,discount:b.discountValue,startsOn:term.startsOn,endsOn:term.endsOn,opens:term.opens,closes:term.closes}
 const id=JSON.stringify([b.id,fields])
 let item=items.find(x=>x.id===id)
 if(!item){item={...fields,id,places:[]};items.push(item)}
 item.places.push(p.id)
 }}
 return [...map.values()]
}
export function issuanceCatalog(records,directory,now,master){
 const today=offerClock(now).date
 const places=new Set(directory.map(p=>p.id))
 const result=[]
 for(const r of records){
  if(r.archived)continue
  const versions=r.versions.toReversed()
  const approved=v=>['confirmed','sent','approved'].includes(v.state)
  const v=versions.find(v=>approved(v)&&v.details.endsOn>=today)||versions.find(v=>master||approved(v))
  if(!v)continue
  const d=v.details
  const start=[today,d.startsOn,v.effectiveAt?.slice(0,10)].filter(Boolean).sort().at(-1)
  const items=(d.benefits||[]).map((b,index)=>{
   const term=d.format===2?b:d
   return {id:JSON.stringify([index,b.id]),label:b.products||b.title,title:b.title,code:b.code,
    instructions:d.checkoutGuide||b.instructions,charge:b.charge,discount:b.discountValue,
    startsOn:term.startsOn,endsOn:term.endsOn,opens:term.opens,closes:term.closes,
    places:(term.pdvIds||[]).filter(id=>places.has(id))}
  })
  const reason=!approved(v)?'Pendiente de aprobación':d.endsOn<start?'Vencida':
   !items.some(i=>i.places.length&&i.endsOn>=start)?'Sin beneficios disponibles':''
  result.push({key:r.id+'/'+v.number,title:d.title||'Sin título',start,end:d.endsOn,items,reason,
   status:reason||(v.state!=='confirmed'?'Pendiente de activación':start>today?'Programada':'')})
 }
 return result
}
export function execute(s,b,ctx){
 const {email,master,pdv,scope=[],offers=[],now=Date.now(),secret,users=[]}=ctx
 const date=offerClock(new Date(now)).date
 const hash=(k,v)=>createHmac('sha256',secret).update(k+':'+v).digest('hex')
 const grantKey=e=>ctx.userIds?.[e]||e
 const admin=master||!!email&&users.includes(email)&&s.grants.includes(grantKey(email))
 const op=b.op
 const list=s.cards
 if(op==='permission')return {allowed:!!(admin||pdv||scope.length)}
 if(op==='grant'){
 check(master&&users.includes(b.email))
 s.grants=s.grants.includes(grantKey(b.email))?s.grants.filter(x=>x!==grantKey(b.email)):[...s.grants,grantKey(b.email)]
 return {}
 }
 const summary=c=>({id:c.id,title:c.title,name:c.name,start:c.start,end:c.end,paused:c.paused,total:c.total,limit:c.limit,...balance(c,date)})
 if(op==='list'){
 check(admin||pdv||scope.length,'Sin permiso para emitir tarjetas.')
 return {admin,master,cashier:!!pdv,users:master?users:[],grants:master?users.filter(e=>s.grants.includes(grantKey(e))):[],offers:admin?offers:[],cards:admin?list.map(c=>({...summary(c),link:c.link,by:c.by})):[],history:list.flatMap(c=>c.log.filter(x=>admin||x.place===pdv||scope.includes(x.place)).map(x=>({...x,card:c.id,items:c.items.map(i=>i.label)}))).sort((a,b)=>b.at-a.at)}
 }
 if(op==='issue'){
 check(admin,'Sin permiso')
 const o=offers.find(x=>x.key===b.key)
 check(o&&!o.reason,'Selecciona una promoción vigente')
 check(Array.isArray(b.ids)&&typeof b.personal==='boolean')
 const items=o.items.filter(i=>b.ids.includes(i.id)).map(i=>({...i,id:undefined}))
 const {start,end,total,limit,count,personal}=b
 check(items.length===b.ids.length&&items.every(i=>i.places.length)&&items.length&&[start,end].every(x=>/^\d{4}-\d\d-\d\d$/.test(x)&&new Date(x).toISOString().slice(0,10)===x)&&(!o.start||start>=o.start)&&start<=end&&end>=date&&items.every(i=>start>=i.startsOn&&end<=i.endsOn),'Verifica la vigencia común de los beneficios')
 check([total,limit,count].every(x=>Number.isSafeInteger(x)&&x>0)&&limit<=total&&total<=10000&&count<=500&&total<=(days(start,end)+1)*limit&&(!b.expire||total===(days(start,end)+1)*limit),'Revisa los límites y los días disponibles')
 check(!personal||count===1&&typeof b.dni==='string'&&/^\d{10}$/.test(b.dni)&&b.name.trim().length>=3,'Completa nombre y cédula de 10 dígitos')
 const issued=[]
 for(let n=0;n<count;n++){
 const pin=digits(4),link=token(),id='BGP-'+String(list.length+1).padStart(6,'0')
 const c={id,link,pin:hash(link,pin),name:personal?b.name.trim():'',dni:personal?b.dni:'',fallback:personal&&b.fallback,by:email,key:o.key,title:o.title,items,total,limit,start,end,expire:b.expire,log:[]}
 list.unshift(c);issued.push({id,link,pin,start,end,total})
 }
 return {issued}
 }
 if(op==='pause'||op==='void'){
 const c=list.find(x=>x.id===b.id)
 check(c&&admin)
 if(op==='pause')c.paused=!c.paused
 else{
 const x=c.log.find(x=>x.id===b.event)
 check(master&&x&&!x.voided&&b.reason?.trim(),'Solo Coordinación puede anular con motivo')
 x.voided={at:now,email,reason:b.reason.trim()}
 }
 delete c.code
 return {}
 }
 const client=['view','generate','cancel'].includes(op)
 const place=pdv||(master?'demo-local':null)
 const cashier=email+'@'+place
 if(!client&&op!=='lookup')check(['release','confirm'].includes(op)&&typeof b.lock==='string'&&b.lock.length===48)
 if(op==='lookup')check(b.dni?/^\d{10}$/.test(b.dni):/^\d{6}$/.test(b.code),'Revisa el código o la cédula')
 if(!client)check(place&&email,'Esta cuenta no tiene un PDV activo asignado')
 const candidates=list.filter(c=>client?c.link===b.link:op==='lookup'&&b.dni?c.fallback&&c.items.some(i=>i.places.includes(place))&&c.dni===b.dni&&(!b.id||c.id===b.id):c.code&&c.code.until>now&&(op==='lookup'?c.code.value===b.code:c.code.lock===b.lock&&c.code.owner===cashier))
 if(candidates.length>1&&op==='lookup'&&b.dni)return {choices:candidates.map(summary)}
 const c=candidates[0]
 check(c,'Código inválido, vencido o ya utilizado')
 if(client)check(/^\d{4}$/.test(b.pin)&&c.pin===hash(c.link,b.pin),'PIN incorrecto')
 if(c.code?.until<=now||c.code?.date!==date){check(client||b.dni,'Código vencido');delete c.code}
 if(!client&&place==='demo-local')check(c.key==='demo/1','Solo puedes validar tarjetas demo. Para canjes reales ingresa con la cuenta del PDV.')
 const active=offers.filter(o=>o.key.split('/')[0]===c.key.split('/')[0]&&Number(o.key.split('/')[1])>=Number(c.key.split('/')[1]))
 const options=c.items.map(i=>offerAvailability(i,new Date(now)).status==='active'&&i.places.some(p=>(client||place==='demo-local'||place===p)&&active.some(o=>o.items.some(j=>j.places.includes(p)))))
 const info={...summary(c),last:c.dni.slice(-4),options,labels:c.items.map(i=>i.label),expire:c.expire}
 if(!options.some(Boolean))info.available=0
 const validate=q=>check(Array.isArray(q)&&q.length===options.length&&q.every((n,i)=>Number.isSafeInteger(n)&&n>=0&&(!n||options[i]))&&sum(q)>0&&sum(q)<=info.available,'Revisa los productos, el PDV y el límite disponible')
 if(client){
 if(op!=='view'){
 check(!c.code?.lock,'En validación en caja')
 if(op==='cancel')delete c.code
 else{
 validate(b.q)
 let value
 do{value=digits(6)}while(list.some(x=>x.code?.value===value))
 c.code={value,date,until:now+120000,q:b.q}
 }}
 return {...info,now,code:c.code&&{value:c.code.value,until:c.code.until,q:c.code.q,reserved:!!c.code.lock},history:c.log.map(({date,q,voided,store})=>({date,q,store,cancelled:!!voided}))}
 }
 if(op==='release'){delete c.code;return {}}
 check(info.available,'Sin cupo hoy o beneficio no disponible en este PDV')
 if(op==='lookup'){
 check(!c.code?.lock,'Ya reservado en caja')
 if(b.dni)c.code={date,q:options.map((_,i)=>Number(i===options.indexOf(true)))}
 validate(c.code.q)
 Object.assign(c.code,{owner:cashier,lock:token(),until:now+300000})
 return {...info,items:c.items.map((item,i)=>options[i]?item:{}),q:c.code.q,lock:c.code.lock}
 }
 check(op==='confirm'&&c.code?.lock&&(!c.name||b.verified===true),'Verifica la cédula física')
 validate(b.q)
 const event={id:token(),at:now,date,email,place,store:place==='demo-local'?'Caja de prueba':ctx.directory.find(p=>p.id===place).name,q:b.q,invoice:String(b.invoice||'').slice(0,60)}
 c.log.push(event);delete c.code
 return {receipt:event.id.slice(0,10)}
}
export function transact(fn){
 mkdirSync('.local-data',{recursive:true})
 const db=new DatabaseSync('.local-data/pass.sqlite')
 try{
 db.exec('PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS passes(id INTEGER PRIMARY KEY,data TEXT);BEGIN IMMEDIATE')
 const s=JSON.parse(db.prepare('SELECT data FROM passes WHERE id=1').get()?.data||'null')||{cards:[],grants:[]}
 const result=fn(s)
 db.prepare('INSERT OR REPLACE INTO passes VALUES(1,?)').run(JSON.stringify(s))
 db.exec('COMMIT')
 return result
 }finally{db.close()}
}
