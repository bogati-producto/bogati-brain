import {randomUUID} from 'node:crypto';
import {quoteSnapshot,validateConfig} from '../public/engine.mjs';

const conflict=message=>Object.assign(Error(message),{status:409});

export const quoteOperations={
 state(transact,mode,storage){
  return transact(state=>({value:{config:state.config,quotes:state.quotes,storage,mode}}));
 },
 config(transact,config){
  validateConfig(config);
  return transact(state=>{
   if(config.revision!==state.config.revision)throw conflict('La configuración cambió en otro equipo. Recarga antes de guardar.');
   state.config={...config,revision:config.revision+1,discounts:{enabled:false}};
   return {write:true,value:state.config};
  });
 },
 quotes(transact,details){
  return transact(state=>{
   if(details.configRevision!==state.config.revision)throw conflict('Los precios cambiaron. Actualiza antes de emitir.');
   const createdAt=new Date();
   const quote={
    ...quoteSnapshot(state.config,details),
    id:randomUUID(),
    number:`BGT-${createdAt.getUTCFullYear()}-${String(state.quotes.length+1).padStart(5,'0')}`,
    createdAt:createdAt.toISOString(),
   };
   state.quotes.unshift(quote);
   return {write:true,value:quote};
  });
 },
};
