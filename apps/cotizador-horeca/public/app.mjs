import {calculate,cents,clone,money,liters,packagingNeeds,packagingOptions,rangeLabel,validateConfig} from './engine.mjs';
import {renderCatalog,priceList,catalogDocument} from './catalog.mjs';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={quote:'M5 3h14v18H5z M8 7h8 M8 11h8 M8 15h5',history:'M3 11a9 9 0 1 1 3 7 M3 4v7h7 M12 7v5l3 2',settings:'M4 7h16 M4 17h16 M8 4v6 M16 14v6',plus:'M12 5v14 M5 12h14',print:'M6 9V3h12v6 M6 17H3V9h18v8h-3 M6 14h12v7H6z',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',check:'M5 12l4 4L19 6',arrow:'M5 12h14 M13 6l6 6-6 6'};
const icon=n=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[n]||icons.quote}"/></svg>`;
let cfg,editable,quotes=[],storage='',mode='none',tab='quote',cfgTab='categories',dirty=false,busy=false,previewQuote=null,configError='',recovered=false;
const withPackaging=config=>({...config,packagings:packagingOptions(config)});
let draft;try{draft=JSON.parse(localStorage.getItem('bogati-draft-v1'));}catch{}
let catalogue={allFlavors:true,flavors:[],presentation:'all',rangeMode:'all',rangeId:'',logistics:'none',city:'',validity:15,seller:'',contact:''};try{const saved=JSON.parse(localStorage.getItem('bogati-catalog-v1'));if(saved&&Array.isArray(saved.flavors))catalogue={...catalogue,...saved};}catch{}
function saveCatalog(){try{localStorage.setItem('bogati-catalog-v1',JSON.stringify(catalogue));}catch{toast('No se pudo conservar la selección de la lista.');}}
function showCatalog(){
 $('#content').innerHTML=renderCatalog(cfg,catalogue);
 if(crmEnabled)$('[data-action="catalog-preview"]').textContent='Asociar contacto y generar PDF';
}
const newDraft=()=>({items:[{flavor:cfg.flavors[0].id,presentation:cfg.presentations.find(x=>x.liters===5)?.id||cfg.presentations[0].id,qty:1}],city:cfg.cities[0].id,logistics:'none',anonymous:false,client:'',taxId:'',seller:'',contact:'',validity:cfg.validity,payment:cfg.payment,notes:''});
function toast(message){$('#toast').textContent=message;$('#toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').style.display='none',4500);}
async function api(url,method='GET',data){const res=await fetch('./api/'+url,{method,headers:{'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});const json=await res.json().catch(()=>null);if(!res.ok||!json){const e=Error((json?.error||'No se pudo comunicar con el cotizador.')+(json?.requestId?` Código: ${json.requestId}`:''));e.status=res.status;throw e;}return json;}
function saveDraft(){try{localStorage.setItem('bogati-draft-v1',JSON.stringify(draft));return true;}catch{toast('No se pudo guardar el borrador en este navegador.');return false;}}
function options(items,value,label){return items.map(x=>`<option value="${esc(x.id)}" ${x.id===value?'selected':''}>${esc(label(x))}</option>`).join('');}
function flavors(value){return cfg.categories.map(c=>`<optgroup label="${esc(c.name)}">${options(cfg.flavors.filter(x=>x.category===c.id),value,x=>x.name)}</optgroup>`).join('');}
function nextFlavor(){return cfg.flavors.find(f=>!draft.items.some(it=>it.flavor===f.id));}
function result(){try{return {value:calculate(cfg,draft)};}catch(e){return {error:e.message};}}
const viewNames={quote:'Nueva cotización',catalog:'Lista de precios',history:'Historial',config:'Configuración del cotizador'};
const viewIcons={quote:'plus',catalog:'quote',history:'history',config:'settings'};
const query=new URLSearchParams(window.location.search);
const parentOrigin=embeddedParentOrigin();
let requestedView=query.get('view'),navigating=false;
let crmEnabled=false, commercialSelection=null, crmContacts=[], crmContactsError='';
const commercialSelectionKey='bogati-horeca-commercial-selection';
async function crmRequest(action,view){
 const url='/api/recipes/horeca-crm'+(view?'?view='+view:'');
 const response=await fetch(url,action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{cache:'no-store'});
 const data=await response.json();
 if(!response.ok)throw Error(data.error||'No se pudo guardar en el CRM.');
 return data;
}
async function loadCrmContacts(){
 try{
  const {contacts}=await crmRequest(null,'quoteContacts');
  crmContacts=contacts.slice().sort((a,b)=>a.name.localeCompare(b.name,'es'));
  crmContactsError='';
 }catch(error){crmContactsError=error.message;}
}
const contactLabel=row=>[row.name,row.company,row.email||row.phone].filter(Boolean).join(' · ');
async function commercialDialog(documentType,selectedContactId){
 const catalog=documentType==='catalog';
 const newContact=documentType==='contact';
 const {contacts,deals}=await crmRequest(null,catalog?undefined:'quoteContacts');
 const fixedContact=contacts.find(row=>row.id===selectedContactId);
 if(selectedContactId&&!fixedContact)throw Error('El contacto seleccionado ya no está disponible. Actualiza la lista de contactos.');
 const needsDeal=!catalog&&!newContact;
 const flowId=crypto.randomUUID();
 const dialog=document.createElement('dialog');
 dialog.className='leave-dialog';
 dialog.setAttribute('aria-labelledby','commercial-title');
 dialog.innerHTML=`<form class="card-body commercial-form">
  <h2 id="commercial-title">${catalog?'¿Para qué contacto es la lista?':newContact?'Crear contacto potencial':'Vincular cotización al CRM'}</h2>
  ${fixedContact?`<p><strong>Cliente</strong> · ${esc(contactLabel(fixedContact))}</p><input type="hidden" name="contactId" value="${esc(fixedContact.id)}">`:
    newContact?'<input type="hidden" name="contactId" value="new">':`<label>Contacto<select name="contactId" required><option value="">Seleccionar contacto</option>
    ${options(contacts,commercialSelection?.contactId,contactLabel)}
    <option value="new">Crear contacto potencial</option></select></label>`}
  <div class="form-grid" data-new-contact hidden>
    <label>Nombre<input name="name" maxlength="200"></label>
    <label>Empresa<input name="company" maxlength="200"></label>
    <label>Correo<input name="email" type="email" maxlength="254"></label>
    <label>Celular<input name="phone" type="tel" maxlength="40"></label>
  </div>
  ${!needsDeal?'':`<label>Negociación<select name="dealId" required disabled></select></label>
  <label data-deal-title hidden>Nombre de la negociación<input name="title" maxlength="200" value="Cotización Horeca" disabled></label>`}
  <p class="error-box" role="alert" hidden></p>
  <div class="leave-actions"><button type="button" class="btn" data-cancel>Cancelar</button><button class="btn primary">${catalog?'Asociar y continuar':newContact?'Crear y seleccionar':'Vincular y emitir'}</button></div>
 </form>`;
 const form=dialog.querySelector('form');
 const {contactId,dealId,title}=form.elements;
 function updateDeal(){
  const creating=dealId.value==='new';
  title.closest('label').hidden=!creating;
  title.disabled=!creating;
  title.required=creating;
 }
 function updateContact(preferredDeal){
  const creating=contactId.value==='new';
  form.querySelector('[data-new-contact]').hidden=!creating;
  for(const field of ['name','company','email','phone'])form.elements[field].disabled=!creating;
  form.elements.name.required=creating;
  if(!needsDeal)return;
  const available=deals.filter(row=>row.contactId===contactId.value&&!['Ganado','Perdido'].includes(row.stage));
  dealId.disabled=!contactId.value;
  dealId.innerHTML=available.length?`<option value="">Seleccionar negociación</option>${options(available,preferredDeal||(available.length===1?available[0].id:null),row=>row.title+' · '+row.stage)}<option value="new">Crear negociación</option>`:'<option value="new">Crear negociación</option>';
  updateDeal();
 }
 updateContact(commercialSelection?.dealId);
 contactId.addEventListener('change',()=>updateContact());
 dealId?.addEventListener('change',updateDeal);
 document.body.appendChild(dialog);
 try{
  return await new Promise(resolve=>{
   let saving=false;
   dialog.addEventListener('cancel',event=>{event.preventDefault();if(!saving)resolve(null);});
   form.querySelector('[data-cancel]').addEventListener('click',()=>{if(!saving)resolve(null);});
   form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(saving)return;
    saving=true;
    const submit=form.querySelector('[type="submit"], .btn.primary');
    const errorBox=form.querySelector('[role="alert"]');
    const fields=Object.fromEntries(new FormData(form));
    submit.disabled=true;
    errorBox.hidden=true;
    try{
     const data=await crmRequest({type:catalog?'priceList':newContact?'commercialContact':'commercialDeal',flowId,contactId:fields.contactId==='new'?null:fields.contactId,
      dealId:fields.dealId==='new'?null:fields.dealId,title:fields.title,
      contact:{name:fields.name,company:fields.company,email:fields.email,phone:fields.phone}});
     const deal=data.deals.find(row=>row.id===data.id);
     const contact=data.contacts.find(row=>row.id===(needsDeal?deal?.contactId:data.id));
     if(!contact)throw Error('El contacto ya no está disponible.');
     commercialSelection={contactId:contact.id,dealId:deal?.id};
     try{sessionStorage.setItem(commercialSelectionKey,JSON.stringify(commercialSelection));}catch{}
     resolve({deal,contact});
    }catch(error){
     errorBox.textContent=error.message;
     errorBox.hidden=false;
    }finally{saving=false;submit.disabled=false;}
   });
   dialog.showModal();
  });
 }finally{dialog.close();dialog.remove();}
}
function embeddedParentOrigin(){
 if(window.parent===window||query.get('embedded')!=='1')return null;
 try{
  const origin=new URL(query.get('parentOrigin'));
  return ['http:','https:'].includes(origin.protocol)?origin.origin:null;
 }catch{return null;}
}
function notifyView(){
 if(parentOrigin)window.parent.postMessage({type:'horeca:view',view:tab},parentOrigin);
}
function shell(){
 const navigation=parentOrigin?'':`<header class="horeca-heading"><div class="horeca-brand"><img src="./bogati-logo.png" width="48" height="39" alt="Bogati"><h1>Cotizador Horeca</h1></div><nav class="horeca-tabs" aria-label="Secciones del cotizador">${Object.entries(viewNames).filter(([id])=>id!=='config').map(([id,label])=>`<button type="button" data-tab="${id}" ${tab===id?'aria-current="page"':''}>${icon(viewIcons[id])}${label}</button>`).join('')}</nav></header>`;
 $('#app').innerHTML=`<main class="horeca-workspace">${navigation}<div class="content" id="content"></div></main>`;
 renderContent();
 notifyView();
}
async function selectView(view){
 if(!Object.hasOwn(viewNames,view)||navigating)return;
 if(view==='config'&&mode!=='edit'){notifyView();return;}
 if(busy){toast('Espera a que termine el guardado.');return;}
 if(tab===view){notifyView();return;}
 navigating=true;
 try{
  if(dirty&&view!=='config'&&!(await leaveConfig()))return;
  if(crmEnabled&&view==='quote')await loadCrmContacts();
  tab=view;
  shell();
  window.scrollTo(0,0);
 }finally{navigating=false;}
}
window.addEventListener('message',event=>{
 if(!parentOrigin||event.source!==window.parent||event.origin!==parentOrigin||event.data?.type!=='horeca:navigate'||!Object.hasOwn(viewNames,event.data.view))return;
 if(!$('#content')){requestedView=event.data.view;return;}
 selectView(event.data.view).catch(error=>toast(error.message));
});
function renderContent(){if(tab==='catalog')showCatalog();if(tab==='quote')renderQuote();if(tab==='config')renderConfig();if(tab==='history')renderHistory();}
function header(kicker,title,sub,actions=''){return `<div class="pagehead"><div>${kicker?'<div class="eyebrow">'+kicker+'</div>':''}<h2 class="page-title">${title}</h2>${sub?'<p class="muted">'+sub+'</p>':''}</div><div>${actions}</div></div>`;}
function cardHeader(num,title,right=''){return `<div class="card-header"><div class="titlegroup"><span class="step">${num}</span><h2>${title}</h2></div>${right}</div>`;}
function reconcilePackaging(){
 const counts=draft.packagingCounts??{};
 const packs=packagingNeeds(cfg,draft.items);
 draft.packagingCounts=Object.fromEntries(packs.map(pack=>[pack.presentation,Math.min(Math.max(0,Math.floor(Number(counts[pack.presentation])||0)),pack.required)]));
 if(!packs.length)draft.packagingMode='none';
}
function packagingControls(){
 const packs=packagingNeeds(cfg,draft.items);
 if(!packs.length)return '';
 const mode=draft.packagingMode??'none', enabled=mode!=='none';
 return `<hr class="sep"><div class="mini-row"><b>Tachos y envases</b>
 <label class="switch"><input type="checkbox" id="include-packaging" ${enabled?'checked':''}>Cobrar tachos</label></div>
 ${enabled?`<div class="form-grid" style="margin-top:12px">${packs.map(pack=>`<div>
  <label for="charge-${esc(pack.presentation)}">${esc(pack.name)} · Tachos a cobrar</label>
  <input id="charge-${esc(pack.presentation)}" type="number" min="0" max="${pack.required}" step="1" data-charge-pack="${esc(pack.presentation)}" value="${esc(draft.packagingCounts?.[pack.presentation]??0)}">
  <small class="muted">${pack.required} necesarios · ${money(cents(pack.price))} por tacho con IVA</small>
 </div>`).join('')}</div><div class="segmented" aria-label="Cómo cobrar los tachos">
 <button type="button" data-pack-mode="fixed" aria-pressed="${mode==='fixed'}" class="${mode==='fixed'?'selected':''}">Cargo separado</button>
 <button type="button" data-pack-mode="spread" aria-pressed="${mode==='spread'}" class="${mode==='spread'?'selected':''}">Prorratear por litro</button>
 </div><p class="muted">${mode==='spread'?'El cargo se reparte entre los litros de la presentación correspondiente.':'El cargo aparece como una línea aparte en la cotización.'}</p>`:''}`;
}
function packagingConfig(c){
 const cells=(index,prop)=>`data-config="packagings" data-index="${index}" data-prop="${prop}"`;
 const available=c.presentations.some(p=>!c.packagings.some(pack=>pack.presentation===p.id));
 return `<div class="table-wrap"><table><thead><tr><th>Envase</th><th>Presentación</th><th>Costo interno</th><th>PVP con IVA</th><th>PVP sin IVA</th><th>Activo</th><th></th></tr></thead><tbody>
 ${c.packagings.map((pack,i)=>`<tr>
 <td><input aria-label="Nombre del envase ${i+1}" maxlength="100" ${cells(i,'name')} value="${esc(pack.name)}"></td>
 <td><select aria-label="Presentación del envase ${i+1}" ${cells(i,'presentation')}>${options(c.presentations,pack.presentation,p=>liters(p.liters)+' L')}</select></td>
 <td><input aria-label="Costo interno del envase ${i+1}" type="number" min="0" step="0.01" ${cells(i,'cost')} value="${esc(pack.cost)}"></td>
 <td><input aria-label="PVP con IVA del envase ${i+1}" type="number" min="0" step="0.01" ${cells(i,'price')} value="${esc(pack.price)}"></td>
 <td>${pack.price===null?'—':money(cents(pack.price/(1+c.iva/100)))}</td>
 <td><input aria-label="Envase ${i+1} activo" type="checkbox" ${cells(i,'active')} ${pack.active?'checked':''}></td>
 <td><button class="remove" aria-label="Eliminar ${esc(pack.name)}" data-action="delete-config" data-index="${i}">×</button></td>
 </tr>`).join('')}</tbody></table></div>
 <button class="btn small" style="margin-top:17px" data-action="add-config" ${available?'':'disabled'}>${icon('plus')} Agregar envase</button>`;
}
function packagingDocument(result){
 if(result.packagingMode!=='fixed')return '';
 return result.packaging.map(pack=>`<tr>
 <td>${esc(pack.name)}</td><td class="right">${liters(pack.liters)} L</td><td class="right">${pack.qty}</td><td class="right">—</td>
 <td class="right">${money(pack.unit)}</td><td class="right">${money(pack.net)}</td><td class="right">${money(pack.gross)}</td>
 </tr>`).join('');
}
function renderQuote(){const {value:r,error}=result();$('#content').innerHTML=header('','Nueva cotización','',`<button class="btn light" data-action="new">${icon('plus')} Nuevo pedido</button>`)+`<div class="quote-layout"><div class="stack"><section class="card">${cardHeader('01','Helados del pedido',`<span class="badge">Precios con IVA · ${cfg.iva}%</span>`)}<div class="card-body"><div class="product-head"><span>Sabor</span><span>Presentación</span><span>Baldes</span><span class="right">Subtotal final</span><span></span></div>${draft.items.map((it,i)=>`<div class="product-row"><select aria-label="Sabor ${i+1}" data-item="${i}" data-prop="flavor">${!cfg.flavors.some(x=>x.id===it.flavor)?'<option value="">Selecciona un sabor</option>':''}${flavors(it.flavor)}</select><select aria-label="Presentación ${i+1}" data-item="${i}" data-prop="presentation">${!cfg.presentations.some(x=>x.id===it.presentation)?'<option value="">Selecciona litros</option>':''}${options(cfg.presentations,it.presentation,x=>liters(x.liters)+' L')}</select><input aria-label="Cantidad de baldes ${i+1}" type="number" min="1" max="10000" step="1" value="${esc(it.qty)}" data-item="${i}" data-prop="qty"><div class="row-amount">${r?money(r.rows[i].gross):'—'}<small>${r?liters(r.rows[i].volume)+' L':''}</small></div><button class="remove" aria-label="Eliminar sabor ${i+1}" data-action="remove-item" data-index="${i}">×</button></div>`).join('')}<button class="add-row" data-action="add-item" ${nextFlavor()?'': 'disabled'}>${nextFlavor()?'+ Agregar otro sabor':'Todos los sabores agregados'}</button><div class="volume-strip"><span>Total del pedido <strong>${r?liters(r.volume):'—'} litros</strong></span><span>${r?.range?'Rango automático · <strong>'+esc(r.range)+'</strong>':'Mínimo de pedido · 20 L'}</span></div>${error?`<div class="error-box">${esc(error)}</div>`:''}</div></section><section class="card">${cardHeader('02','Entrega y logística',`<label class="switch"><input type="checkbox" id="include-logistics" ${draft.logistics!=='none'?'checked':''}>Incluir logística</label>`)}<div class="card-body">${draft.logistics==='none'?`<div class="mini-row"><span>Logística desactivada</span><b>Sin cargo en el pedido</b></div>`:`<div class="form-grid"><div><label for="city">Ciudad de entrega</label><select id="city" data-draft="city">${options(cfg.cities,draft.city,x=>x.name)}</select></div><div><label>Flete de la ciudad · con IVA</label><input aria-label="Flete configurado" value="${money(r?.freightBase||0)}" readonly></div></div><div class="segmented" aria-label="Cómo cobrar la logística"><button data-mode="fixed" class="${draft.logistics==='fixed'?'selected':''}">Flete fijo separado</button><button data-mode="spread" class="${draft.logistics==='spread'?'selected':''}">Prorratear por litro</button></div><div class="explanation">${draft.logistics==='fixed'?`<b>Un solo flete para todo el pedido.</b><br>Se presenta separado de los helados en la cotización.`:r?.range?`<b>${money(r.freightBase)} ÷ ${liters(r.rangeMin)} L = ${money(r.rate*100)} por litro, con IVA.</b><br>Se usa el mínimo del rango ${esc(r.range)}. Para ${liters(r.volume)} L se incorporan <b>${money(r.freight)}</b> en los productos.`:'Agrega al menos 20 L para calcular el prorrateo.'}</div>`}${packagingControls()}</div></section><section class="card">${cardHeader('03','Datos de la cotización',`<label class="switch"><input type="checkbox" data-draft="anonymous" ${draft.anonymous?'checked':''}>Sin datos del cliente</label>`)}<div class="card-body"><div class="form-grid">${quoteClientField()}${draft.anonymous?'':`<div><label for="taxId">RUC / cédula</label><input id="taxId" data-draft="taxId" value="${esc(draft.taxId)}" placeholder="Opcional" maxlength="30"></div>`}<div><label for="seller">Atendido por</label><input id="seller" data-draft="seller" value="${esc(draft.seller)}" placeholder="Nombre del vendedor" maxlength="100"></div><div><label for="contact">Contacto comercial</label><input id="contact" data-draft="contact" value="${esc(draft.contact)}" placeholder="WhatsApp o correo" maxlength="200"></div><div><label for="validity">Vigencia · días</label><input id="validity" data-draft="validity" type="number" min="1" max="365" value="${esc(draft.validity)}"></div><div><label for="payment">Condiciones de pago</label><input id="payment" data-draft="payment" value="${esc(draft.payment)}" maxlength="1000"></div><div class="span2"><label for="notes">Observaciones / condiciones de entrega</label><textarea id="notes" data-draft="notes" placeholder="Información adicional para el cliente" maxlength="2000">${esc(draft.notes)}</textarea></div></div></div></section></div><aside class="card summary">${cardHeader('✓','Resumen del pedido')}<div class="card-body"><div class="mini-row"><span>Volumen total</span><b>${r?liters(r.volume):'—'} L</b></div><div class="mini-row"><span>Rango aplicado</span><b>${esc(r?.range||'Desde 20 L')}</b></div><div class="mini-row"><span>Entrega</span><b>${draft.logistics==='none'?'Sin cargo de envío':esc(r?.city||'—')}</b></div><hr class="sep"><div class="mini-row"><span>Helados sin IVA</span><b>${money(r?.productNet||0)}</b></div><div class="mini-row"><span>Logística sin IVA</span><b>${money(r?.freightNet||0)}</b></div>${r?.packaging.length?`<div class="mini-row"><span>Tachos sin IVA</span><b>${money(r.packagingNet)}</b></div>`:''}<hr class="sep"><div class="mini-row"><span>Subtotal sin IVA</span><b>${money(r?.net||0)}</b></div><div class="mini-row"><span>IVA ${cfg.iva}%</span><b>${money(r?.tax||0)}</b></div><div class="total"><div class="mini-row"><span>Total con IVA</span><span>USD</span></div><strong>${money(r?.total||0)}</strong><small>${draft.logistics==='spread'?'Logística incorporada en los productos':draft.logistics==='fixed'?'Incluye un flete por pedido':'Sin logística'}</small></div>${r&&!r.valid?'<div class="warning">El pedido mínimo es de <b>20 L</b>. Agrega '+liters(Math.max(0,20-r.volume))+' L para emitir.</div>':''}<button class="btn primary full" data-action="issue" ${!r?.valid||busy?'disabled':''}>${icon('print')}${busy?'Guardando…':'Emitir y generar PDF'}</button><button class="btn full" style="margin-top:9px" data-action="preview" ${!r||!draft.items.length?'disabled':''}>${icon('eye')} Vista previa</button><p class="summary-note">Al emitir se guarda una copia con los precios actuales.<br>Luego puedes imprimir o guardar como PDF.</p><hr class="sep"><div class="saved">${icon('check')} Borrador conservado en este navegador</div></div></aside></div>`;}
const sectionNames={categories:'Categorías y precios',flavors:'Sabores',presentations:'Presentaciones',packagings:'Tachos y envases',cities:'Ciudades y fletes',ranges:'Rangos de volumen',general:'General'};
function renderConfig(){const c=editable;let body='';
 if(cfgTab==='packagings')body=packagingConfig(c);
 else if(cfgTab==='general')body=`<div class="form-grid"><div><label>Nombre comercial del documento</label><input data-general="business" value="${esc(c.business)}"></div><div><label>IVA (%)</label><input type="number" min="0" max="100" step="0.01" data-general="iva" value="${c.iva}"></div><div><label>Vigencia predeterminada · días</label><input type="number" min="1" max="365" data-general="validity" value="${c.validity}"></div><div><label>Condiciones de pago predeterminadas</label><input data-general="payment" value="${esc(c.payment)}"></div></div>`;
 else{const headers={categories:['Categoría','Precio / L sin IVA','Precio / L con IVA',''],flavors:['Sabor','Categoría',''],presentations:['Presentación · litros','Precio según categoría',''],cities:['Ciudad','Flete con IVA','Flete sin IVA',''],ranges:['Desde · litros','Rango automático','']}[cfgTab];body=`<div class="table-wrap"><table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${c[cfgTab].map((x,i)=>{const field=(prop,type='text')=>`<input aria-label="${esc(prop)} ${i+1}" type="${type}" ${type==='number'?'step="0.01"':''} data-config="${cfgTab}" data-index="${i}" data-prop="${prop}" value="${esc(x[prop])}">`;let cells='';if(cfgTab==='categories')cells=`<td>${field('name')}</td><td>${field('price','number')}</td><td>${money(x.price*(1+c.iva/100)*100)}</td>`;if(cfgTab==='flavors')cells=`<td>${field('name')}</td><td><select aria-label="Categoría del sabor ${i+1}" data-config="flavors" data-index="${i}" data-prop="category">${options(c.categories,x.category,y=>y.name)}</select></td>`;if(cfgTab==='presentations')cells=`<td>${field('liters','number')}</td><td class="muted">${c.categories.map(y=>esc(y.name)+': '+money(y.price*x.liters*100)+' sin IVA').join('<br>')}</td>`;if(cfgTab==='cities')cells=`<td>${field('name')}</td><td>${field('freight','number')}</td><td>${money(x.freight/(1+c.iva/100)*100)}</td>`;if(cfgTab==='ranges')cells=`<td>${field('min','number')}</td><td>${rangeLabel(x,c.ranges)}</td>`;return `<tr>${cells}<td><button class="remove" aria-label="Eliminar ${esc(x.name||x.min||x.liters)}" data-action="delete-config" data-index="${i}">×</button></td></tr>`;}).join('')}</tbody></table></div><button class="btn small" data-action="add-config" style="margin-top:17px">+ Agregar ${cfgTab==='categories'?'categoría':cfgTab==='flavors'?'sabor':cfgTab==='presentations'?'presentación':cfgTab==='cities'?'ciudad':'rango'}</button>`;}
 $('#content').innerHTML=header('','Configuración del cotizador','',`<button class="btn primary" data-action="save-config" ${busy||!dirty?'disabled':''}>${icon('check')} ${busy?'Guardando…':dirty?'Guardar cambios':'Guardado'}</button>`)+`${configNotice()}<div class="cfg-tabs">${Object.entries(sectionNames).map(([k,v])=>`<button class="${cfgTab===k?'selected':''}" data-cfg-tab="${k}">${v}</button>`).join('')}</div><section class="card"><div class="card-header"><h2>${sectionNames[cfgTab]}</h2><span class="badge ${dirty?'':'tag-green'}">${dirty?'Cambios sin guardar':'Configuración guardada'}</span></div><div class="card-body"><fieldset class="config-fields" ${busy?'disabled':''}>${body}</fieldset>${cfgTab==='ranges'?'<div class="explanation" style="margin-top:20px">El rango se asigna por el volumen total de todos los sabores. El mínimo del rango es el divisor del flete. El límite superior es el inicio del siguiente rango; por ejemplo, 79,5 L sigue en el rango desde 50 hasta menos de 80 L.</div>':''}</div></section><div class="muted" style="margin-top:17px">${storage==='shared'?'Los cambios guardados están disponibles para todo el equipo.':'Los cambios se guardan en este servidor local. La sincronización entre equipos se habilita al conectar el almacenamiento del despliegue.'} Las cotizaciones ya emitidas conservan sus valores.</div><div style="display:flex;gap:9px;margin-top:20px"><button class="btn small" data-action="export">${dirty?'Exportar borrador':'Exportar respaldo'}</button><button class="btn small" data-action="import">Importar configuración</button><input type="file" accept="application/json,.json" id="import-file" hidden></div>`;
}
function renderHistory(){$('#content').innerHTML=header('','Historial de cotizaciones','',`<button class="btn" data-action="refresh">Actualizar</button>`)+`<section class="card">${quotes.length?`<div class="table-wrap"><table><thead><tr><th>Número / fecha</th><th>Responsable</th><th>Cliente</th><th>Volumen</th><th>Total con IVA</th><th></th></tr></thead><tbody>${quotes.map(q=>`<tr class="history-row"><td><b>${esc(q.number)}</b><br><small class="muted">${date(q.createdAt)}</small></td><td>${esc(q.responsible||"—")}</td><td>${q.details.anonymous?'Sin datos del cliente':esc(q.details.client||'Sin datos del cliente')}</td><td>${liters(q.result.volume)} L</td><td><b>${money(q.result.total)}</b></td><td><button class="btn small" data-open="${q.id}">${icon('eye')} Abrir</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">'+icon('history')+'<h2>Aún no hay cotizaciones emitidas</h2><p>Las cotizaciones aparecerán cuando emitas tu primer documento.</p><button class="btn primary" data-tab="quote">Crear una cotización</button></div>'}</section>`;}
function date(s){return new Intl.DateTimeFormat('es-EC',{timeZone:'America/Guayaquil',day:'2-digit',month:'short',year:'numeric'}).format(new Date(s));}
function customerVolumeNote(r){
 if(r.mode!=='spread')return '';
 const prices=r.volumePrices||[];
 if(!prices.length)return '<div class="volume-offer"><b>Precio según el volumen del pedido.</b> Consulta las tarifas disponibles para pedidos de mayor volumen.</div>';
 return '<div class="volume-offer"><b>Más litros, mejor precio.</b><div class="muted">Tu tarifa se determina por el volumen total de todos los sabores.'+(r.packagingMode==='spread'&&r.packaging?.length?' Estas tarifas corresponden al helado con entrega, antes del cargo de envases.':'')+'</div>'+prices.map(p=>'<div class="volume-price"><span>'+esc(p.category)+'</span><span>Ahora: <b>'+money(p.gross)+'/L</b> con IVA</span>'+(r.nextRangeMin&&p.nextGross<p.gross?'<span>Desde '+liters(r.nextRangeMin)+' L: <b>'+money(p.nextGross)+'/L</b> con IVA</span>':'<span>Mejor rango de volumen disponible</span>')+'</div>').join('')+'</div>';
}
let pdfData;
function preview(q,isDraft=false){pdfData=isDraft?null:{quote:q};previewQuote=q;const r=q.result,d=q.details;const expires=new Date(q.createdAt);expires.setUTCDate(expires.getUTCDate()+d.validity);$('#preview-body').innerHTML=`<div class="preview-toolbar"><div><b>${isDraft?'Vista previa · borrador':esc(q.number)}</b><div class="preview-help">${isDraft?'Emite la cotización para descargarla.':'Documento emitido'}</div></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-action="close-preview">Cerrar</button><button class="btn" data-action="print" ${isDraft?'disabled':''}>${icon('print')} Imprimir</button><button class="btn primary" data-action="download-pdf" ${isDraft?"disabled":""}>Descargar PDF</button></div></div><article class="paper"><div class="paper-header"><div><div class="paper-brand"><img src="./bogati-logo.png" alt="Bogati" width="115" height="94"></div><div class="eyebrow" style="font-size:8px;letter-spacing:2px;margin-top:5px">HELADOS DE PAILA · HORECA</div></div><div class="right"><h2>Cotización</h2><div class="muted">${isDraft?'BORRADOR · SIN EMITIR':esc(q.number)}</div></div></div><div class="paper-meta"><div><b>${esc(q.business)}</b><br>${!d.anonymous&&d.client?`Cliente: ${esc(d.client)}<br>`:''}${!d.anonymous&&d.taxId?`RUC / cédula: ${esc(d.taxId)}<br>`:''}${r.mode!=='none'?'Entrega: '+esc(r.city)+'<br>':''}Volumen: ${liters(r.volume)} L · Rango: ${esc(r.range||'Sin mínimo')}</div><div class="right">Fecha: ${date(q.createdAt)}<br>Válida hasta: ${date(expires)}<br>Moneda: USD<br>${r.mode==='spread'?'Tarifa por volumen':''}</div></div><table><thead><tr><th>Sabor / categoría</th><th class="right">Present.</th><th class="right">Cant.</th><th class="right">Precio / L<br>sin / con IVA</th><th class="right">Balde<br>con IVA</th><th class="right">Subtotal sin IVA</th><th class="right">Subtotal con IVA</th></tr></thead><tbody>${r.rows.map(x=>`<tr><td><b>${esc(x.flavor)}</b><br><span style="color:#8b827b">${esc(x.category)}</span></td><td class="right">${liters(x.liters)} L</td><td class="right">${x.qty}</td><td class="right">${money(x.net/x.volume)}<br><b>${money(x.gross/x.volume)}</b></td><td class="right">${money(x.unit)}</td><td class="right">${money(x.net)}</td><td class="right"><b>${money(x.gross)}</b></td></tr>`).join('')}${r.mode==='fixed'?`<tr><td colspan="5">Envío · ${esc(r.city)}</td><td class="right">${money(r.freightNet??r.net-r.productNet)}</td><td class="right">${money(r.freight)}</td></tr>`:''}${packagingDocument(r)}</tbody></table>${r.packagingMode==='spread'&&r.packaging?.length?'<p class="muted">Los precios de las presentaciones correspondientes incluyen el cargo de envases.</p>':''}${customerVolumeNote(r)}<div style="font-size:9px;color:#9b9188;margin-top:9px">Los subtotales incluyen el ajuste de centavos del cálculo total. El precio unitario se muestra redondeado.</div><div class="paper-totals"><div class="mini-row"><span>Subtotal sin IVA</span><b>${money(r.net)}</b></div><div class="mini-row"><span>IVA ${r.iva}%</span><b>${money(r.tax)}</b></div><div class="mini-row grand"><span style="color:inherit">TOTAL CON IVA</span><b>${money(r.total)}</b></div></div><div class="paper-terms">${d.payment?'<b>Condiciones de pago:</b> '+esc(d.payment)+'<br>':''}${d.notes?'<b>Observaciones:</b> '+esc(d.notes)+'<br>':''}${d.seller?'Atendido por '+esc(d.seller):''}${d.seller&&d.contact?' · ':''}${esc(d.contact)}</div></article>`;if(!$('#preview').open)$('#preview').showModal();}
async function previewPriceList(){
 const list=priceList(cfg,catalogue);
 busy=true;
 try{
  const target=crmEnabled?await commercialDialog('catalog'):null;
  if(crmEnabled&&!target)return;
  pdfData={list,now:new Date()};
  const recipient=target?'<div class="preview-help">Asociada a '+esc(target.contact.name)+'</div>':'';
  $('#preview-body').innerHTML=`<div class="preview-toolbar"><div><b>Lista de sabores y precios</b>${recipient}</div><div><button class="btn" data-action="close-preview">Cerrar</button> <button class="btn" data-action="print">${icon('print')} Imprimir</button><button class="btn primary" data-action="download-pdf">Descargar PDF</button></div></div>`+catalogDocument(list,pdfData.now);
  $('#preview').showModal();
 }finally{busy=false;}
}
function quoteClientField(){
 if(!crmEnabled)return draft.anonymous?'':`<div><label for="client">Cliente / razón social</label><input id="client" data-draft="client" value="${esc(draft.client)}" placeholder="Nombre del cliente" maxlength="200"></div>`;
 return `<div><label for="client">Cliente / razón social</label>
  <select id="client" ${draft.pendingCrmIssue?'disabled':''}>
   <option value="">Seleccionar contacto del CRM</option>
   ${options(crmContacts,draft.crmContactId,contactLabel)}
  </select>
  <div class="quote-contact-actions">
   <button class="btn small" data-action="quote-new-contact" ${draft.pendingCrmIssue?'disabled':''}>Crear contacto</button>
  </div>
  ${crmContactsError?`<p class="muted" role="status">${esc(crmContactsError)}</p>`:''}
 </div>`;
}
function selectQuoteContact(contactId){
 const contact=crmContacts.find(row=>row.id===contactId);
 draft.crmContactId=contact?.id||'';
 draft.client=contact?(contact.company||contact.name):'';
 saveDraft();
}
async function issue(){
 if(busy)return;
 busy=true;
 renderQuote();
 try{
  let pending=crmEnabled?draft.pendingCrmIssue:null;
  if(!crmEnabled&&draft.pendingCrmIssue)throw Error('Abre el cotizador desde el CRM de Horeca para completar el vínculo pendiente.');
  if(crmEnabled&&!pending){
   if(!draft.crmContactId)throw Error('Selecciona un contacto en Cliente / razón social antes de emitir.');
   const target=await commercialDialog('quote',draft.crmContactId);
   if(!target)return;
   pending={dealId:target.deal.id,contactId:target.contact.id,issueId:crypto.randomUUID(),details:{...draft,client:target.contact.company||target.contact.name,configRevision:cfg.revision}};
   draft.pendingCrmIssue=pending;
   saveDraft();
  }
  if(pending)await crmRequest({type:'commercialDeal',flowId:pending.issueId,dealId:pending.dealId,contactId:pending.contactId});
  const q=await api('quotes','POST',pending?{...pending.details,issueId:pending.issueId}:{...draft,configRevision:cfg.revision});
  if(!quotes.some(row=>row.id===q.id))quotes.unshift(q);
  if(pending){
   pending.quoteId=q.id;
   saveDraft();
   await crmRequest({type:'quote',dealId:pending.dealId,quoteId:q.id});
   delete draft.pendingCrmIssue;
   saveDraft();
  }
  preview(q);
  toast(pending?'Cotización emitida y vinculada a la negociación.':'Cotización emitida y guardada.');
 }catch(error){
  if(!draft.pendingCrmIssue?.quoteId && [400,409].includes(error.status)){
   delete draft.pendingCrmIssue;
   saveDraft();
  }
  toast(draft.pendingCrmIssue?.quoteId?'Cotización guardada. Pulsa Emitir de nuevo para completar el vínculo. '+error.message:error.message);
 }finally{busy=false;renderQuote();}
}
async function refresh(){const data=await api('state');cfg=withPackaging(data.config);quotes=data.quotes;storage=data.storage;mode=data.mode;editable=clone(cfg);dirty=false;if(mode!=='edit'&&tab==='config')tab='quote';}
function renderStandaloneLogin(){
 $('#app').innerHTML=`<form class="card login" id="login-form"><div class="logo"><img src="./bogati-logo.png" alt="Bogati" width="150" height="122"></div><h1>Espacio comercial</h1><label for="password">Clave de acceso</label><input id="password" type="password" autocomplete="current-password" required><button class="btn primary full">Ingresar</button><div id="login-error" class="muted" role="alert"></div></form>`;
 $('#login-form').onsubmit=async event=>{
  event.preventDefault();
  const submit=event.currentTarget.querySelector('button');
  submit.disabled=true;
  try{
   await api('login','POST',{password:$('#password').value});
   await init();
  }catch(error){
   $('#login-error').textContent=error.message;
  }finally{
   submit.disabled=false;
  }
 };
}
async function init(){
 try{
  await refresh();
  if(parentOrigin)crmEnabled=query.get('crm')==='1';
  else if(window.location.pathname.startsWith('/api/recipes/horeca/')){
   const response=await fetch('/api/recipes/session',{cache:'no-store'});
   if(response.ok)crmEnabled=['seller','manager'].includes((await response.json()).crmRole);
  }
  if(crmEnabled){
   try{commercialSelection=JSON.parse(sessionStorage.getItem(commercialSelectionKey));}catch{}
   await loadCrmContacts();
  }
  if(mode==='edit')restoreConfigDraft();
  draft=draft||newDraft();
  if(crmEnabled&&!draft.crmContactId&&!draft.client&&crmContacts.some(row=>row.id===commercialSelection?.contactId)){
   selectQuoteContact(commercialSelection.contactId);
  }
  reconcilePackaging();
  shell();
  if(requestedView){const view=requestedView;requestedView=null;await selectView(view);}
  const linkedQuote=quotes.find(quote=>quote.id===query.get('quoteId'));
  if(tab==='history'&&linkedQuote)preview(linkedQuote);
 }catch(error){
  if(!parentOrigin&&error.status===401){renderStandaloneLogin();return;}
  const denied=error.status===401||error.status===403;
  $('#app').innerHTML=`<div class="card login"><h1>${denied?'Acceso a Horeca':'No pudimos cargar los datos'}</h1><p>${esc(error.message)}</p>${denied?'':'<button class="btn" onclick="location.reload()">Reintentar</button>'}</div>`;
 }
}
document.addEventListener('change',async ev=>{const el=ev.target;try{
 if(crmEnabled&&el.id==='client'){selectQuoteContact(el.value);return;}
 if(el.dataset.list||el.dataset.listFlavor||el.id==='list-logistics'){
 if(el.id==='list-logistics')catalogue.logistics=el.checked?'fixed':'none';
 else if(el.dataset.listFlavor){const id=el.dataset.listFlavor;catalogue.flavors=el.checked?[...new Set([...catalogue.flavors,id])]:catalogue.flavors.filter(x=>x!==id);}
 else{const key=el.dataset.list;catalogue[key]=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value;if(key==='allFlavors'&&!el.checked)catalogue.flavors=cfg.flavors.map(f=>f.id);}
 saveCatalog();if(!['seller','contact','validity'].includes(el.dataset.list))showCatalog();return;
 }

 if(el.dataset.item!==undefined){draft.items[Number(el.dataset.item)][el.dataset.prop]=el.dataset.prop==='qty'?Number(el.value):el.value;reconcilePackaging();saveDraft();renderQuote();}
 if(el.id==='include-packaging'){draft.packagingMode=el.checked?'fixed':'none';saveDraft();renderQuote();}
 if(el.dataset.chargePack){
  const qty=el.value===''?0:Number(el.value);
  if(!Number.isInteger(qty)||qty<0||qty>Number(el.max)){renderQuote();throw Error('Ingresa entre cero y los tachos necesarios.');}
  draft.packagingCounts={...draft.packagingCounts,[el.dataset.chargePack]:qty};saveDraft();renderQuote();
 }
 if(el.id==='include-logistics'){draft.logistics=el.checked?'fixed':'none';saveDraft();renderQuote();}
 if(el.dataset.draft){draft[el.dataset.draft]=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value;saveDraft();if(el.dataset.draft==='anonymous'||el.dataset.draft==='city')renderQuote();}
 if(el.dataset.config||el.dataset.general){captureConfigInput(el);}
 
 if(el.id==='import-file'&&el.files[0]){if(el.files[0].size>500000)throw Error('El respaldo es demasiado grande.');const imported=JSON.parse(await el.files[0].text());validateConfig(imported);editable={...withPackaging(imported),revision:cfg.revision};markConfigDirty();renderConfig();toast('Respaldo cargado. Revisa y guarda los cambios.');}
 }catch(e){toast(e.message);}});
document.addEventListener('input',ev=>{const el=ev.target;if(['seller','contact','validity'].includes(el.dataset.list)){catalogue[el.dataset.list]=el.type==='number'?Number(el.value):el.value;saveCatalog();
 if(el.dataset.list==='validity'){
  const template=document.createElement('template');
  template.innerHTML=renderCatalog(cfg,catalogue);
  const summary=template.content.querySelector('aside.summary');
  if(crmEnabled)summary.querySelector('[data-action="catalog-preview"]').textContent='Asociar contacto y generar PDF';
  $('#content aside.summary').replaceWith(summary);
 }
 }if(el.dataset.config||el.dataset.general){captureConfigInput(el);}if(el.dataset.item!==undefined){draft.items[Number(el.dataset.item)][el.dataset.prop]=el.dataset.prop==='qty'?Number(el.value):el.value;saveDraft();}if(el.dataset.draft&&el.type!=='checkbox'){draft[el.dataset.draft]=el.type==='number'?Number(el.value):el.value;saveDraft();}});
document.addEventListener('click',async ev=>{const el=ev.target.closest('button');if(!el)return;try{
 if(busy){toast('Espera a que termine el guardado.');return;} if(el.dataset.tab){await selectView(el.dataset.tab);return;}
 if(el.dataset.cfgTab){cfgTab=el.dataset.cfgTab;renderConfig();}
 if(el.dataset.packMode){draft.packagingMode=el.dataset.packMode;saveDraft();renderQuote();}
 if(el.dataset.mode){draft.logistics=el.dataset.mode;saveDraft();renderQuote();}
 if(el.dataset.open){preview(quotes.find(q=>q.id===el.dataset.open));}
 if(el.dataset.listMode){catalogue.logistics=el.dataset.listMode;saveCatalog();if(!['seller','contact','validity'].includes(el.dataset.list))showCatalog();return;}
 const a=el.dataset.action;if(a==='catalog-preview'){await previewPriceList();return;}
 if(a==='new'&&confirm('¿Crear un pedido nuevo? El borrador actual se reemplazará.')){draft=newDraft();saveDraft();renderQuote();}
 if(a==='add-item'){const next=nextFlavor();if(!next){toast('Ya agregaste todos los sabores del catálogo.');return;}draft.items.push({flavor:next.id,presentation:cfg.presentations.find(x=>x.liters===5)?.id||cfg.presentations[0].id,qty:1});saveDraft();renderQuote();}
 if(a==='remove-item'){draft.items.splice(Number(el.dataset.index),1);reconcilePackaging();saveDraft();renderQuote();}
 if(a==='preview'){const {value:r,error}=result();if(error)throw Error(error);preview({business:cfg.business,result:r,details:clone(draft),createdAt:new Date().toISOString()},true);}
 if(a==='issue')await issue();
 if(a==='quote-new-contact'){
  busy=true;
  try{
   const target=await commercialDialog('contact');
   if(target){
    await loadCrmContacts();
    if(!crmContacts.some(row=>row.id===target.contact.id))crmContacts.push(target.contact);
    selectQuoteContact(target.contact.id);
   }
  }finally{busy=false;renderQuote();}
 }
 if(a==='download-pdf'&&pdfData){
  const data=pdfData;
  el.disabled=true;el.textContent='Generando…';
  try{
   const [{downloadPdf},lib]=await Promise.all([import('./pdf.mjs'),import('./pdf-lib.mjs')]);
   await downloadPdf(data,lib);
  }catch(error){
   console.error('PDF Horeca',error);
   el.textContent='Reintentar descarga';
   if(!el.parentNode.querySelector('[role="alert"]'))el.insertAdjacentHTML('afterend','<small role="alert">No se pudo generar el PDF. Revisa tu conexión o usa Imprimir.</small>');
  }finally{el.disabled=false;if(el.textContent==='Generando…')el.textContent='Descargar PDF'}
 }
 if(a==='print')window.print();
 if(a==='close-preview')$('#preview').close();
 if(a==='save-config')await saveConfiguration(); if(a==='discard-config'){if(confirm('¿Descartar los cambios pendientes y recuperar la configuración vigente?')){await refresh();clearConfigDraft();renderConfig();toast('Cambios descartados. Se conserva la configuración guardada.');}}
 if(a==='delete-config'){const i=Number(el.dataset.index),x=editable[cfgTab][i];if(cfgTab==='categories'&&editable.flavors.some(f=>f.category===x.id))throw Error('Reasigna los sabores de esta categoría antes de eliminarla.');if(cfgTab==='presentations'&&editable.packagings.some(pack=>pack.presentation===x.id))throw Error('Reasigna o elimina el envase vinculado antes de eliminar la presentación.');if(cfgTab!=='packagings'&&editable[cfgTab].length===1)throw Error('Conserva al menos un registro.');if(!confirm('¿Eliminar este registro de la configuración?'))return;editable[cfgTab].splice(i,1);markConfigDirty();renderConfig();}
 if(a==='add-config'&&cfgTab==='packagings'){
  const next=editable.presentations.find(p=>!editable.packagings.some(pack=>pack.presentation===p.id));
  if(next){editable.packagings.push({presentation:next.id,name:'Nuevo envase',cost:0,price:0,active:false});markConfigDirty();renderConfig();}
 }else if(a==='add-config'){const id=crypto.randomUUID();editable[cfgTab].push({categories:{id,name:'Nueva categoría',price:3},flavors:{id,name:'Nuevo sabor',category:editable.categories[0].id},cities:{id,name:'Nueva ciudad',freight:0},presentations:{id,liters:1},ranges:{id,min:Math.max(...editable.ranges.map(x=>x.min))+50}}[cfgTab]);markConfigDirty();renderConfig();}
 if(a==='export'){const url=URL.createObjectURL(new Blob([JSON.stringify(dirty?editable:cfg,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='bogati-configuracion.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 if(a==='import')$('#import-file').click();
 if(a==='refresh'){await refresh();shell();toast('Datos actualizados.');}
 }catch(e){toast(e.message);}});

const CONFIG_DRAFT_KEY='bogati-config-draft-v1';
function clearConfigDraft(){try{localStorage.removeItem(CONFIG_DRAFT_KEY);}catch{}configError='';recovered=false;}
function configNotice(){return '<div id="config-notice">'+(dirty?'<div class="config-notice"><div><b>'+(recovered?'Borrador recuperado':'Tienes cambios sin guardar')+'</b><p>Los precios vigentes no cambian hasta que guardes. Tu edición se conserva como borrador en este navegador.</p></div><button class="btn small" data-action="discard-config" '+(busy?'disabled':'')+'>Descartar cambios</button></div>':'')+(configError?'<div class="error-box" role="alert">'+esc(configError)+'</div>':'')+'</div>';}
function markConfigDirty(){dirty=JSON.stringify(editable)!==JSON.stringify(cfg);configError='';if(dirty){try{localStorage.setItem(CONFIG_DRAFT_KEY,JSON.stringify(editable));}catch{configError='No se pudo respaldar la edición en este navegador. Guarda antes de cerrar.';}}else clearConfigDraft();}
function restoreConfigDraft(){try{const saved=JSON.parse(localStorage.getItem(CONFIG_DRAFT_KEY));if(!saved||!['categories','flavors','presentations','cities','ranges'].every(k=>Array.isArray(saved[k])))return;editable=withPackaging(saved);dirty=JSON.stringify(editable)!==JSON.stringify(cfg);if(dirty){recovered=true;tab='config';if(saved.revision!==cfg.revision)configError='La configuración vigente cambió desde este borrador. Tu edición está conservada; descártala para cargar los valores actuales, o exporta el borrador antes de hacerlo.';}else clearConfigDraft();}catch{}}
function captureConfigInput(el){if(busy)return;const value=el.type==='checkbox'?el.checked:el.type==='number'?(el.value===''?null:Number(el.value)):el.value;if(el.dataset.config)editable[el.dataset.config][Number(el.dataset.index)][el.dataset.prop]=value;else editable[el.dataset.general]=value;markConfigDirty();const notice=$('#config-notice');if(notice)notice.outerHTML=configNotice();const save=$('[data-action="save-config"]');if(save){save.disabled=!dirty;save.innerHTML=icon('check')+(dirty?' Guardar cambios':' Guardado');}updateConfigDerived();const badge=$('.card-header .badge');if(badge){badge.textContent=dirty?'Cambios sin guardar':'Configuración guardada';badge.classList.toggle('tag-green',!dirty);}}
function updateConfigDerived(){
 const table=$('#content table tbody');if(!table||!editable[cfgTab])return;
 [...table.rows].forEach((row,i)=>{const x=editable[cfgTab][i];if(!x)return;if(cfgTab==='packagings'){row.cells[4].textContent=x.price===null?'—':money(cents(x.price/(1+editable.iva/100)));return;}const cell=row.cells[cfgTab==='presentations'||cfgTab==='ranges'?1:2];if(!cell)return;
 if(cfgTab==='categories')cell.textContent=x.price===null?'—':money(x.price*(1+editable.iva/100)*100);
 if(cfgTab==='cities')cell.textContent=x.freight===null?'—':money(x.freight/(1+editable.iva/100)*100);
 if(cfgTab==='presentations')cell.innerHTML=x.liters===null?'—':editable.categories.map(y=>esc(y.name)+': '+money(y.price*x.liters*100)+' sin IVA').join('<br>');
 if(cfgTab==='ranges')cell.textContent=x.min===null?'—':rangeLabel(x,editable.ranges);
 });
 const exp=$('[data-action="export"]');if(exp)exp.textContent=dirty?'Exportar borrador':'Exportar respaldo';
}
async function saveConfiguration(){if(busy)return false;try{validateConfig(editable);}catch(e){configError=e.message;renderConfig();return false;}busy=true;configError='';const submitted=clone(editable);renderConfig();try{cfg=withPackaging(await api('config','PUT',submitted));editable=clone(cfg);reconcilePackaging();saveDraft();dirty=false;clearConfigDraft();toast('Configuración guardada. Los nuevos valores ya están vigentes.');return true;}catch(e){configError=e.message+' Tu edición sigue aquí y no se aplicó.';return false;}finally{busy=false;renderConfig();}}
async function leaveConfig(){const dialog=document.createElement('dialog');dialog.className='leave-dialog';dialog.setAttribute('aria-labelledby','leave-title');dialog.innerHTML='<div class="card-body"><h2 id="leave-title">¿Qué hacemos con tus cambios?</h2><p class="muted">Aún no se aplicaron a los precios del cotizador.</p><div class="leave-actions"><button class="btn primary" data-choice="save">Guardar y salir</button><button class="btn" data-choice="stay">Seguir editando</button><button class="btn light" data-choice="discard">Descartar y salir</button></div></div>';document.body.appendChild(dialog);const choice=await new Promise(resolve=>{dialog.addEventListener('click',e=>{const button=e.target.closest('[data-choice]');if(button)resolve(button.dataset.choice);});dialog.addEventListener('cancel',e=>{e.preventDefault();resolve('stay');});dialog.showModal();});dialog.close();dialog.remove();if(choice==='stay')return false;if(choice==='save')return saveConfiguration();editable=clone(cfg);dirty=false;clearConfigDraft();return true;}

window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
init();
