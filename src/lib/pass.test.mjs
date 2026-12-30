import test from 'node:test'
import assert from 'node:assert/strict'
import {execute,balance} from './pass.mjs'
import {readFileSync} from 'node:fs'
import {issueRecipeSession,recipeSession} from './recipe-auth.mjs'
test('La ruta de caja recibe la cookie de sesión de Convenios',()=>{
 const source=path=>readFileSync(new URL(path,import.meta.url),'utf8')
 const path=source('../app/api/recipes/session/route.js').match(/Path=([^;]+)/)[1]
 const api=source('../components/convenios/Pass.js').match(/fetch\('([^']+)'/)[1]
 assert.ok(source('../app'+api+'/route.js').includes('recipeSession(req,access)'))
 const user={id:'demo',role:'viewer',email:'test@example.org',convenios:'pdv',pdvId:'a',credentialVersion:1}
 const config={secret:'test',user,role:user.role,users:[user]}
 const req=new Request('http://localhost'+api,{headers:{cookie:api.startsWith(path+'/')?'recipe_session='+issueRecipeSession(config):''}})
 const actor=recipeSession(req,config)
 assert.equal(actor?.pdvId,'a')
 const {run,credentials}=setup()
 const code=run('generate',{...credentials,q:[1,1]}).code.value
 const cashier={email:actor.email,pdv:actor.pdvId,master:false}
 const {lock}=run('lookup',{code},cashier)
 assert.ok(run('confirm',{lock,q:[1,1]},cashier).receipt)
})
const start='2026-04-01',end='2026-04-30'
function setup(personal=false){
 const s={cards:[],grants:[]}
 const ctx={master:true,pdv:'a',email:'owner',secret:'test',now:Date.parse(start+'T18:00Z'),directory:[{id:'a',name:'A'},{id:'b',name:'B'}],offers:[{key:'offer/1',items:[1,2].map(id=>({id,places:['a','b'],startsOn:start,endsOn:end}))}]}
 const run=(op,b={},who={})=>execute(s,{op,place:'a',...b},{...ctx,...who})
 const [credentials]=run('issue',{key:'offer/1',ids:[1,2],personal,name:'Persona',dni:'0000000000',count:1,total:30,expire:personal,limit:personal?1:5,start,end}).issued
 return {run,credentials,card:s.cards[0],ctx}
}
test('Varios productos, dos cajas, anulación y cupos',()=>{
 const {run,credentials}=setup()
 assert.throws(()=>run('view',{...credentials,pin:'a'}))
 const code=run('generate',{...credentials,q:[2,3]}).code.value
 const {lock}=run('lookup',{code})
 assert.throws(()=>run('lookup',{code,place:'b'},{pdv:'b'}))
 assert.throws(()=>run('confirm',{lock,q:[3,3]}))
 const x=run('confirm',{lock,q:[4,1]})
 assert.ok(x.receipt)
 assert.throws(()=>run('confirm',{lock,q:[4,1]}))
 assert.equal(run('view',credentials).available,0)
 const event=run('list').history[0].id
 const body={id:credentials.id,event,reason:'Error'}
 assert.throws(()=>run('void',body,{master:false}))
 run('void',body)
 assert.equal(run('view',credentials).remaining,30)
})
test('Personal verifica documento y pierde días',()=>{
 const {run,credentials,card}=setup(true)
 const {lock}=run('lookup',{code:run('generate',{...credentials,q:[1,0]}).code.value})
 assert.throws(()=>run('confirm',{lock,q:[1,0]}))
 run('confirm',{lock,q:[1,0],verified:true})
 assert.equal(balance(card,'2026-04-03').lost,1)
 assert.equal(balance(card,'2026-05-01').available,0)
})
test('Caducidad y suspensión',()=>{
 const {run,credentials,ctx}=setup()
 const code=run('generate',{...credentials,q:[1,0]}).code.value
 assert.throws(()=>run('lookup',{code},{now:ctx.now+120001}))
 assert.throws(()=>run('generate',{...credentials,q:[1,0]},{offers:[]}))
 run('pause',credentials)
 assert.equal(run('view',credentials).available,0)
})
test('La caja ignora el PDV enviado y exige un PDV válido para coordinación',()=>{
 const {run,credentials,card}=setup()
 const code=run('generate',{...credentials,q:[1,0]}).code.value
 assert.throws(()=>run('lookup',{code,place:'inexistente'},{pdv:null}),/PDV/)
 const {lock}=run('lookup',{code,place:'b'})
 run('confirm',{lock,place:'b',q:[1,0]})
 assert.equal(card.log[0].place,'a')
})

