import ExcelJS from 'exceljs';
import {saleModes} from './convenio-costing.mjs';
import {projectMarket} from './material-hub.mjs';
import {breakdownRows,presentationPack} from './recipe-breakdown.mjs';
import {checkoutSaleSummary,salesSummary} from './recipe-workflow.mjs';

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

export async function marginWorkbook(state,recipes){
 const book=new ExcelJS.Workbook();
 const report=sheet(book,'Márgenes · Ecuador',[
  ['Producto',36],['Presentación',20],['Precio al público',16],['Venta sin IVA',16],
  ['Ajuste por error',16],['Costo total',16],['Rentabilidad',17],['Margen',15],['Estado',25],
 ]);
 report.views=[{state:'frozen',ySplit:1,xSplit:1,showGridLines:false}];
 report.pageSetup={orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:1'};
 for(const recipe of recipes){
  for(const [mode,label] of Object.entries(saleModes)){
   if(recipe.availableSaleModes&&!recipe.availableSaleModes.includes(mode))continue;
   const sale=checkoutSaleSummary(state,recipe,mode,{country:'EC'});
   const {pvp,perUnit,net,profit,margin}=sale;
   const n=report.rowCount+1;
   const formula=(formula,result)=>result==null?null:{formula,result};
   const pending=[pvp==null?'Precio':net==null?'IVA':null,perUnit==null?'Costo':null].filter(Boolean);
   const status=pending.length?'Falta confirmar '+pending.join(' y '):net===0?'Sin ingreso':profit<0?'Pérdida':'Calculado';
   const row=report.addRow([recipe.name,label,pvp,formula('C'+n+'/1.15',net),
    recipe.costErrorPercent==null?null:recipe.costErrorPercent/100,perUnit,
    formula('D'+n+'-F'+n,profit),formula('G'+n+'/D'+n,margin==null?null:margin/100),status]);
   row.height=33;
   row.eachCell({includeEmpty:true},(cell,col)=>{
    const highlight=col===7||col===8;
    const warning=col===9&&(pending.length||profit<0);
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:warning?'FFFFE5CB':highlight?'FFE5F6F0':n%2?'FFFFF6EF':'FFFFFFFF'}};
    cell.font={bold:highlight,color:{argb:highlight?(profit<0?'FFAA2525':'FF006656'):'FF492D21'}};
    cell.alignment={vertical:'middle',wrapText:true};
    if(col>=3&&col<=8)cell.numFmt=col===5||col===8?'0.00%':col===3?'"$"0.00':'"$"0.0000';
   });
  }
 }
 report.autoFilter='A1:I'+report.rowCount;
 const guide=sheet(book,'Guía para el franquiciado',[['Bogati · Ecuador',26],['Cómo leer el reporte de márgenes por unidad',88]]);
 const date=new Date().toLocaleDateString('es-EC',{timeZone:'America/Guayaquil'});
 for(const [title,description] of [
  ['Datos del '+date,'Valores en dólares por unidad. Filtra por presentación para comparar productos que se entregan de la misma forma.'],
  ['Precio al público','Lo que paga el cliente final. Incluye el IVA del 15 %. El PVP de la presentación ya incluye cualquier cobro por el pack.'],
  ['Venta sin IVA','Es el ingreso de la venta después de separar el IVA. Se calcula dividiendo el precio al público entre 1,15.'],
  ['Ajuste por error','Porcentaje que la receta reserva para variaciones de costo o merma. Ya está incluido en el costo total.'],
  ['Costo total','Lo que cuesta preparar y entregar una unidad. Incluye ingredientes, ajustes y envases de la presentación, sin duplicar materiales.'],
  ['Rentabilidad','Dinero que queda por venta al restar el costo total de la venta sin IVA. Aún deben cubrirse arriendo, sueldos, comisiones y otros gastos operativos.'],
  ['Margen','Porcentaje de la venta sin IVA que queda después de cubrir el costo total. Se divide la rentabilidad entre la venta sin IVA.'],
  ['Ejemplo','Si el cliente paga $2,30, la venta sin IVA es $2,00. Con un costo total de $1,20 quedan $0,80 por venta. El margen es 40 %.'],
  ['Estado','Una celda vacía indica que falta información o que el cálculo no aplica. Con una venta de cero dólares no se puede calcular el porcentaje de margen.'],
 ]){
  const row=guide.addRow([title,description]);
  row.height=49;
  row.alignment={vertical:'middle',wrapText:true};
  row.getCell(1).font={bold:true,color:{argb:'FF984110'}};
  row.getCell(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFF1E4'}};
 }
 return book.xlsx.writeBuffer();
}
