'use client';

import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Bold, Download, FileText, FolderPlus, Italic, Plus, Share2, Trash2, Underline} from 'lucide-react';
import {canvasCommands, canvasImageLimit, canvasMarks, canvasTextRuns, editCanvasText} from '../../lib/development-canvas.mjs';
import {exportDevelopmentDocument} from './development-export';
import CanvasMaterials from './CanvasMaterials';
import CanvasImage from './CanvasImage';
import './development.css';

const endpoint = '/api/recipes/development';
const newBlock = (type, value = {}) => ({id:crypto.randomUUID(), type, ...value});
const textBlock = (text = '') => newBlock('text', {text});
const titleOf = canvas => canvas.title.trim() || 'Documento sin título';
const listTitle = canvas => canvas.title.trim() || canvas.blocks.find(block => block.text?.trim())?.text.trim().split('\n')[0].slice(0, 80) || '';
const blankCanvas = () => ({id:crypto.randomUUID(), title:'', blocks:[textBlock()]});

async function request(url, options) {
  const response = await fetch(url, {...options, signal:AbortSignal.timeout(15000)});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'No se pudo completar la operación.');
  return data;
}

function textSelection(field) {
  if (field instanceof HTMLTextAreaElement) return [field.selectionStart, field.selectionEnd];
  const selection = window.getSelection();
  if (!selection?.rangeCount || !field.contains(selection.anchorNode) || !field.contains(selection.focusNode)) return [0,0];
  const range = selection.getRangeAt(0);
  const prefix = range.cloneRange();
  prefix.selectNodeContents(field);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length;
  return [start,start+range.toString().length];
}

function placeCaret(field, position) {
  if (field instanceof HTMLTextAreaElement) {field.setSelectionRange(position,position);return;}
  const range = document.createRange();
  const walker = document.createTreeWalker(field,NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node && position > node.length) {position -= node.length;node = walker.nextNode();}
  if (node) range.setStart(node,position);
  else {range.selectNodeContents(field);range.collapse(false);}
  range.collapse(true);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
}

const formatTools = [['bold','Negrita',Bold,'b'],['italic','Cursiva',Italic,'i'],['underline','Subrayado',Underline,'u']];

