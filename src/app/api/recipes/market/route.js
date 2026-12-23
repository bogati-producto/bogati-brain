import {marketCloud} from '../../../../lib/market-cloud.mjs';
import {readFileSync,writeFileSync,existsSync,renameSync} from 'node:fs';
import {currentAccess} from '../../../../lib/recipe-access-provider.mjs';
import {recipeSession,sameOrigin} from '../../../../lib/recipe-auth.mjs';
import {RecipeError,recipeFailure,recipeBody} from '../../../../lib/recipe-errors.mjs';
import {convenioIdentity,currentPdvDirectory} from '../../../../lib/convenio-directory.mjs';
import {managesRecipeExports} from '../../../../lib/recipe-export-access.mjs';
import {cloudEnabled} from '../../../../lib/recipe-cloud.mjs';
import {unpack,pack} from '../../../../lib/market.mjs';

const file='.local-data/market-2026.json';
async function handle(req){
 try{
  const session=recipeSession(req,await currentAccess());
  if(!['author','coordinator','operations'].includes(convenioIdentity(session).convenios))throw new RecipeError('Acceso restringido al simulador.',403);
  const admin=managesRecipeExports(session);
  const directory=await currentPdvDirectory(true);
  let body;
  if(req.method==='POST'){
   if(!admin||!sameOrigin(req))throw new RecipeError('Solo Producto puede actualizar ventas.',403);
   body=await recipeBody(req,8000000);
  }
  let data=cloudEnabled()?await marketCloud.read():existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{revision:0,strings:[],rows:[],links:{},stores:{}};
  if(body){
   if(body.revision!==data.revision)throw new RecipeError('Actualiza los datos antes de continuar.',409);
   if(body.rows){
    const {strings,rows}=body;
    if(!Array.isArray(strings)||strings.some(s=>typeof s!=='string'||s.length>250)||!Array.isArray(rows)||!rows.length||rows.some(r=>!Array.isArray(r)||r.length!==8||!r.every(Number.isSafeInteger)||r[0]<1||r[0]>12||r[5]<0||r[6]<1||[1,2,3,4,7].some(i=>strings[r[i]]===undefined)))throw new RecipeError('Datos de ventas inválidos.');
    data={...data,...pack({...unpack(data),...unpack(body)})};
   }
   if(!body.rows||body.links){
    if(body.rows&&data.revision===0){
     if(!Array.isArray(body.excluded)||body.excluded.some(v=>typeof v!=='string')||!body.labels||Object.values(body.labels).some(v=>typeof v!=='string'))throw new RecipeError('Revisa las exclusiones.');
     data.excluded=body.excluded;
     data.labels=body.labels;
    }
    for(const key of ['links','stores']){
     if(!body[key]||Object.values(body[key]).some(v=>typeof v!=='string'||v.length>200))throw new RecipeError('Revisa las equivalencias.');
     data[key]=body[key];
    }
   }
   data.revision++;
   if(cloudEnabled())await marketCloud.write(data);else {writeFileSync(file+'.tmp',JSON.stringify(data));renameSync(file+'.tmp',file);}
  }
  if(session.storeRole){
   const allowed=directory.filter(p=>session.storeIds?.includes(p.id));
   const {indexSales}=await import('../../../../lib/market.mjs');
   const index=indexSales({...data,directory},[]);
   const ids=new Set(allowed.map(p=>p.id));
   const filtered={...data,rows:index.rows.filter(r=>ids.has(r.place.id)).map(r=>data.rows[r.sourceIndex])};
   data={...pack(unpack(filtered)),labels:data.labels,links:data.links,stores:Object.fromEntries(Object.entries(data.stores).filter(([,id])=>ids.has(id)))};
   return Response.json({...data,admin,directory:allowed},{headers:{'Cache-Control':'private, no-store'}});
  }
  return Response.json({...data,admin,directory},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){return recipeFailure(e,'market')}
}
export {handle as GET,handle as POST};
