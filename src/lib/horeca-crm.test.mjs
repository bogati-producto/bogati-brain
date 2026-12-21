import assert from 'node:assert/strict';
import test from 'node:test';
import {crmWhatsappUrl,applyCrm,crmAlerts,crmView,newCrm} from './horeca-crm.mjs';
import {crmRole} from './horeca-crm-access.mjs';
import {issueRecipeSession} from './recipe-auth.mjs';
import {GET as getCrm, POST as postCrm} from '../app/api/recipes/horeca-crm/route.js';
import {POST as postHoreca} from '../app/api/recipes/horeca/[...path]/route.js';
import {seed} from '../../apps/cotizador-horeca/public/engine.mjs';

test('CRM deals, duplicate merge, permissions, payments and two independent reminder inboxes',()=>{
  const state=newCrm();
  const ana={id:'ana',email:'ana@example.test',role:'seller',campaigns:true};
  const luis={id:'luis',email:'luis@example.test',role:'seller',campaigns:false};
  const other={id:'other',email:'other@example.test',role:'seller',campaigns:false};
  const manager={...other,role:'manager',campaigns:true};
  const users=[ana,luis,other];
  const now='2026-12-13T15:00:00Z', later='2026-12-13T15:10:00Z';
  const act=(actor,action,quote=null,at=now)=>applyCrm(state,action,actor,users,quote,at);
  assert.equal(crmRole({horeca:'basic',crmRole:'seller',convenios:'pdv'}),'none');
  assert.throws(()=>act(ana,{type:'campaign',name:'ExpoHoreca',investment:'5000'}),{status:403});
  act(manager,{type:'campaign',name:'ExpoHoreca',investment:'5000'});
  const campaignId=state.campaigns[0].id;
  const contactId=act(ana,{type:'contact',name:'Cafetería',phone:'0991234567',campaignIds:[campaignId]});
  const dealId=act(ana,{type:'deal',contactId,title:'Pedido de 36 litros',campaignId,stage:'Esperando pago'});
  const quote={id:'quote-1',number:'BGT-2026-00001',net:200,total:230};
  act(ana,{type:'quote',dealId},quote);
  assert.equal(state.deals[0].gross,23000);
  assert.equal(crmView(state,luis,users).deals.length,0);
  act(ana,{type:'share',contactId,userId:luis.id});
  const legacyContact=state.contacts.find(row=>row.id===contactId);
  delete legacyContact.creatorId;
  assert.deepEqual(crmView(state,ana,users,{createdByMe:true}).contacts.map(row=>row.id),[contactId]);
  assert.deepEqual(crmView(state,luis,users,{createdByMe:true}).contacts,[]);
  assert.deepEqual(crmView(state,manager,users,{createdByMe:true}).contacts,[]);
  assert.equal(crmView(state,luis,users).report,null);
  assert.throws(()=>act(luis,{type:'deleteContact',contactId}),{status:403});
  const taskId=act(luis,{type:'task',contactId,dealId,title:'Llamar al cliente',dueAt:later,early:0});
  act(luis,{type:'activity',contactId,taskId,kind:'Llamada',detail:'Llamé y no contestó.'});
  const history=crmView(state,luis,users).history;
  assert.deepEqual(history.filter(row=>row.taskId===taskId).map(row=>row.dealId),[dealId,dealId]);
  assert.equal(history.find(row=>row.quoteId===quote.id).dealId,dealId);
  assert.equal(crmAlerts(state,ana,now).length,0);
  const [alert]=crmAlerts(state,ana,later);
  assert.equal(crmAlerts(state,luis,later)[0].id,alert.id);
  assert.equal(crmAlerts(state,other,later).length,0);
  act(ana,{type:'readAlert',id:alert.id},null,later);
  assert.equal(crmAlerts(state,ana,later)[0].read,true);
  assert.equal(crmAlerts(state,luis,later)[0].read,false);
  act(luis,{type:'completeTask',id:taskId},null,later);
  assert.deepEqual([crmAlerts(state,ana,later),crmAlerts(state,luis,later)],[[],[]]);
  act(luis,{type:'payment',dealId,amount:'25',reference:'DEP-1',date:'2026-12-13'});
  assert.equal(crmView(state,manager,users).report[0].buyers,1);
  act(luis,{type:'voidPayment',dealId,id:state.deals[0].payments[0].id});
  assert.equal(state.deals[0].stage,'Esperando pago');
  assert.equal(crmView(state,manager,users).report[0].buyers,0);
  const duplicate=act(other,{type:'contact',name:'Cafetería 2',phone:'+593991234567'},null,later);
  assert.equal(crmView(state,other,users).contacts[0].duplicate.createdBy,ana.email);
  act(other,{type:'activity',contactId:duplicate,kind:'Nota',detail:'Segunda conversación'});
  act(other,{type:'merge',contactId:duplicate,otherId:contactId});
  assert.equal(state.contacts.length,1);
  assert.ok(state.history.some(row=>row.contactId===contactId&&row.detail==='Segunda conversación'));
  act(ana,{type:'transfer',contactId,userId:luis.id});
  assert.equal(crmView(state,ana,users).contacts.length,0);
  const transferred=crmView(state,luis,users);
  assert.equal(transferred.deals[0].id,dealId);
  assert.equal(transferred.tasks[0].id,taskId);
});

