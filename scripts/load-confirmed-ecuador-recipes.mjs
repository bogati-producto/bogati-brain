import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {localRecipeCatalog} from '../src/lib/recipe-catalog-provider.mjs';
import {recipeCost} from '../src/lib/recipe-catalog.mjs';
import {salesSummary} from '../src/lib/recipe-workflow.mjs';

const mark='recetas-ecuador-fichas-confirmadas-2026-12';
const store=localRecipeCatalog();
const old=store.read();
store.close();
assert(!old.history.some(e=>e.id===mark),'La carga ya está registrada.');
const state=structuredClone(old);
const at=new Date().toISOString();
const recipe=id=>{const r=state.recipes.find(r=>r.id===id);assert(r,id);return r;};
const changed=new Set();
const helado='mat-helado-g', queso='mat-queso-fresco-g', crema='mat-crema-batida-g';
const fresa='mat-fresas-g', avellana='mat-crema-de-avellana-g', serv='mat-servilleta-unidad';
const costed=(id,quantity,name)=>({id,quantity,name});
const nested=(baseId,quantity,unit,name)=>({baseId,quantity,unit,name});

function rows(id,spec){
 const r=recipe(id);
 r.ingredients=spec.map((x,i)=>{
  const m=x.id&&state.materials.find(m=>m.id===x.id);
  if(x.id)assert(m&&!m.archived,x.id);
  if(x.baseId)assert(recipe(x.baseId));
  return {id:r.id+'-confirmed-'+i,name:x.name||m.name,quantity:x.quantity,unit:m?.unit||x.unit,materialId:m?.id||null,baseId:x.baseId||null,packId:null,issue:null,approvedPrice:null,subtotal:null};
 });
 changed.add(id);
 return r;
}
function fill(id,spec,withoutPack=[]){
 const r=rows(id,spec);
 const adjustment=r.costErrorPercent??r.official?.waste;
 assert(Number.isFinite(adjustment),id);
 Object.assign(r,{yieldQuantity:1,yieldUnit:'unidad',yieldLabel:'1 unidad',mermaMethod:'ajuste',costErrorPercent:adjustment});
 if(r.notes?.startsWith('Ficha resumida:'))r.notes='';
 for(const mode of withoutPack)r.packIds[mode]=null;
 return r;
}
for(const [id,grams,format] of [['cost-064-helado-de-litro',760,'1-lt'],['cost-064-helado-de-medio-litro',380,'1-2-lt']]){
 const r=fill(id,[costed(helado,grams,'Helado ponderado'),costed('mat-envase-'+format+'-unidad',1),costed('mat-tapa-'+format+'-unidad',1)],['servir','delivery','pickup']);
 r.presentation='Siempre se entrega en su envase con tapa, en todas las presentaciones.';
}
// The source specifies 2 L of cream and 350 g of sugar, but not the final weight.
// Link the raw cream in its catalog unit without guessing how many grams it yields.
rows('rec-crema',[costed('mat-crema-de-leche-cruda-ml',2000),costed('mat-azucar-g',350)]);
fill('cost-064-dulce-festin',[
 nested('rec-crema',175,'g','Crema batida'),costed(queso,100),costed('mat-duraznos-g',120),costed(fresa,100),
 ...[1,2,3,4].map(n=>costed(helado,65,'Helado · sabor '+n)),
 costed('mat-banano-guineo-unidad',1),costed(avellana,55),nested('rec-masa-waffle-bogati',1,'porción','Waffle (solo masa preparada)'),costed(serv,1)]);
fill('cost-064-combo-revelacion',[costed(crema,70),costed(queso,50),costed(helado,195),costed('mat-cono-de-galleta-pequeno-cono-max-unidad',2),costed(avellana,10),costed(serv,1)],['servir']);
fill('cost-047-bogui-box',[
 costed(helado,30,'Helado · sabor 1'),costed(helado,30,'Helado · sabor 2'),costed(queso,40),costed(crema,25),costed(fresa,40),
 ...[69,52,53,55,56,21].map(n=>costed('import-insumos-2026-09-30-'+n,1)),costed('mat-kit-cuchara-unidad',1)],['servir']);
fill('rec-cono-bogati',[costed(helado,65,'Helado · sabor 1'),costed(queso,20),costed(crema,40),costed('mat-cono-de-galleta-grande-bogati-unidad',1),costed('mat-jalea-de-fresa-g',1),costed('mat-paleta-degustacion-unidad',1),costed('mat-portaconos-unidad',1),costed(serv,1)],['servir']);
fill('rec-fresas-bogati-jr',[costed(helado,30,'Helado · sabor 1'),costed(fresa,110),costed(queso,60),costed(crema,50),costed(avellana,3),costed(serv,1)],['servir']);
for(const id of ['cost-036-copa-fresas-jr-s-h-v1','cost-036-copa-fresas-jr-s-h-v2']){
 const r=recipe(id);
 assert(!r.active&&!r.published);
 assert(!state.recipes.some(other=>other.ingredients.some(row=>row.baseId===id)||Object.values(other.packIds||{}).includes(id)));
 Object.assign(r,{active:false,catalogHidden:true,notes:'Variante retirada: el producto se mantiene en la ficha Fresas Bogati Jr.'});
 changed.add(id);
}
const byId=id=>old.recipes.find(r=>r.id===id);
for (const id of changed){
 const before=byId(id),r=recipe(id);
 assert.deepEqual(r.official,before.official);
 assert.deepEqual(r.published,before.published);
 assert.deepEqual(r.approved,before.approved);
 r.revision=(r.revision||0)+1;
 state.revision++;
 state.history.unshift({id:mark+':'+id,type:'recipeIngredients',at,actor:'Producto · carga local',reason:'Ingredientes y presentaciones indicados por Eduardo. Se conservan el historial y el ajuste documentado.',target:id,affected:[id],before,after:structuredClone(r)});
}
state.history.unshift({id:mark,type:'migration',at,actor:'Producto · carga local',reason:'Carga de fichas confirmadas',target:null,affected:[...changed]});
for(const [id,expected] of [['cost-064-helado-de-litro',3.17577325],['cost-064-helado-de-medio-litro',1.66666875]]){
 const r=recipe(id);
 for(const mode of ['servir','delivery','pickup']){
  const s=salesSummary(state,r,mode);
  assert(Math.abs(s.perUnit-expected)<1e-8,JSON.stringify(s));
 }
}
assert.equal(recipeCost(state,recipe('cost-064-dulce-festin')).total,null);
const report=()=>console.log(JSON.stringify([...changed].map(id=>{
 const r=recipe(id),c=recipeCost(state,r);
 return {id,hidden:r.catalogHidden,total:c.total,missing:c.rows.filter(i=>i.cost==null||i.issue).map(i=>i.name),issues:c.issues,delivery:salesSummary(state,r,'delivery').perUnit};
}),null,2));
if(process.argv.includes('--apply')){
 const db=new DatabaseSync('.local-data/recipes.sqlite');
 try{
  db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
  const stored=db.prepare('SELECT value FROM catalog WHERE id=1').get().value;
  assert.deepEqual(JSON.parse(stored),old,'El catálogo cambió; vuelve a verificar.');
  writeFileSync('.local-data/'+mark+'-backup.json',stored,{flag:'wx'});
  assert.equal(db.prepare('UPDATE catalog SET value=? WHERE id=1').run(JSON.stringify(state)).changes,1);
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}finally{db.close();}
 const reopened=localRecipeCatalog();
 try{assert.deepEqual(reopened.read(),JSON.parse(JSON.stringify(state)));}finally{reopened.close();}
}
report();
