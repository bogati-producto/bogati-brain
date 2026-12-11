import {canvasCosts, canvasTextRuns} from '../../lib/development-canvas.mjs';

const escape = value => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[ch]);
const money = new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD',minimumFractionDigits:4,maximumFractionDigits:6});

function documentBlocks(canvas, materials) {
  return canvas.blocks.flatMap(block => {
    if (block.type==='materials') {
      const {costs,total,pending}=canvasCosts(block.rows,materials);
      return [{type:'heading',text:'Materia prima'},{type:'table',rows:[['Insumo','Cantidad','Costo','Observaciones'],
        ...block.rows.map((row,index)=>{
          const item=row.trial||materials[row.materialId];
          return [item?.name||'Insumo sin vínculo',`${row.quantity} ${item?.unit||''}`.trim(),costs[index]===null?'Pendiente':money.format(costs[index]),row.note];
        }),['',pending?'Subtotal':'Total',money.format(total),pending?`${pending} sin costear`:'']]}];
    }
    if (block.type==='image' && !block.photo) return [];
    return [block];
  });
}

const tags={bold:'strong',italic:'em',underline:'u'};
function printDocument(title,blocks) {
  const html=blocks.map(block=>{
    if (block.type==='table') return `<table>${block.rows.map(row=>`<tr>${row.map(cell=>`<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</table>`;
    if (block.type==='image') return `<img src="${escape(block.photo.url)}" style="width:${block.width??45}%" alt="">`;
    if (block.type==='heading') return `<h2>${escape(block.text)}</h2>`;
    return `<p>${canvasTextRuns(block).map(run=>run.styles.reduce((out,style)=>`<${tags[style]}>${out}</${tags[style]}>`,escape(run.text))).join('')}</p>`;
  }).join('');
  const frame=document.createElement('iframe');
  frame.title='Vista para imprimir';
  frame.style.cssText='position:fixed;width:0;height:0;border:0';
  frame.addEventListener('load',()=>{
    const view=frame.contentWindow;
    view.addEventListener('afterprint',()=>frame.remove(),{once:true});
    view.focus();view.print();
  },{once:true});
  frame.srcdoc=`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escape(title)}</title><style>@page{margin:18mm}body{font:11pt Arial,sans-serif;color:#222}p,td{white-space:pre-wrap;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;margin:12px 0}td{border:1px solid #bbb;padding:6px}img{display:block;max-height:210mm;object-fit:contain;object-position:left;margin:8px 0}h2{font-size:15pt}</style></head><body><h1>${escape(title)}</h1>${html}</body></html>`;
  document.body.append(frame);
}

const run = (text,styles=[]) => `<w:r>${styles.length?`<w:rPr>${styles.map(style=>({bold:'<w:b/>',italic:'<w:i/>',underline:'<w:u w:val="single"/>'}[style])).join('')}</w:rPr>`:''}${String(text??'').split('\n').map(part=>`<w:t xml:space="preserve">${escape(part)}</w:t>`).join('<w:br/>')}</w:r>`;
const paragraph = (text,styles) => `<w:p>${run(text,styles)}</w:p>`;
const w='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const a='http://schemas.openxmlformats.org/drawingml/2006/main';
const pic='http://schemas.openxmlformats.org/drawingml/2006/picture';
const wp='http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const relationshipFile = items => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;

async function wordDocument(title,blocks) {
  const {default:JSZip}=await import('jszip');
  const zip=new JSZip();
  const relationships=[];
  const content=await Promise.all(blocks.map(async (block,index)=>{
    if (block.type==='heading') return paragraph(block.text,['bold']);
    if (block.type==='table') return `<w:tbl><w:tblPr><w:tblBorders>${['top','left','bottom','right','insideH','insideV'].map(side=>`<w:${side} w:val="single" w:sz="4" w:color="BBBBBB"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${(block.rows[0]||[]).map(()=>'<w:gridCol/>').join('')}</w:tblGrid>${block.rows.map(row=>`<w:tr>${row.map(cell=>`<w:tc>${paragraph(cell)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
    if (block.type!=='image') return `<w:p>${canvasTextRuns(block).map(item=>run(item.text,item.styles)).join('')}</w:p>`;
    const image=new Image();
    image.src=block.photo.url;
    await image.decode();
    const cx=Math.round(5700000*(block.width??45)/100);
    const cy=Math.round(cx*image.naturalHeight/image.naturalWidth);
    const id=index+1;
    const name=`image${id}.jpeg`;
    zip.file(`word/media/${name}`,block.photo.url.split(',')[1],{base64:true});
    relationships.push(`<Relationship Id="rId${id}" Type="${rel}/image" Target="media/${name}"/>`);
    return `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="${name}"/><a:graphic><a:graphicData uri="${pic}"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }));
  zip.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels',relationshipFile(`<Relationship Id="rId1" Type="${rel}/officeDocument" Target="word/document.xml"/>`));
  zip.file('word/_rels/document.xml.rels',relationshipFile(relationships.join('')));
  zip.file('word/document.xml',`<?xml version="1.0"?><w:document xmlns:w="${w}" xmlns:r="${rel}" xmlns:wp="${wp}" xmlns:a="${a}" xmlns:pic="${pic}"><w:body>${paragraph(title,['bold'])}${content.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1020" w:right="1020" w:bottom="1020" w:left="1020"/></w:sectPr></w:body></w:document>`);
  const blob=await zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download=`${title.replace(/[<>:"/\\|?*]/g,'-').slice(0,90)}.docx`;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function exportDevelopmentDocument(format,canvas,title,materials) {
  const blocks=documentBlocks(canvas,materials);
  return format==='word'?wordDocument(title,blocks):printDocument(title,blocks);
}
