"use client";

import {useState} from 'react';
import Image from 'next/image';
import {PHOTO_MAX_BYTES} from '../../lib/recipe-photo.mjs';

export async function compressPhoto(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Elige una foto JPG, PNG o WebP.');
 if(file.size>20*1024*1024)throw Error('Elige una foto original de hasta 20 MB.');
 const bitmap=await createImageBitmap(file);
 try{
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('2d');
  if(!context)throw Error('Este navegador no pudo preparar la foto.');
  for(const size of [720,560,420,320]){
   const ratio=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
   canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
   canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
   context.fillStyle='#fff';
   context.fillRect(0,0,canvas.width,canvas.height);
   context.drawImage(bitmap,0,0,canvas.width,canvas.height);
   for(const quality of [.8,.65,.5]){
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
    if(blob&&blob.size<=PHOTO_MAX_BYTES){
     const url=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(Error('No se pudo leer la foto comprimida.'));
      reader.readAsDataURL(blob);
     });
     return url;
    }
   }
  }
  throw Error('No se pudo comprimir a 48 KB. Prueba con otra foto.');
 }finally{bitmap.close();}
}

export default function RecipePhotoField({photo,onChange,label='foto del producto',preview=true}){
 const [processing,setProcessing]=useState(false);
 const [error,setError]=useState('');
 const encoded=photo?.url?.split(',')[1];
 const kilobytes=photo?.url?.startsWith('data:image/jpeg;base64,')&&encoded
  ?Math.ceil((encoded.length/4*3-(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0))/1024):null;
 async function select(event){
  const file=event.target.files?.[0];
  event.target.value='';
  if(!file)return;
  setProcessing(true);setError('');
  try{onChange({type:'image',url:await compressPhoto(file)});}
  catch(error){setError(error.message||'No se pudo abrir la foto.');}
  finally{setProcessing(false);}
 }
 return <div className="recipe-photo-field">
  {photo&&preview&&<Image src={photo.url} alt={'Vista previa de '+label} width={88} height={88} unoptimized referrerPolicy="no-referrer"/>}
  <div>
   <label className="rc-field"><span>{photo?'Cambiar '+label:'Añadir '+label}</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={select} disabled={processing}/></label>
   <p className="rc-muted" role="status">{processing?'Comprimiendo…':kilobytes!=null?`Foto comprimida · ${kilobytes} KB`:'Se guarda una foto de hasta 48 KB.'}</p>
   {photo&&<button type="button" className="rc-link" disabled={processing} onClick={()=>onChange(null)}>Quitar foto</button>}
   {error&&<p className="rc-red" role="alert">{error}</p>}
  </div>
 </div>;
}
