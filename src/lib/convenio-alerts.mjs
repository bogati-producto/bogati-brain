const labels={
 submit:'Solicitud por revisar', approve:'Solicitud aprobada',
 return:'Solicitud devuelta', confirm:'Activación confirmada'
};

export function makeNotice(record){
 const event=record.activity[0];
 if(!Object.hasOwn(labels,event.action))return null;
 const version=record.versions.at(-1);
 const d=version.details;
 const item={id:record.id+'-'+record.revision,offerId:record.id,version:event.version,
  action:event.action,dueAt:event.at,title:d.title||d.partner,author:record.author};
 if(event.action==='return')item.note=event.note;
 if(event.action==='confirm'){
  item.pdvIds=event.pdvIds;
  item.effectiveAt=version.effectiveAt;
  item.removed=version.removedIds||[];
  item.periods=(d.format===2?d.benefits:[d]).map(b=>({
   ids:b.pdvIds.filter(id=>event.pdvIds.includes(id)),start:b.startsOn,end:b.endsOn,opens:b.opens,closes:b.closes
  })).filter(p=>p.ids.length);
 }
 return item;
}

export function noticeFor(item,actor){
 const {action,id,offerId,title,dueAt,version}=item;
 const owner=actor.email===item.author&&['author','coordinator'].includes(actor.convenios);
 let contact=labels[action];
 if(action==='submit'){
  if(actor.convenios!=='coordinator')return null;
  contact+=' · '+item.author;
 }else if(action==='confirm'){
  const ids=owner?item.pdvIds:item.pdvIds.filter(p=>actor.convenios==='operations'?actor.storeIds?.includes(p):actor.convenios==='pdv'&&actor.pdvId===p);
  if(!ids.length)return null;
  const removed=ids.filter(id=>item.removed?.includes(id)).length;
  const dates=new Set(item.periods.filter(p=>p.ids.some(i=>ids.includes(i))).map(p=>
   p.start.split('-').reverse().join('/')+' al '+p.end.split('-').reverse().join('/')+(p.opens?' · '+p.opens+'–'+p.closes:'')));
  if(removed)contact=removed===ids.length?'Retiro confirmado · '+removed+' PDV':'Cambio confirmado · '+(ids.length-removed)+' altas o cambios · '+removed+' retiros';
  else contact+=' · '+ids.length+' PDV · '+(dates.size===1?[...dates][0]:'Consulta las vigencias en la ficha');
  if(item.effectiveAt)contact+=' · Cambio desde '+item.effectiveAt.replace('T',' ');
 }else if(!owner||!['approve','return'].includes(action))return null;
 if(action==='return')contact+=' · '+item.note;
 return {id,offerId,title,dueAt,version,contact,active:action==='confirm'&&!owner,removed:action==='confirm'&&!owner&&item.removed?.some(id=>actor.pdvId===id||actor.storeIds?.includes(id))};
}

export function inbox(rows,actor){
 return rows.flatMap(row=>row.notices||[]).map(item=>noticeFor(item,actor)).filter(Boolean)
  .sort((a,b)=>b.dueAt.localeCompare(a.dueAt)).slice(0,50);
}
