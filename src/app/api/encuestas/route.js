import {mkdirSync} from 'node:fs';
import {currentAccess} from '@/lib/recipe-access-provider.mjs';
import {recipeSession,sameOrigin,loginAllowed} from '@/lib/recipe-auth.mjs';
import {RecipeError,recipeBody,recipeFailure} from '@/lib/recipe-errors.mjs';
import {cloudEnabled} from '@/lib/recipe-cloud.mjs';
import {currentPdvDirectory} from '@/lib/convenio-directory.mjs';
import {runSurvey,cloudSurvey} from '@/lib/survey-store.mjs';
export const runtime='nodejs';
export async function POST(req){
 try{
  if(!sameOrigin(req))throw new RecipeError('Origen no autorizado.',403);
  const body=await recipeBody(req,180000);
  if(['login','monitorLogin'].includes(body.action)&&(!loginAllowed('survey:'+body.code)||!loginAllowed('survey-global')))throw new RecipeError('Espera un minuto antes de volver a intentar.',429);
  let account={},options=[];
  if(!['age','monitor','monitorLogin','login','logout','status','start','finish','cancel'].includes(body.action)){
   if(req.nextUrl.pathname!=='/api/recipes/encuestas')throw new RecipeError('Acceso interno únicamente.',403);
   const access=await currentAccess();
   account=recipeSession(req,access);
   if(!account)throw new RecipeError('Ingresa en Brain.',401);
   options=access.users.filter(u=>u.convenios!=='pdv'&&u.id!==account.userId&&['supervisor','editor'].includes(u.surveyRole)).map(u=>({id:u.id,name:u.name||u.email}));
   account={...account,surveyRole:access.users.find(u=>u.id===account.userId)?.surveyRole,eligible:options.map(p=>p.id)};
  }
  const token=req.cookies.get(body.monitor===true?'monitor':'study')?.value||'';
  let places;
  const directory=async()=>places??=await currentPdvDirectory();
  if(!cloudEnabled())mkdirSync('.local-data',{recursive:true});
  const {secret,...data}=cloudEnabled()?await cloudSurvey(body,token,account,directory):runSurvey('.local-data/testeo.sqlite',body,token,account);
  if(body.action==='export'){
   const {surveyCsv}=await import('@/lib/survey-export.mjs');
   return new Response(surveyCsv(data,await directory()),{headers:{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'no-store','Content-Disposition':'attachment; filename="Encuestas-Bogati.csv"'}});
  }
  if(data.admin&&body.action==='list')data.directory=await directory();
  if(data.admin&&body.action==='dashboard'){data.options=[...options,...data.supervisors.filter(id=>!options.some(o=>o.id===id)).map(id=>({id,name:'Cuenta sin rol asignable · quitar asignación'}))];data.directory=await directory();}
  if(data.stores){
   const list=await directory();
   for(const p of data.stores)p.name=list.find(x=>x.id===p.id)?.name||p.id;
  }
  const headers={'Cache-Control':'no-store'};
  if(secret||body.action==='logout')headers['Set-Cookie']=(body.monitor===true?'monitor=':'study=')+(secret||'')+'; HttpOnly; SameSite=Strict; Path=/api/encuestas; Max-Age='+(secret?43200:0)+(req.nextUrl.protocol==='https:'?'; Secure':'');
  return Response.json(data,{headers});
 }catch(error){return recipeFailure(error,'survey');}
}
