import test from 'node:test';
import assert from 'node:assert/strict';
import {applyRecipeAction} from './recipe-actions.mjs';
import {viewerCatalog,salesSummary} from './recipe-workflow.mjs';
import {convenioProductSummaries} from './convenio-product-provider.mjs';

const seed=()=>({
 revision:0,history:[],recipes:[],
 materials:[
  {id:'milk',name:'Leche',unit:'g',type:'ingrediente',price:.01,revision:1},
  {id:'cup',name:'Vaso',unit:'unidad',type:'empaque',price:.2,revision:1},
 ],
 packs:[{id:'p',name:'Pack',products:[],items:[{materialId:'cup',name:'Vaso',quantity:1,unit:'unidad'}]}],
});
const draft=(name='Copa Terror',type='venta')=>({
 name,type,category:type==='base'?'Bases':'Copas',tags:['Halloween'],media:[],
 ingredients:[{materialId:'milk',quantity:10}],packIds:type==='base'?{}:{delivery:'p'},
 yieldQuantity:type==='base'?100:1,yieldUnit:type==='base'?'g':'unidad',
 merma:0,mermaMethod:'recargo',pvp:null,priceIncludesTax:false,taxRate:null,
 market:{country:'EC'},preparation:'Mezclar y servir.',presentation:'Servir fría.',
});
const act=(state,action)=>applyRecipeAction(state,{reason:'Prueba controlada',...action},'Chef prueba','2026-11-17T18:00:00Z');
const create=(state,recipe=draft())=>act(state,{type:'saveRecipeDraft',recipe,origin:'development'});
const find=(state,id)=>state.recipes.find(recipe=>recipe.id===id);
const addedId=state=>state.history[0].target;
const price=(state,id,overrides={})=>act(state,{
 type:'setRecipeCommercial',id,country:'EC',mode:'delivery',pvp:2,
 priceIncludesTax:false,taxRate:null,...overrides,
});
const publish=(state,id)=>act(act(state,{type:'submitRecipe',id}),{type:'publishRecipe',id});
const activate=(state,id)=>act(state,{type:'setRecipeActive',id,active:true});

test('Convenios recomputes the presentation cost when master ingredient costs change',()=>{
 const state=create(seed(),draft('Waffle Bogati'));
 const id=addedId(state);
 const product=price(state,id);
 const delivery=current=>convenioProductSummaries(current).find(item=>item.id===id).modes.delivery;
 assert.ok(Math.abs(delivery(product).cost-.3)<1e-9);
 product.materials.find(item=>item.id==='milk').price=.02;
 assert.ok(Math.abs(delivery(product).cost-.4)<1e-9);
 assert.equal(delivery(product).pvp,2.3);
 const pricedPack=price(product,id,{pvp:2,packPricing:{code:'PACK',cost:null,pvp:.4}});
 assert.equal(delivery(pricedPack).pvp,2.3);
 const fallback=price(pricedPack,id,{mode:'servir',pvp:2.3,priceIncludesTax:true,taxRate:15,packId:null});
 const together=price(fallback,id,{pvp:null,packPricing:{code:'PACK',cost:null,pvp:.4}});
 assert.equal(delivery(together).pvp,2.7);
});

test('development moves through review, publication and explicit PDV activation',()=>{
 let state=create(seed());
 const id=addedId(state);
 state=price(state,id);
 state=act(state,{type:'submitRecipe',id});
 assert.equal(find(state,id).workflow.submittedBy,'Chef prueba');
 state=act(state,{type:'returnRecipe',id,reason:'Reducir azúcar'});
 assert.equal(find(state,id).workflow.feedback,'Reducir azúcar');
 state=publish(state,id);
 assert.equal(find(state,id).publications.length,1);
 assert.equal(viewerCatalog(state).recipes.length,0);
 state=activate(state,id);
 assert.equal(find(viewerCatalog(state),id).name,'Copa Terror');
 state=act(state,{type:'setRecipeActive',id,active:false});
 assert.equal(viewerCatalog(state).recipes.length,0);
});