test('activities follow their originating contact, deal or task and rescheduling preserves the links',()=>{
  const state=newCrm();
  const actor={id:'seller',email:'seller@example.test',role:'seller'};
  const now='2026-12-14T15:00:00Z';
  const act=action=>applyCrm(state,action,actor,[actor],null,now);
  const contactId=act({type:'contact',name:'Cafetería'});
  const otherContact=act({type:'contact',name:'Hotel'});
  const dealId=act({type:'deal',contactId,title:'Pedido de diciembre'});
  const secondDeal=act({type:'deal',contactId,title:'Pedido de enero'});
  const otherDeal=act({type:'deal',contactId:otherContact,title:'Pedido del hotel'});
  const task={type:'task',contactId,dealId,title:'Llamar',early:0,dueAt:'2026-12-15T15:00:00Z'};
  assert.throws(()=>act({...task,dealId:otherDeal}),{status:404});
  const taskId=act(task);
  const note={type:'activity',contactId,kind:'Llamada'};
  act({...note,detail:'Primer contacto'});
  act({...note,dealId,detail:'Confirmó los sabores'});
  act({...note,taskId,detail:'No respondió'});
  assert.throws(()=>act({...note,contactId:otherContact,taskId,detail:'Otro cliente'}),{status:404});
  assert.throws(()=>act({...task,id:taskId,dealId:secondDeal}),{status:409});
  const {dealId:ignoredDeal,...reschedule}=task;
  assert.equal(ignoredDeal,dealId);
  act({...reschedule,id:taskId,dueAt:'2026-12-16T15:00:00Z'});
  assert.equal(state.tasks[0].dealId,dealId);
  assert.deepEqual(state.history.filter(row=>row.kind==='Llamada').map(row=>[row.contactId,row.dealId,row.taskId]),[
    [contactId,null,undefined],[contactId,dealId,undefined],[contactId,dealId,taskId],
  ]);
});

test('price lists stay on the contact and successive quotes share a negotiation',()=>{
  const state=newCrm();
  const actor={id:'seller',email:'seller@example.test',role:'seller'};
  const now='2026-12-14T15:00:00Z';
  const act=(action,quote)=>applyCrm(state,action,actor,[actor],quote,now);
  const priceList={type:'priceList',flowId:'list-1',contact:{name:'Demo Café',email:'cafe@example.test'}};
  assert.throws(()=>act({type:'priceList',flowId:'no-contact'}),{status:400});
  const contactId=act(priceList);
  assert.equal(act(priceList),contactId);
  assert.throws(()=>act({...priceList,flowId:'duplicate-contact'}),{status:409});
  assert.equal(state.deals.length,0);
  const start={type:'commercialDeal',flowId:'quote-1',title:'Primer pedido',contactId};
  const dealId=act(start);
  assert.equal(act(start),dealId);
  const [deal]=state.deals;
  act({type:'priceList',contactId,flowId:'list-2'});
  assert.equal(deal.stage,'Nuevo');
  assert.equal(act({type:'commercialDeal',flowId:'quote-1',contactId:deal.contactId,dealId}),dealId);
  act({type:'quote',dealId},{id:'quote-1',number:'BGT-2026-00001',net:200,total:230});
  assert.equal(deal.stage,'Cotización emitida');
  act({type:'quote',dealId},{id:'quote-2',number:'BGT-2026-00002',net:250,total:287.5});
  assert.equal(deal.activeQuoteId,'quote-1');
  act({type:'selectQuote',dealId,quoteId:'quote-2'});
  assert.equal(deal.activeQuoteId,'quote-2');
  assert.equal(deal.gross,28750);
  act({type:'sendQuote',dealId,quoteId:'quote-2'});
  act({type:'sendQuote',dealId,quoteId:'quote-2'});
  assert.equal(deal.quotes[1].sentAt,now);
  assert.equal(state.history.filter(row=>row.kind==='Cotización enviada').length,1);
  act({type:'priceList',contactId,flowId:'list-3'});
  assert.equal(deal.stage,'Cotización enviada');
  assert.equal(state.contacts.length,1);
  assert.equal(state.deals.length,1);
  assert.deepEqual(deal.quotes.map(row=>row.id),['quote-1','quote-2']);
  const lists=state.history.filter(row=>row.kind==='Lista de precios');
  assert.equal(lists.length,3);
  assert.ok(lists.every(row=>row.contactId===contactId&&row.dealId===null));
  assert.equal(crmAlerts(state,actor,now).length,0);
  const newFromQuote={type:'commercialContact',flowId:'new-prospect',contact:{name:'Segundo café',phone:'0991234567'}};
  const prospectId=act(newFromQuote);
  assert.equal(act(newFromQuote),prospectId);
  assert.equal(state.deals.length,1);
  const nextDeal=act({type:'commercialDeal',flowId:'quote-3',contactId:prospectId,title:'Cotización Horeca'});
  assert.equal(state.deals.find(row=>row.id===nextDeal).contactId,prospectId);
});

