export const announcementDestinations={
 product:'Producto',material:'Materia prima',convenio:'Convenio o promoción',
 contact:'Cliente Horeca',campaign:'Campaña Horeca',
};

export function announcementDestinationUrl(type,id){
 return Object.hasOwn(announcementDestinations,type)&&typeof id==='string'&&id.length>0&&id.length<=200
  ?'/?'+new URLSearchParams({destination:type,record:id}):null;
}

export function parseAnnouncementDestination(params){
 const type=params.get('destination'), id=params.get('record');
 return announcementDestinationUrl(type,id)?{type,id}:null;
}