test('Roles, revocación, historial limitado y caja ajena',()=>{
 const {run,credentials}=setup()
 const author={master:false,pdv:null,email:'a@example.org',users:['a@example.org'],userIds:{'a@example.org':'user1'}}
 const grant={op:'grant',email:author.email}
 assert.throws(()=>run('list',{},author))
 assert.throws(()=>run('grant',grant,author))
 run('grant',grant,{...author,master:true})
 assert.ok(run('list',{},author).admin)
 assert.throws(()=>run('list',{},{...author,userIds:{'a@example.org':'user2'}}))
 assert.throws(()=>run('void',{id:credentials.id},author))
 run('grant',grant,{...author,master:true})
 assert.throws(()=>run('pause',{id:credentials.id},author))
 const cashier={master:false,pdv:'a',email:'cashier'}
 const code=run('generate',{...credentials,q:[1,0]}).code.value
 const {lock}=run('lookup',{code},cashier)
 assert.throws(()=>run('confirm',{lock,q:[1,0]},{...cashier,pdv:'b'}))
 run('confirm',{lock,q:[1,0]},cashier)
 for(const role of [cashier,{...author,scope:['a']}]){
 const {cards,history}=run('list',{},role)
 assert.equal(cards.length,0)
 assert.equal(history.length,1)
 assert.throws(()=>run('issue',{},role))
 assert.throws(()=>run('grant',grant,role))
 }
 assert.equal(run('list',{},{...author,scope:['b']}).history.length,0)
 assert.equal(run('list',{},{...cashier,pdv:'b'}).history.length,0)
})
test('Supabase simulado rechaza doble confirmación con la misma revisión',async()=>{
 const {passCloud}=await import('./pass-cloud.mjs')
 let row
 async function request(table,query,params){
 if(!params)return row?[structuredClone(row)]:[]
 if(row&&!query.includes('revision=eq.'+row.revision+'&'))return []
 row=params.body
 return [{id:row.id}]
 }
 const {run,credentials,card,ctx}=setup()
 const {lock}=run('lookup',{code:run('generate',{...credentials,q:[1,0]}).code.value})
 await passCloud(s=>s.cards.push(card),request)
 const confirm=()=>passCloud(s=>execute(s,{op:'confirm',lock,q:[1,0]},ctx),request)
 const results=await Promise.allSettled([confirm(),confirm()])
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 assert.equal(await passCloud(s=>s.cards[0].log.length,request),1)
})
import {issuanceCatalog} from './pass.mjs'
test('Gift Card aprobada admite emisión pero la versión anterior no habilita canjes',()=>{
 const now=Date.parse('2026-12-01T18:00Z'),start='2026-12-01',end='2026-12-30'
 const details={title:'Regalo',startsOn:start,endsOn:end,pdvIds:['a'],benefits:[{id:'b',title:'Copa',code:'COPA'}]}
 const records=[{id:'r',versions:[{number:2,state:'approved',details}]}]
 const offers=issuanceCatalog(records,[{id:'a'}],new Date(now),true)
 const s={cards:[],grants:[]},ctx={master:true,now,secret:'test',offers}
 const [card]=execute(s,{op:'issue',key:'r/2',personal:false,ids:[offers[0].items[0].id],start,end,total:30,limit:1,count:1},ctx).issued
 const view={...card,op:'view'}
 assert.equal(execute(s,view,{...ctx,offers:[{...offers[0],key:'r/1'}]}).available,0)
 const pending=execute(s,view,{...ctx,offers:[]})
 assert.equal(pending.available,0)
 assert.match(pending.reason,/no está activa/)
 assert.equal(pending.remaining,30)
 assert.equal(execute(s,view,ctx).available,1)
 records[0].versions[0].state='draft'
 assert.equal(issuanceCatalog(records,[{id:'a'}],new Date(now),false).length,0)
})
test('Coordinación selecciona el PDV y la reserva queda vinculada a esa caja',()=>{
 const {run,credentials,card}=setup()
 const code=run('generate',{...credentials,q:[1,0]}).code.value
 const master={pdv:null,master:true}
 assert.throws(()=>run('lookup',{code,place:'b'},{pdv:null,master:false}))
 const {lock}=run('lookup',{code,place:'b'},master)
 assert.throws(()=>run('confirm',{lock,q:[1,0],place:'a'},master))
 run('confirm',{lock,q:[1,0],place:'b'},master)
 assert.equal(card.log[0].store,'B')
 assert.equal(card.log[0].email,'owner')
})
test('Enero de 2027 permite 30 consumos en 31 días con un día de flexibilidad',()=>{
 const start='2027-01-01',end='2027-01-31'
 const {run}=setup()
 const who={now:Date.parse(start+'T18:00Z'),offers:[{key:'enero/1',items:[{id:1,places:['a'],startsOn:start,endsOn:end}]}]}
 const body={key:'enero/1',personal:false,ids:[1],count:1,start,end,total:30,limit:1,expire:true}
 const [card]=run('issue',body,who).issued
 const view=n=>run('view',card,{...who,now:who.now+86400000*n})
 assert.equal(view(0).available,1)
 assert.equal(view(1).remaining,30)
 assert.equal(view(2).lost,1)
 assert.equal(view(30).remaining,1)
 assert.throws(()=>run('issue',{...body,total:32},who),/caben 31/)
 assert.throws(()=>run('issue',{...body,limit:0},who),/máximo diario/)
})
test('Solo Coordinación cambia el PIN, invalida la reserva y conserva los consumos',()=>{
 const {run,credentials,card}=setup()
 const generate=()=>run('generate',{...credentials,q:[1,0]}).code.value
 const {lock}=run('lookup',{code:generate()})
 run('confirm',{lock,q:[1,0]})
 const reserved=run('lookup',{code:generate()})
 const log=structuredClone(card.log)
 const body={id:card.id}
 assert.throws(()=>run('resetPin',body,{master:false}),/Coordinación/)
 card.failures=5
 card.retryAt=Date.now()
 const {pin}=run('resetPin',body)
 assert.match(pin,/^[0-9]{8}$/)
 assert.notEqual(pin,credentials.pin)
 assert.notEqual(card.pin,pin)
 assert.equal(card.failures,undefined)
 assert.equal(card.retryAt,undefined)
 assert.throws(()=>run('view',credentials),/PIN incorrecto/)
 assert.throws(()=>run('confirm',{lock:reserved.lock,q:[1,0]}))
 assert.equal(run('view',{...credentials,pin}).remaining,29)
 assert.deepEqual(card.log,log)
 assert.equal(card.pinChanges[0].email,'owner')
})
import {createHmac} from 'node:crypto'
test('Una tarjeta anterior conserva el acceso hasta migrar al portal mediante restablecimiento',()=>{
 const {run,card,ctx}=setup()
 const link='a'.repeat(48),pin='1234'
 delete card.portal
 card.link=link
 card.pin=createHmac('sha256',ctx.secret).update(link+':'+pin).digest('hex')
 assert.throws(()=>run('view',{pin}))
 const before=run('view',{pin,link})
 const next=run('resetPin',{id:card.id})
 assert.throws(()=>run('view',{pin,link}))
 assert.equal(run('view',{pin:next.pin}).remaining,before.remaining)
})
test('Una emisión múltiple genera PIN distintos y cada PIN identifica su propia tarjeta',()=>{
 const {run}=setup()
 const {issued}=run('issue',{key:'offer/1',ids:[1],personal:false,count:15,total:1,limit:1,start,end})
 assert.equal(new Set(issued.map(x=>x.pin)).size,15)
 for(const {id,pin} of issued)assert.equal(run('view',{pin}).id,id)
})
