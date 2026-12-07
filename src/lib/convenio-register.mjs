import {offerClock} from './convenio-display.mjs';

export const confirmationMonth=at=>offerClock(new Date(at)).date.slice(0,7);

export function registerEntries(records,{month,pdvIds,requester}){
 const locations=new Set(pdvIds);
 const fichas=new Map();
 for(const record of records){
  if(requester&&record.requester!==requester)continue;
  const targets=new Set(record.submissions.filter(event=>confirmationMonth(event.at)===month)
   .flatMap(event=>event.pdvIds.filter(id=>locations.has(id))));
  const confirmed=record.confirmations.filter(event=>locations.has(event.pdvId));
  const activations=confirmed.filter(event=>confirmationMonth(event.at)===month);
  if(!targets.size&&!activations.length)continue;
  const alreadyConfirmed=new Set(confirmed.map(event=>event.pdvId));
  const pending=record.current?record.pdvIds.filter(id=>targets.has(id)&&!alreadyConfirmed.has(id)):[];
  const entry=fichas.get(record.id)??{id:record.id,title:record.title,type:record.type,requester:record.requester,
   requested:false,pending:new Set(),confirmed:new Map(),version:0};
  for(const event of activations){
   const previous=entry.confirmed.get(event.pdvId);
   if(!previous||event.at>previous.at)entry.confirmed.set(event.pdvId,event);
  }
  for(const id of pending)entry.pending.add(id);
  entry.requested||=targets.size>0;
  if(record.version>=entry.version){
   entry.title=record.title;
   entry.version=record.version;
  }
  fichas.set(record.id,entry);
 }
 return [...fichas.values()];
}
