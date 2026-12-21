import {money,liters} from './engine.mjs';
const date=value=>new Intl.DateTimeFormat('es-EC',{timeZone:'America/Guayaquil',dateStyle:'short'}).format(value);
const L=value=>liters(value)+' L';
const ink=[.21,.13,.09],orange=[.72,.25,.04],cream=[1,.94,.88];

export async function createPdf(lib,logo,{quote,list,now=new Date()}){
 const {PDFDocument,StandardFonts,rgb}=lib;
 if(!list&&!quote?.number)throw Error('Emite la cotización antes de descargarla.');
 const doc=await PDFDocument.create();
 const regular=await doc.embedFont(StandardFonts.Helvetica);
 const bold=await doc.embedFont(StandardFonts.HelveticaBold);
 const image=await doc.embedPng(logo);
 const title=list?'Sabores y precios':'Cotización '+quote.number;
 doc.setTitle(title);
 const start=list?now:new Date(quote.createdAt),end=new Date(start);
 end.setUTCDate(end.getUTCDate()+Number(list?list.validity:quote.details.validity));
 let page,y;
 const safe=value=>String(value??'').normalize('NFC').replace(/\s+/g,' ').replace(/[^\x20-\xff€…–—’“”]/gu,'?');
 function text(value,x,top,size=10,font=regular,color=ink,right=false){
  const t=safe(value);
  page.drawText(t,{x:right?x-font.widthOfTextAtSize(t,size):x,y:842-top-size,font,size,color:rgb(...color)});
 }
 function band(height,color){
  page.drawRectangle({x:36,y:842-y-height,width:523,height,color:rgb(...color)});
 }
 function next(){
  page=doc.addPage([595,842]);
  page.drawImage(image,{x:36,y:755,...image.scaleToFit(72,58)});
  text(title,559,35,18,bold,ink,true);
  text(date(start)+'   ·   Válida hasta '+date(end)+'   ·   USD',559,62,10,regular,orange,true);
  y=100;band(2,orange);y+=14;
  text('BOGATI    /    HORECA',36,806,9,bold,orange);
  text('Página '+doc.getPageCount(),559,806,9,regular,ink,true);
 }
 function space(h){if(y+h>785)next()}
 function wrap(value,w,size,font){
  const lines=[];
  for(const part of String(value??'').split('\n')){
   let line='';
   for(const word of safe(part).split(' ')){
    if(line&&font.widthOfTextAtSize(line+' '+word,size)>w){lines.push(line);line=''}
    if(line)line+=' ';
    for(const ch of word){
     if(font.widthOfTextAtSize(line+ch,size)>w){lines.push(line);line=''}
     line+=ch;
    }
   }
   lines.push(line);
  }
  return lines;
 }
 function note(value,heading=false){
  if(!value)return;
  const font=heading?bold:regular,size=heading?13:10;
  for(const line of wrap(value,521,size,font)){
   space(size+5);text(line,36,y,size,font,heading?orange:ink);y+=size+4;
  }
  y+=5;
 }
 function table(labels,rows,widths){
  function row(cells,header=false){
   const font=header?bold:regular,size=9;
   const lines=cells.map((v,i)=>wrap(v,widths[i]-12,size,font));
   const height=Math.max(...lines.map(a=>a.length))*12+10;
   if(!header&&y+height>785){next();row(labels,true)}
   if(header)band(height,cream);
   let x=36;
   lines.forEach((cell,i)=>{
    cell.forEach((line,j)=>text(line,i?x+widths[i]-6:x+6,y+5+12*j,size,font,header?orange:ink,i>0));
    x+=widths[i];
   });
   y+=height;band(.6,cream);
  }
  space(95);row(labels,true);rows.forEach(c=>row(c));y+=12;
 }
 next();
 if(list){
  note(list.city?'Precios para '+list.city:'Elige tus sabores favoritos',true);
  note('Pedido mínimo de 20 L. Puedes combinar sabores y presentaciones. Cada precio muestra primero el valor con IVA y debajo el valor sin IVA.');
  for(const group of list.groups){
   space(170);note(group.name,true);note(group.flavors.join('  ·  '));
   for(let i=0;i<list.presentations.length;i+=4){
    const heads=['Por litro',...list.presentations.slice(i,i+4).map(p=>'Balde '+L(p))];
    const range=list.showVolumeBenefit;
    const widths=heads.map(()=>(523-(range?125:0))/heads.length);
    if(range){heads.unshift('Volumen total');widths.unshift(125)}
    table(heads,group.prices.map(p=>[
     ...(range?[p.max?L(p.min)+' a menos de '+L(p.max):L(p.min)+' o más']:[]),
     ...[p,...p.presentations.slice(i,i+4)].map(v=>money(v.gross)+'\n'+money(v.net))
    ]),widths);
   }
  }
  if(list.freight)note('Envío adicional por pedido a '+list.city+' · '+money(list.freight.gross)+' con IVA / '+money(list.freight.net)+' sin IVA. Se suma una sola vez.');
  if(list.showVolumeBenefit)note('La tarifa se determina sumando los litros de todos los sabores y presentaciones para la ciudad indicada.');
  note('Lista referencial · No es una cotización de pedido. IVA '+list.iva+'%. Los importes se muestran redondeados.');
  note([list.seller,list.contact].filter(Boolean).join(' · '));
 }else{
  const {details:d,result:r}=quote;
  note(quote.business,true);
  if(!d.anonymous){note(d.client);if(d.taxId)note('RUC / cédula '+d.taxId)}
  note([r.mode!=='none'&&'Entrega en '+r.city,L(r.volume)+' en total',r.range].filter(Boolean).join(' · '));
  const rows=r.rows.map(x=>[x.flavor+'\n'+x.category,L(x.liters),x.qty,money(x.net/x.volume)+'\n'+money(x.gross/x.volume),money(x.unit),money(x.net),money(x.gross)]);
  if(r.mode==='fixed')rows.push(['Envío · '+r.city,'','','','',money(r.freightNet??r.net-r.productNet),money(r.freight)]);
  if(r.packagingMode==='fixed')for(const p of r.packaging||[])rows.push([p.name,L(p.liters),p.qty,'',money(p.unit),money(p.net),money(p.gross)]);
  table(['Sabor / categoría','Present.','Cant.','Por litro\nsin / con IVA','Unidad\ncon IVA','Subtotal\nsin IVA','Subtotal\ncon IVA'],rows,[135,55,42,75,70,73,73]);
  space(94);
  for(const [label,value] of [['Subtotal sin IVA',r.net],['IVA '+r.iva+'%',r.tax],['TOTAL CON IVA',r.total]]){
   if(value===r.total)band(24,cream);
   text(label,346,y+5,11,bold);text(money(value),551,y+5,11,bold,ink,true);y+=25;
  }
  y+=10;
  note('Los subtotales incluyen el ajuste de centavos. Los precios unitarios se muestran redondeados.');
  if(r.packagingMode==='spread'&&r.packaging?.length)note('Los precios de las presentaciones correspondientes incluyen el cargo de envases.');
  if(r.mode==='spread'&&r.volumePrices?.length){
   note('Tarifas por volumen antes del cargo de envases',true);
   for(const p of r.volumePrices)note(p.category+' · '+money(p.gross)+'/L con IVA'+(r.nextRangeMin&&p.nextGross<p.gross?' · Desde '+L(r.nextRangeMin)+' a '+money(p.nextGross)+'/L':''));
  }
  if(d.payment)note('Condiciones de pago · '+d.payment);
  if(d.notes)note('Observaciones · '+d.notes);
  note([d.seller,d.contact].filter(Boolean).join(' · '));
 }
 return doc.save();
}

export async function downloadPdf(data,lib,base='./'){
 const logo=await fetch(base+'bogati-logo.png');
 if(!logo.ok)throw Error('No se pudo cargar el logo. Vuelve a ingresar a Horeca.');
 const bytes=await createPdf(lib,await logo.arrayBuffer(),data);
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
 link.download=(data.quote?data.quote.number:'Bogati-Lista-de-precios-'+date(data.now)).replace(/[^a-z0-9_-]/gi,'-')+'.pdf';
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
