import {units} from './material-hub.mjs';
import {RecipeError} from './recipe-errors.mjs';
import {validateRecipePhoto} from './recipe-photo.mjs';

export const canvasCommands = [
  {command:'materiaprima', type:'materials', label:'Materia prima'},
  {command:'h1', type:'heading', label:'Encabezado'},
  {command:'tabla', type:'table', label:'Tabla simple'},
  {command:'imagen', type:'image', label:'Imagen'},
];

export const canvasImageMin = 20;
export const canvasImageLimit = 8;
export const canvasTextStyles = ['bold','italic','underline'];
export const canvasImageAlignments = ['left', 'right', 'center'];
export const canvasImageMax = alignment => alignment === 'center' ? 100 : 55;

export function canvasMarks(block, start=0, end=block.text.length, offset=0) {
  return (block.marks || []).filter(mark => mark.end>start && mark.start<end).map(mark =>
    ({...mark,start:Math.max(mark.start,start)-start+offset,end:Math.min(mark.end,end)-start+offset}));
}

export function canvasTextRuns(block) {
  const marks = block.marks || [];
  const edges = [...new Set([0,block.text.length,...marks.flatMap(mark => [mark.start,mark.end])])].sort((a,b) => a-b);
  return edges.slice(0,-1).map((start,index) => ({text:block.text.slice(start,edges[index+1]),
    styles:canvasTextStyles.filter(style => marks.some(mark => mark.style===style && mark.start<=start && mark.end>start))}));
}

export function editCanvasText(block,text) {
  let start=0, tail=0;
  while (start<Math.min(block.text.length,text.length) && block.text[start]===text[start]) start++;
  while (tail<Math.min(block.text.length,text.length)-start && block.text.at(-1-tail)===text.at(-1-tail)) tail++;
  const oldEnd=block.text.length-tail, newEnd=text.length-tail;
  return {text,marks:(block.marks || []).flatMap(mark => {
    if (mark.end<=start) return [mark];
    if (mark.start>=oldEnd) return [{...mark,start:mark.start+newEnd-oldEnd,end:mark.end+newEnd-oldEnd}];
    const next={...mark,start:Math.min(mark.start,start),end:mark.end>oldEnd?mark.end+newEnd-oldEnd:newEnd};
    return next.end>next.start?[next]:[];
  })};
}

export function canvasNumber(value, minimum = 0) {
  if (typeof value !== 'string' || !/^\d+(?:[.,]\d+)?$/.test(value.trim())) return null;
  const number = Number(value.trim().replace(',', '.'));
  return Number.isFinite(number) && number >= minimum && number <= 1e9 ? number : null;
}

export function canvasCosts(rows, materials) {
  let total = 0;
  let pending = 0;
  const costs = rows.map(row => {
    const quantity = canvasNumber(row.quantity, 0.000001);
    const price = row.trial
      ? (canvasNumber(row.trial.price) ?? NaN) / (canvasNumber(row.trial.size, 0.000001) ?? NaN)
      : materials[row.materialId]?.price;
    if (quantity === null || price == null || !Number.isFinite(price)) {
      pending++;
      return null;
    }
    const cost = quantity * price;
    total += cost;
    return cost;
  });
  return {costs, total, pending};
}

export const canvasId = value => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
const string = (value, max) => typeof value === 'string' && value.length <= max;
const list = (value, max) => Array.isArray(value) && value.length <= max;

function validMaterialRow(row) {
  if (!canvasId(row?.id) || !string(row.quantity, 24) || !string(row.note, 500)) return false;
  if (!row.trial) return string(row.materialId, 200) && row.materialId.length > 0;
  const {name, unit, size, price} = row.trial;
  return string(name, 120) && name.trim() && units.includes(unit) &&
    canvasNumber(size, 0.000001) !== null && canvasNumber(price) !== null;
}

function validBlock(block) {
  if (!canvasId(block?.id)) return false;
  switch (block.type) {
    case 'text': return string(block.text, 12000) && (block.marks===undefined || (list(block.marks,500) && block.marks.every(mark =>
      canvasTextStyles.includes(mark?.style) && Number.isInteger(mark.start) && Number.isInteger(mark.end) &&
      mark.start>=0 && mark.end>mark.start && mark.end<=block.text.length)));
    case 'heading': return string(block.text, 200);
    case 'materials': return list(block.rows, 150) && block.rows.every(validMaterialRow);
    case 'table': return list(block.rows, 100) && block.rows.every(row =>
      Array.isArray(row) && row.length === 2 && row.every(cell => string(cell, 500)));
    case 'image': return (block.alignment === undefined || canvasImageAlignments.includes(block.alignment)) &&
      (block.width === undefined || (Number.isInteger(block.width) && block.width >= canvasImageMin &&
        block.width <= canvasImageMax(block.alignment || 'center'))) && (block.photo === null ||
      (block.photo?.type === 'image' && typeof block.photo.url === 'string' && validateRecipePhoto(block.photo.url)));
    default: return false;
  }
}

export function validateCanvas(canvas) {
  if (!canvasId(canvas?.id) || !string(canvas.title, 140) || !list(canvas.blocks, 120) ||
      !canvas.blocks.every(validBlock) || new Set(canvas.blocks.map(block => block.id)).size !== canvas.blocks.length) {
    throw new RecipeError('Revisa el contenido del lienzo o reduce su tamaño.');
  }
  if (canvas.blocks.filter(block => block.type==='image').length>canvasImageLimit) throw new RecipeError(`Máximo ${canvasImageLimit} imágenes por documento.`);
  return {id:canvas.id, title:canvas.title, blocks:canvas.blocks};
}
