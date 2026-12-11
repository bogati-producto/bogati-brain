'use client';

import {useRef, useState} from 'react';
import {canvasCosts, canvasNumber} from '../../lib/development-canvas.mjs';
import {units} from '../../lib/material-hub.mjs';
import {keyOf} from '../../lib/recipe-catalog.mjs';

const money = new Intl.NumberFormat('es-EC', {style:'currency', currency:'USD', minimumFractionDigits:4, maximumFractionDigits:6});

function TrialEntry({trial, onSave, onCancel}) {
  const [value, setValue] = useState(trial);
  const price = canvasNumber(value.price);
  const size = canvasNumber(value.size, 0.000001);
  const valid = value.name.trim() && price !== null && size !== null;
  const change = field => event => setValue(current => ({...current, [field]:event.target.value}));

  return <form className="dev-popover dev-trial" aria-label="Insumo de prueba" onKeyDown={event => {
    if (event.key === 'Escape') {event.preventDefault();onCancel();}
    if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.target.tagName !== 'SELECT') {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    }
  }} onSubmit={event => {
    event.preventDefault();
    if (valid) onSave({...value, name:value.name.trim()});
  }}>
    <strong>Insumo de prueba</strong>
    <label>Nombre<input value={value.name} onChange={change('name')} maxLength={120} required/></label>
    <label>Unidad<select value={value.unit} onChange={change('unit')}>{units.map(unit => <option key={unit}>{unit}</option>)}</select></label>
    <label>Cantidad comprada<input autoFocus inputMode="decimal" maxLength={24} value={value.size} onChange={change('size')} required/></label>
    <label>Precio de compra sin IVA ($)<input inputMode="decimal" maxLength={24} value={value.price} onChange={change('price')} required/></label>
    <small>{valid ? `${money.format(price / size)} / ${value.unit} · Enter para aplicar` : 'Completa los datos y presiona Enter.'}</small>
  </form>;
}

export default function CanvasMaterials({rows, materials, autoFocus, readOnly, onChange, onRemove}) {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(autoFocus);
  const [choice, setChoice] = useState(0);
  const [trial, setTrial] = useState(null);
  const [menu, setMenu] = useState(null);
  const input = useRef(null);
  const table = useRef(null);
  const {costs, total, pending} = canvasCosts(rows, materials);
  const term = keyOf(query);
  const matches = term ? Object.values(materials).filter(item => keyOf(item.name).includes(term)).sort((a,b) =>
    Number(keyOf(b.name) === term) - Number(keyOf(a.name) === term)).slice(0, 7) : [];
  const options = query.trim() ? [...matches, {trial:true, name:`Usar «${query.trim()}» como insumo de prueba`}] : [];
  const active = Math.min(choice, options.length - 1);
  const update = (id, patch) => onChange(rows.map(row => row.id === id ? {...row, ...patch} : row));

  function insert(value) {
    if (rows.length >= 150) return;
    const id = crypto.randomUUID();
    onChange([...rows, {id, quantity:'1', note:'', ...value}]);
    setTrial(null);
    setQuery('');
    requestAnimationFrame(() => {
      const quantity = table.current?.querySelector(`[data-quantity="${id}"]`);
      quantity?.focus();
      quantity?.select();
    });
  }

  function select(option) {
    if (option.trial) {
      setTrial({value:{name:query.trim(), unit:'g', size:'', price:''}});
      setFocused(false);
    } else insert({materialId:option.id});
  }

  function advance(event, index, column) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const next = table.current?.querySelector(`[data-cell="${index+1}-${column}"]`);
    (next || input.current)?.focus();
  }

  return <section className="dev-materials" aria-label="Materia prima">
    <div className="dev-table-title" onContextMenu={event => {if(!readOnly){event.preventDefault();setMenu({block:true});}}}>Materia prima</div>
    <table ref={table} aria-label="Costeo de materia prima"><thead><tr><th>Insumo</th><th>Cantidad</th><th>Costo</th><th>Observaciones</th></tr></thead><tbody>
      {rows.map((row, index) => {
        const material = materials[row.materialId];
        const name = row.trial?.name || material?.name || 'Insumo sin vínculo';
        const unit = row.trial?.unit || material?.unit || '';
        const cost = costs[index];
        return <tr key={row.id} onContextMenu={event => {if(!readOnly){event.preventDefault();setMenu({id:row.id});}}}>
          <td>{row.trial ? <button type="button" className="dev-inline" title="Editar insumo de prueba" onClick={() => setTrial({id:row.id,value:row.trial})}>{name} <small>De prueba</small></button> : name}</td>
          <td><label className="dev-quantity"><input data-quantity={row.id} data-cell={`${index}-quantity`} inputMode="decimal" aria-label={`Cantidad de ${name}`} value={row.quantity} maxLength={24} onChange={event => update(row.id, {quantity:event.target.value})} onKeyDown={event => advance(event,index,'quantity')}/><span>{unit}</span></label></td>
          <td className="dev-cost" title={cost === null ? material?.issue || 'Revisa la cantidad o el precio' : undefined}>{cost === null ? 'Pendiente' : money.format(cost)}</td>
          <td><input data-cell={`${index}-note`} aria-label={`Observaciones de ${name}`} value={row.note} maxLength={500} onKeyDown={event => advance(event,index,'note')} onChange={event => update(row.id, {note:event.target.value})}/></td>
        </tr>;
      })}
      {!readOnly && rows.length < 150 && <tr><td className="dev-ingredient-cell">
        <input ref={input} autoFocus={autoFocus} aria-label="Añadir insumo" placeholder={focused ? 'Escribe un insumo…' : ''} value={query} maxLength={120} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onChange={event => {setQuery(event.target.value);setChoice(0);}} onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape') {setQuery('');setFocused(false);}
          if (!options.length) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();setFocused(true);
            setChoice((active + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
          }
          if (event.key === 'Enter') {event.preventDefault();select(options[active]);}
        }}/>
        {focused && options.length > 0 && <div className="dev-popover dev-options" aria-label="Insumos disponibles">{options.map((option,index) => <button type="button" key={option.id || 'trial'} className={active === index ? 'selected' : ''} onMouseDown={event => event.preventDefault()} onClick={() => select(option)}><span>{option.name}</span>{!option.trial && <small>{option.unit}</small>}</button>)}</div>}
      </td><td/><td/><td/></tr>}
    </tbody>{rows.length > 0 && <tfoot><tr><td/><td>{pending ? 'Subtotal' : 'Total'}</td><td className="dev-cost"><output aria-live="polite">{money.format(total)}</output></td><td>{pending ? `${pending} sin costear` : ''}</td></tr></tfoot>}</table>
    {trial && <TrialEntry key={trial.id || 'new'} trial={trial.value} onCancel={() => {setTrial(null);input.current?.focus();}} onSave={value => {
      if (trial.id) {update(trial.id, {trial:value});setTrial(null);input.current?.focus();}
      else insert({trial:value});
    }}/>}
    {menu && <div className="dev-popover dev-options dev-context" onKeyDown={event => {if (event.key === 'Escape') setMenu(null);}}>
      <button type="button" autoFocus onBlur={() => setMenu(null)} onClick={() => {
        if (menu.block) onRemove();
        else onChange(rows.filter(row => row.id !== menu.id));
        setMenu(null);
      }}>{menu.block ? 'Quitar tabla' : 'Quitar fila'}</button>
    </div>}
  </section>;
}
