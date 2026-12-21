import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as lib from 'pdf-lib';
import {createPdf} from '../public/pdf.mjs';
import {seed,quoteSnapshot} from '../public/engine.mjs';
import {priceList} from '../public/catalog.mjs';
const logo=await readFile(new URL('../public/bogati-logo.png',import.meta.url));
const c=seed();
for(const logistics of ['none','fixed','spread']){
 test('PDF de precios · '+logistics,async()=>{
  const list=priceList(c,{allFlavors:true,presentation:'all',rangeMode:'all',logistics,city:'gye',validity:15});
  const bytes=await createPdf(lib,logo,{list});
  const doc=await lib.PDFDocument.load(bytes);
  assert.equal(doc.getTitle(),'Sabores y precios');
  assert.ok(doc.getPageCount()>=(logistics==='spread'?2:1));
 });
 test('PDF de cotización · '+logistics,async()=>{
  const quote={...quoteSnapshot(c,{city:'gye',logistics,items:c.flavors.map(f=>({flavor:f.id,presentation:'p5',qty:1})),client:'Café Ñandú',taxId:'',seller:'Ana',contact:'',payment:'Contado',notes:'Entrega en recepción. '.repeat(75),validity:15,anonymous:false}),number:'BGT-2026-00001',createdAt:new Date()};
  const before=JSON.stringify(quote);
  const doc=await lib.PDFDocument.load(await createPdf(lib,logo,{quote}));
  assert.equal(doc.getTitle(),'Cotización '+quote.number);
  assert.ok(doc.getPageCount()>1);
  assert.equal(JSON.stringify(quote),before);
 });
}
test('El borrador requiere emisión',async()=>assert.rejects(createPdf(lib,logo,{quote:{}}),/Emite/));
