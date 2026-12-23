"use client";
import RecipeDraftEditor,{WorkflowPanel,RecipeMedia} from './product/RecipeDraftEditor';
import Image from 'next/image';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Search,ArrowLeft,ArrowUpRight,ArrowUp,ArrowDown,ArrowUpDown,BookOpen,Eye,Package,TriangleAlert,Check,Link2,Plus,X,History,Lock,LockOpen,RefreshCw,ChefHat,Bell,Folder,FolderOpen,FolderPlus,Coffee,CakeSlice,IceCreamCone,Cookie,ChevronDown} from 'lucide-react';
import RecipeSheet from './product/RecipeSheet';
import {keyOf,recipeCost,packCost} from '@/lib/recipe-catalog.mjs';
import {recipeSaleMetrics,salesSummary,marketPriceKey,viewerCatalog} from '@/lib/recipe-workflow.mjs';
import RecipePriceHeader from './product/RecipePriceHeader';
import './recipes.css';
import RecipeMarket from './product/RecipeMarket';
import {projectMarket} from '../lib/material-hub.mjs';
import RecipeDownload from './product/RecipeDownload';

const formatMoney=(v,digits=2,currency='USD')=>v==null?'—':new Intl.NumberFormat('es-EC',{style:'currency',currency,minimumFractionDigits:digits,maximumFractionDigits:digits}).format(v);
const money=formatMoney;
const num=v=>new Intl.NumberFormat('es-EC',{maximumFractionDigits:4}).format(v);
const date=v=>v?new Date(v.length===10?v+'T12:00:00':v).toLocaleDateString('es-EC'):'Fecha por validar';
const labels={blocked:'Por resolver',pending:'Por ajustar',current:'Actualizada'};
const categoryIcons={folder:Folder,coffee:Coffee,cake:CakeSlice,icecream:IceCreamCone,cookie:Cookie,chef:ChefHat,package:Package};
const categoryIconOptions=[['folder','Carpeta'],['coffee','Café'],['cake','Pastel'],['icecream','Helado'],['cookie','Galleta'],['chef','Chef'],['package','Pack']];
function CategoryIcon({name='folder',size=18}){const Icon=categoryIcons[name]||Folder;return <Icon size={size}/>;}
async function readResponse(response){const data=await response.json().catch(()=>null);if(!response.ok||!data)throw Error((data?.error||'No se pudo comunicar con el servidor. Inténtalo de nuevo.')+(data?.requestId?` Código: ${data.requestId}`:''));return data;}
function statusFor(state,r){if(state.hubVersion&&!state.marketProjected)state=projectMarket(state,r.market||{country:"EC",region:""});const c=recipeCost(state,r);let packPending=false,packMissing=false;for(const [mode,id] of Object.entries(r.packIds)){if(id===null)continue;const p=state.packs.find(p=>p.id===id&&!p.migratedToLdm),linked=state.recipes.find(x=>x.id===id),pc=linked?recipeCost(state,linked):p?packCost(state,p,mode):null,baseline=r.published?.sales?.[mode]||r.approved?.presentations?.[mode];const recordedCost=r.marketPrices?.[marketPriceKey(r.market)]?.modes?.[mode]?.packPricing?.cost;packMissing||=recordedCost==null&&!pc?.complete;packPending||=Boolean(pc?.complete&&p&&JSON.stringify(pc.items)!==JSON.stringify(r.approved?.packs?.[mode]?.items));packPending||=Boolean(pc?.complete&&linked&&baseline?.total!=null&&Math.abs(salesSummary(state,r,mode).total-baseline.total)>.000001);}
 return {...c,pending:c.pending||packPending,status:!c.complete||packMissing?'blocked':c.pending||packPending||!r.approved?'pending':'current',packMissing};}
function recipeVisibility(recipe){
 if(recipe.type!=='venta')return ['Lista reutilizable','list','Componente de otras recetas'];
 if(!recipe.published&&recipe.workflow?.status!=='published')return ['Sin publicar','unpublished','Aún no se muestra a las cuentas de consulta'];
 if(recipe.active===true)return ['Visible en consulta','active','La versión publicada se muestra a las cuentas de consulta'];
 return ['Publicada · oculta','inactive','Activa el producto para mostrar su versión publicada'];
}
function catalogInfo(state,row,costs){
 const item=row.item,isPack=row.kind==='pack',isBase=item.type==='base';
 const rowCost=isPack?packCost(state,item,'all'):costs[item.id];
 const mode=isBase&&!item.packPresentation?'base':item.availableSaleModes?.[0]||'servir',market=item.market||{country:'EC'};
 const current=isPack?null:salesSummary(state,item,mode,market);
 const metrics=recipeSaleMetrics(item,current,market,mode);
 const costValue=isPack?rowCost.total:metrics.cost??(isBase?item.official?.total??null:null);
 const pvp=current?.pvp??null,margin=metrics.margin;
 const attention=isPack?(!rowCost.complete?'Costo del pack pendiente':null)
  :!isBase&&pvp==null?'Definir PVP'
  :!item.yieldQuantity?'Definir rendimiento'
  :!rowCost?.complete?'Completar costo'
  :!isBase&&current.legacyPrice?'PVP histórico por validar'
  :!isBase&&current.net==null?'Falta indicar si el PVP incluye IVA'
  :!isBase&&current.perUnit==null?'Costo por presentación pendiente'
  :rowCost?.pending&&item.approved?'Costo actualizado por aprobar'
  :null;
 const [stateLabel,stateClass,stateHint]=isPack?['Lista LDM','list','Pack reutilizable']:recipeVisibility(item);
 return {item,isPack,costValue,pvp,margin,attention,stateLabel,stateClass,stateHint,metrics,current};
}
function Badge({status,pending}){return <span className={`rc-badge ${status}`} title={pending?'Precio o coste actualizado; conserva el valor aprobado hasta aceptar el ajuste.':labels[status]}>{status==='current'?<Check size={12}/>:<TriangleAlert size={12}/>} {labels[status]}{pending&&status==='blocked'?' · precio nuevo':''}</span>;}
function Stat({label,value,note}){return <div className="rc-stat"><span>{label}</span><strong>{value}</strong>{note&&<small>{note}</small>}</div>;}
function Empty({children}){return <div className="rc-empty"><BookOpen size={28}/><p>{children}</p></div>;}
function Modal({title,onClose,children}){const ref=useRef();useEffect(()=>{const d=ref.current;d.showModal();return()=>d.close();},[]);return <dialog ref={ref} className="rc-modal" onCancel={onClose}><header><h2>{title}</h2><button type="button" onClick={onClose} aria-label="Cerrar ventana"><X size={20}/></button></header>{children}</dialog>;}
function Field({label,children}){return <label className="rc-field"><span>{label}</span>{children}</label>;}