function TextBlock({block, autoFocus, readOnly, onChange, onInsert, onBoundary}) {
  const [cursor, setCursor] = useState(null);
  const [choice, setChoice] = useState(0);
  const editable = useRef(null);
  const nextCaret = useRef(null);
  const renderedMarks = useRef(null);
  const [selection,setSelection] = useState(null);
  useLayoutEffect(() => {
    const field = editable.current;
    if (!field) return;
    if (field.textContent !== block.text || nextCaret.current !== null || renderedMarks.current !== block.marks) {
      const position = nextCaret.current ?? textSelection(field)[0];
      field.replaceChildren(...canvasTextRuns(block).map(run => {
        if (!run.styles.length) return document.createTextNode(run.text);
        const span = document.createElement('span');
        span.className = run.styles.map(style => `dev-${style}`).join(' ');
        span.textContent = run.text;
        return span;
      }));
      if (document.activeElement === field) placeCaret(field, position);
      nextCaret.current = null;
      renderedMarks.current = block.marks;
    }
  }, [block]);

  useEffect(() => {
    if (!readOnly && autoFocus) editable.current?.focus();
  }, [autoFocus,readOnly]);

  const match = cursor === null ? null : /(?:^|\s)@([a-z0-9]*)$/i.exec(block.text.slice(0, cursor));
  const options = match ? canvasCommands.filter(item => item.command.startsWith(match[1].toLowerCase())) : [];
  const active = Math.min(choice, options.length - 1);
  const choose = option => {
    if (!option || !match) return;
    const start = cursor - match[1].length - 1;
    if (onInsert(block, option.type, start, cursor) === false) return;
    setCursor(null);
  };

  function insertText(field, value) {
    const [start,end] = textSelection(field);
    const text = value.slice(0, Math.max(0,12000-block.text.length+end-start));
    const next = block.text.slice(0,start)+text+block.text.slice(end);
    if (next === block.text) return;
    nextCaret.current = start+text.length;
    onChange(editCanvasText(block,next));
    setCursor(nextCaret.current);
    setChoice(0);
  }

  function format(style, range) {
    const [start,end] = range;
    if (start===end) return;
    const marks = block.marks || [];
    const covered = canvasTextRuns({...block,text:block.text.slice(start,end),marks:canvasMarks(block,start,end)}).every(run => run.styles.includes(style));
    const remaining = marks.flatMap(mark => mark.style!==style || mark.end<=start || mark.start>=end ? [mark] : [
      ...(mark.start<start?[{...mark,end:start}]:[]),...(mark.end>end?[{...mark,start:end}]:[])]);
    if (!covered) remaining.push({style,start,end});
    if (remaining.length>500) return;
    nextCaret.current=end;
    onChange({marks:remaining});
    setSelection(null);
  }

  function syncSelection(field) {
    const range = textSelection(field);
    setSelection(range[0]===range[1]?null:range);
    setCursor(range[0]);
  }

  const editorProps = {
    'data-canvas-text':block.id,
    'aria-label':'Texto del lienzo',
    onBlur:event => {if(!event.relatedTarget?.closest('.dev-text-tools')){setCursor(null);setSelection(null);}},
    onKeyDown:event => {
        if (readOnly || event.nativeEvent.isComposing) return;
        const field = event.currentTarget;
        const [selectionStart, selectionEnd] = textSelection(field);
        const shortcut = (event.ctrlKey || event.metaKey) && !event.altKey && formatTools.find(tool => tool[3]===event.key.toLowerCase());
        if (shortcut) {event.preventDefault();format(shortcut[0],[selectionStart,selectionEnd]);return;}
        if (selectionStart === selectionEnd && ((event.key === 'Backspace' && selectionStart === 0) ||
          (event.key === 'Delete' && selectionEnd === block.text.length)) && onBoundary(event.key)) {
          event.preventDefault();
          return;
        }
        if (!options.length) {
          if (event.key === 'Enter') {event.preventDefault();insertText(field,'\n');}
          return;
        }
        if (event.key === 'Escape') {event.preventDefault();setCursor(null);}
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          setChoice((active + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
        }
        if (event.key === 'Enter') {event.preventDefault();choose(options[active]);}
    },
  };

  return <div className="dev-text-wrap">
    <div {...editorProps} ref={editable} className="dev-flow-text" role="textbox" aria-multiline="true" aria-readonly={readOnly} contentEditable={readOnly?false:'plaintext-only'} tabIndex={readOnly?undefined:0}
      onInput={event => {
        const field = event.currentTarget;
        const text = field.textContent.slice(0,12000);
        const position = Math.min(text.length,textSelection(field)[0]);
        if (field.textContent !== text) {field.textContent = text;placeCaret(field,position);}
        if (text!==block.text) onChange(editCanvasText(block,text));
        setCursor(position);setChoice(0);setSelection(null);
      }} onPaste={event => {if (!readOnly) {event.preventDefault();insertText(event.currentTarget,event.clipboardData.getData('text/plain').replace(/\r\n?/g,'\n'));}}}
      onDrop={event => event.preventDefault()} onMouseUp={event => syncSelection(event.currentTarget)}
      onKeyUp={event => {if (event.shiftKey || ['ArrowLeft','ArrowRight','Home','End'].includes(event.key) || ((event.ctrlKey||event.metaKey)&&event.key==='a')) syncSelection(event.currentTarget);}}/>
    {!readOnly && selection && <div className="dev-text-tools" aria-label="Formato de texto">{formatTools.map(([style,label,Icon]) =>
      <button type="button" key={style} aria-label={label} title={label} onMouseDown={event=>event.preventDefault()} onClick={()=>{editable.current?.focus();format(style,selection);}}><Icon size={15}/></button>)}</div>}
    {!readOnly && !selection && options.length > 0 && <div className="dev-command-menu" aria-label="Bloques disponibles">{options.map((option, index) =>
      <button key={option.command} className={index === active ? 'selected' : ''} onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}><span>{option.label}</span><kbd>@{option.command}</kbd></button>
    )}</div>}
  </div>;
}

