import assert from 'node:assert/strict';
import test from 'node:test';
import {announcementStyles,announcementView,applyAnnouncement,newAnnouncements} from './announcements.mjs';
import {announcementDestinationUrl,parseAnnouncementDestination} from './announcement-destinations.mjs';

const now='2026-12-14T15:00:00.000Z';
const later='2026-12-15T15:00:00.000Z';
const admin={userId:'admin',id:'admin',role:'admin',email:'producto@bogati.ec'};
const store=(id,pdvId)=>({userId:id,id,role:'viewer',email:id+'@example.invalid',convenios:'pdv',pdvId});
const colon=store('colon','colon'), colleague=store('second','colon'), sur=store('sur','sur');
const directory=[{id:'colon',name:'La Colón'},{id:'sur',name:'Quito Sur'}];
const publication={type:'save',title:'Nuevo convenio',message:'Consulta las condiciones.',template:9,
 colorStart:'#fb7722',colorEnd:'#d02040',audience:'pdv',pdvIds:['colon'],buttonLabel:'Ver convenio',
 buttonUrl:'https://bogati.example.invalid/convenio'};

test('anuncio programado por PDV y confirmaciones por cuenta agrupadas por local',()=>{
 const state=newAnnouncements(), users=[admin,colon,colleague,sur];
 applyAnnouncement(state,{...publication,startsAt:later},admin,directory,now);
 const [item]=state.items;
 const view=(account,date,manage=false)=>announcementView(state,account,users,directory,date,manage).items;
 const confirm={type:'receive',id:item.id,bannerVersion:item.bannerVersion};
 assert.deepEqual(view(colon,now),[]);
 assert.equal(announcementView(state,admin,users,directory,now).nextChangeAt,later);
 assert.deepEqual(view(sur,later),[]);
 assert.equal(view(colon,later)[0].active,true);
 assert.equal(view(admin,later)[0].active,true);
 assert.throws(()=>applyAnnouncement(state,confirm,sur,directory,later),{status:404});
 applyAnnouncement(state,confirm,admin,directory,later);
 applyAnnouncement(state,confirm,colleague,directory,later);
 applyAnnouncement(state,confirm,colleague,directory,'2026-12-16T00:00:00Z');
 assert.equal(view(colon,later)[0].receivedAt,undefined);
 assert.deepEqual(view(admin,later,true)[0].recipients,[{id:'colon',label:'La Colón',at:later,by:colleague.email}]);
 applyAnnouncement(state,{...publication,id:item.id,version:item.version,message:'Horario actualizado.'},admin,directory,later);
 assert.throws(()=>applyAnnouncement(state,confirm,colleague,directory,later),{status:409});
 assert.equal(view(admin,later,true)[0].recipients[0].at,undefined);
 applyAnnouncement(state,{type:'archive',id:item.id},admin,directory,later);
 assert.equal(view(colon,later)[0].active,false);
});

test('permisos, plantillas, colores y enlaces externos',()=>{
 assert.equal(announcementStyles.length,10);
 const state=newAnnouncements();
 assert.throws(()=>applyAnnouncement(state,publication,colon,directory,now),{status:403});
 assert.throws(()=>applyAnnouncement(state,{...publication,buttonUrl:'javascript:alert(1)'},admin,directory,now),{status:400});
 assert.throws(()=>applyAnnouncement(state,{...publication,colorStart:'red'},admin,directory,now),{status:400});
 const seller={userId:'seller',role:'viewer',horeca:'basic'};
 const marketing={userId:'marketing',role:'viewer',convenios:'author'};
 applyAnnouncement(state,{...publication,audience:'commercial'},admin,directory,now);
 applyAnnouncement(state,{...publication,audience:'horeca'},admin,directory,now);
 applyAnnouncement(state,{...publication,audience:'all'},admin,directory,now);
 const audiences=account=>announcementView(state,account,[],directory,now).items.map(item=>item.audience).sort();
 assert.deepEqual(audiences(seller),['all','commercial','horeca']);
 assert.deepEqual(audiences(marketing),['all','commercial']);
 assert.deepEqual(audiences(colon),['all']);
});

test('cada destino interno conserva tipo e ID y genera un enlace dentro del portal',()=>{
 for(const type of ['product','material','convenio','contact','campaign']){
  const state=newAnnouncements(),id='id / & ñ';
  applyAnnouncement(state,{...publication,destination:{type,id},buttonUrl:'https://outside.example.invalid'},admin,directory,now);
  const url=new URL(state.items[0].buttonUrl,'https://bogati.example.invalid');
  assert.equal(url.origin,'https://bogati.example.invalid');
  assert.deepEqual(parseAnnouncementDestination(url.searchParams),{type,id});
 }
 assert.equal(announcementDestinationUrl('unknown','1'),null);
 assert.throws(()=>applyAnnouncement(newAnnouncements(),{...publication,destination:{type:'unknown',id:'1'}},admin,directory,now),{status:400});
});

