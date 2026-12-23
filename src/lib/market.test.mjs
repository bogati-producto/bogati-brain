import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {savePlace,pdvDirectory} from './convenio-directory.mjs';
import {parseRows,indexSales,pack,unpack,aggregate,requiredCombos} from './market.mjs';

test('Ventas 2026 · equivalencias, grupos y reemplazo mensual',()=>{
 const head=['Año','Año Mes','Ciudad','Bodega','Producto Menú','Categoría Menú','Ventas','Unidades'];
 const row=[2026,'2026-10','Quito','Colón','Copa','Copas',31,10];
 const month=parseRows([head,row,[2026,'2026-10','Guayaquil','Urdesa','Copa','Copas',62,20]]);
 assert.throws(()=>parseRows([head,[2025,...row.slice(1)]]));
 const data=pack({...month,...month});
 assert.deepEqual(unpack(data),month);
 const idx=indexSales({...data,directory:[{id:'colon',name:'COLON'}],links:{Copa:'a'},stores:{}},[{id:'a',name:'Copa Bogati',modes:{servir:{cost:1,pvp:3.1}}}]);
 assert.equal(aggregate(idx.rows,[],1,12).units,30);
 assert.equal(aggregate(idx.rows,['colon'],1,12).list[0].sales,3100);
 assert.equal(aggregate(idx.rows,['colon'],1,9).list.length,0);
 assert.equal(aggregate(idx.rows,['colon','2-3'],1,12).list[0].name,'Copa Bogati');
});
test('Proyección redondea hacia arriba y evita prometer recuperar una pérdida',()=>{
 assert.equal(requiredCombos(7.2/1.15-2.7,4.99/1.15-2.7,100),218);
 assert.equal(requiredCombos(3,-1,100),null);
});
test('Directorio editable solo por Producto · nombre obligatorio e identidad estable',async t=>{
 const path=mkdtempSync(join(tmpdir(),'brain-sales-'));
 const original=process.env.BOGATI_PDV_DIRECTORY;
 process.env.BOGATI_PDV_DIRECTORY=join(path,'pdv.txt');
 t.after(()=>{if(original===undefined)delete process.env.BOGATI_PDV_DIRECTORY;else process.env.BOGATI_PDV_DIRECTORY=original;rmSync(path,{recursive:true})});
 writeFileSync(process.env.BOGATI_PDV_DIRECTORY,'PICH QUITO NORTE LA COLON');
 const owner={role:'admin',email:'producto@bogati.ec'};
 await assert.rejects(savePlace({...owner,email:'other@test.com'},{name:'Prueba'}),{status:403});
 await assert.rejects(savePlace(owner,{name:' '}));
 const p=(await savePlace(owner,{name:'Prueba'})).at(-1);
 await assert.rejects(savePlace(owner,{name:'PRUEBA'}));
 await savePlace(owner,{...p,name:'Prueba 2',inactive:true});
 assert.equal(pdvDirectory().length,1);
 assert.equal(pdvDirectory(true)[1].id,p.id);
});

test('El móvil cuenta una vez, respeta la ciudad y excluye bebidas sin romper el índice original',()=>{
 const data=pack({1:[['Local','Quito','Agua','Bebidas',100,1,''],['Foodtrack','Ambato','Copa','Copas',200,2,''],['Foodtrack','Guayaquil','Copa','Copas',300,3,'']]});
 const idx=indexSales({...data,directory:[{id:'movil',name:'Foodtrack',format:'Móvil'}],links:{},stores:{},excluded:['Agua']},[]);
 assert.deepEqual(idx.rows.map(r=>r.sourceIndex),[1,2]);
 assert.equal(aggregate(idx.rows,[],1,12).stores,1);
 assert.equal(aggregate(idx.rows,[],1,12).sales,500);
 assert.equal(aggregate(idx.rows,['movil@Ambato'],1,12).units,2);
});

import {marketStore} from './market-cloud.mjs';
test('compressed private sales, cached revision check and concurrent updates',async()=>{
 let row,reads=0;
 const db=async(table,q,opts)=>{
  assert.equal(table,'convenios_store');
  if(!opts){
   if(!row)return [];
   if(q.endsWith('select=revision'))return [{revision:row.revision}];
   reads++;
   return [row];
  }
  if(row&&(opts.method==='POST'||!q.includes('revision=eq.'+row.revision+'&')))return [];
  row=opts.body;
  return [{id:row.id}];
 };
 const a=marketStore(db),b=marketStore(db);
 assert.equal((await a.read()).revision,0);
 const data={revision:1,strings:['Quito'],rows:[[1,2]]};
 await a.write(data);
 assert.equal(row.value.deleted,true);
 assert.ok(!JSON.stringify(row).includes('Quito'));
 await assert.rejects(b.write(data),e=>e.status===409);
 assert.deepEqual(await b.read(),data);
 assert.deepEqual(await b.read(),data);
 assert.equal(reads,1);
 await a.write({...data,revision:2});
 await assert.rejects(b.write({...data,revision:2}),e=>e.status===409);
 assert.equal((await b.read()).revision,2);
 assert.equal(reads,2);
});