export default function RecipeWorkspace({initialView="recipes",embedded=false,development=false,previewState,previewRecipeId,initialRecipeId,previewDraft=false}){
 const [loadedPayload,setPayload]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[view,setView]=useState(initialView==='packs'?'recipes':initialView),[query,setQuery]=useState(''),[category,setCategory]=useState(''),[selected,setSelected]=useState(previewRecipeId??initialRecipeId??null),[commercialMarket,setCommercialMarket]=useState(null),[commercialMode,setCommercialMode]=useState('servir'),[modal,setModal]=useState(null),[checked,setChecked]=useState([]),[page,setPage]=useState(0),[notice,setNotice]=useState(''),[sortBy,setSortBy]=useState('name'),[sortDirection,setSortDirection]=useState('asc');
 const [reviewOnly,setReviewOnly]=useState(false),[creatingCategory,setCreatingCategory]=useState(false),[categoryName,setCategoryName]=useState(''),[editingCategoryId,setEditingCategoryId]=useState(''),[editingCategoryName,setEditingCategoryName]=useState(''),[editingCategoryIcon,setEditingCategoryIcon]=useState('folder'),[iconPickerOpen,setIconPickerOpen]=useState(false);
 const [unlockedId,setUnlockedId]=useState(null),[unlockId,setUnlockId]=useState(null);
 const [preview,setPreview]=useState(null);
 const saving=useRef(false);
 const payload=previewState?{state:previewState,editor:false}:loadedPayload;
 async function unlockRecipe(event,id){
  event.preventDefault();
  const password=new FormData(event.currentTarget).get('password');
  setBusy(true);setError('');
  try{
   const result=await readResponse(await fetch('/api/recipes/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password,requireEditor:true})}));
   if(result.role!=='admin'){await refresh();throw Error('Usa la clave de edición.');}
   setUnlockedId(id);setUnlockId(null);
  }catch(error){setError(error.message);}finally{setBusy(false);}
 }
 const acceptPayload=next=>setPayload(previous=>previous&&previous.state.revision>next.state.revision?previous:next);
 const refresh=()=>{if(saving.current)return;setError('');return fetch('/api/recipes',{cache:'no-store',signal:AbortSignal.timeout(15000)}).then(readResponse).then(acceptPayload).catch(e=>setError(e.name==='TimeoutError'?'No se pudo actualizar el recetario a tiempo.':e.message));};
 useEffect(()=>{if(previewState)return;const controller=new AbortController();fetch('/api/recipes',{cache:'no-store',signal:controller.signal}).then(readResponse).then(setPayload).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>controller.abort();},[previewState]);
 const rawState=payload?.state;
 const recipeId=selected;
 const state=useMemo(()=>{if(!rawState?.hubVersion)return rawState;const r=rawState.recipes.find(x=>x.id===recipeId);return r?projectMarket(rawState,r.market||{country:"EC",region:""}):rawState;},[rawState,recipeId]);
 const costs=useMemo(()=>state?Object.fromEntries(state.recipes.map(r=>[r.id,statusFor(state,r)])):{},[state]);
 async function save(action,{keepOpen=false}={}){
  if(!payload.editor||saving.current)return;
  saving.current=true;setBusy(true);setError('');
  try{
   const response=await fetch('/api/recipes',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15000),body:JSON.stringify({action,revision:state.revision})});
   if(response.status===403)setPayload(previous=>({...previous,editor:false}));
   const next=await readResponse(response);
   acceptPayload(next);
   window.dispatchEvent(new Event('brain:catalog-updated'));
   try{localStorage.setItem('brain:catalog-revision',String(next.state.revision));}catch{/* Storage can be disabled. */}
   if(keepOpen)return next.state;
   if(action.type==='saveRecipeDraft'){
    const created=action.id||next.state.recipes.find(recipe=>!payload.state.recipes.some(old=>old.id===recipe.id))?.id;
    if(created){setCommercialMarket(null);setCommercialMode('servir');setUnlockedId(null);setSelected(created);setView('recipes');setReviewOnly(false);setQuery('');setCategory('');}
   }
   setModal(null);setChecked([]);
   const messages={approve:'Costes aprobados y registrados en el historial.',submitRecipe:'Enviada a la bandeja de revisión.'};
   const published=action.type==='publishRecipe'?next.state.recipes.find(recipe=>recipe.id===action.id):null;
   if(published?.type==='venta'){
    setNotice(published.active?'Versión publicada y disponible para los PDV.':'Versión publicada. Activa el producto para mostrarlo a los PDV.');
   }else{
    setNotice(published?'Versión publicada.':messages[action.type]||'Cambio guardado. La versión publicada se conserva.');
   }
  }catch(e){
   setError(e.name==='TimeoutError'?'No se confirmó el guardado a tiempo. Actualiza para comprobar si se guardó antes de volver a intentar.':e.message);
  }finally{
   saving.current=false;setBusy(false);
  }
 }
 function edit(dialog){setError('');if(!payload.editor){setError('Acceso de consulta. Ingresa con administrador para editar.');return;}setModal(dialog);}
 async function addCategory(event){event?.preventDefault();const name=categoryName.trim().replace(/\s+/g,' ');if(!name)return;const existing=categories.find(c=>keyOf(c.name)===keyOf(name));if(existing){setCategory(existing.id);setCategoryName('');setCreatingCategory(false);return;}const next=await save({type:'createCategory',name,reason:'Categoría creada desde el recetario'},{keepOpen:true});if(next){const created=next.categories.find(c=>!c.archived&&keyOf(c.name)===keyOf(name));if(created)setCategory(created.id);setCategoryName('');setCreatingCategory(false);setView('recipes');setPage(0);}}
 function editCategory(c){setEditingCategoryId(c.id);setEditingCategoryName(c.name);setEditingCategoryIcon(c.icon||'folder');setIconPickerOpen(false);}
 async function saveCategoryEdit(event){event?.preventDefault();const name=editingCategoryName.trim().replace(/\s+/g,' ');if(!name)return;const next=await save({type:'renameCategory',id:editingCategoryId,name,icon:editingCategoryIcon,reason:'Nombre o icono actualizado desde la carpeta'},{keepOpen:true});if(next){setEditingCategoryId('');setIconPickerOpen(false);}}
 async function moveCatalogItem(itemType,item,categoryId){if(!categoryId||categoryId===item.categoryId)return;const next=await save({type:'moveCatalogItem',itemType,itemId:item.id,categoryId,reason:'Categoría actualizada desde la tabla de listas'},{keepOpen:true});if(next)setNotice(`«${item.name}» se movió a ${next.categories.find(c=>c.id===categoryId)?.name||'la nueva categoría'}.`);}
 function openRecipe(id){setUnlockedId(null);setUnlockId(null);setView('recipes');setCommercialMarket(null);setCommercialMode('servir');setSelected(id);setNotice('');}
 function openPreview(item){
  const published=viewerCatalog(payload.state);
  const simulated=Boolean(item&&!published.recipes.some(row=>row.id===item.id));
  setPreview({state:simulated?viewerCatalog(payload.state,item):published,id:item?.id,simulated});
 }
 if(!state)return <section className={`recipes-workspace ${embedded?"embedded-recipes":""}`}><Empty>{error||'Organizando recetas, ingredientes y packs…'}</Empty>{error&&<button onClick={refresh}>Reintentar</button>}</section>;
 if(development&&!payload.editor)return <section className="recipes-workspace"><Empty>Desarrollo está disponible para el equipo de Producto. Consulta las recetas aprobadas en Recetas.</Empty></section>;
 const recipe=state.recipes.find(r=>r.id===recipeId),cost=recipe&&costs[recipe.id];
 const [visibility,visibilityClass,visibilityHint]=previewDraft?['Vista simulada','unpublished','La ficha aún no está disponible para consulta']:recipe?recipeVisibility(recipe):[];
 const terms=keyOf(query).split(' ').filter(Boolean);
 const recipes=state.recipes.filter(r=>!r.archived&&!r.catalogHidden&&(!development||r.workflow?.status!=='published')&&(!reviewOnly||r.workflow?.status==='in_review')&&(!category||r.categoryId===category)&&terms.every(t=>keyOf(r.name+' '+(r.tags||[]).join(' ')).includes(t)));
 const materials=state.materials.filter(m=>terms.every(t=>keyOf(m.name+" "+(m.code||"")).includes(t)));
 const categories=(state.categories||[]).filter(c=>!c.archived).sort((a,b)=>a.name.localeCompare(b.name,'es'));
 const typedRecipes=state.recipes.filter(r=>!r.archived&&!r.catalogHidden&&(!development||r.workflow?.status!=='published')&&(!reviewOnly||r.workflow?.status==='in_review'));
 const catalogPacks=payload.editor&&!reviewOnly?state.packs.filter(p=>!p.migratedToLdm):[];
 const visiblePacks=catalogPacks.filter(p=>(!category||p.categoryId===category)&&terms.every(t=>keyOf(p.name+' '+p.products.join(' ')+' '+p.items.map(i=>i.name).join(' ')).includes(t)));
 const folderCount=category?recipes.length+visiblePacks.length:typedRecipes.length+catalogPacks.length;
  const catalogRows=[...recipes.map(item=>({kind:'recipe',id:item.id,name:item.name,item})),...visiblePacks.map(item=>({kind:'pack',id:item.id,name:item.name,item}))].map(row=>({...row,info:catalogInfo(state,row,costs)})).sort((a,b)=>{if(sortBy==='name')return a.name.localeCompare(b.name,'es')*(sortDirection==='asc'?1:-1);const av=a.info[sortBy],bv=b.info[sortBy];if(av==null)return bv==null?0:1;if(bv==null)return -1;const order=av-bv;return sortDirection==='asc'?order:-order;});
  function changeSort(key){if(sortBy===key)setSortDirection(d=>d==='asc'?'desc':'asc');else{setSortBy(key);setSortDirection('desc');}setPage(0);}
 const list=catalogRows;
 const canSelect=payload.editor||payload.canExportRecipes;
 const filteredProducts=list.filter(row=>row.kind==='recipe'&&row.item.type==='venta').map(row=>row.id);
 const allSelected=filteredProducts.length>0&&filteredProducts.every(id=>checked.includes(id));
 const selectedProducts=typedRecipes.filter(r=>r.type==='venta'&&checked.includes(r.id)).map(r=>r.id);
 return <section className={`recipes-workspace ${embedded?"embedded-recipes":""}`}>
  <header className="recipe-library-header"><h1>{development?'Desarrollo':'Recetas'} <span>{folderCount}</span></h1><label className="rc-search"><Search size={17}/><input value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}} placeholder="Buscar una lista…" aria-label="Buscar producto, preparación o pack"/>{query&&<button aria-label="Limpiar búsqueda" onClick={()=>{setQuery('');setPage(0);}}><X size={15}/></button>}</label>{!previewState&&<button aria-label="Actualizar recetario" onClick={refresh}><RefreshCw size={16}/></button>}{payload.canExportRecipes&&!development&&<RecipeDownload key={selectedProducts.length?'pickup':'all'} ids={selectedProducts} iconOnly/>}{payload.editor&&!development&&<button type="button" className="rc-button" onClick={()=>openPreview()}><Eye size={16}/>Vista de consulta</button>}{payload.editor&&<><button className="recipe-review-bell" aria-label="Pendientes de revisión" aria-pressed={reviewOnly} onClick={()=>{setReviewOnly(!reviewOnly);setSelected(null);setView('recipes');setCategory('');setQuery('');setPage(0);}}><Bell size={18}/><span>{state.recipes.filter(r=>r.workflow?.status==='in_review').length}</span></button><div className="rc-new-list-control"><button className="rc-primary" onClick={()=>edit({type:'draft'})}><Plus size={16}/>Nueva lista</button></div></>}</header>
  <div className="rc-content">
   {initialRecipeId&&selected===initialRecipeId&&!recipe&&<p className="rc-alert" role="status">El producto enlazado ya no está disponible para tu cuenta.</p>}
   {previewState&&<p className="rc-alert">{previewRecipeId?'Vista previa de la ficha en modo consulta.':'Solo se muestran recetas publicadas y activas.'}</p>}
   <div className="recipe-library-tools">
    <div className="recipe-category-section">
     <strong className="recipe-category-title">Categorías</strong>
     <nav className="recipe-category-filters" aria-label="Carpetas de categorías">
      <button className="recipe-category-folder" aria-pressed={!category} onClick={()=>{setCategory('');setView('recipes');setSelected(null);setPage(0);}}><FolderOpen size={18}/><span>Todas</span><small>{typedRecipes.length+catalogPacks.length}</small></button>
      {categories.map(c=><div className={`recipe-category-item ${category===c.id?'selected':''}`} key={c.id}>
       {editingCategoryId===c.id?<form className="recipe-category-inline" onSubmit={saveCategoryEdit}>
        <button type="button" className="recipe-category-icon-action editing" aria-label="Cambiar icono" title="Cambiar icono" onMouseDown={e=>e.preventDefault()} onClick={()=>setIconPickerOpen(!iconPickerOpen)}><CategoryIcon name={editingCategoryIcon}/></button>
        <input autoFocus aria-label="Nombre de la categoría" value={editingCategoryName} maxLength={100} onChange={e=>setEditingCategoryName(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setEditingCategoryId('');setIconPickerOpen(false);}}}/>
        {iconPickerOpen&&<div className="recipe-category-icon-picker" aria-label="Elige un icono">{categoryIconOptions.map(([icon,label])=><button key={icon} type="button" aria-label={label} title={label} aria-pressed={editingCategoryIcon===icon} onMouseDown={e=>e.preventDefault()} onClick={()=>{setEditingCategoryIcon(icon);setIconPickerOpen(false);}}><CategoryIcon name={icon} size={16}/></button>)}</div>}
       </form>:<button className="recipe-category-folder" aria-pressed={category===c.id} onClick={()=>{setCategory(c.id);setView('recipes');setPage(0);setSelected(null);}} onDoubleClick={()=>payload.editor&&!development&&editCategory(c)} onKeyDown={e=>{if(e.key==='F2'&&payload.editor&&!development){e.preventDefault();editCategory(c);}}}><CategoryIcon name={c.icon}/><span>{c.name}</span><small>{typedRecipes.filter(r=>r.categoryId===c.id).length+state.packs.filter(p=>!p.migratedToLdm&&p.categoryId===c.id).length}</small></button>}
      </div>)}
      {payload.editor&&!development&&(creatingCategory?<form className="recipe-category-create-form" onSubmit={addCategory}><input autoFocus aria-label="Nombre de la categoría nueva" placeholder="Nombre de categoría · Enter para crear" maxLength={100} value={categoryName} onChange={e=>setCategoryName(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setCreatingCategory(false);setCategoryName('');}}}/></form>:<button className="recipe-category-add" onClick={()=>setCreatingCategory(true)}><FolderPlus size={18}/><span>Nueva categoría</span></button>)}
     </nav>
    </div>
   </div>
   {reviewOnly&&<div className="rc-alert">Bandeja de revisión · {recipes.length} pendientes <button onClick={()=>setReviewOnly(false)}>Ver todas</button></div>}
   {error&&<div role="alert" className="rc-alert danger">{error}<button onClick={()=>setError('')} aria-label="Cerrar aviso"><X size={16}/></button></div>}
   {notice&&<div role="status" className="rc-alert success">{notice}<button onClick={()=>setNotice('')} aria-label="Cerrar aviso"><X size={16}/></button></div>}
   {payload.message&&<p className="rc-alert">{payload.message}</p>}
   <div className={recipe?'recipe-library-layout has-detail':'recipe-library-layout'}>
   {recipe&&<aside className="recipe-library-sidebar" aria-label="Lista de recetas">{recipes.map(r=><button key={r.id} aria-current={r.id===recipe.id?'true':undefined} onClick={()=>openRecipe(r.id)}><ChefHat size={18}/><span><strong>{r.name}</strong><small>{r.category}</small></span></button>)}{!recipes.length&&<Empty>No hay coincidencias.</Empty>}</aside>}
   {recipe?<article className="recipe-library-detail"><header className="recipe-detail-title"><RecipeMedia key={recipe.id} media={recipe.media} featured/><div className="recipe-detail-heading"><button className="rc-link" onClick={()=>{setSelected(null);setUnlockedId(null);setUnlockId(null);}}><ArrowLeft size={15}/> Volver al recetario</button><div className="recipe-detail-kicker">{recipe.category}</div><h2>{recipe.name}</h2><p>{recipe.yieldQuantity?`Rinde ${num(recipe.yieldQuantity)} ${recipe.yieldUnit}`:recipe.yieldLabel||'Rendimiento por confirmar'}{recipe.number?` · Receta ${recipe.number}`:''}</p></div><RecipePriceHeader key={recipe.id} state={payload.state} recipe={recipe} selectedMarket={commercialMarket} onMarketChange={setCommercialMarket} onModeChange={setCommercialMode} showCosts={payload.editor}/><button aria-label="Cerrar ficha" onClick={()=>{setSelected(null);setUnlockedId(null);setUnlockId(null);}}><X size={19}/></button></header>
    <div className="rc-detail-actions"><RecipeProcess recipe={recipe} editor={payload.editor}/>{payload.editor&&<Badge status={cost.status} pending={cost.pending}/>}{payload.editor&&cost.status==="blocked"&&<RecipeStateInfo label="Por resolver">{cost.issues.join(" ")||"Revisa el costo de las listas asociadas a la presentación."}</RecipeStateInfo>}<span className={'rc-catalog-state '+visibilityClass} title={visibilityHint}><span aria-hidden="true"/>{visibility}</span>{payload.editor&&<button type="button" className="rc-button" onClick={()=>openPreview(recipe)}><Eye size={16}/>Vista previa</button>}{payload.editor&&<button type="button" className="rc-button" disabled={busy} onClick={()=>{if(unlockedId===recipe.id)setUnlockedId(null);else setUnlockId(unlockId===recipe.id?null:recipe.id);}}>{unlockedId===recipe.id?<LockOpen size={16}/>:<Lock size={16}/>} {unlockedId===recipe.id?"Bloquear":"Desbloquear edición"}</button>}</div>
     {payload.editor&&unlockId===recipe.id&&<form className="recipe-unlock" onSubmit={event=>unlockRecipe(event,recipe.id)}><label>Clave de edición <input name="password" type="password" required autoFocus autoComplete="current-password"/></label><button className="rc-primary" disabled={busy}>Desbloquear</button></form>}
    <RecipeSheet key={recipe.id+':'+(payload.editor&&unlockedId===recipe.id)} state={payload.state} recipe={recipe} editable={payload.editor&&unlockedId===recipe.id} editor={payload.editor} busy={busy} openRecipe={openRecipe} market={commercialMarket} mode={commercialMode} onMarketChange={setCommercialMarket} save={async action=>{
     const next=await save(action,{keepOpen:true});
     if(next)setNotice(action.type==='setRecipeCommercial'?'Precio de la ubicación guardado.':'Sección guardada en el borrador.');
     return next;
    }}/>
    {payload.canExportRecipes&&recipe.type==='venta'&&!recipe.archived&&<RecipeDownload id={recipe.id}/>}
    {payload.editor&&<details className="recipe-management"><summary><strong>Publicación y disponibilidad</strong><ChevronDown size={17}/></summary>
     <WorkflowPanel recipe={recipe} editor={unlockedId===recipe.id} edit={edit} busy={busy}/>
     {recipe.type==='venta'&&<section className="recipe-publication-group">
      <h3>Disponibilidad para los PDV</h3>
      <p>{visibility} · {visibilityHint}</p>
      {unlockedId===recipe.id&&<button type="button" className="rc-button" disabled={busy} onClick={()=>save({type:'setRecipeActive',id:recipe.id,active:recipe.active!==true,reason:'Disponibilidad actualizada desde su ficha'})}>{recipe.active===true?'Inactivar producto':'Activar producto'}</button>}
     </section>}
     {unlockedId===recipe.id&&<button className="rc-link" type="button" disabled={busy||!cost.complete||cost.packMissing} onClick={()=>edit({type:'approve',ids:[recipe.id]})}>Revisar costes</button>}
     <RecipeMarket recipe={recipe}/>
    </details>}
    {payload.editor&&<details key={recipe.id} id="recipe-process-history" className="recipe-management"><summary><strong>Historial de cambios</strong><ChevronDown size={17}/></summary><HistoryView events={state.history.filter(h=>h.affected?.includes(recipe.id))} recipe={recipe}/></details>}
   </article>:<>

    {view==='recipes'&&checked.length>0&&<div className="rc-selection"><span>{checked.length} listas seleccionadas</span>{payload.canExportRecipes&&selectedProducts.length>0&&<><RecipeDownload margins ids={selectedProducts}/><RecipeDownload ids={selectedProducts}/></>}{payload.editor&&<button onClick={()=>edit({type:'approve',ids:checked})}>Revisar ajustes en lote</button>}<button onClick={()=>setChecked([])}>Cancelar selección</button></div>}
    {list.length===0?<Empty>{!payload.editor&&typedRecipes.length===0?'Todavía no hay recetas publicadas para consulta.':'No hay coincidencias. Prueba otro nombre o elimina los filtros.'}</Empty>:<div className="rc-card rc-table-scroll"><table className={'rc-table rc-catalog-list '+(payload.editor?'editable':'')}><thead><tr>{canSelect&&<th>{payload.canExportRecipes&&filteredProducts.length>0?<input type="checkbox" checked={allSelected} title="Seleccionar todos los productos filtrados en todas las páginas" aria-label="Seleccionar todos los productos filtrados en todas las páginas" onChange={e=>setChecked(e.target.checked?[...new Set([...checked,...filteredProducts])]:checked.filter(id=>!filteredProducts.includes(id)))}/>:<span className="rc-sr">Seleccionar</span>}</th>}<th>Producto</th><th>Categoría</th>{payload.editor&&<th aria-sort={sortBy==='costValue'?(sortDirection==='asc'?'ascending':'descending'):'none'}><button className="rc-sort-button" onClick={()=>changeSort('costValue')}>Costo / unidad {sortBy==='costValue'?(sortDirection==='asc'?<ArrowUp size={13}/>:<ArrowDown size={13}/>):<ArrowUpDown size={13}/>}</button></th>}<th aria-sort={sortBy==='pvp'?(sortDirection==='asc'?'ascending':'descending'):'none'}><button className="rc-sort-button" onClick={()=>changeSort('pvp')}>PVP {sortBy==='pvp'?(sortDirection==='asc'?<ArrowUp size={13}/>:<ArrowDown size={13}/>):<ArrowUpDown size={13}/>}</button></th>{payload.editor&&<th aria-sort={sortBy==='margin'?(sortDirection==='asc'?'ascending':'descending'):'none'}><button className="rc-sort-button" onClick={()=>changeSort('margin')}>Margen {sortBy==='margin'?(sortDirection==='asc'?<ArrowUp size={13}/>:<ArrowDown size={13}/>):<ArrowUpDown size={13}/>}</button></th>}<th>Estado</th></tr></thead><tbody>{list.slice(page*30,page*30+30).map(row=>{const {item,isPack,costValue,pvp,margin,attention,stateLabel,stateClass,stateHint,metrics,current}=row.info,image=!isPack?item.media?.find(m=>m.type==='image')?.url:null,rowCategory=categories.find(c=>c.id===item.categoryId);return <tr key={row.kind+String.fromCharCode(58)+row.id}>{canSelect&&<td>{!isPack&&(payload.editor||item.type==='venta')&&<input type="checkbox" aria-label={'Seleccionar '+item.name} checked={checked.includes(item.id)} onChange={e=>setChecked(e.target.checked?[...checked,item.id]:checked.filter(id=>id!==item.id))}/>}</td>}<td><button className="rc-recipe-name" onClick={()=>isPack?setModal({type:'packView',pack:item}):openRecipe(item.id)}><span className={'rc-recipe-glyph '+(isPack?'pack':item.type)} aria-hidden="true">{image?<Image src={image} alt="" width={38} height={38} unoptimized loading="lazy" referrerPolicy="no-referrer"/>:isPack?<Package size={19}/>:<ChefHat size={19}/>}</span><span><strong>{item.name}</strong><small>{isPack?(item.products?.join(' · ')||((item.items?.length||0)+' materiales')):'#'+(item.number||'—')+(item.type==='base'?' · Lista reutilizable':'')}</small></span></button></td><td>{payload.editor?<select className="rc-row-category" aria-label={'Cambiar categoría de '+item.name} title="Clic para cambiar la categoría" value={rowCategory?.id||''} disabled={!payload.editor||categories.length===0} onChange={e=>moveCatalogItem(row.kind,item,e.target.value)}><option value="" disabled>Sin categoría</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>:rowCategory?.name||item.category||'Sin categoría'}</td>{payload.editor&&<td>{costValue==null?'Pendiente':formatMoney(costValue,4,item.market?.country==='ES'?'EUR':'USD')}{costValue!=null&&(isPack?<small>Por lista</small>:metrics.costLabel==='Costo histórico'?<small>Histórico</small>:!current?.perUnit&&item.type==='venta'&&<small>Por receta</small>)}</td>}<td>{pvp==null?'—':formatMoney(pvp,2,item.market?.country==='ES'?'EUR':'USD')}{current?.legacyPrice&&<small>Histórico</small>}</td>{payload.editor&&<td>{margin==null?'—':num(margin)+'%'}{metrics.marginLabel==='Margen histórico'&&<small>Histórico</small>}</td>}<td><span className={'rc-catalog-state '+stateClass} title={stateHint}><span aria-hidden="true"/>{stateLabel}</span>{payload.editor&&attention&&<small className="rc-catalog-attention" title={attention}><TriangleAlert size={12}/>{attention}</small>}</td></tr>})}</tbody></table></div>}
    {list.length>30&&<div className="rc-pagination"><button disabled={page===0} onClick={()=>setPage(page-1)}>Anterior</button><span>{page+1} / {Math.ceil(list.length/30)}</span><button disabled={(page+1)*30>=list.length} onClick={()=>setPage(page+1)}>Siguiente</button></div>}
   </>}
   </div>
  </div>
  {preview&&<Modal title={preview.simulated?'Vista previa del borrador':'Vista de consulta'} onClose={()=>setPreview(null)}>
   {preview.simulated&&<p className="rc-alert">Simulación interna. Esta ficha aún no está disponible para las cuentas de consulta.</p>}
   <RecipeWorkspace embedded previewState={preview.state} previewRecipeId={preview.id} previewDraft={preview.simulated}/>
  </Modal>}
  {modal&&['draft','submitRecipe','returnRecipe','publishRecipe','createRecipePack'].includes(modal.type)?<RecipeDraftEditor key={modal.type+'-'+(modal.recipe?.id||'new')} modal={modal} state={payload.state} busy={busy} error={error} save={save} onClose={()=>{if(!busy)setModal(null);}} origin={development?'development':'recipes'}/>:modal&&<EditorModal key={`${modal.type}-${modal.recipe?.id||modal.material?.id||''}`} modal={modal} state={state} busy={busy} error={error} onClose={()=>{setModal(null);setError('');}} save={save} edit={edit} openRecipe={id=>{setModal(null);openRecipe(id);}} unlock={async password=>{setBusy(true);setError('');try{const r=await fetch('/api/recipes/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password,requireEditor:true})});const d=await r.json();if(!r.ok)throw Error(d.error);setPayload(p=>({...p,editor:true}));setModal(modal.next?.type==='unlock'?null:modal.next||null);}catch(e){setError(e.message);}finally{setBusy(false);}}}/>}
 </section>;
}

function RecipeStateInfo({label,children}){
 return <details className="recipe-state-info"><summary aria-label={'Información sobre '+label}>ⓘ</summary><p>{children}</p></details>;
}

function RecipeProcess({recipe,editor}){
 const published=recipe.workflow?.status==='published'&&Boolean(recipe.published||recipe.publishedAt);
 const version=recipe.published?.number;
 const pendingReview=recipe.workflow?.status==='in_review';
 return <div className="recipe-process" aria-label="Estado de la receta">
  <ol className="recipe-stages" aria-label="Etapas de la receta">
   <li aria-current={!published?'step':undefined}>Guardada</li>
   <li aria-current={published?'step':undefined}>Publicada</li>
  </ol>
  {published&&version&&<small>Versión {version}</small>}
  {editor&&!published&&<small>{pendingReview?'En revisión · ':''}{recipe.published?('Versión '+version+' publicada'+(recipe.active===true?' · Visible para PDV':'')):'Pendiente de publicación'}</small>}
  {editor&&<button type="button" className="rc-link" onClick={()=>{const history=document.getElementById('recipe-process-history');if(history){history.open=true;history.querySelector('summary')?.focus();history.scrollIntoView({block:'start'});}}}>Historial</button>}
 </div>;
}
const describeHistoryValue=(_key,value)=>typeof value==="string"&&value.startsWith("data:image/jpeg;base64,")?"Foto comprimida":value;
function HistoryView({events,recipe}){return <div className="rc-card"><h2>Historial de cambios</h2><p className="rc-muted">La ficha original se conserva. Cada ajuste registra quién lo aceptó y qué cambió.</p>{events.map(e=><details className="rc-history-item" key={e.id}><summary><History size={16}/><span>{({saveRecipeDraft:'Borrador guardado',submitRecipe:'Enviada a revisión',returnRecipe:'Devuelta con observaciones',publishRecipe:'Versión publicada',material:'Precio de materia prima',link:'Vínculo de ingrediente',recipe:'Edición de receta',approve:'Costes aprobados',assignPack:'Pack asignado',pack:'Pack editado',setRecipeActive:'Estado activo actualizado',setRecipeCommercial:'Precio local guardado',saveRecipeSection:'Sección guardada',addIngredient:'Ingrediente añadido'})[e.type]||e.type}<small>{e.actor} · {date(e.at)}</small></span></summary>{e.reason&&<p>{e.reason}</p>}<div className="rc-history-diff"><div><b>Antes</b><pre>{JSON.stringify(e.before,describeHistoryValue,2)}</pre></div><div><b>Después</b><pre>{JSON.stringify(e.after,describeHistoryValue,2)}</pre></div></div></details>)}<div className="rc-history-item"><BookOpen size={16}/><span>Importación de la ficha original<small>{recipe.source} · {date(recipe.sourceDate)}</small></span></div></div>;}

export function EditorModal({modal,state,busy,error,onClose,save,unlock,edit,openRecipe}){
 const {type,recipe,material,row,pack}=modal;
 const money=(v,d=2)=>formatMoney(v,d,recipe?.market?.country==='ES'?'EUR':'USD');
 const [selectedMaterial,setSelectedMaterial]=useState(row?.materialId||material?.id||''),[baseId,setBaseId]=useState(row?.baseId||''),[componentPackId,setComponentPackId]=useState(row?.packId||''),[search,setSearch]=useState('');
 const [pvp,setPvp]=useState(String(recipe?.pvp??'')),[portions,setPortions]=useState(1);
 const [packItems,setPackItems]=useState(pack?.items||[]);
 const titles={unlock:'Autorizar edición',material:'Actualizar precio maestro',createMaterial:'Nueva materia prima',link:'Relacionar ingrediente',recipe:'Editar receta',approve:'Revisar y ajustar costes',simulate:'Simulación de receta',usage:'Dónde se utiliza',addIngredient:'Añadir ingrediente',assignPack:'Asignar pack',packView:'Materiales del pack',pack:'Editar pack'};
 const filtered=state.materials.filter(m=>!m.archived&&keyOf(m.name).includes(keyOf(search))),chosen=state.materials.find(m=>m.id===selectedMaterial),chosenBase=state.recipes.find(r=>r.id===baseId);
 const submit=e=>{e.preventDefault();const f=new FormData(e.currentTarget),number=k=>Number(f.get(k));const submitAction=action=>save({...action,reason:f.get('reason')});
  if(type==='unlock')return unlock(f.get('password'));
  if(type==='material')return submitAction({type,id:material.id,price:number('price'),purchaseQuantity:number('purchaseQuantity'),date:f.get('date'),source:f.get('source')});
  if(type==='createMaterial')return submitAction({type,name:f.get('name'),unit:f.get('unit'),materialType:f.get('materialType')});
  if(type==='link')return submitAction({type,recipeId:recipe.id,rowId:row.id,materialId:selectedMaterial,baseId:baseId||null,packId:componentPackId||null,quantity:number('quantity'),unit:componentPackId?'unidad':chosenBase?.yieldUnit||chosen?.unit});
  if(type==='addIngredient')return submitAction({type,recipeId:recipe.id,materialId:selectedMaterial,quantity:number('quantity')});
  if(type==='recipe')return submitAction({type,id:recipe.id,merma:number('merma'),mermaMethod:f.get('mermaMethod'),pvp:f.get('pvp')===''?null:number('pvp'),yieldQuantity:f.get('yieldQuantity')===''?null:number('yieldQuantity'),yieldUnit:f.get('yieldUnit'),preparation:f.get('preparation'),presentation:f.get('presentation')});
  if(type==='approve')return submitAction({type,ids:modal.ids});
  if(type==='assignPack')return submitAction({type,recipeId:recipe.id,packId:modal.packId,mode:modal.mode});
  if(type==='pack')return submitAction({type,id:pack.id,name:f.get('name'),items:packItems});
 };
 const used=material?state.recipes.filter(r=>r.ingredients.some(i=>i.materialId===material.id)||Object.values(r.packIds).some(id=>state.packs.find(p=>p.id===id)?.items.some(i=>i.materialId===material.id))):[];
 const simulation=recipe&&recipeCost(state,recipe),simCost=simulation?.complete?simulation.total:recipe?.approved?.total??recipe?.official?.total;
 return <Modal title={titles[type]} onClose={onClose}><form onSubmit={submit} className="rc-modal-body">
  {error&&<p role="alert" className="rc-alert danger">{error}</p>}
  {type==='unlock'&&<><p>Los cambios se guardan en este servidor con una sesión de edición. Usa la clave de acceso configurada para Bogati Brain en este equipo.</p><Field label="Clave de edición"><input name="password" type="password" autoComplete="current-password" required autoFocus/></Field></>}
  {type==='material'&&<><h3>{material.name}</h3>{material.importId&&<div className="rc-muted"><p>Presentación original: {material.presentation} · Compra con IVA: {money(material.priceWithTax,4)} · Sin IVA: {money(material.purchasePrice,4)}</p><p>Cantidad original: {material.purchaseQuantity??"Pendiente"}. El costo se calcula desde el precio sin IVA.</p>{material.importIssue&&<p className="rc-red">{material.importIssue}</p>}</div>}<p>Precio actual: {money(material.price,4)} / {material.unit} · {date(material.updatedAt)}</p><p className="rc-muted">{used.length} recetas relacionadas. Sus costes aprobados se conservan hasta aceptar el ajuste.</p><Field label="Precio de compra SIN IVA ($)"><input name="price" type="number" min="0" step="any" defaultValue={material.purchasePrice??material.price??''} required/></Field><Field label={`Cantidad comprada en ${material.unit} (ej.: 1 kg = 1000 g)`}><input name="purchaseQuantity" type="number" min="0.000001" step="any" defaultValue={material.purchaseQuantity??1} required/></Field><Field label="Fecha del precio"><input name="date" type="date" max={new Date().toISOString().slice(0,10)} defaultValue={new Date().toISOString().slice(0,10)} required/></Field><Field label="Fuente / proveedor"><input name="source" maxLength="200" placeholder="Factura o proveedor que respalda el precio" required/></Field>{material.candidates.length>0&&<details><summary>Precios encontrados en las fichas</summary>{material.candidates.map((c,i)=><p className="rc-muted" key={i}>{money(c.price,6)} / {material.unit} · {c.source}</p>)}</details>}</>}
  {type==='createMaterial'&&<><Field label="Nombre"><input name="name" maxLength="200" required/></Field><Field label="Unidad base"><select name="unit">{['g','ml','unidad','porción'].map(u=><option key={u}>{u}</option>)}</select></Field><Field label="Categoría"><select name="materialType"><option value="ingrediente">Ingrediente</option><option value="empaque">Empaque</option></select></Field><p>Se crea sin precio; podrás registrar el precio y su fuente después.</p></>}
  {(type==='link'||type==='addIngredient')&&<>{row&&<p><b>{row.name}</b> · Original: {row.quantity} {row.unit}</p>}<Field label="Buscar en materias primas"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Queso, harina…"/></Field><Field label="Materia prima"><select value={selectedMaterial} onChange={e=>{setSelectedMaterial(e.target.value);setBaseId('');setComponentPackId('');}} required={!baseId&&!componentPackId}><option value="">Seleccionar…</option>{filtered.map(m=><option key={m.id} value={m.id}>{m.name} · {m.kind==="weighted"?"Ponderado · ":""}{m.unit}</option>)}</select></Field>{type==='link'&&<><Field label="O vincular otra lista de materiales"><select value={baseId} onChange={e=>{setBaseId(e.target.value);setSelectedMaterial('');setComponentPackId('');}}><option value="">Sin preparación</option>{state.recipes.filter(r=>r.id!==recipe.id&&r.yieldQuantity>0).map(r=><option key={r.id} value={r.id}>{r.name} · {r.yieldQuantity} {r.yieldUnit}</option>)}</select></Field><Field label="O vincular lista histórica"><select value={componentPackId} onChange={e=>{setComponentPackId(e.target.value);setSelectedMaterial('');setBaseId('');}}><option value="">Sin pack</option>{state.packs.filter(p=>!p.migratedToLdm).map(p=><option key={p.id} value={p.id}>{p.name} · unidad</option>)}</select></Field></>}<Field label={`Cantidad en ${componentPackId?'unidad':chosenBase?.yieldUnit||chosen?.unit||'la unidad del catálogo'}`}><input name="quantity" type="number" step="any" min="0.000001" defaultValue={row?.quantity??1} required/></Field><p className="rc-muted">Las preparaciones usan su rendimiento configurado. Un pack se agrega por unidad y trae sus materiales y costos vigentes automáticamente.</p></>}
  {type==='recipe'&&<><Field label="PVP ($)"><input name="pvp" type="number" min="0" step="0.01" defaultValue={recipe.pvp??''}/></Field><div className="rc-form-pair"><Field label="Merma / ajuste (%)"><input name="merma" type="number" min="0" max="99" step="any" defaultValue={recipe.merma??''} required/></Field><Field label="Método confirmado"><select name="mermaMethod" defaultValue={recipe.mermaMethod||''} required><option value="">Seleccionar…</option><option value="recargo">Recargo sobre coste de ingredientes</option><option value="rendimiento">Pérdida de rendimiento</option></select></Field></div><p className="rc-muted">Recargo: coste × (1 + %). Rendimiento: coste ÷ (1 − %). No se aplica a empaques ni a bases que ya tienen su propia merma.</p><div className="rc-form-pair"><Field label="Rendimiento de la receta"><input name="yieldQuantity" type="number" min="0.000001" step="any" defaultValue={recipe.yieldQuantity??''}/></Field><Field label="Unidad de rendimiento"><select name="yieldUnit" defaultValue={recipe.yieldUnit||'porción'}>{['g','ml','unidad','porción'].map(u=><option key={u}>{u}</option>)}</select></Field></div><Field label="Preparación y conservación"><textarea name="preparation" rows={8} defaultValue={recipe.preparation} maxLength={20000}/></Field><Field label="Para servir / para llevar"><textarea name="presentation" rows={4} defaultValue={recipe.presentation} maxLength={5000}/></Field></>}
  {type==='approve'&&<><p>Revisa el coste propuesto. Se guardará una versión con los precios usados y tu aprobación. El PVP no cambia.</p><table className="rc-table"><thead><tr><th>Receta</th><th>Anterior</th><th>Propuesto</th></tr></thead><tbody>{modal.ids.map(id=>{const r=state.recipes.find(r=>r.id===id),c=recipeCost(state,r);return <tr key={id}><td>{r.name}{!c.complete&&<small className="rc-red">{c.issues.join(' ')}</small>}</td><td>{money(r.approved?.total??r.official?.total)}</td><td>{formatMoney(c.total,2,r.market?.country==='ES'?'EUR':'USD')}</td></tr>;})}</tbody></table><p className="rc-muted">Si hay ingredientes o packs incompletos, no se aprobará ninguna receta de esta selección.</p></>}
  {type==='assignPack'&&<><p>Vincular <b>{state.packs.find(p=>p.id===modal.packId)?.name}</b> a {recipe.name} para {modal.mode}.</p><p>El coste de esta presentación sustituirá los materiales de servicio de la ficha; no se añadirá encima de ellos.</p></>}
  {type==='simulate'&&<><div className="rc-alert">Simulación · no modifica la receta ni su PVP.</div><p>Coste usado: {money(simCost)} {simulation?.complete?'(propuesto)':'(ficha aprobada/resumen; incluye solo lo documentado)'}. No incluye comisiones ni gastos no registrados.</p><Field label="Ingreso de venta comparable por porción ($)"><input type="number" min="0" step="0.01" value={pvp} onChange={e=>setPvp(e.target.value)}/></Field><p className="rc-muted">Introduce el ingreso neto de los ajustes aplicables. Por defecto se muestra el PVP, sin descontar impuestos o comisiones. Este cálculo no sustituye el margen oficial.</p><Field label="Número de recetas / lotes"><input type="number" min="1" max="10000" step="1" value={portions} onChange={e=>setPortions(Math.max(1,Math.min(10000,Number(e.target.value)||1)))}/></Field><div className="rc-stats"><Stat label="Diferencia por receta" value={simCost!=null&&pvp!==''?money(Number(pvp)-simCost):'—'}/><Stat label="Margen simulado" value={simCost!=null&&Number(pvp)>0?`${num((Number(pvp)-simCost)/Number(pvp)*100)}%`:'—'}/></div><h3>Insumos para {portions} recetas / lotes</h3>{recipe.ingredients.length?recipe.ingredients.map(r=><div className="rc-ingredient-line" key={r.id}><span>{r.name}</span><b>{num(r.quantity*portions)} {r.unit}</b></div>):<p>Falta el desglose para escalar insumos.</p>}</>}
  {type==='usage'&&<><h3>{material.name}</h3><p>Recetas afectadas directa o indirectamente por un pack:</p>{used.length?used.map(r=><button className="rc-usage-link" type="button" key={r.id} onClick={()=>openRecipe(r.id)}>{r.name}<ArrowUpRight size={16}/></button>):<p>Sin recetas vinculadas todavía.</p>}</>}
  {type==='packView'&&<><h3>{pack.name}</h3><p>{pack.products.join(' · ')}</p>{packCost(state,pack).items.map((r,i)=><div className="rc-ingredient-line" key={i}><span>{r.quantity} × {r.name}</span><b>{money(r.cost)}</b></div>)}<p>Total: {money(packCost(state,pack).total)}</p><p className="rc-muted">{pack.note} {pack.source}</p><button className="rc-button" type="button" onClick={()=>edit({type:'pack',pack})}>Editar materiales del pack</button></>}
  {type==='pack'&&<><Field label="Nombre del pack"><input name="name" defaultValue={pack.name} required maxLength="200"/></Field>{packItems.map((r,i)=><div className="rc-pack-edit-row" key={i}><select aria-label={`Material ${i+1}`} value={r.materialId} onChange={e=>setPackItems(rows=>rows.map((x,j)=>j===i?{...x,materialId:e.target.value}:x))}>{state.materials.filter(m=>!m.archived&&m.type==='empaque').map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select><input aria-label={`Cantidad ${i+1}`} type="number" min=".000001" step="any" value={r.quantity} onChange={e=>setPackItems(rows=>rows.map((x,j)=>j===i?{...x,quantity:Number(e.target.value)}:x))}/><button type="button" aria-label={`Quitar material ${i+1}`} onClick={()=>setPackItems(rows=>rows.filter((_,j)=>j!==i))}><X size={15}/></button></div>)}<button type="button" className="rc-link" onClick={()=>setPackItems([...packItems,{materialId:state.materials.find(m=>!m.archived&&m.type==='empaque').id,quantity:1}])}><Plus size={15}/> Añadir material</button></>}
  {!["simulate","usage","packView","unlock"].includes(type)&&<Field label="Motivo del cambio"><input name="reason" required maxLength={1000}/></Field>}<footer className="rc-modal-footer"><button type="button" className="rc-button" onClick={onClose}>{['simulate','usage','packView'].includes(type)?'Cerrar':'Cancelar'}</button>{!['simulate','usage','packView'].includes(type)&&<button className="rc-primary" type="submit" disabled={busy}>{busy?'Guardando…':type==='unlock'?'Autorizar':type==='approve'?'Aceptar ajuste':'Guardar'}</button>}</footer>
 </form></Modal>;
}
