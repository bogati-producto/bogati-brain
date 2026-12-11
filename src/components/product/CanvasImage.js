'use client';

import {useRef, useState} from 'react';
import Image from 'next/image';
import {canvasImageAlignments, canvasImageMax, canvasImageMin} from '../../lib/development-canvas.mjs';
import {compressPhoto} from './RecipePhotoField';

const labels = {left:'Izquierda', right:'Derecha', center:'En su propia línea'};

export default function CanvasImage({block, autoFocus, readOnly, onChange}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [previewWidth, setPreviewWidth] = useState(null);
  const frame = useRef(null);
  const drag = useRef(null);
  const alignment = block.alignment || 'center';
  const maximum = canvasImageMax(alignment);
  const width = previewWidth ?? block.width ?? 45;

  async function select(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setLoading(true);
    setError('');
    try {onChange({photo:{type:'image', url:await compressPhoto(file)}});}
    catch (error) {setError(error.message || 'No se pudo preparar la imagen.');}
    finally {setLoading(false);}
  }

  function dragWidth(event) {
    const {start, size, pixels} = drag.current;
    const direction = alignment === 'right' ? -1 : 1;
    return Math.max(canvasImageMin, Math.min(maximum, Math.round(size + direction * (event.clientX-start)*100/pixels)));
  }

  return <div ref={frame} className="dev-image-frame" style={{'--image-width':`${width}%`}} data-alignment={alignment}>
    {block.photo ? <>
      <div className="dev-image-preview">
        <Image src={block.photo.url} alt="Imagen del lienzo" width={720} height={480} unoptimized draggable={false}/>
        {!readOnly&&<span className="dev-image-grip" aria-hidden="true" onPointerDown={event => {
          if (event.button !== 0) return;
          event.preventDefault();
          const sizingArea = frame.current.closest('.dev-image-pair') || frame.current;
          drag.current = {start:event.clientX, size:width, pixels:sizingArea.getBoundingClientRect().width};
          event.currentTarget.setPointerCapture(event.pointerId);
        }} onPointerMove={event => {
          if (!drag.current) return;
          const next = dragWidth(event);
          frame.current.closest('.dev-image-pair')?.style.setProperty('--pair-drag-width', `${next}%`);
          setPreviewWidth(next);
        }}
          onPointerUp={event => {
            if (drag.current) onChange({width:dragWidth(event)});
            frame.current.closest('.dev-image-pair')?.style.removeProperty('--pair-drag-width');
            drag.current = null;setPreviewWidth(null);
          }} onPointerCancel={() => {
            frame.current.closest('.dev-image-pair')?.style.removeProperty('--pair-drag-width');
            drag.current = null;setPreviewWidth(null);
          }}/>}
      </div>
      {!readOnly&&<div className="dev-image-tools" aria-label="Ajustes de imagen">
        <label>Ancho <input type="range" min={canvasImageMin} max={maximum} value={width} onChange={event => onChange({width:Number(event.target.value)})}/><span>{width}%</span></label>
        <label>Posición <select value={alignment} onChange={event => {
          const alignment = event.target.value;
          onChange({alignment, width:Math.min(width, canvasImageMax(alignment))});
        }}>{canvasImageAlignments.map(value => <option key={value} value={value}>{labels[value]}</option>)}</select></label>
      </div>}
    </> : <div className="dev-image-placeholder">
      <label className="dev-image-upload"><span>{loading ? 'Preparando imagen…' : 'Añadir imagen'}</span><input autoFocus={autoFocus} type="file" aria-label="Añadir imagen" accept="image/jpeg,image/png,image/webp" disabled={loading} onChange={select}/></label>
    </div>}
    {error && <p role="alert" className="dev-error">{error}</p>}
  </div>;
}
