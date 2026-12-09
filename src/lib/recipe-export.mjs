import ExcelJS from 'exceljs';
import {saleModes} from './convenio-costing.mjs';
import {projectMarket} from './material-hub.mjs';
import {breakdownRows,presentationPack} from './recipe-breakdown.mjs';
import {salesSummary} from './recipe-workflow.mjs';

function sheet(book,name,columns,amountColumns=[]){
 const page=book.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]});
 page.columns=columns.map(([header,width])=>({header,width}));
 page.getRow(1).height=26;
 page.getRow(1).eachCell(cell=>{
  cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF512D20'}};
  cell.font={bold:true,color:{argb:'FFFFFFFF'}};
  cell.alignment={vertical:'middle',wrapText:true};
 });
 for(const column of amountColumns)page.getColumn(column).numFmt='0.0000';
 return page;
}

function addBreakdown(sheet,product,mode,list,rows){
 for(const row of rows){
  sheet.addRow([product,mode,list,row.name,row.quantity,row.unit,row.price,row.cost,row.nestedName??null]);
  if(row.children.length)addBreakdown(sheet,product,mode,row.nestedName,row.children);
 }
}

export async function pickupWorkbook(state,recipes){
 const book=new ExcelJS.Workbook();
 const summary=sheet(book,'Productos Pickup',[
  ['Producto (POS)',43],['Pack Pickup (POS)',45],['Moneda',12],['Costo pack por unidad',24],['PVP pack',16],['Disponibilidad',27],
 ],[4,5]);
 const materials=sheet(book,'LDM Pickup',[
  ['Producto (POS)',43],['Pack Pickup (POS)',45],['Envase o componente',43],['Cantidad',14],['Unidad',14],['Costo unitario',18],['Subtotal',18],
 ],[6,7]);
 for(const recipe of recipes){
  const market=recipe.market||{country:'EC'};
  const {id,list,available}=presentationPack(state,recipe,market,'pickup');
  const sale=available?salesSummary(state,recipe,'pickup',market):null;
  const name=available?list?.name??(id===null?'Sin pack adicional':'Pack por definir'):null;
  summary.addRow([recipe.name,name,market.country==='ES'?'EUR':'USD',sale?.packPerUnit??(available&&id===null?0:null),sale?.packPvp??null,available?'Disponible':'Pickup no se ofrece']);
  if(!available||!list)continue;
  const context=state.hubVersion?projectMarket(state,market):state;
  for(const row of breakdownRows(context,list,{costs:true,mode:'pickup'})){
   materials.addRow([recipe.name,list.name,row.name,row.quantity,row.unit,row.price,row.cost]);
  }
 }
 for(const page of book.worksheets)page.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,page.rowCount),column:page.columnCount}};
 return book.xlsx.writeBuffer();
}

export async function recipeWorkbook(state,recipes){
 const book=new ExcelJS.Workbook();
 const summary=sheet(book,'Productos',[
  ['Producto (POS)',43],['Categoría',24],['Presentación',19],['Pack (POS)',43],['Moneda',12],
  ['Rinde',12],['Unidad',14],['Costo receta / unidad',24],['Costo pack / unidad',23],['Costo total / unidad',23],['PVP producto',16],['PVP pack',14],['Estado',24],
 ],[8,9,10,11,12]);
 const columns=[['Producto (POS)',43],['Presentación',20],['Lista de materiales',43],['Componente',43],
  ['Cantidad por lista',20],['Unidad',14],['Costo unitario',18],['Subtotal por lista',20],['Lista vinculada',40]];
 const ingredients=sheet(book,'Ingredientes',columns,[7,8]);
 const packs=sheet(book,'Packs y envases',columns,[7,8]);
 const instructions=sheet(book,'Preparación',[['Producto (POS)',43],['Preparación',95],['Presentación',75]]);
 for(const recipe of recipes){
  const market=recipe.market||{country:'EC'};
  const context=state.hubVersion?projectMarket(state,market):state;
  const currency=market.country==='ES'?'EUR':'USD';
  addBreakdown(ingredients,recipe.name,'Receta',recipe.name,breakdownRows(context,recipe,{costs:true}));
  const steps=instructions.addRow([recipe.name,recipe.preparation||null,recipe.presentation||null]);
  steps.alignment={wrapText:true,vertical:'top'};
  for(const [mode,label] of Object.entries(saleModes)){
   const {id,list,available}=presentationPack(state,recipe,market,mode);
   const sale=available?salesSummary(state,recipe,mode,market):null;
   const status=!available?'No se ofrece':sale.perUnit==null?'Costo pendiente':sale.pvp==null?'PVP pendiente':'Costeado';
   const packLabel=available?(list?.name??(id===null?'Sin pack adicional':'Pack por definir')):null;
   summary.addRow([recipe.name,recipe.category,label,packLabel,currency,recipe.yieldQuantity,recipe.yieldUnit,
    sale?.basePerUnit??null,sale?.packPerUnit??(available&&id===null?0:null),sale?.perUnit??null,sale?.pvp??null,sale?.packPvp??null,status]);
   if(available&&list)addBreakdown(packs,recipe.name,label,list.name,breakdownRows(context,list,{costs:true,mode}));
  }
 }
 for(const page of book.worksheets)page.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,page.rowCount),column:page.columnCount}};
 return book.xlsx.writeBuffer();
}
