export const crmEndpoint='/api/recipes/horeca-crm';
export const crmMoney=cents=>cents==null?'—':new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD'}).format(cents/100);
const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Guayaquil',dateStyle:'short',timeStyle:'short'});
export const crmLocalDate=value=>clock.format(new Date(value)).replace(' ','T');
export const crmDate=value=>value?crmLocalDate(value).replace('T',' · '):'—';

export async function crmRequest(query='',action,signal) {
  const response=await fetch(crmEndpoint+query,{cache:'no-store',signal,...(action?{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action),
  }:{})});
  const data=await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error||'No se pudo completar la operación.'),{status:response.status});
  return data;
}
