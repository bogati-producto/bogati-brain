export async function POST(){
 return Response.json({reply:'Cerebro está deshabilitado.'},{status:410,headers:{'Cache-Control':'no-store'}});
}