test('five Horeca sales journeys through the request handlers',async t=>{
  const env={VERCEL:'1',VERCEL_ENV:'production',SUPABASE_URL:'https://db.example.invalid',SUPABASE_SECRET_KEY:'sb_secret_test'};
  const previous=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  Object.assign(process.env,env);
  t.after(()=>{for(const [key,value] of Object.entries(previous)){
    if(value===undefined)delete process.env[key];
    else process.env[key]=value;
  }});
  const user={id:'seller',email:'seller@example.invalid',role:'viewer',horeca:'basic',crmRole:'seller',credentialVersion:'1'};
  const access={secret:'test-session-key',users:[user]};
  const origin='https://bogati.example.invalid';
  const cookie='recipe_session='+issueRecipeSession({...access,user,role:user.role},user.email);
  const config=seed();
  let crm, horeca;
  t.mock.method(globalThis,'fetch',async(input,options)=>{
    const url=new URL(input);
    assert.equal(url.origin,env.SUPABASE_URL);
    assert.equal(options.headers.apikey,env.SUPABASE_SECRET_KEY);
    if(url.pathname.endsWith('/producto_store'))return Response.json([{revision:0,value:access}]);
    if(url.pathname.endsWith('/horeca_read_state'))return Response.json(horeca);
    if(url.pathname.endsWith('/horeca_commit_state')){
      const payload=JSON.parse(options.body);
      assert.equal(payload.p_expected_revision,horeca.revision);
      horeca={config:payload.p_config,revision:horeca.revision+1,quotes:[...payload.p_new_quotes,...horeca.quotes]};
      return Response.json(true);
    }
    assert.ok(url.pathname.endsWith('/horeca_crm_store'));
    if(options.method==='PATCH'){
      assert.equal(url.searchParams.get('revision'),'eq.'+crm.revision);
      crm=JSON.parse(options.body);
      return Response.json([{id:'crm'}]);
    }
    return Response.json([crm]);
  });
  const req=(path,body)=>new Request(origin+'/api/recipes/'+path,{
    method:body?'POST':'GET',headers:{origin,cookie,'Content-Type':'application/json'},
    ...(body&&{body:JSON.stringify(body)}),
  });
  async function read(response,status=200){
    const data=await response.json();
    assert.equal(response.status,status,data.error);
    return data;
  }
  const action=async(body,status)=>read(await postCrm(req('horeca-crm',body)),status);
  const view=async(query='')=>read(await getCrm(req('horeca-crm'+query)));
  const stage=async(id)=> (await view()).deals.find(row=>row.id===id).stage;
  const contact=async name=>(await action({type:'contact',name})).id;
  const deal=async(contactId,title='Pedido')=>(await action({type:'deal',contactId,title})).id;
  const move=(id,contactId,stage,fields={})=>action({type:'deal',id,contactId,title:'Pedido',stage,...fields});
  async function issue(contactId,dealId,{send=true}={}){
    const started=await action({type:'commercialDeal',flowId:crypto.randomUUID(),contactId,dealId,title:'Pedido'});
    const draft={configRevision:config.revision,items:[{flavor:'t0',presentation:'p12',qty:2}],city:'gye',logistics:'none',
      anonymous:false,client:'Café de prueba',taxId:'',seller:'Vendedor',contact:'',payment:'Contado',notes:'',validity:15};
    const quote=await read(await postHoreca(req('horeca/api/quotes',draft),{params:Promise.resolve({path:['api','quotes']})}),201);
    await action({type:'quote',dealId:started.id,quoteId:quote.id});
    const stored=await view('?view=quote&dealId='+started.id+'&quoteId='+quote.id);
    assert.equal(stored.quote.result.total,quote.result.total);
    if(send)await action({type:'sendQuote',dealId:started.id,quoteId:quote.id});
    return started.id;
  }
  const payment=dealId=>action({type:'payment',dealId,amount:'10',reference:'ABONO-TEST',date:'2026-12-14'});
  async function scenario(name,run){
    await t.test(name,async()=>{
      crm={revision:0,value:newCrm()};
      horeca={revision:0,config,quotes:[]};
      await run();
    });
  }

  await scenario('Nueva cotización con contacto nuevo, factura y abono',async()=>{
    const {id}=await action({type:'commercialContact',flowId:'new',contact:{name:'Café Nuevo'}});
    assert.deepEqual((await view('?view=quoteContacts')).contacts.map(row=>row.id),[id]);
    const dealId=await issue(id);
    assert.equal(await stage(dealId),'Cotización enviada');
    await move(dealId,id,'Esperando pago',{invoice:'FAC-1'});
    assert.equal(await stage(dealId),'Esperando pago');
    await payment(dealId);
    assert.equal(await stage(dealId),'Ganado');
  });
  await scenario('Nueva cotización para una negociación existente con otra abierta',async()=>{
    const id=await contact('Café Recurrente');
    const first=await deal(id), second=await deal(id,'Segundo pedido');
    await move(second,id,'Pedido confirmado');
    assert.equal(await stage(second),'Pedido confirmado');
    await issue(id,second);
    assert.equal(await stage(first),'Nuevo');
    assert.equal(await stage(second),'Cotización enviada');
    await move(second,id,'Perdido',{lostReason:'Pospuso la compra'});
    assert.equal(await stage(second),'Perdido');
  });
  await scenario('Lista de precios para contacto nuevo y seguimiento hasta ganar',async()=>{
    const {id}=await action({type:'priceList',flowId:'pdf',contact:{name:'Café desde lista'}});
    const afterList=await view();
    assert.equal(afterList.deals.length,0);
    assert.ok(afterList.history.some(row=>row.contactId===id&&row.kind==='Lista de precios'&&!row.dealId));
    const dealId=await issue(id);
    await move(dealId,id,'Esperando pago',{invoice:'FAC-2'});
    await payment(dealId);
    assert.equal(await stage(dealId),'Ganado');
  });
  await scenario('CRM recorre las ocho etapas de venta y después entrega',async()=>{
    const id=await contact('Café Seguimiento');
    const dealId=await deal(id);
    const stages=[await stage(dealId)];
    for(const next of ['Contactado','Lista enviada','Pedido confirmado']){
      await action({type:'activity',contactId:id,dealId,kind:next==='Lista enviada'?'Lista enviada':'WhatsApp',detail:next});
      await move(dealId,id,next);
      stages.push(await stage(dealId));
    }
    await issue(id,dealId,{send:false});
    stages.push(await stage(dealId));
    const [{id:quoteId}]=(await view()).deals[0].quotes;
    await action({type:'sendQuote',dealId,quoteId});
    stages.push(await stage(dealId));
    await move(dealId,id,'Esperando pago',{invoice:'FAC-3'});
    stages.push(await stage(dealId));
    await payment(dealId);
    stages.push(await stage(dealId));
    assert.deepEqual(stages,['Nuevo','Contactado','Lista enviada','Pedido confirmado','Cotización emitida','Cotización enviada','Esperando pago','Ganado']);
    await move(dealId,id,'Ganado',{invoice:'FAC-3',delivery:'Entregado'});
    assert.equal((await view()).deals[0].delivery,'Entregado');
  });
  await scenario('CRM anula el único abono y cierra como perdido con motivo',async()=>{
    const id=await contact('Café Abono Anulado');
    const dealId=await deal(id);
    await issue(id,dealId);
    await move(dealId,id,'Esperando pago',{invoice:'FAC-4'});
    const paid=await payment(dealId);
    assert.equal(await stage(dealId),'Ganado');
    await action({type:'voidPayment',dealId,id:paid.deals[0].payments[0].id});
    assert.equal(await stage(dealId),'Esperando pago');
    await action({type:'deal',id:dealId,contactId:id,title:'Pedido',stage:'Perdido'},400);
    await move(dealId,id,'Perdido',{lostReason:'Canceló el pedido'});
    assert.equal(await stage(dealId),'Perdido');
  });
});

test('WhatsApp abre celulares ecuatorianos e internacionales sin enviar mensajes',()=>{
 for(const phone of ['099 123 4567','991234567','+593 99 123 4567','593991234567','00593991234567'])
  assert.equal(crmWhatsappUrl(phone),'https://wa.me/593991234567');
 assert.equal(crmWhatsappUrl('+34 612 345 678'),'https://wa.me/34612345678');
 for(const phone of [null,'','098','+593 0991234567','0991234567 ext 5','0991234567 / 0987654321'])
  assert.equal(crmWhatsappUrl(phone),null);
});
