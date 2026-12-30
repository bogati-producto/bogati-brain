import {giftHost} from '@/lib/pass-host.mjs'
import {passCloud} from '@/lib/pass-cloud.mjs'
import {execute,findPass,transact,catalog,issuanceCatalog} from '@/lib/pass.mjs'
import {recipeSession,sameOrigin,loginAllowed} from '@/lib/recipe-auth.mjs'
import {currentAccess} from '@/lib/recipe-access-provider.mjs'
import {recipeBody} from '@/lib/recipe-errors.mjs'
import {cloudEnabled} from '@/lib/recipe-cloud.mjs'
import {currentPdvDirectory,convenioIdentity} from '@/lib/convenio-directory.mjs'
import {openConvenioStore} from '@/lib/convenio-store.mjs'
import {readFileSync,existsSync} from 'node:fs'
export async function POST(req){
 if(!sameOrigin(req))return new Response(null,{status:403})
 const headers={'Cache-Control':'private, no-store'}
 try{
 const b=await recipeBody(req,100000)
 const client=['view','generate','cancel'].includes(b.op)
 const portal=giftHost(req.headers.get('host'))
 if(portal&&!client)return new Response(null,{status:403})
 const access=await currentAccess(),actor=client?null:recipeSession(req,access),identity=convenioIdentity(actor)
 if(!client&&identity.convenios==='none')return Response.json({error:'Ingresa en Brain con acceso a Convenios.'},{status:403,headers})
 const common=typeof b.pin==='string'&&/^\d{8}$/.test(b.pin)
 if(client&&!common&&(portal||typeof b.pin!=='string'||!/^\d{4}$/.test(b.pin)||!/^[a-f0-9]{48}$/.test(b.link)))throw Error('Revisa el PIN de acceso.')
 const ip=req.headers.get('x-vercel-forwarded-for')?.split(',')[0]||'local'
 if((client||b.op==='lookup')&&!loginAllowed('bp:'+ (client?(common?'portal:'+ip:b.link):actor.email)))throw Error('Espera un minuto para volver a intentar.')
 const cloud=cloudEnabled(),directory=b.op==='permission'?[]:await currentPdvDirectory(),master=identity.convenios==='coordinator'
 if(b.op==='station')return Response.json(master?{places:directory.map(({id,name})=>({id,name}))}:{station:directory.find(p=>p.id===identity.pdvId)?.name||'Sin PDV asignado'},{headers})
 const store=openConvenioStore()
 try{
 const offers=['permission','resetPin','pause','grant','void','release','cancel'].includes(b.op)||b.op==='list'&&!master&&identity.convenios!=='author'?[]:(b.op==='list'||b.op==='issue'?issuanceCatalog:catalog)(await store.read(),directory,new Date(),master)
 if(!cloud&&existsSync('.local-data/pass-demo.json'))offers.push(JSON.parse(readFileSync('.local-data/pass-demo.json','utf8')))
 const authors=access.users.filter(u=>convenioIdentity(u).convenios==='author'&&u.id)
 const ctx={directory,master,email:actor?.email,pdv:identity.convenios==='pdv'&&directory.some(p=>p.id===identity.pdvId)?identity.pdvId:null,scope:identity.convenios==='operations'?actor.storeIds||[]:[],secret:access.secret,offers,users:authors.map(u=>u.email),userIds:Object.fromEntries(authors.map(u=>[u.email,u.id]))}
 const result=await (cloud?passCloud:transact)(s=>{
  if(!client)return execute(s,b,ctx)
  const card=findPass(s.cards,b,access.secret)
  if(!card)throw Error('Tarjeta o PIN incorrectos')
  if(card.retryAt>Date.now()&&card.failures>=5)throw Error('Demasiados intentos. Espera 15 minutos.')
  try{
   const value=execute(s,b,ctx)
   delete card.failures;delete card.retryAt
   return value
  }catch(e){
   if(e.message!=='PIN incorrecto')throw e
   if(!card.retryAt||card.retryAt<=Date.now()){card.failures=0;card.retryAt=Date.now()+900000}
   card.failures++
   return {error:'Tarjeta o PIN incorrectos'}
  }
 })
 if(result.error)return Response.json(result,{status:400,headers})
 return Response.json(result,{headers})
 }finally{store.close?.()}
 }catch(e){return Response.json({error:e instanceof TypeError||e.code?'No se pudo procesar la solicitud':e.message},{status:400,headers})}
}
