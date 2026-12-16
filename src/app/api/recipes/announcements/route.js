import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {currentAccess} from '../../../../lib/recipe-access-provider.mjs';
import {recipeSession,sameOrigin} from '../../../../lib/recipe-auth.mjs';
import {RecipeError,recipeBody,recipeFailure} from '../../../../lib/recipe-errors.mjs';
import {cloudEnabled,supabaseRows} from '../../../../lib/recipe-cloud.mjs';
import {convenioIdentity,conveniosEnabled,currentPdvDirectory} from '../../../../lib/convenio-directory.mjs';
import {announcementView,applyAnnouncement,newAnnouncements} from '../../../../lib/announcements.mjs';
import {canReadResults,canPublishAnnouncements} from '../../../../lib/announcement-access.mjs';

export const runtime='nodejs';

function open(){
 const dir=process.env.ANNOUNCEMENTS_DATA_DIR||'.local-data';
 mkdirSync(dir,{recursive:true});
 const db=new DatabaseSync(dir+'/announcements.sqlite');
 db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS announcements (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)');
 db.prepare('INSERT OR IGNORE INTO announcements VALUES (1,?)').run(JSON.stringify(newAnnouncements()));
 return db;
}

async function handle(request){
 let db;
 try {
  const access=await currentAccess();
  const account=recipeSession(request,access);
  if(!account)throw new RecipeError('Ingresa a Bogati Brain.',401);
  const forAnnouncements=user=>user.convenios==='pdv'?user:{...user,...convenioIdentity(user)};
  const session=forAnnouncements(account);
  const manage=new URL(request.url).searchParams.get('manage')==='1';
  const admin=canPublishAnnouncements(session)||canReadResults(session);
  if(manage&&!admin)throw new RecipeError('Tu cuenta no puede gestionar anuncios.',403);
  const writing=request.method==='POST';
  if(writing&&!sameOrigin(request))throw new RecipeError('Origen no autorizado.',403);
  if(writing&&!session.userId)throw new RecipeError('Usa tu cuenta personal para confirmar la recepción.',403);
  const action=writing?await recipeBody(request,16000):null;
  const directory=admin&&(manage||action?.audience==='pdv')&&conveniosEnabled()?(await currentPdvDirectory()).filter(p=>!session.storeRole||session.storeIds.includes(p.id)):[];
  const users=admin&&manage?(access.users||[]).map(forAnnouncements):[];
  const now=new Date().toISOString();
  const view=value=>Response.json({...announcementView(value,session,users,directory,now,manage),
   canReceive:Boolean(session.userId),...(admin&&manage?{directory,restricted:Boolean(session.storeRole)}:{})},{headers:{'Cache-Control':'no-store'}});
  if(cloudEnabled()){
   for(let attempt=0;attempt<3;attempt++){
    const [record]=await supabaseRows('announcements_store','id=eq.announcements&select=revision,value');
    if(!record)throw new RecipeError('Falta instalar Anuncios en Supabase.',503);
    if(!action)return view(record.value);
    applyAnnouncement(record.value,action,session,directory,now);
    const saved=await supabaseRows('announcements_store','id=eq.announcements&revision=eq.'+record.revision+'&select=id',{
     method:'PATCH',body:{revision:record.revision+1,value:record.value},
    });
    if(saved.length===1)return view(record.value);
   }
   throw new RecipeError('Hubo otro cambio mientras guardabas. Inténtalo de nuevo.',409);
  }
  db=open();
  if(action)db.exec('BEGIN IMMEDIATE');
  const value=JSON.parse(db.prepare('SELECT value FROM announcements WHERE id=1').get().value);
  if(action){
   applyAnnouncement(value,action,session,directory,now);
   db.prepare('UPDATE announcements SET value=? WHERE id=1').run(JSON.stringify(value));
   db.exec('COMMIT');
  }
  return view(value);
 }catch(error){return recipeFailure(error,'announcements');}
 finally{db?.close();}
}

export const GET=handle;
export const POST=handle;