function SimpleTable({rows, autoFocus, onChange}) {
  const table = useRef(null);
  return <div className="dev-simple-table">
    <table ref={table} aria-label="Tabla simple"><tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>
      <input autoFocus={autoFocus && index === 0 && column === 0} data-cell={`${index}-${column}`} aria-label={`Fila ${index+1}, columna ${column+1}`} maxLength={500} value={cell} onChange={event => onChange(rows.map((old, i) => i === index ? old.map((value, j) => j === column ? event.target.value : value) : old))} onKeyDown={event => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (index === rows.length - 1 && rows.length < 100) onChange([...rows, ['', '']]);
        requestAnimationFrame(() => table.current?.querySelector(`[data-cell="${index+1}-${column}"]`)?.focus());
      }}/>
    </td>)}</tr>)}</tbody></table>
  </div>;
}

export default function DevelopmentWorkspace() {
  const [readOnly,setReadOnly]=useState(false);
  const [library, setLibrary] = useState([]);
  const [folders,setFolders] = useState([]);
  const [recipients,setRecipients] = useState([]);
  const [view,setView] = useState('mine');
  const [folder,setFolder] = useState(null);
  const [details,setDetails] = useState({owned:true,sharedWith:[]});
  const [dialog,setDialog] = useState(null);
  const dialogRef = useRef(null);
  const [materials, setMaterials] = useState(null);
  const [canvas, setCanvas] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const [blockMenu, setBlockMenu] = useState(null);
  const [focusBlock, setFocusBlock] = useState(null);
  const [selectedBlock, setSelectedBlock] = useState(null);
  const [feedback, setFeedback] = useState('');
  const paper = useRef(null);
  const deletedBlock = useRef(null);
  const saveState = useRef({canvas:null, revision:0, saved:null, promise:null});
  const switching = useRef(false);

  useEffect(() => {
    let active = true;
    request(endpoint).then(data => {
      if (!active) return;
      setReadOnly(!!data.readOnly);
      if(data.readOnly){setView('shared');setDetails({owned:false,sharedWith:[]});}
      setLibrary(data.canvases);
      setFolders(data.folders);
      setRecipients(data.recipients);
      setMaterials(Object.fromEntries(data.materials.sort((a,b) => a.name.localeCompare(b.name, 'es')).map(material => [material.id, material])));
      const blank = blankCanvas();
      saveState.current = {canvas:blank, revision:0, saved:blank, promise:null};
      setFocusBlock(blank.blocks[0].id);
      setCanvas(data.readOnly?null:blank);
    }).catch(error => {if (active) setError(error.message);});
    return () => {active = false;};
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = event => {event.preventDefault();event.returnValue = '';};
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function change(update) {
    const next = update(saveState.current.canvas);
    saveState.current.canvas = next;
    setCanvas(next);
    setDirty(true);
  }

  function updateBlock(id, patch) {
    if (!saveState.current.canvas.blocks.some(block => block.id === id)) return;
    change(current => ({...current, blocks:current.blocks.map(block => block.id === id ? {...block, ...patch} : block)}));
  }

  function insert(source, type, start, end) {
    if (canvas.blocks.length >= 118 || (type==='image' && canvas.blocks.filter(block=>block.type==='image').length>=canvasImageLimit)) {
      setError(type==='image'?`Máximo ${canvasImageLimit} imágenes por documento.`:'El documento alcanzó su límite de bloques.');return false;
    }
    setError('');
    const content = {materials:{rows:[]}, heading:{text:''}, table:{rows:[['', '']]}, image:{photo:null}};
    const block = newBlock(type, content[type]);
    const before = source.text.slice(0,start);
    const nextText = {...textBlock(source.text.slice(end)),marks:canvasMarks(source,end)};
    setFocusBlock(block.id);
    change(current => ({...current, blocks:current.blocks.flatMap(old => old.id === source.id ?
      [...(before.trim() ? [{...old, text:before,marks:canvasMarks(source,0,start)}] : []), block, nextText] : [old])}));
  }

  const saveCanvas = useCallback(async () => {
    const state = saveState.current;
    if (state.promise) return state.promise;
    if (state.canvas === state.saved) return true;
    setBusy(true);
    setError('');
    state.promise = (async () => {
      try {
        while (state.canvas !== state.saved) {
          const snapshot = state.canvas;
          const data = await request(endpoint, {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({canvas:snapshot, revision:state.revision,folder:state.folder ?? null})});
          state.saved = snapshot;
          state.revision = data.revision;
          setLibrary(current => [{id:snapshot.id, title:listTitle(snapshot),owned:true,folder:state.folder ?? null}, ...current.filter(item => item.id !== snapshot.id)]);
        }
        setDirty(false);
        return true;
      } catch (error) {
        setError(`${error.message} Ctrl+S para reintentar.`);
        return false;
      } finally {
        state.promise = null;
        setBusy(false);
      }
    })();
    return state.promise;
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(saveCanvas, 800);
    return () => clearTimeout(timer);
  }, [canvas, dirty, saveCanvas]);

  useEffect(() => () => {void saveCanvas();}, [saveCanvas]);

  async function open(id) {
    if ((id && canvas?.id === id) || switching.current) return;
    switching.current = true;
    setOpening(true);
    try {
      if (!(await saveCanvas())) return;
      setError('');
      setBlockMenu(null);
      setSelectedBlock(null);
      setFeedback('');
      deletedBlock.current = null;
      const data = id ? await request(`${endpoint}?id=${encodeURIComponent(id)}`) : {canvas:blankCanvas(), revision:0, owned:true, folder:view==='mine'?folder:null, sharedWith:[]};
      saveState.current = {canvas:data.canvas, saved:data.canvas, revision:data.revision, folder:data.folder, promise:null};
      setDetails({owned:data.owned,sharedWith:data.sharedWith,ownerEmail:data.ownerName||data.ownerEmail,folder:data.folder});
      if (!id) setView('mine');
      setFocusBlock(id ? null : data.canvas.blocks[0].id);
      setCanvas(data.canvas);
    } catch (error) {setError(error.message);}
    finally {switching.current = false;setOpening(false);}
  }

  useEffect(() => {
    if (dialog && !dialogRef.current?.open) dialogRef.current?.showModal();
    if (!dialog && dialogRef.current?.open) dialogRef.current.close();
  }, [dialog]);

  async function organize(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (switching.current) return;
    switching.current = true;
    setOpening(true);
    try {
      if (!(await saveCanvas())) return;
      const state = saveState.current;
      const action = dialog;
      const target = {action,id:canvas.id,revision:state.revision, name:values.get('name'), folder:values.get('folder')||null, recipients:values.getAll('recipient')};
      const result = await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(target)});
      if (action==='folder') {setFolders(current=>[...current,result.folder].sort((a,b)=>a.name.localeCompare(b.name,'es')));setFolder(result.folder.id);setView('mine');}
      if (action==='share') setDetails(current=>({...current,sharedWith:target.recipients}));
      if (action==='move') {
        state.folder=target.folder;
        setDetails(current=>({...current,folder:target.folder}));
        setLibrary(current=>current.map(item=>item.id===canvas.id?{...item,folder:target.folder}:item));
        setFolder(target.folder);
      }
      if (action==='delete') {
        const blank=blankCanvas();
        saveState.current={canvas:blank,saved:blank,revision:0,folder,promise:null};
        setLibrary(current=>current.filter(item=>item.id!==canvas.id));
        setCanvas(blank);setDetails({owned:true,sharedWith:[]});setFocusBlock(blank.blocks[0].id);
        deletedBlock.current=null;
      }
      setDialog(null);
    } catch (error) {setError(error.message);}
    finally {switching.current=false;setOpening(false);}
  }

  async function exportDocument(format) {
    try {
      setError('');
      const current=saveState.current.canvas;
      await exportDevelopmentDocument(format,current,titleOf({title:listTitle(current)}),materials);
      setDialog(null);
    } catch (error) {setError(error.message);}
  }

  function focusText(id, end = false) {
    requestAnimationFrame(() => {
      const field = paper.current?.querySelector(`[data-canvas-text="${id}"]`);
      if (!field) return;
      field.focus();
      const position = end ? (field.value ?? field.textContent).length : 0;
      placeCaret(field,position);
    });
  }

  function selectBlock(id) {
    setSelectedBlock(id);
    paper.current?.querySelector(`[data-canvas-block="${id}"]`)?.focus({preventScroll:true});
  }

  function remove(id) {
    setBlockMenu(null);
    setSelectedBlock(null);
    const previous = saveState.current.canvas;
    const index = previous.blocks.findIndex(block => block.id === id);
    if (index < 0) return;
    const blocks = previous.blocks.filter(block => block.id !== id);
    let next = blocks[index]?.type === 'text' ? blocks[index] : blocks[index-1]?.type === 'text' ? blocks[index-1] : null;
    if (!next) {next = textBlock();blocks.splice(index, 0, next);}
    change(current => ({...current, blocks}));
    deletedBlock.current = {previous, result:saveState.current.canvas};
    setFeedback('Bloque eliminado. Ctrl+Z para deshacer.');
    focusText(next.id, next === blocks[index-1]);
  }

  function boundary(index, key) {
    const neighbor = canvas.blocks[index + (key === 'Backspace' ? -1 : 1)];
    if (!neighbor) return false;
    if (neighbor.type === 'text') {
      const left = key === 'Backspace' ? neighbor : canvas.blocks[index];
      const right = key === 'Backspace' ? canvas.blocks[index] : neighbor;
      if (left.text.length + right.text.length > 12000) return false;
      change(current => ({...current, blocks:current.blocks.flatMap(block => block.id === left.id ?
        [{...left, text:left.text+right.text,marks:[...canvasMarks(left),...canvasMarks(right,0,right.text.length,left.text.length)].slice(0,500)}] : block.id === right.id ? [] : [block])}));
      requestAnimationFrame(() => {
        const field = paper.current?.querySelector(`[data-canvas-text="${left.id}"]`);
        field?.focus();
        if (field) placeCaret(field,left.text.length);
      });
      return true;
    }
    selectBlock(neighbor.id);
    return true;
  }

  function renderBlock(block, index) {
    const isText = block.type === 'text';
    return <div className="dev-block" data-canvas-block={block.id} data-selected={selectedBlock === block.id || undefined} key={block.id}
      tabIndex={isText ? undefined : 0} aria-label={isText ? undefined : canvasCommands.find(command => command.type === block.type)?.label}
      onFocus={event => {if (event.target === event.currentTarget) setSelectedBlock(block.id);}} onContextMenu={event => {
        if (isText || !details.owned || event.defaultPrevented) return;
        event.preventDefault();setBlockMenu(block.id);
      }} onClick={event => {
        if (!isText && !event.target.closest('input,textarea,select,button,label,form') && !window.getSelection()?.toString()) selectBlock(block.id);
      }}>
      {isText ? <TextBlock block={block} autoFocus={focusBlock === block.id} readOnly={!details.owned} onChange={patch => updateBlock(block.id, patch)} onInsert={insert} onBoundary={key => boundary(index,key)}/> : <>
        {blockMenu === block.id && <div className="dev-popover dev-options dev-context"><button type="button" autoFocus onBlur={() => setBlockMenu(null)} onClick={() => remove(block.id)}>Quitar bloque</button></div>}
        {block.type === 'heading' && <input autoFocus={focusBlock === block.id} className="dev-heading-input" aria-label="Encabezado" placeholder="Encabezado" maxLength={200} value={block.text} onChange={event => updateBlock(block.id, {text:event.target.value})}/>}
        {block.type === 'materials' && <CanvasMaterials rows={block.rows} materials={materials} readOnly={!details.owned} autoFocus={focusBlock === block.id} onChange={rows => updateBlock(block.id, {rows})} onRemove={() => remove(block.id)}/>}
        {block.type === 'table' && <SimpleTable rows={block.rows} autoFocus={focusBlock === block.id} onChange={rows => updateBlock(block.id, {rows})}/>}
        {block.type === 'image' && <CanvasImage block={block} readOnly={!details.owned} autoFocus={focusBlock === block.id} onChange={patch => updateBlock(block.id, patch)}/>}
      </>}
    </div>;
  }

  return <section className="dev-workspace" onKeyDown={event => {
    if (!details.owned || event.defaultPrevented || event.nativeEvent.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {event.preventDefault();saveCanvas();}
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z' && deletedBlock.current?.result === saveState.current.canvas) {
      event.preventDefault();
      const {previous} = deletedBlock.current;
      deletedBlock.current = null;
      change(() => previous);
      setFeedback('Bloque restaurado.');
    }
    const removable = event.target.dataset.canvasBlock === selectedBlock ? selectedBlock :
      event.target.type === 'file' ? event.target.closest('[data-canvas-block]')?.dataset.canvasBlock : null;
    if (removable && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault();
      if (!event.repeat) remove(removable);
    }
    if (event.key === 'Escape') {setSelectedBlock(null);setBlockMenu(null);}
  }}>
    {error && <p className="dev-error" role="alert">{error}</p>}
    <div className="dev-layout">
      <aside className="dev-library" aria-label="Documentos">
        <h1>Documentos</h1>
        {!readOnly&&<button className="dev-document" disabled={!materials || opening} onClick={() => open(null)}><Plus size={15}/>Nuevo documento</button>}
        <div className="dev-library-tabs"><button aria-pressed={view==='mine'} onClick={()=>setView('mine')}>Mis documentos</button><button aria-pressed={view==='shared'} onClick={()=>setView('shared')}>Compartidos conmigo</button></div>
        {view==='mine'&&<div className="dev-folder-nav"><label className="dev-sr" htmlFor="dev-folder">Carpeta</label><select id="dev-folder" value={folder||''} onChange={event=>setFolder(event.target.value||null)}><option value="">Sin carpeta</option>{folders.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select>{!readOnly&&<button className="dev-action" title="Nueva carpeta" aria-label="Nueva carpeta" disabled={!materials||opening} onClick={()=>{setError('');setDialog('folder');}}><FolderPlus size={16}/></button>}</div>}
        {library.filter(item=>view==='mine'?item.owned&&item.folder===folder:!item.owned).map(item => <button key={item.id} className="dev-document" aria-current={item.id === canvas?.id ? 'page' : undefined} disabled={opening} onClick={() => open(item.id)}><FileText size={15}/>{titleOf(item.id === canvas?.id ? {title:listTitle(canvas)} : item)}</button>)}
        {view==='shared'&&materials&&!library.some(item=>!item.owned)&&<small className="dev-library-note">Aún no tienes documentos compartidos.</small>}
        {canvas&&(dirty||library.some(item=>item.id===canvas.id))&&<div className="dev-document-actions">
          {details.owned&&<><button className="dev-action" title="Compartir" aria-label="Compartir documento" onClick={()=>setDialog('share')}><Share2 size={16}/></button><button className="dev-action" title="Mover a carpeta" aria-label="Mover a carpeta" onClick={()=>setDialog('move')}><FolderPlus size={16}/></button></>}
          <button className="dev-action" title="Exportar" aria-label="Exportar documento" onClick={()=>setDialog('export')}><Download size={16}/></button>
          {details.owned&&<button className="dev-action danger" title="Eliminar documento" aria-label="Eliminar documento" onClick={()=>{setError('');setDialog('delete');}}><Trash2 size={16}/></button>}
        </div>}
        {!materials && !error && <p role="status">Cargando documentos…</p>}
      </aside>
      {canvas && <article ref={paper} className="dev-paper" key={canvas.id} aria-label="Lienzo" onFocus={event => {
        if (event.target !== event.target.closest('[data-canvas-block]')) setSelectedBlock(null);
      }} onClick={event => {
        if (!details.owned || !event.target.matches('.dev-paper, .dev-paper fieldset, .dev-text-wrap') || window.getSelection()?.toString()) return;
        const last = canvas.blocks.at(-1);
        if (last?.type === 'text') focusText(last.id, true);
        else if (canvas.blocks.length < 120) {
          const block = textBlock();
          change(current => ({...current, blocks:[...current.blocks, block]}));
          focusText(block.id);
        }
      }}>
          <p className="dev-sr" role="status">{busy ? 'Guardando' : dirty ? 'Cambios pendientes' : 'Guardado'}</p>
          <p className="dev-sr" role="status">{feedback}</p>
          {!details.owned&&<p className="dev-shared-note">{details.ownerEmail===undefined?'Selecciona un documento':'Compartido por'} {details.ownerEmail || 'otra cuenta'} · Solo lectura</p>}
          <fieldset disabled={opening || !details.owned}>
            {canvas.title && <input className="dev-title" aria-label="Título del lienzo" maxLength={140} value={canvas.title} onChange={event => change(current => ({...current, title:event.target.value}))}/>}
            {canvas.blocks.map((block,index) => {
              const previous = canvas.blocks[index-1];
              const next = canvas.blocks[index+1];
              if (block.type === 'text' && previous?.type === 'image') return null;
              if (block.type === 'image' && next?.type === 'text') return <div key={block.id} className="dev-image-pair" data-alignment={block.photo ? block.alignment : undefined} style={{'--pair-width':`${block.width ?? 45}%`}}>
                {renderBlock(block,index)}{renderBlock(next,index+1)}
              </div>;
              return renderBlock(block,index);
            })}
          </fieldset>
        </article>}
    </div>
    <dialog className="dev-dialog" ref={dialogRef} onCancel={event=>{if(opening)event.preventDefault();else setDialog(null);}}>
      {dialog&&<form onSubmit={organize}>
        <h2>{{folder:'Nueva carpeta',share:'Compartir documento',move:'Mover a carpeta',delete:'¿Eliminar este documento?',export:'Exportar documento'}[dialog]}</h2>
        {dialog==='folder'&&<label>Nombre de la carpeta<input autoFocus name="name" maxLength={80} required/></label>}
        {dialog==='share'&&<><p>Las cuentas seleccionadas tendrán acceso de solo lectura.</p>{recipients.length?<div className="dev-person-list">{recipients.map(person=><label key={person.id}><input type="checkbox" name="recipient" value={person.id} defaultChecked={details.sharedWith.includes(person.id)}/>{person.name||person.email}</label>)}</div>:<p>No hay otras cuentas habilitadas para Desarrollo de Producto.</p>}</>}
        {dialog==='move'&&<label>Carpeta<select name="folder" defaultValue={details.folder||''}><option value="">Sin carpeta</option>{folders.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
        {dialog==='delete'&&<p>Se eliminará «{titleOf({title:listTitle(canvas)})}» y se retirará el acceso de las cuentas con las que lo compartiste.</p>}
        {dialog==='export'&&<div className="dev-export-options"><button type="button" onClick={()=>exportDocument('word')}>Word (.docx)</button><button type="button" onClick={()=>exportDocument('pdf')}>Guardar como PDF</button></div>}
        {error&&<p role="alert" className="dev-error">{error}</p>}
        <footer><button type="button" autoFocus={dialog==='delete'} disabled={opening} onClick={()=>setDialog(null)}>Cancelar</button>{dialog!=='export'&&<button disabled={opening} className={dialog==='delete'?'danger':''}>{dialog==='delete'?'Eliminar':dialog==='folder'?'Crear carpeta':'Guardar'}</button>}</footer>
      </form>}
    </dialog>
  </section>;
}
