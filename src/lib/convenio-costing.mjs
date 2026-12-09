export const saleModes={servir:'Para servir',pickup:'Pickup',delivery:'Para llevar'};
export const offersSaleMode=(product,mode)=>Boolean(product?.modes?.[mode]&&product.modes[mode].available!==false);
export const discountKinds={price:'Precio especial',percent:'Porcentaje',amount:'Monto fijo'};
export const campaignMoney=new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD'});
export const ecuadorVat=0.15;
const amount=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1e6;
const nullable=value=>amount(value)?value:null;
const round=value=>Math.round((value+Number.EPSILON)*100)/100;

export function campaignScenario(data){
 if(!data||!Object.hasOwn(saleModes,data.presentation)||!Object.hasOwn(discountKinds,data.kind))return null;
 const items=(Array.isArray(data.items)?data.items:[]).slice(0,20)
  .filter(row=>typeof row?.id==='string'&&row.id.length<=180&&Number.isSafeInteger(row.quantity)&&row.quantity>0&&row.quantity<=10000)
  .map(({id,quantity})=>({id,quantity}));
 const discount=nullable(data.value);
 return {presentation:data.presentation,kind:data.kind,items,value:data.kind==='percent'&&discount>100?null:discount,reimbursement:nullable(data.reimbursement)};
}

export function campaignTotals(scenario,products,mode){
 return calculateTotals(scenario,products,()=>scenario.presentation,mode);
}

export function simulationTotals(items,products,price){
 return calculateTotals({items,kind:'price',value:nullable(price)},products,item=>item.presentation);
}

function calculateTotals(scenario,products,presentationFor,mode){
 if(!scenario?.items.length)return null;
 const byId=new Map(products.map(product=>[product.id,product]));
 const rows=scenario.items.map(item=>{
  const {id,quantity}=item;
  const product=byId.get(id);
  const presentation=presentationFor(item);
  const price=product?.modes?.[presentation];
  if(price?.available===false)return {id,quantity,name:product.name,cost:null,pvp:null,issue:price.issue,available:false};
  return {id,quantity,name:product?.name??id,cost:price?.cost??null,pvp:price?.pvp??null,issue:price?.issue};
 });
 const sum=key=>rows.every(row=>row[key]!=null&&Number.isSafeInteger(row.quantity)&&row.quantity>0)?rows.reduce((total,row)=>total+row[key]*row.quantity,0):null;
 const cost=sum('cost'),habitual=sum('pvp'),discount=scenario.value;
 const promo=discount==null||mode==='consumption'?null:scenario.kind==='price'?discount:habitual==null?null:
  round(Math.max(0,scenario.kind==='percent'?habitual*(1-discount/100):habitual-discount));
 const normalNet=habitual==null?null:habitual/(1+ecuadorVat);
 const promoNet=promo==null?null:promo/(1+ecuadorVat)+(scenario.reimbursement??0);
 const profit=net=>net!=null&&cost!=null?net-cost:null;
 const margin=net=>net>0&&cost!=null?(net-cost)/net*100:null;
 return {rows,cost,habitual,promo,normalNet,promoNet,normalProfit:profit(normalNet),promoProfit:profit(promoNet),normalMargin:margin(normalNet),promoMargin:margin(promoNet)};
}

export function campaignDiscountText(scenario){
 if(!scenario||scenario.value==null)return '';
 const value=scenario.value;
 if(scenario.kind==='percent')return value+' % de descuento';
 const price=campaignMoney.format(value);
 return scenario.kind==='amount'?price+' de descuento':price+' por la selección';
}
