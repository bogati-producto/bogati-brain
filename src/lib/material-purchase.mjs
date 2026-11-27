import {RecipeError} from './recipe-errors.mjs';
export const purchaseUnits=['g','kg','lb','ml','L','unidad','porción','caja','paquete'];
const dimensions={g:['mass',1],kg:['mass',1000],lb:['mass',453.59237],ml:['volume',1],L:['volume',1000],unidad:['count',1],porción:['portion',1]};
export function unitFactor(from,to){if(from===to)return 1;const a=dimensions[from],b=dimensions[to];return a&&b&&a[0]===b[0]?a[1]/b[1]:null;}
export function purchaseCost(a,unit){
 const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1e9;
 const fail=message=>{throw new RecipeError(message);};
 if(!purchaseUnits.includes(a.purchaseUnit)||!valid(a.purchaseQuantity)||a.purchaseQuantity<=0)fail('Indica la cantidad y unidad que compras.');
 const factor=unitFactor(a.purchaseUnit,unit)??a.unitsPerPurchase;
 if(!valid(factor)||factor<=0)fail(`Define cuántos ${unit} contiene una unidad de compra.`);
 const unknownTax=a.priceMode==='net'&&a.taxRate==null;
 if(!valid(a.enteredPrice)||!['net','gross'].includes(a.priceMode)||(!unknownTax&&(!valid(a.taxRate)||a.taxRate>100)))fail('Indica el precio, si incluye impuestos y la tasa aplicable (0 si no aplica).');
 const quantity=a.purchaseQuantity*factor,net=a.priceMode==='gross'?a.enteredPrice/(1+a.taxRate/100):a.enteredPrice;
 if(!valid(quantity)||quantity<=0)fail('Contenido fuera de rango.');
 const tax=unknownTax?null:a.priceMode==='gross'?a.enteredPrice-net:net*a.taxRate/100;
 return {purchaseUnit:a.purchaseUnit,purchaseQuantity:a.purchaseQuantity,unitsPerPurchase:factor,enteredPrice:a.enteredPrice,priceMode:a.priceMode,taxRate:a.taxRate??null,quantity,net,tax,gross:tax==null?null:net+tax,unitPrice:net/quantity};
}