test('editing a published product or its pack preserves what the PDV sees',()=>{
 let state=create(seed());
 const id=addedId(state);
 state=activate(publish(price(state,id),id),id);
 state=act(state,{type:'saveRecipeSection',id,section:'preparation',values:{preparation:'Borrador interno'}});
 const pack=find(state,'p');
 state=act(state,{type:'saveRecipeSection',id:pack.id,section:'ingredients',values:{
  ingredients:[{...pack.ingredients[0],quantity:2}],
 }});
 const view=viewerCatalog(state);
 const product=find(view,id);
 assert.equal(product.preparation,'Mezclar y servir.');
 assert.equal(find(view,product.packIds.delivery).ingredients[0].quantity,1);
 assert.equal(JSON.stringify(view).includes('Borrador interno'),false);
 state=publish(state,id);
 assert.equal(find(state,id).publications.length,2);
 assert.equal(find(state,id).publications[0].recipe.preparation,'Mezclar y servir.');
});

test('nested costs use the base yield and pending base changes block publication',()=>{
 let state=create(seed(),draft('Crema','base'));
 const base=addedId(state);
 state=publish(state,base);
 state=create(state,{...draft(),ingredients:[{baseId:base,quantity:30}]});
 const id=addedId(state);
 state=price(state,id);
 assert.ok(Math.abs(salesSummary(state,find(state,id),'delivery').total-.23)<1e-12);
 state=activate(publish(state,id),id);
 state=act(state,{type:'saveRecipeSection',id:base,section:'preparation',values:{preparation:'Nueva crema'}});
 const view=viewerCatalog(state);
 assert.equal(find(view,find(view,id).ingredients[0].baseId).preparation,'Mezclar y servir.');
 state=act(state,{type:'submitRecipe',id});
 assert.throws(()=>act(state,{type:'publishRecipe',id}),{code:'dependency_not_approved'});
});

test('invalid inputs are rejected atomically',()=>{
 const state=create(seed(),draft('Base','base'));
 const id=addedId(state);
 assert.throws(()=>act(state,{type:'saveRecipeDraft',id,recipe:{...draft('Base','base'),ingredients:[{baseId:id,quantity:1}]}}),/circular/);
 assert.throws(()=>create(seed(),{...draft(),yieldUnit:'saco'}),/rendimiento/);
 assert.throws(()=>create(seed(),{...draft(),media:[{type:'image',url:'javascript:alert(1)'}]}),/HTTPS/);
 assert.throws(()=>create(seed(),{...draft(),ingredients:[{materialId:'absent',quantity:1}]}),/no disponible/);
 assert.equal(state.revision,1);
});

test('publication requires validated costs and one confirmed PVP while other presentations can remain pending',()=>{
 let state=create(seed());
 const id=addedId(state);
 state=act(state,{type:'submitRecipe',id});
 assert.throws(()=>act(state,{type:'publishRecipe',id}),{code:'presentation_price_missing'});
 state=act(price(state,id),{type:'submitRecipe',id});
 const missingMaterial=structuredClone(state);
 missingMaterial.materials.find(material=>material.id==='milk').price=null;
 assert.throws(()=>act(missingMaterial,{type:'publishRecipe',id}),{code:'recipe_cost_incomplete'});
 const missingPackPrice=structuredClone(state);
 missingPackPrice.materials.find(material=>material.id==='cup').price=null;
 assert.throws(()=>act(missingPackPrice,{type:'publishRecipe',id}),{code:'presentation_cost_incomplete'});

 let mixed=price(state,id,{mode:'servir',pvp:1.25,packId:null,priceIncludesTax:true,taxRate:15});
 mixed=price(mixed,id,{mode:'pickup',pvp:null,packId:'p'});
 mixed=price(mixed,id,{pvp:null,packPricing:{code:'P',cost:null,pvp:.4}});
 mixed=activate(publish(mixed,id),id);
 const publicPrice=find(viewerCatalog(mixed),id).marketPrices['EC::'].modes;
 assert.equal(publicPrice.servir.pvp,1.25);
 assert.equal(publicPrice.pickup.pvp,null);
 assert.equal(publicPrice.delivery.pvp,1.65);

 const unconfigured=create(seed(),{...draft(),packIds:{}});
 assert.throws(()=>act(unconfigured,{type:'submitRecipe',id:addedId(unconfigured)}),{code:'presentation_missing'});
});

test('margin divides batch cost by yield and removes Ecuador PVP tax',()=>{
 let state=create(seed(),{...draft(),yieldQuantity:2});
 const id=addedId(state);
 state=price(state,id,{pvp:2.3,priceIncludesTax:true,taxRate:15});
 const summary=salesSummary(state,find(state,id),'delivery');
 assert.ok(Math.abs(summary.perUnit-.25)<1e-12);
 assert.equal(summary.net,2);
 assert.ok(Math.abs(summary.margin-87.5)<1e-10);
});

