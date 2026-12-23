import {useState} from 'react';
import {Download} from 'lucide-react';

export default function RecipeDownload({id,ids,margins=false,iconOnly=false}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function download(){
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/recipes/export',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(ids?.length?{scope:margins?'margins':'pickup',ids}:{scope:id?'recipe':'all',id}),
   });
   if(!response.ok){const data=await response.json().catch(()=>null);throw Error(data?.error||'No se pudo generar el Excel.');}
   const url=URL.createObjectURL(await response.blob());
   const link=document.createElement('a');
   link.href=url;
   link.download=margins?'Margenes-Bogati.xlsx':ids?.length?'LDM-Pickup-Bogati.xlsx':id?'Receta-Bogati.xlsx':'Recetario-Bogati.xlsx';
   document.body.append(link);
   link.click();
   link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(failure){setError(failure.message);}
  finally{setBusy(false);}
 }
 const label=busy?'Preparando Excel…':margins?'Descargar márgenes ('+ids.length+')':ids?.length?'Descargar LDM Pickup':id?'Descargar receta en Excel':'Descargar todas las recetas en Excel';
 return <div className={iconOnly?'recipe-download compact':'recipe-download'}>
  <button type="button" className="rc-button" onClick={download} disabled={busy} aria-label={label} title={iconOnly?label:undefined}><Download size={16}/>
   {!iconOnly&&label}
  </button>
  {error&&<p role="alert" className="rc-red">{error}</p>}
 </div>;
}
