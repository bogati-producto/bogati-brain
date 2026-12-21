import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,packagingOptions} from '../public/engine.mjs';
import {priceList,catalogDocument,renderCatalog} from '../public/catalog.mjs';
const s={allFlavors:true,flavors:[],presentation:'all',rangeMode:'all',rangeId:'r2',logistics:'spread',city:'gye',validity:15,seller:'',contact:''};
test('Lista por rangos sin cantidades: precios completos y sin total de pedido',()=>{const l=priceList(seed(),s);assert.equal(l.groups.length,2);assert.equal(l.groups[0].prices.length,7);assert.equal(l.groups[0].prices[2].gross,405);assert.equal(l.groups[0].prices[2].net,352);assert.equal(l.groups[0].prices[2].presentations[1].gross,2025);assert.equal('total' in l,false);assert.equal(l.showVolumeBenefit,true);assert.equal(l.freight,null);});
test('Flete fijo no altera precio del helado ni promete reducción por volumen',()=>{const l=priceList(seed(),{...s,logistics:'fixed'});assert.equal(l.groups[0].prices.length,1);assert.equal(l.groups[0].prices[0].gross,345);assert.equal(l.showVolumeBenefit,false);assert.equal(l.freight.gross,3000);assert.equal(l.freight.net,2609);const doc=catalogDocument(l);assert.ok(!doc.includes('Más litros'));assert.ok(doc.includes('Envío por pedido'));});
test('Sin logística desaparece el cargo y el mensaje por volumen',()=>{const l=priceList(seed(),{...s,logistics:'none'});assert.equal(l.freight,null);assert.equal(l.city,'');assert.equal(l.showVolumeBenefit,false);const doc=catalogDocument(l);assert.ok(!doc.includes('Más litros'));assert.ok(!doc.includes('Envío por pedido'));assert.ok(!doc.includes('total a pagar'));});
test('Permite seleccionar sabores, una presentación y un rango sin alterar límites',()=>{const l=priceList(seed(),{...s,allFlavors:false,flavors:['f0'],presentation:'p35',rangeMode:'one',rangeId:'r2'});assert.equal(l.groups.length,1);assert.deepEqual(l.groups[0].flavors,['Kinder']);assert.deepEqual(l.presentations,[3.5]);assert.equal(l.groups[0].prices[0].min,50);assert.equal(l.groups[0].prices[0].max,80);assert.equal(l.groups[0].prices[0].gross,463);assert.equal(l.groups[0].prices[0].presentations[0].gross,1619);});
test('Rechaza selección vacía y vigencia inválida',()=>{assert.throws(()=>priceList(seed(),{...s,allFlavors:false,flavors:[]}),/al menos un sabor/);assert.throws(()=>priceList(seed(),{...s,validity:0}),/vigencia/);});
test('Documento prorrateado explica los litros totales sin revelar el flete',()=>{const doc=catalogDocument(priceList(seed(),s));assert.ok(doc.includes('Más litros, mejor precio por litro'));assert.ok(doc.includes('68 L en total'));assert.ok(!/flete|logística|prorrate/i.test(doc));assert.ok(doc.includes('no es una cotización de pedido'));});

test('Vendedor básico genera los mismos precios sin recibir costos internos',()=>{
 const full=seed();
 full.presentations.push({id:'p1',liters:1});
 full.packagings=packagingOptions(full);
 const basic={...full,packagings:full.packagings.map(({presentation,name,price,active})=>({presentation,name,price,active}))};
 for(const logistics of ['none','fixed','spread']){
  for(const presentation of ['all','p5']){
   const selection={...s,logistics,presentation};
   const html=renderCatalog(basic,selection);
   assert.match(html,/Sabores<\/span>\s*<b>18<\/b>/);
   assert.doesNotMatch(html,/data-action="catalog-preview"[^>]*disabled/);
   const list=priceList(basic,selection);
   assert.deepEqual(list,priceList(full,selection));
   assert.deepEqual(list.presentations,presentation==='all'?[1,3.5,5,12]:[5]);
   assert.ok(catalogDocument(list).includes('Kinder'));
  }
 }
 const invalid=renderCatalog(basic,{...s,validity:0});
 assert.match(invalid,/data-action="catalog-preview"[^>]*disabled/);
 assert.match(invalid,/Sabores<\/span>\s*<b>18<\/b>/);
});