test('los destinatarios solo reciben su confirmación y la administración se limita a cuentas internas',()=>{
 const state=newAnnouncements();
 const otherAdmin={...admin,userId:'editor',id:'editor',email:'editor@example.invalid',announcementRole:'manager'};
 const shared={role:'admin'};
 applyAnnouncement(state,publication,admin,directory,now);
 const [item]=state.items;
 applyAnnouncement(state,{type:'receive',id:item.id,bannerVersion:item.bannerVersion},colleague,directory,now);
 const users=[admin,otherAdmin,colon,colleague,sur];
 const view=actor=>announcementView(state,actor,users,directory,now,true);
 assert.equal(view(otherAdmin).items[0].recipients[0].by,colleague.email);
 assert.equal(view(colon).items[0].recipients,undefined);
 assert.equal(view(colon).items[0].receivedAt,undefined);
 assert.deepEqual(view(sur).items,[]);
 assert.equal(view(shared).canPublish,false);
 assert.throws(()=>applyAnnouncement(state,{type:'archive',id:item.id},colon,directory,now),{status:403});
 assert.throws(()=>applyAnnouncement(state,{type:'receive',id:item.id,bannerVersion:item.bannerVersion},shared,directory,now),{status:404});
 applyAnnouncement(state,{type:'archive',id:item.id},otherAdmin,directory,now);
 assert.equal(view(colon).items[0].active,false);
});

test('una persona con permiso de publicar solo administra sus anuncios',()=>{
 const state=newAnnouncements();
 const publisher={userId:'publisher',id:'publisher',role:'viewer',email:'pub@example.invalid',announcementRole:'publisher'};
 const productEditor={userId:'other',role:'admin',email:'other@example.invalid'};
 const users=[admin,publisher,colon];
 applyAnnouncement(state,publication,admin,directory,now);
 applyAnnouncement(state,{...publication,audience:'internal'},publisher,directory,now);
 const [other,own]=state.items;
 const managed=actor=>announcementView(state,actor,users,directory,now,true).items;
 assert.deepEqual(managed(publisher).map(item=>item.id),[own.id]);
 assert.equal(managed(admin).length,2);
 assert.equal(announcementView(state,productEditor,users,directory,now).canPublish,false);
 assert.throws(()=>applyAnnouncement(state,{type:'archive',id:other.id},publisher,directory,now),{status:404});
 assert.throws(()=>applyAnnouncement(state,{...publication,id:other.id,version:other.version},publisher,directory,now),{status:404});
 assert.throws(()=>applyAnnouncement(state,publication,{...colon,announcementRole:'manager'},directory,now),{status:403});
 assert.deepEqual(announcementView(state,colon,users,directory,now).items.map(item=>item.id),[other.id]);
 assert.deepEqual(announcementView(state,{role:'viewer'},users,directory,now).items,[]);
 applyAnnouncement(state,{type:'archive',id:own.id},publisher,directory,now);
 assert.equal(own.archivedAt,now);
});

test('Gestores y zonales solo publican y consultan anuncios de sus establecimientos',()=>{
 const state=newAnnouncements();
 for(const storeRole of ['manager','zonal']){
  const account={userId:storeRole,storeRole,storeIds:['colon'],convenios:'operations'};
  for(const invalid of [{audience:'all'},{pdvIds:['sur']},{pdvIds:['sur','colon']}]){
   assert.throws(()=>applyAnnouncement(state,{...publication,...invalid},account,directory,now),{status:403});
  }
  applyAnnouncement(state,publication,account,directory,now);
  assert.equal(announcementView(state,account,[colon,sur],directory,now,true).items.length,1);
  assert.equal(announcementView(state,{...account,storeIds:['sur']},[],directory,now).items.length,0);
 }
 assert.equal(announcementView(state,colon,[],directory,now).items.length,2);
 assert.equal(announcementView(state,sur,[],directory,now).items.length,0);
});

test('Los resultados son independientes de la publicación y respetan la audiencia',()=>{
 const state=newAnnouncements();
 const publisher={userId:'p',announcementRole:'publisher',announcementResults:false};
 const reader={userId:'r',announcementResults:true,role:'viewer'};
 applyAnnouncement(state,{...publication,audience:'all'},publisher,directory,now);
 applyAnnouncement(state,publication,admin,directory,now);
 const results=u=>announcementView(state,u,[colon,sur],directory,now,true);
 assert.equal(results(publisher).items[0].recipients,undefined);
 assert.equal(results(reader).items.length,1);
 assert.equal(results(reader).items[0].recipients.length,2);
 assert.throws(()=>applyAnnouncement(state,publication,reader,directory,now),{status:403});
 assert.equal(results({...colon,announcementResults:true}).canReadResults,false);
});
