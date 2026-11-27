import fs from 'node:fs';
import {randomBytes} from 'node:crypto';
import {passwordRecord} from '../src/lib/recipe-auth.mjs';
if(process.env.VERCEL)throw Error('Local setup only');
const target='.local-data/recipe-access.json';
if(fs.existsSync(target)){console.log('Acceso local ya configurado.');process.exit(0);}
const admin=process.env.RECIPE_ADMIN_PASSWORD,viewer=process.env.RECIPE_VIEWER_PASSWORD;
if(!admin||!viewer||admin.length<3||viewer.length<3||admin===viewer)throw Error('Define RECIPE_ADMIN_PASSWORD y RECIPE_VIEWER_PASSWORD con claves distintas de al menos 3 caracteres.');
fs.mkdirSync('.local-data',{recursive:true});
fs.writeFileSync(target,JSON.stringify({admin:passwordRecord(admin),viewer:passwordRecord(viewer),secret:randomBytes(48).toString('hex')}),{flag:'wx',mode:0o600});
console.log('Acceso local configurado. No se imprimen credenciales.');
