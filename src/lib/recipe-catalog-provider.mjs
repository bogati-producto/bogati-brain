import path from 'node:path';
import brainData from '../data/brain-data.json' with {type:'json'};
import {buildRecipeCatalog} from './recipe-catalog.mjs';
import {migrateCategories} from './recipe-categories.mjs';
import {migrateHub} from './material-hub.mjs';
import {importMaterialList} from './material-import.mjs';
import {importEcuadorRecipeCosts} from './recipe-cost-import.mjs';
import {importProductRecipeSheets} from './recipe-product-sheets.mjs';
import {openRecipeStore} from './recipe-store.mjs';
import {cloudEnabled,cloudRead} from './recipe-cloud.mjs';

export function localRecipeCatalog(){
 const source=buildRecipeCatalog(brainData.nodes);
 const migrate=state=>importProductRecipeSheets(importEcuadorRecipeCosts(migrateCategories(migrateHub(importMaterialList(state)))),source.recipes);
 return openRecipeStore(path.resolve('.local-data/recipes.sqlite'),migrate(source),migrate);
}

export async function readRecipeCatalog(){
 if(cloudEnabled())return migrateCategories((await cloudRead('catalog')).value);
 const store=localRecipeCatalog();
 try{return store.read();}finally{store.close();}
}
