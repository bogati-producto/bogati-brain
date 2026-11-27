import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const children=[spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--webpack'],{cwd:root,stdio:'inherit'}),spawn(process.execPath,['server.mjs'],{cwd:fileURLToPath(new URL('../apps/cotizador-horeca/',import.meta.url)),stdio:'inherit'})];
let stopping=false;
function stop(){if(stopping)return;stopping=true;for(const child of children)child.kill();}
for(const child of children){child.on('error',error=>{console.error(error.message);stop();process.exitCode=1;});child.on('exit',code=>{stop();process.exitCode=code||0;});}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
