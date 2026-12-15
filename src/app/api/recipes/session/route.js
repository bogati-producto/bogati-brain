import {currentAccess,changeAccessRecord} from '../../../../lib/recipe-access-provider.mjs';
import {accountName,horecaPermission,issueRecipeSession,sameOrigin,loginAllowed,recipeSession} from '../../../../lib/recipe-auth.mjs';
import {accountEmail,checkAccountPassword} from '../../../../lib/recipe-users.mjs';
import {RecipeError,recipeBody,recipeFailure} from '../../../../lib/recipe-errors.mjs';
import {convenioIdentity,conveniosEnabled} from '../../../../lib/convenio-directory.mjs';
import {canUseDevelopment} from '../../../../lib/development-access.mjs';
import {crmRole,crmCampaigns} from '../../../../lib/horeca-crm-access.mjs';

export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
const sessionData=session=>session?{role:session.role,actor:session.actor,name:accountName(session),email:session.email??null,canChangePassword:session.canChangePassword===true,horeca:horecaPermission(session.horeca),development:canUseDevelopment(session),crmRole:crmRole(session),crmCampaigns:crmCampaigns(session),...(conveniosEnabled()?convenioIdentity(session):{})}:{role:null};
const sessionCookie=(token,maxAge,req)=>`recipe_session=${token}; Path=/api/recipes; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${new URL(req.url).protocol==='https:'?'; Secure':''}`;

export async function GET(req){
 try{return Response.json(sessionData(recipeSession(req,await currentAccess())),{headers});}
 catch(error){return recipeFailure(error,'session');}
}

export async function POST(req){
 let operation='session';
 try{
  if(!sameOrigin(req))throw new RecipeError('Origen no autorizado.',403);
  const body=await recipeBody(req,2000);
  const unlock=body.requireEditor===true;
  operation=unlock?'session-unlock':'session-login';
  const access=await currentAccess();
  const current=body.requireEditor===true?recipeSession(req,access):null;
  if(unlock&&current?.role!=='admin')throw new RecipeError('Se requiere acceso de edición.',403,'editor_session_required');
  const email=current?current.email||'':accountEmail(body.email);
  if(email.length>254||!loginAllowed(email?'user:'+email:'shared'))throw new RecipeError('Espera un minuto antes de reintentar.',429,'session_attempt_limited');
  const verified=email?checkAccountPassword(email,body.password,access):null;
  if(!verified||(current&&verified.role!=='admin'))throw new RecipeError(unlock?'La contraseña de edición no coincide con la de tu sesión.':'Revisa el correo o la contraseña.',401,'invalid_credentials');

  const actor=verified.user.email;
  if(!unlock){
   const lastLoginAt=new Date().toISOString();
   const recordLogin=()=>changeAccessRecord(latest=>{
    if(!latest.users.some(u=>u.id===verified.user.id&&u.credentialVersion===verified.user.credentialVersion&&u.role===verified.role))throw new RecipeError('La cuenta cambió. Ingresa nuevamente.',409);
    return {...latest,users:latest.users.map(u=>u.id===verified.user.id?{...u,lastLoginAt}:u)};
   });
   for(let attempt=0;attempt<3;attempt++){
    try{await recordLogin();break;}
    catch(error){
     if(error.status!==409||attempt===2)throw error;
     await new Promise(resolve=>setTimeout(resolve,50+Math.random()*150));
    }
   }
  }
  const token=issueRecipeSession(verified,actor);
  return Response.json({ok:true,...sessionData({...verified.user,role:verified.role,actor})},{
   headers:{...headers,'Set-Cookie':sessionCookie(token,28800,req)},
  });
 }catch(error){return recipeFailure(error,operation);}
}

export async function DELETE(req){
 if(!sameOrigin(req))return Response.json({error:'Origen inválido'},{status:403,headers});
 return Response.json({ok:true},{headers:{...headers,'Set-Cookie':sessionCookie('',0,req)}});
}
