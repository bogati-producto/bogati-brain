import {applyRecipeAction} from './recipe-actions.mjs';
import {RecipeError} from './recipe-errors.mjs';

export function publishBatch(state,steps,actor){
 if(!Array.isArray(steps)||!steps.length||steps.length>400)throw new RecipeError('Revisa las publicaciones.');
 for(const {id,type,values,reason} of steps){
  const r=state.recipes.find(x=>x.id===id);
  if(!r||r.archived||r.catalogHidden||r.published||!['setRecipeActive','saveRecipeSection','submitRecipe','publishRecipe'].includes(type))throw new RecipeError('Revisa la receta '+id);
  if(type==='saveRecipeSection'&&r.preparation?.length)throw new RecipeError('Ya existe preparación para '+id);
  const next=applyRecipeAction(state,{type,id,reason,active:true,section:'preparation',values:{preparation:values?.preparation}},actor);
  // The published version holds the full recipe. Audit only the workflow transition here.
  if(type==='submitRecipe'||type==='publishRecipe'){
   const event=next.history[0];
   for(const key of ['before','after']){
    const {workflow,active}=event[key];
    event[key]={workflow,active};
   }
  }
  state=next;
 }
 return state;
}