test('commercial editing invalidates a review and preserves the published PVP',()=>{
 let state=create(seed());
 const id=addedId(state);
 state=activate(publish(price(state,id),id),id);
 state=act(state,{type:'submitRecipe',id});
 state=price(state,id,{pvp:2.6});
 assert.equal(find(state,id).workflow.status,'draft');
 assert.equal(find(viewerCatalog(state),id).marketPrices['EC::'].modes.delivery.pvp,2.3);
 assert.throws(()=>act(state,{type:'publishRecipe',id}),{code:'recipe_not_in_review'});
});

test('a pack or explicit no-pack selection from the commercial editor can be published',()=>{
 let state=create(seed(),{...draft(),packIds:{}});
 const id=addedId(state);
 state=price(state,id,{packId:'p'});
 state=price(state,id,{mode:'servir',packId:null,pvp:1.5});
 state=activate(publish(state,id),id);
 assert.equal(find(state,id).published.sales.servir.perUnit,.1);
 assert.ok(Math.abs(find(state,id).published.sales.delivery.perUnit-.3)<1e-12);
 const view=viewerCatalog(state);
 const product=find(view,id);
 assert.equal(product.marketPrices['EC::'].modes.servir.packId,null);
 assert.equal(find(view,product.marketPrices['EC::'].modes.delivery.packId).name,'Pack');
});

test('pack creation validates packaging and is reusable',()=>{
 const state=act(seed(),{type:'createRecipePack',name:'Pack Halloween',items:[{materialId:'cup',quantity:2}]});
 assert.equal(state.packs.length,2);
 assert.throws(()=>act(state,{type:'createRecipePack',name:'Wrong',items:[{materialId:'milk',quantity:1}]}),/empaques/);
});

test('franchise report exports selected sale modes with VAT, adjustment and missing prices',async()=>{
 const {marginWorkbook}=await import('./recipe-export.mjs');
 const {default:ExcelJS}=await import('exceljs');
 const state=seed();
 const product={...draft(),costErrorPercent:5,packIds:{servir:null,pickup:'p'},availableSaleModes:['servir','pickup'],
  ingredients:[{materialId:'milk',quantity:10,unit:'g',name:'Leche'}],
  marketPrices:{'EC::':{modes:{servir:{pvp:2.3,priceIncludesTax:true,taxRate:15}}}}};
 const book=new ExcelJS.Workbook();
 await book.xlsx.load(await marginWorkbook(state,[product]));
 const [page,guide]=book.worksheets;
 assert.equal(book.worksheets.length,2);
 assert.equal(page.rowCount,3);
 assert.equal(page.getCell('E2').value,.05);
 assert.ok(Math.abs(page.getCell('F2').value-.105)<1e-8);
 assert.equal(page.getCell('D2').result,2);
 assert.ok(Math.abs(page.getCell('G2').result-1.895)<1e-8);
 assert.ok(Math.abs(page.getCell('H2').result-.9475)<1e-8);
 assert.equal(page.getCell('H3').value,null);
 assert.match(page.getCell('I3').value,/Precio/);
 assert.match(guide.getCell('B3').value,/15 %/);
});

test('Banana Bogati Jr: final prices survive publishing and old pack surcharges',()=>{
 let state=create(seed(),draft('BANANA BOGATI JR'));
 const id=addedId(state);
 const prices={servir:3.1,pickup:3.5,delivery:3.6};
 for(const [mode,pvp] of Object.entries(prices)){
  state=price(state,id,{mode,pvp,priceIncludesTax:true,taxRate:15,packId:mode==='servir'?null:'p',
   ...(mode==='delivery'?{packPricing:{code:'P',cost:null,pvp:.5}}:{})});
 }
 state=activate(publish(state,id),id);
 const modes=convenioProductSummaries(state)[0].modes;
 const sales=find(state,id).published.sales;
 for(const [mode,pvp] of Object.entries(prices)){
  assert.equal(modes[mode].pvp,pvp);
  assert.equal(sales[mode].pvp,pvp);
  assert.ok(Math.abs(modes[mode].cost-(mode==='servir'?.1:.3))<1e-8);
  assert.equal(sales[mode].profit,pvp/1.15-modes[mode].cost);
 }
 sales.delivery.pvp=4.1;
 sales.pickup.pvp=null;
 const visible=find(viewerCatalog(state),id).marketPrices['EC::'].modes;
 for(const [mode,pvp] of Object.entries(prices))assert.equal(visible[mode].pvp,pvp);
});
