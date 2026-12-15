import {randomUUID} from 'node:crypto';
import {packagingOptions,quoteSnapshot,validateConfig} from '../public/engine.mjs';

const conflict=message=>Object.assign(Error(message),{status:409});

export const quoteOperations={
 state(transact,mode,storage){
  return transact(state=>{
   const packagings=packagingOptions(state.config);
   const config={...state.config,packagings:mode==='edit'?packagings:packagings.map(({presentation,name,price,active})=>({presentation,name,price,active}))};
   return {value:{config,quotes:state.quotes,storage,mode}};
  });
 },
 config(transact,config){
  validateConfig(config);
  return transact(state=>{
   if(config.revision!==state.config.revision)throw conflict('La configuración cambió en otro equipo. Recarga antes de guardar.');
   state.config={...config,revision:config.revision+1,discounts:{enabled:false}};
   return {write:true,value:state.config};
  });
 },
 quotes(transact,details,responsible){
  return transact(state=>{
   const issueId=details.issueId;
   if(issueId){
    if(typeof issueId!=='string'||!/^[\da-f-]{36}$/i.test(issueId))throw Error('Referencia de emisión inválida.');
    const previous=state.quotes.find(quote=>quote.issueId===issueId);
    if(previous)return {value:previous};
   }
   if(details.configRevision!==state.config.revision)throw conflict('Los precios cambiaron. Actualiza antes de emitir.');
   const createdAt=new Date();
   const quote={
    ...quoteSnapshot(state.config,details),
    ...(responsible?{responsible}:{}),
    id:randomUUID(),
    number:`BGT-${createdAt.getUTCFullYear()}-${String(state.quotes.length+1).padStart(5,'0')}`,
    createdAt:createdAt.toISOString(),
    ...(issueId?{issueId}:{}),
   };
   state.quotes.unshift(quote);
   return {write:true,value:quote};
  });
 },
};
