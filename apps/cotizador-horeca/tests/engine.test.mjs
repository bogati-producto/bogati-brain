import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,calculate,quoteSnapshot,validateConfig} from '../public/engine.mjs';
import {quoteOperations} from '../lib/operations.mjs';
const c=seed();
const d={city:'gye',logistics:'none',items:[0,1,2,3].map(i=>({flavor:'t'+i,presentation:'p5',qty:1})).concat({flavor:'t4',presentation:'p12',qty:4}),client:'Restaurante',taxId:'',seller:'Ana',contact:'',payment:'Contado',notes:'',validity:15,anonymous:false};
test('Reintentar una emisión pendiente recupera el mismo documento',()=>{
 const state={config:seed(),quotes:[]};
 const transact=operation=>operation(state).value;
 const draft={...d,configRevision:state.config.revision,issueId:'00000000-0000-4000-8000-000000000001'};
 const first=quoteOperations.quotes(transact,draft);
 state.config.revision++;
 assert.equal(quoteOperations.quotes(transact,draft),first);
 assert.equal(state.quotes.length,1);
});
test('68 litros entre cinco sabores seleccionan el mínimo de 50 L',()=>{const r=calculate(c,d);assert.equal(r.volume,68);assert.equal(r.rangeMin,50);assert.equal(r.productNet,20400);assert.equal(r.total,23460);assert.equal(r.freight,0);});
test('Flete fijo se cobra una sola vez, incluido IVA',()=>{const r=calculate(c,{...d,logistics:'fixed'});assert.equal(r.freight,3000);assert.equal(r.total,26460);assert.equal(r.net,23009);assert.equal(r.tax,3451);});
test('Prorrateo de 30/50 × 68 cobra $40,80, no $30',()=>{const r=calculate(c,{...d,logistics:'spread'});assert.equal(r.rate,.6);assert.equal(r.freight,4080);assert.equal(r.total,27540);assert.equal(r.net,23948);assert.equal(r.tax,3592);assert.equal(r.rows.reduce((s,x)=>s+x.gross,0),r.total);assert.equal(r.rows.reduce((s,x)=>s+x.net,0),r.net);});
test('Los tres tamaños usan la tarifa de su categoría',()=>{for(const [presentation,qty,expected] of [['p35',6,7245],['p5',4,6900],['p12',2,8280]])assert.equal(calculate(c,{...d,items:[{flavor:'t0',presentation,qty}]}).total,expected);assert.equal(calculate(c,{...d,items:[{flavor:'f0',presentation:'p12',qty:2}]}).total,9660);});
test('Límites de rangos incluyendo litros fraccionarios y 150–199',()=>{for(const [volume,min] of [[19.5,undefined],[20,20],[49.5,30],[50,50],[79.5,50],[80,80],[149.5,100],[150,150],[199.5,150],[200,200]]){const cfg=seed();cfg.presentations=[{id:'x',liters:volume}];assert.equal(calculate(cfg,{...d,items:[{flavor:'t0',presentation:'x',qty:1}]}).rangeMin,min);}});
test('No se emite por debajo de 20 L ni se aceptan cantidades fraccionarias',()=>{assert.throws(()=>quoteSnapshot(c,{...d,items:[{flavor:'t0',presentation:'p5',qty:1}]}),/mínimo/);assert.throws(()=>calculate(c,{...d,items:[{flavor:'t0',presentation:'p5',qty:1.5}]}),/entero/);});
test('Se rechazan datos inválidos en configuración',()=>{for(const change of [x=>x.ranges[0].min=10,x=>x.categories[0].price=-1,x=>x.cities[0].freight=-1,x=>x.flavors[0].category='missing',x=>x.ranges.push({...x.ranges[0],id:'extra'})]){const x=seed();change(x);assert.throws(()=>validateConfig(x));}});
test('Una cotización conserva sus importes después de cambiar precios',()=>{const config=seed(),q=quoteSnapshot(config,d);config.categories[0].price=6;assert.equal(q.result.total,23460);assert.equal(calculate(config,d).total,46920);});
test('La distribución de centavos siempre concilia',()=>{for(let qty=1;qty<40;qty++){const r=calculate(c,{...d,logistics:'spread',items:[{flavor:'t0',presentation:'p35',qty},{flavor:'f0',presentation:'p12',qty:2},{flavor:'t3',presentation:'p5',qty:7}]});assert.equal(r.rows.reduce((s,x)=>s+x.freight,0),r.freight);assert.equal(r.rows.reduce((s,x)=>s+x.gross,0),r.total);assert.equal(r.rows.reduce((s,x)=>s+x.net,0),r.net);assert.equal(r.tax+r.net,r.total);}});
test('La tarifa por volumen muestra el precio actual y el siguiente rango',()=>{const r=calculate(c,{...d,logistics:'spread'});assert.equal(r.nextRangeMin,80);assert.deepEqual(r.volumePrices,[{category:'Tradicional',net:352,gross:405,nextGross:383}]);});
test('Desactivar logística elimina todo el cargo fijo o prorrateado',()=>{for(const mode of ['fixed','spread']){const withDelivery=calculate(c,{...d,logistics:mode});const without=calculate(c,{...d,logistics:'none'});assert.equal(withDelivery.total-without.total,withDelivery.freight);assert.equal(without.freight,0);assert.deepEqual(without.volumePrices,[]);assert.equal(without.rows.reduce((s,r)=>s+r.gross,0),without.total);}});

test('Cobra solo los diez tachos faltantes del pedido de 70 L y guarda el precio emitido',()=>{
 const config=seed();
 const draft={...d,items:[{flavor:'t0',presentation:'p35',qty:20}],packagingMode:'fixed',packagingCounts:{p35:10}};
 const quote=quoteSnapshot(config,draft);
 assert.equal(quote.result.packagingGross,1500);
 assert.equal(quote.result.packagingNet,1304);
 assert.equal(quote.result.packaging[0].unit,150);
 assert.equal(quote.result.total,quote.result.rows[0].gross+1500);
 config.packagings=[{presentation:'p35',name:'Tacho 3,5 L',price:2,cost:1.01,active:true}];
 assert.equal(calculate(config,draft).packagingGross,2000);
 assert.equal(quote.result.packagingGross,1500);
 assert.equal(calculate(config,{...draft,packagingMode:'none'}).packagingGross,0);
});

test('Prorratea por presentación con reparto exacto de centavos y conserva el flete',()=>{
 const draft={...d,logistics:'fixed',items:[
  {flavor:'t0',presentation:'p35',qty:2},{flavor:'t1',presentation:'p35',qty:5},
  {flavor:'t2',presentation:'p12',qty:2},{flavor:'t3',presentation:'p5',qty:1},
 ],packagingMode:'spread',packagingCounts:{p35:3,p12:1}};
 const base=calculate(c,{...draft,packagingMode:'none'});
 const quote=calculate(c,draft);
 const extra=quote.rows.map((row,i)=>row.gross-base.rows[i].gross);
 assert.equal(extra[0]+extra[1],450);
 assert.equal(extra[2],300);
 assert.equal(extra[3],0);
 assert.equal(quote.freight,base.freight);
 assert.equal(quote.rows.reduce((sum,row)=>sum+row.gross,0)+quote.freight,quote.total);
 assert.equal(quote.rows.reduce((sum,row)=>sum+row.net,0)+quote.freightNet,quote.net);
 for(const packagingCounts of [{p35:8},{p35:1.5},{p5:1}]){
  assert.throws(()=>calculate(c,{...draft,packagingCounts}),/envases a cobrar/);
 }
});
