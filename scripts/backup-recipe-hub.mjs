import {DatabaseSync} from 'node:sqlite';
import {existsSync} from 'node:fs';
if(!existsSync('.local-data/recipes-before-hub.sqlite')){const db=new DatabaseSync('.local-data/recipes.sqlite');try{db.exec("VACUUM INTO '.local-data/recipes-before-hub.sqlite'");}finally{db.close();}}
console.log('Respaldo anterior a la migración disponible en .local-data.');
