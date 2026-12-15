import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {currentAccess} from '../../../../lib/recipe-access-provider.mjs';
import {recipeSession,sameOrigin} from '../../../../lib/recipe-auth.mjs';
import {RecipeError,recipeBody,recipeFailure} from '../../../../lib/recipe-errors.mjs';
import {crmRole} from '../../../../lib/horeca-crm-access.mjs';
import {applyCrm,crmAlerts,crmView,newCrm} from '../../../../lib/horeca-crm.mjs';
import {cloudEnabled,supabaseRows} from '../../../../lib/recipe-cloud.mjs';
import {GET as readHoreca} from '../horeca/[...path]/route.js';

export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};

async function authorize(request) {
  if (!cloudEnabled() && process.env.NODE_ENV!=='development') throw new RecipeError('El CRM requiere almacenamiento persistente.',404);
  const access=await currentAccess();
  const session=recipeSession(request,access);
  if (!session?.userId || !['seller','manager'].includes(session.crmRole)) throw new RecipeError('Tu cuenta no tiene acceso al CRM de Horeca.',403);
  return {actor:{id:session.userId,name:session.name,email:session.email,role:session.crmRole,campaigns:session.crmCampaigns},
    users:access.users.filter(user=>crmRole(user)!=='none')};
}

function open() {
  const dir=process.env.HORECA_CRM_DATA_DIR||'.local-data';
  mkdirSync(dir,{recursive:true});
  const db=new DatabaseSync(`${dir}/horeca-crm.sqlite`);
  db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS crm (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)');
  db.prepare('INSERT OR IGNORE INTO crm VALUES (1,?)').run(JSON.stringify(newCrm()));
  return db;
}
const read=db=>JSON.parse(db.prepare('SELECT value FROM crm WHERE id=1').get().value);
async function readCloud() {
  const [record]=await supabaseRows('horeca_crm_store','id=eq.crm&select=revision,value');
  if(!record)throw new RecipeError('Falta instalar el CRM de Horeca en Supabase.',503,'horeca_crm_schema_missing');
  return record;
}

async function quoteSnapshots(request) {
  const response=await readHoreca(new Request(new URL('/api/recipes/horeca/api/state',request.url),{headers:request.headers}),
    {params:Promise.resolve({path:['api','state']})});
  if (!response.ok) throw new RecipeError('No se pudo leer el Historial del cotizador.',response.status);
  const {quotes}=await response.json();
  return quotes;
}

async function history(request) {
  return (await quoteSnapshots(request)).map(({id,number,createdAt,details,result})=>({id,number,createdAt,client:details.anonymous?'':details.client||'',
    volume:result.volume,net:result.net/100,total:result.total/100}));
}

export async function GET(request) {
  let db;
  try {
    const {actor,users}=await authorize(request);
    const params=new URL(request.url).searchParams;
    const view=params.get('view');
    if (view==='quotes') return Response.json({quotes:await history(request)},{headers});
    const state=cloudEnabled()?(await readCloud()).value:read(db=open());
    if(view==='announcementContacts'||view==='announcementCampaigns'){
      const data=crmView(state,actor,users);
      if(view==='announcementCampaigns'&&!data.report)throw new RecipeError('Tu cuenta no puede consultar Campañas.',403);
      const rows=view==='announcementContacts'?data.contacts:data.report;
      return Response.json({options:rows.map(({id,name,company})=>({id,name,detail:company}))},{headers});
    }
    if (view==='quoteContacts') {
      const {contacts,deals}=crmView(state,actor,users,{createdByMe:true});
      return Response.json({contacts,deals},{headers});
    }
    if (view==='quote') {
      const quoteId=params.get('quoteId');
      const deal=crmView(state,actor,users).deals.find(row=>row.id===params.get('dealId'));
      if (!deal?.quotes.some(quote=>quote.id===quoteId)) throw new RecipeError('Cotización no disponible en esta negociación.',404);
      const quote=(await quoteSnapshots(request)).find(row=>row.id===quoteId);
      if (!quote) throw new RecipeError('Cotización no disponible en Historial.',404);
      return Response.json({quote},{headers});
    }
    return Response.json(view==='alerts'?{alerts:crmAlerts(state,actor,new Date().toISOString())}:crmView(state,actor,users),{headers});
  } catch(error) {return recipeFailure(error,'horeca-crm-load');}
  finally {db?.close();}
}

export async function POST(request) {
  let db;
  try {
    const {actor,users}=await authorize(request);
    if (!sameOrigin(request)) throw new RecipeError('Origen no autorizado.',403);
    const action=await recipeBody(request,25000);
    const quote=action.type==='quote'?(await history(request)).find(item=>item.id===action.quoteId):null;
    const now=new Date().toISOString();
    function apply(state) {
      const id=applyCrm(state,action,actor,users,quote,now);
      return action.type==='readAlert'?{alerts:crmAlerts(state,actor,now)}:{id,...crmView(state,actor,users)};
    }
    if(cloudEnabled()){
      for(let attempt=0;attempt<3;attempt++){
        const {revision,value}=await readCloud();
        const result=apply(value);
        const saved=await supabaseRows('horeca_crm_store','id=eq.crm&revision=eq.'+revision+'&select=id',{
          method:'PATCH',body:{revision:revision+1,value,updated_at:now},
        });
        if(saved.length===1)return Response.json(result,{headers});
      }
      throw new RecipeError('El CRM cambió mientras guardabas. Vuelve a intentar.',409);
    }
    db=open();
    db.exec('BEGIN IMMEDIATE');
    try {
      const state=read(db);
      const result=apply(state);
      db.prepare('UPDATE crm SET value=? WHERE id=1').run(JSON.stringify(state));
      db.exec('COMMIT');
      return Response.json(result,{headers});
    } catch(error) {db.exec('ROLLBACK');throw error;}
  } catch(error) {return recipeFailure(error,'horeca-crm-save');}
  finally {db?.close();}
}
