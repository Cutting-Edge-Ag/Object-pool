// Right panel: schema-driven attribute editor for the selected object.
import { app } from './state.js';
import { OBJECT_TYPES, NULL_ID, typeName, dataFields, EVENTS, FONT_SIZES } from './schema.js';
import {
  getObj, objLabel, changeId, deleteObjects, referencedBy, createObject, duplicateObject, addChild,
  objectSize, childListKey, exclusiveDescendants,
} from './pool.js';
import { makePalette, colourName, css } from './palette.js';
import { COMMANDS, decodeCommand, encodeCommand, defaultCommand, describeCommand } from './macros.js';
import { hexBytes, parseHex, fromBase64 } from './bytes.js';
import { esc } from './canvas.js';
import { openPictureDialog, pictureThumb } from './dialogs.js';

let el;
const openGroups = new Set(['General', 'Position', 'Attributes', 'Children', 'Macros', 'Commands']);

export function initProps() {
  el = document.getElementById('props');
  app.views.props = render;
}

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
};

const set = (fn) => app.edit(fn);
const vtag = (v) => (v && v > 2 ? h('span', { class: 'vtag', title: `Introduced in VT version ${v}` }, `v${v}+`) : null);

function numInput(value, onset, { min, max, step = 1, float = false, width } = {}) {
  return h('input', {
    type: 'number', value, min, max, step: float ? 'any' : step, style: width ? `width:${width}px` : undefined,
    onchange: (e) => {
      let v = float ? parseFloat(e.target.value) : parseInt(e.target.value, 10);
      if (Number.isNaN(v)) { e.target.value = value; return; }
      if (min !== undefined) v = Math.max(min, v);
      if (max !== undefined) v = Math.min(max, v);
      onset(v);
    },
  });
}

const LIMITS = { u8: [0, 255], u16: [0, 65535], i16: [-32768, 32767], u32: [0, 4294967295], i32: [-2147483648, 2147483647] };

function field(label, ctl, { hint, wide, v } = {}) {
  return h('div', { class: 'field' + (wide ? ' wide' : '') },
    h('label', { title: hint || '' }, label, vtag(v)), h('div', { class: 'ctl' }, ctl),
    hint && !wide ? h('div', { class: 'hint' }, hint) : null);
}

function group(name, ...content) {
  const d = h('details', { class: 'group', open: openGroups.has(name) },
    h('summary', {}, name), h('div', { class: 'body' }, ...content));
  d.addEventListener('toggle', () => { if (d.open) openGroups.add(name); else openGroups.delete(name); });
  return d;
}

// ---- Colour picker -------------------------------------------------------------------------

function colourCtl(value, onset) {
  const pal = makePalette(app.project);
  const sw = h('button', { type: 'button', class: 'swatch', style: `background:${css(pal, value)}`, title: 'Pick a colour', onclick: (e) => openColourPop(e.currentTarget, value, onset) });
  return [sw, numInput(value, onset, { min: 0, max: 255, width: 60 }), h('span', { class: 'colour-name' }, colourName(value))];
}

function openColourPop(anchor, cur, onset) {
  const pop = document.getElementById('colourPop');
  const pal = makePalette(app.project);
  const cell = (i) => `<div data-c="${i}" class="${i === cur ? 'cur' : ''}" style="background:${css(pal, i)}" title="${i}: ${colourName(i)}"></div>`;
  let base = '', cube = '';
  for (let i = 0; i < 16; i++) base += cell(i);
  // Lay the 6x6x6 cube out as 6 blocks of 6x6 (r) side by side in 3 columns of 18 cells.
  const order = [];
  for (let rowBlock = 0; rowBlock < 2; rowBlock++) for (let g = 0; g < 6; g++) for (let rb = 0; rb < 3; rb++) for (let b = 0; b < 6; b++) order.push(16 + (rowBlock * 3 + rb) * 36 + g * 6 + b);
  for (const i of order) cube += cell(i);
  let prop = '';
  for (let i = 232; i < 256; i++) prop += cell(i);
  pop.innerHTML = `<div class="grid base">${base}</div><div class="grid">${cube}</div><div class="grid" style="margin-top:6px">${prop}</div><div class="info">Standard colours 0-15, web-safe cube 16-231, proprietary 232-255.</div>`;
  const r = anchor.getBoundingClientRect();
  pop.hidden = false;
  pop.style.left = Math.min(window.innerWidth - 345, r.left - 300) + 'px';
  pop.style.top = Math.min(window.innerHeight - pop.offsetHeight - 10, r.bottom + 4) + 'px';
  pop.onclick = (e) => { const c = e.target.dataset.c; if (c !== undefined) { pop.hidden = true; onset(+c); } };
  setTimeout(() => document.addEventListener('mousedown', function close(ev) { if (!pop.contains(ev.target)) { pop.hidden = true; document.removeEventListener('mousedown', close); } }), 0);
}

// ---- Object reference select ---------------------------------------------------------------

function refOptions(types, value, allowNull = true) {
  const p = app.project;
  const objs = Object.values(p.objects).filter((o) => !types || types.includes(o.type) || o.type === 27).sort((a, b) => a.type - b.type || a.id - b.id);
  const opts = [];
  if (allowNull) opts.push(h('option', { value: NULL_ID }, '— none —'));
  for (const o of objs) opts.push(h('option', { value: o.id, selected: o.id === value }, `${o.name || typeName(o.type)} (${o.id})${types?.length === 1 ? '' : ' · ' + OBJECT_TYPES[o.type].short}`));
  if (value !== NULL_ID && value !== undefined && !getObj(p, value)) opts.push(h('option', { value, selected: true }, `missing ${value}`));
  return opts;
}

function refCtl(value, types, onset, { create = true } = {}) {
  const s = h('select', { onchange: (e) => onset(+e.target.value) }, refOptions(types, value));
  s.value = value ?? NULL_ID;
  const go = h('button', { type: 'button', class: 'icon', title: 'Go to object', disabled: !getObj(app.project, value), onclick: () => app.select({ id: value }) }, '→');
  const creatable = create && types && types.length && OBJECT_TYPES[types[0]].v <= app.project.vtVersion && !OBJECT_TYPES[types[0]].size;
  const add = creatable ? h('button', { type: 'button', class: 'icon', title: `Create a new ${typeName(types[0])} (copy of the current one)`, onclick: () => {
    let id;
    set((p) => {
      const n = createObject(p, types[0]);
      const cur = getObj(p, value);
      if (cur && cur.type === n.type) n.attrs = structuredClone(cur.attrs);
      id = n.id;
    });
    onset(id);
  } }, '＋') : null;
  return [s, go, add];
}

// ---- Field controls -------------------------------------------------------------------------

function controlFor(o, fl) {
  const a = o.attrs;
  const v = a[fl.k];
  const upd = (val) => set(() => { getObj(app.project, o.id).attrs[fl.k] = val; });
  const attrsNow = () => getObj(app.project, o.id).attrs;
  const ver = app.project.vtVersion;
  switch (fl.t) {
    case 'u8': case 'u16': case 'u32': case 'i16': case 'i32': {
      const [mn, mx] = LIMITS[fl.t];
      if (fl.readonly) return h('span', { class: 'mono' }, v);
      const ctl = [numInput(v, upd, { min: fl.min ?? mn, max: fl.max ?? mx })];
      if (fl.k === 'startAngle' || fl.k === 'endAngle') ctl.push(h('span', { class: 'muted small' }, `= ${v * 2}°`));
      if (fl.k === 'externalObjectId' && v === NULL_ID) ctl.push(h('span', { class: 'muted small' }, 'NULL'));
      return ctl;
    }
    case 'f32': return numInput(+v.toPrecision(7), upd, { float: true });
    case 'colour': return colourCtl(v, upd);
    case 'bool': return h('input', { type: 'checkbox', checked: !!v, onchange: (e) => upd(e.target.checked ? 1 : 0) });
    case 'enum': {
      if (fl.readonly) return h('span', {}, fl.options.find((x) => x.v === v)?.l ?? v);
      const s = h('select', { onchange: (e) => upd(+e.target.value) },
        fl.options.map((op) => h('option', { value: op.v, selected: op.v === v, disabled: op.vv > ver }, op.l + (op.vv > ver ? ` (v${op.vv}+)` : ''))));
      if (!fl.options.some((op) => op.v === v)) s.append(h('option', { value: v, selected: true }, `Other: ${v}`));
      return s;
    }
    case 'packed': {
      const box = h('div', { class: 'flags' });
      for (const part of fl.parts) {
        const mask = ((1 << part.width) - 1) << part.shift;
        const pv = (v & mask) >> part.shift;
        const tooNew = part.v && part.v > ver;
        const setPart = (nv) => upd((attrsNow()[fl.k] & ~mask) | ((nv << part.shift) & mask));
        if (part.width === 1 && !part.options) {
          box.append(h('label', { class: tooNew ? 'disabled' : '', title: tooNew ? `Needs VT version ${part.v}` : '' },
            h('input', { type: 'checkbox', checked: !!pv, disabled: tooNew && !pv, onchange: (e) => setPart(e.target.checked ? 1 : 0) }), part.label, vtag(part.v)));
        } else {
          const s = h('select', { disabled: tooNew && !pv, onchange: (e) => setPart(+e.target.value) },
            part.options.map((op) => h('option', { value: op.v, selected: op.v === pv }, op.l)));
          if (!part.options.some((op) => op.v === pv)) s.append(h('option', { value: pv, selected: true }, `Other: ${pv}`));
          box.append(h('div', { class: 'part' }, h('span', {}, part.label, vtag(part.v)), s));
        }
      }
      return box;
    }
    case 'ref': return refCtl(v, fl.types, (id) => upd(id));
    case 'pstr': {
      const multiline = o.type === 11 || o.type === 22 || o.type === 8;
      const input = h(multiline ? 'textarea' : 'input', {
        value: v, rows: multiline ? 2 : undefined, spellcheck: false,
        onchange: (e) => set(() => {
          const at = attrsNow();
          at[fl.k] = e.target.value;
          if (!fl.auto && e.target.value.length > at.length) at.length = e.target.value.length;
        }),
      });
      if (fl.auto) return input;
      const max = fl.lenSize === 1 ? 255 : 65535;
      return [input, h('span', { class: 'muted small' }, 'Length'), numInput(a.length, (n) => set(() => { attrsNow().length = n; }), { min: 0, max, width: 70 }),
        h('button', { type: 'button', class: 'icon', title: 'Set length to the text length', onclick: () => set(() => { const at = attrsNow(); at.length = at[fl.k].length; }) }, 'fit')];
    }
    case 'lineart': {
      const bits = h('div', { class: 'lineart', title: 'Click to toggle pixels (MSB first)' });
      for (let i = 15; i >= 0; i--) bits.append(h('span', { class: (v >> i) & 1 ? 'on' : '', onclick: () => upd(attrsNow()[fl.k] ^ (1 << i)) }));
      const hex = h('input', { value: v.toString(16).toUpperCase().padStart(4, '0'), style: 'width:60px', class: 'mono', onchange: (e) => { const n = parseInt(e.target.value, 16); if (!Number.isNaN(n)) upd(n & 0xFFFF); } });
      return [bits, hex];
    }
    case 'name8': return h('input', { value: v, class: 'mono', maxLength: 16, onchange: (e) => upd(e.target.value.replace(/[^0-9a-f]/gi, '').toUpperCase().padStart(16, '0').slice(-16)) });
    case 'langs': return h('input', { value: v.join(', '), placeholder: 'en, de, fr', onchange: (e) => upd(e.target.value.split(/[\s,]+/).filter(Boolean).map((x) => x.slice(0, 2).toLowerCase())) });
    case 'langpairs': return h('input', { value: v.map((x) => `${x.lang}-${x.country}`).join(', '), placeholder: 'en-US, de-DE', onchange: (e) => upd(e.target.value.split(/[\s,]+/).filter(Boolean).map((x) => { const [l, c = ''] = x.split(/[-_]/); return { lang: l.slice(0, 2).toLowerCase(), country: c.slice(0, 2).toUpperCase() }; })) });
    case 'u8list': return h('textarea', { value: v.join(', '), rows: 3, class: 'mono', onchange: (e) => upd(e.target.value.split(/[\s,]+/).filter(Boolean).map((x) => Math.min(255, Math.max(0, parseInt(x, 10) || 0)))) });
    case 'codeplanes': return h('textarea', {
      value: v.map((cp) => `${cp.plane}: ${cp.ranges.map((r) => `${r.first.toString(16)}-${r.last.toString(16)}`).join(' ')}`).join('\n'), rows: 3, class: 'mono',
      title: 'One line per code plane: "plane: first-last first-last" (hex ranges)',
      onchange: (e) => upd(e.target.value.split('\n').filter((l) => l.includes(':')).map((l) => {
        const [pl, rs] = l.split(':');
        return { plane: parseInt(pl, 10) || 0, ranges: rs.trim().split(/\s+/).filter(Boolean).map((r) => { const [f, t] = r.split('-'); return { first: parseInt(f, 16) || 0, last: parseInt(t ?? f, 16) || 0 }; }) };
      })),
    });
    case 'palette': {
      const list = h('div', { class: 'list' });
      v.forEach((c, i) => list.append(h('div', { class: 'item' }, h('span', { class: 'mono small' }, i),
        h('input', { type: 'color', value: '#' + [c.r, c.g, c.b].map((x) => x.toString(16).padStart(2, '0')).join(''), onchange: (e) => set(() => { const hx = e.target.value; attrsNow()[fl.k][i] = { r: parseInt(hx.slice(1, 3), 16), g: parseInt(hx.slice(3, 5), 16), b: parseInt(hx.slice(5, 7), 16), a: 255 }; }) }),
        h('span', { class: 'lbl' }), h('button', { type: 'button', class: 'icon', onclick: () => set(() => attrsNow()[fl.k].splice(i, 1)) }, '✕'))));
      list.append(h('div', { class: 'add' }, h('button', { type: 'button', onclick: () => set(() => attrsNow()[fl.k].push({ r: 0, g: 0, b: 0, a: 255 })) }, '＋ Add colour')));
      return list;
    }
    case 'bytes': {
      const n = fromBase64(v).length;
      if (o.type === 20) return [h('span', { class: 'muted small' }, `${n} bytes${a.options & 4 ? ' (RLE)' : ''}`), h('button', { type: 'button', onclick: () => openPictureDialog(o.id) }, 'Import image…')];
      return [h('span', { class: 'muted small' }, `${n} bytes`), h('button', { type: 'button', onclick: () => pickFile((buf) => upd(bytesToB64(buf))) }, 'Load file…')];
    }
    default: return h('span', { class: 'muted' }, '(edited below)');
  }
}

function bytesToB64(buf) { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
function pickFile(cb) { const i = h('input', { type: 'file' }); i.onchange = async () => { if (i.files[0]) cb(await i.files[0].arrayBuffer()); }; i.click(); }

// ---- List editors ---------------------------------------------------------------------------

function childrenEditor(o) {
  const p = app.project;
  const list = h('div', { class: 'list' });
  const kids = o.attrs.children;
  const s = app.sel;
  kids.forEach((c, i) => {
    const co = getObj(p, c.id);
    const move = (d) => set(() => { const k = getObj(p, o.id).attrs.children; const j = i + d; if (j < 0 || j >= k.length) return; [k[i], k[j]] = [k[j], k[i]]; });
    list.append(h('div', { class: 'item' + (s?.parentId === o.id && s.index === i ? ' active' : '') },
      h('span', { class: 'lbl', title: 'Select', onclick: () => app.select({ id: c.id, parentId: o.id, index: i }) }, co ? `${OBJECT_TYPES[co.type].short} · ${co.name || co.id}` : `missing ${c.id}`),
      numInput(c.x, (v) => set(() => { getObj(app.project, o.id).attrs.children[i].x = v; }), { min: -32768, max: 32767 }),
      numInput(c.y, (v) => set(() => { getObj(app.project, o.id).attrs.children[i].y = v; }), { min: -32768, max: 32767 }),
      h('button', { type: 'button', class: 'icon', title: 'Draw earlier (behind)', onclick: () => move(-1) }, '↑'),
      h('button', { type: 'button', class: 'icon', title: 'Draw later (in front)', onclick: () => move(1) }, '↓'),
      h('button', { type: 'button', class: 'icon', title: 'Remove from this parent (object is kept)', onclick: () => set(() => getObj(app.project, o.id).attrs.children.splice(i, 1)) }, '✕')));
  });
  const allowed = OBJECT_TYPES[o.type].childTypes;
  const sel = h('select', {}, h('option', { value: '' }, 'Add existing object…'),
    Object.values(p.objects).filter((x) => !allowed || allowed.includes(x.type)).filter((x) => x.id !== o.id).sort((a, b) => a.type - b.type || a.id - b.id)
      .map((x) => h('option', { value: x.id }, `${OBJECT_TYPES[x.type].short} · ${x.name || x.id} (${x.id})`)));
  sel.onchange = () => { if (sel.value !== '') set(() => addChild(app.project, o.id, +sel.value, 0, 0)); };
  list.append(h('div', { class: 'add' }, sel));
  if (kids.length) list.prepend(h('div', { class: 'muted small' }, 'Object · X · Y — later entries draw on top'));
  return list;
}

function refsEditor(o, fl) {
  const p = app.project;
  const list = h('div', { class: 'list' });
  const arr = o.attrs[fl.k];
  const s = app.sel;
  const isKeys = o.type === 4 || o.type === 35;
  arr.forEach((id, i) => {
    const co = getObj(p, id);
    const move = (d) => set(() => { const k = getObj(p, o.id).attrs[fl.k]; const j = i + d; if (j < 0 || j >= k.length) return; [k[i], k[j]] = [k[j], k[i]]; });
    list.append(h('div', { class: 'item' + (isKeys && s?.parentId === o.id && s.index === i ? ' active' : '') },
      h('span', { class: 'mono small muted' }, i),
      h('span', { class: 'lbl', onclick: () => app.select(isKeys ? { id, parentId: o.id, index: i } : { id }) }, co ? `${OBJECT_TYPES[co.type].short} · ${co.name || co.id} (${co.id})` : `missing ${id}`),
      h('button', { type: 'button', class: 'icon', onclick: () => move(-1) }, '↑'),
      h('button', { type: 'button', class: 'icon', onclick: () => move(1) }, '↓'),
      h('button', { type: 'button', class: 'icon', title: 'Remove', onclick: () => set(() => getObj(app.project, o.id).attrs[fl.k].splice(i, 1)) }, '✕')));
  });
  const sel = h('select', {}, h('option', { value: '' }, 'Add existing…'),
    Object.values(p.objects).filter((x) => (!fl.types || fl.types.includes(x.type)) && x.id !== o.id).sort((a, b) => a.type - b.type || a.id - b.id)
      .map((x) => h('option', { value: x.id }, `${OBJECT_TYPES[x.type].short} · ${x.name || x.id} (${x.id})`)));
  sel.onchange = () => { if (sel.value !== '') set(() => getObj(app.project, o.id).attrs[fl.k].push(+sel.value)); };
  const add = h('div', { class: 'add' }, sel);
  if (isKeys) add.append(h('button', { type: 'button', title: 'Create a new key', onclick: () => {
    let id;
    set((pp) => { const k = createObject(pp, 5); id = k.id; getObj(pp, o.id).attrs.objects.push(k.id); });
    app.select({ id, parentId: o.id, index: getObj(app.project, o.id).attrs.objects.length - 1 });
  } }, '＋ New key'));
  list.append(add);
  return list;
}

function macrosEditor(o) {
  const p = app.project;
  const list = h('div', { class: 'list' });
  o.attrs.macros.forEach((m, i) => {
    const ev = h('select', { onchange: (e) => set(() => { getObj(app.project, o.id).attrs.macros[i].event = +e.target.value; }) },
      EVENTS.map((x) => h('option', { value: x.v, selected: x.v === m.event }, x.l)));
    if (!EVENTS.some((x) => x.v === m.event)) ev.append(h('option', { value: m.event, selected: true }, `Event ${m.event}`));
    const mac = h('select', { onchange: (e) => set(() => { getObj(app.project, o.id).attrs.macros[i].macro = +e.target.value; }) },
      Object.values(p.objects).filter((x) => x.type === 28).map((x) => h('option', { value: x.id, selected: x.id === m.macro }, `${x.name || 'Macro'} (${x.id})`)));
    if (!getObj(p, m.macro)) mac.append(h('option', { value: m.macro, selected: true }, `missing ${m.macro}`));
    list.append(h('div', { class: 'item' }, ev, mac,
      h('button', { type: 'button', class: 'icon', title: 'Go to macro', onclick: () => app.select({ id: m.macro }) }, '→'),
      h('button', { type: 'button', class: 'icon', onclick: () => set(() => getObj(app.project, o.id).attrs.macros.splice(i, 1)) }, '✕')));
  });
  list.append(h('div', { class: 'add' }, h('button', { type: 'button', onclick: () => set((pp) => {
    let mac = Object.values(pp.objects).find((x) => x.type === 28);
    if (!mac) mac = createObject(pp, 28);
    getObj(pp, o.id).attrs.macros.push({ event: 1, macro: mac.id });
  }) }, '＋ Add event macro')));
  return list;
}

function pointsEditor(o) {
  const list = h('div', { class: 'list' });
  o.attrs.points.forEach((pt, i) => list.append(h('div', { class: 'item' }, h('span', { class: 'mono small muted' }, i),
    numInput(pt.x, (v) => set(() => { getObj(app.project, o.id).attrs.points[i].x = v; }), { min: 0, max: 65535 }),
    numInput(pt.y, (v) => set(() => { getObj(app.project, o.id).attrs.points[i].y = v; }), { min: 0, max: 65535 }),
    h('span', { class: 'lbl' }),
    h('button', { type: 'button', class: 'icon', onclick: () => set(() => getObj(app.project, o.id).attrs.points.splice(i, 1)) }, '✕'))));
  list.append(h('div', { class: 'add' }, h('button', { type: 'button', onclick: () => set(() => { const pts = getObj(app.project, o.id).attrs.points; const l = pts[pts.length - 1] ?? { x: 0, y: 0 }; pts.push({ x: l.x, y: l.y }); }) }, '＋ Add point')));
  return list;
}

function labelsEditor(o) {
  const list = h('div', { class: 'list' });
  o.attrs.labels.forEach((l, i) => {
    const upd = (k) => (v) => set(() => { getObj(app.project, o.id).attrs.labels[i][k] = v; });
    list.append(h('div', { class: 'item cmd' },
      h('div', { class: 'cmd-top' }, h('b', { class: 'small' }, `#${i}`), h('span', { class: 'lbl' }), h('button', { type: 'button', class: 'icon', onclick: () => set(() => getObj(app.project, o.id).attrs.labels.splice(i, 1)) }, '✕')),
      h('div', { class: 'cmd-body' },
        'Object', h('div', {}, refCtl(l.id, null, upd('id'), { create: false })),
        'Label text', h('div', {}, refCtl(l.stringVariable, [22], upd('stringVariable'))),
        'Font type', numInput(l.fontType, upd('fontType'), { min: 0, max: 255 }),
        'Graphic', h('div', {}, refCtl(l.graphic, [20, 48], upd('graphic'), { create: false })))));
  });
  list.append(h('div', { class: 'add' }, h('button', { type: 'button', onclick: () => set(() => getObj(app.project, o.id).attrs.labels.push({ id: NULL_ID, stringVariable: NULL_ID, fontType: 0, graphic: NULL_ID })) }, '＋ Add label')));
  return list;
}

function commandsEditor(o) {
  const p = app.project;
  const list = h('div', { class: 'list' });
  const cmds = o.attrs.commands;
  const updCmd = (i, bytes) => set(() => { getObj(app.project, o.id).attrs.commands[i] = bytes; });
  cmds.forEach((c, i) => {
    const d = decodeCommand(c);
    const body = h('div', { class: 'cmd-body' });
    if (d) for (const pr of d.def.params) {
      if (pr.hidden) continue;
      const val = d.vals[pr.k];
      const setP = (nv) => updCmd(i, encodeCommand(d.def, { ...d.vals, [pr.k]: nv }));
      let ctl;
      if (pr.t === 'ref') ctl = h('div', {}, refCtl(val, null, setP, { create: false }));
      else if (pr.t === 'colour') ctl = h('div', { class: 'ctl' }, colourCtl(val, setP));
      else if (pr.t === 'string') ctl = h('input', { value: val, onchange: (e) => setP(e.target.value) });
      else if (pr.options) ctl = h('select', { onchange: (e) => setP(+e.target.value) }, pr.options.map(([ov, l]) => h('option', { value: ov, selected: ov === val }, l)));
      else ctl = numInput(val, setP, { min: pr.t === 'i16' ? -32768 : 0, max: { u8: 255, u16: 65535, i16: 32767, u32: 4294967295 }[pr.t] });
      body.append(h('span', {}, pr.label), ctl);
    }
    body.append(h('span', { class: 'muted' }, 'Bytes'), h('input', { value: hexBytes(c), class: 'mono', onchange: (e) => { try { updCmd(i, parseHex(e.target.value)); } catch (err) { app.toast(err.message); } } }));
    const move = (dd) => set(() => { const k = getObj(app.project, o.id).attrs.commands; const j = i + dd; if (j < 0 || j >= k.length) return; [k[i], k[j]] = [k[j], k[i]]; });
    list.append(h('div', { class: 'item cmd' },
      h('div', { class: 'cmd-top' }, h('b', { class: 'small' }, `${i + 1}.`), h('span', { class: 'lbl', title: describeCommand(c, (id) => objLabel(p, id)) }, describeCommand(c, (id) => objLabel(p, id))),
        h('button', { type: 'button', class: 'icon', onclick: () => move(-1) }, '↑'),
        h('button', { type: 'button', class: 'icon', onclick: () => move(1) }, '↓'),
        h('button', { type: 'button', class: 'icon', onclick: () => set(() => getObj(app.project, o.id).attrs.commands.splice(i, 1)) }, '✕')),
      body));
  });
  const ver = p.vtVersion;
  const sel = h('select', {}, h('option', { value: '' }, 'Add command…'),
    COMMANDS.map((c) => h('option', { value: c.code, disabled: (c.v ?? 2) > ver }, `${c.name}${(c.v ?? 2) > ver ? ` (v${c.v}+)` : ''}`)),
    h('option', { value: 'raw' }, 'Raw bytes…'));
  sel.onchange = () => {
    if (sel.value === '') return;
    const bytes = sel.value === 'raw' ? [0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF] : defaultCommand(+sel.value);
    set(() => getObj(app.project, o.id).attrs.commands.push(bytes));
  };
  list.append(h('div', { class: 'add' }, sel));
  const total = cmds.reduce((n, c) => n + c.length, 0);
  list.append(h('div', { class: 'muted small' }, `${cmds.length} commands, ${total} bytes`));
  return list;
}

// ---- Main render -----------------------------------------------------------------------------

function render() {
  const p = app.project;
  const s = app.sel;
  const o = s && getObj(p, s.id);
  el.innerHTML = '';
  if (!o) {
    el.append(h('div', { class: 'empty' }, h('p', {}, 'Select an object in the tree or on the canvas to edit it.'), h('p', {}, 'Use ＋ Add to create objects.')));
    return;
  }
  const def = OBJECT_TYPES[o.type];
  const ver = p.vtVersion;

  // Header
  const idInput = numInput(o.id, (v) => {
    try { set((pp) => changeId(pp, o.id, v)); app.select({ ...s, id: v }); } catch { /* toast shown */ }
  }, { min: 0, max: 65534 });
  const nameInput = h('input', { value: o.name, placeholder: 'Name', spellcheck: false, onchange: (e) => set(() => { getObj(app.project, o.id).name = e.target.value.replace(/[^A-Za-z0-9_]/g, '_'); }) });
  const parent = s.parentId !== null ? getObj(p, s.parentId) : null;
  const users = referencedBy(p, o.id);
  const head = h('div', { class: 'props-head' },
    h('h2', {}, h('span', { class: `badge c-${def.cat.split(' ')[0]}` }, def.short), def.name, vtag(def.v), def.legacy ? h('span', { class: 'vtag' }, 'legacy') : null),
    h('div', { class: 'row2' }, idInput, nameInput),
    h('div', { class: 'actions' },
      h('button', { type: 'button', title: 'Duplicate (Ctrl+D)', onclick: () => duplicateSelected() }, 'Duplicate'),
      parent ? h('button', { type: 'button', title: 'Select the parent object', onclick: () => app.select({ id: parent.id }) }, '↑ Parent') : null,
      parent && childListKey(parent.type) ? h('button', { type: 'button', title: 'Remove from this parent only', onclick: () => removeFromParent() }, 'Remove from parent') : null,
      h('button', { type: 'button', class: 'danger', title: 'Delete the object everywhere (Delete)', onclick: () => deleteSelected(true) }, 'Delete')));
  el.append(head);
  if (def.help) el.append(h('div', { class: 'muted small', style: 'padding:8px 12px 0' }, def.help));

  // Position within parent
  if (parent && parent.attrs.children?.[s.index]) {
    const c = parent.attrs.children[s.index];
    const size = objectSize(p, o);
    el.append(group('Position',
      h('div', { class: 'muted small' }, `In ${objLabel(p, parent.id)} — object is ${size.w} × ${size.h}`),
      field('X', numInput(c.x, (v) => set(() => { getObj(app.project, parent.id).attrs.children[s.index].x = v; }), { min: -32768, max: 32767 })),
      field('Y', numInput(c.y, (v) => set(() => { getObj(app.project, parent.id).attrs.children[s.index].y = v; }), { min: -32768, max: 32767 })),
      alignButtons(parent, s.index, size)));
  }

  // Attributes
  const fields = dataFields(o.type);
  const simple = fields.filter((f) => !['children', 'refs', 'macros', 'points', 'labels', 'commands'].includes(f.t));
  const attrsGroup = [];
  for (const fl of simple) attrsGroup.push(field(fl.label, controlFor(o, fl), { hint: fl.help, v: fl.v }));
  if (o.type === 20 && o.attrs.actualWidth) attrsGroup.unshift(h('div', { style: 'padding:6px 0' }, pictureThumb(o)));
  if (o.type === 23) attrsGroup.push(fontPreview(o));
  if (attrsGroup.length) el.append(group('Attributes', ...attrsGroup));

  for (const fl of fields) {
    if (fl.t === 'children') el.append(group(fl.label === 'Child objects' ? 'Children' : fl.label, childrenEditor(o)));
    if (fl.t === 'refs') el.append(group(fl.label, refsEditor(o, fl)));
    if (fl.t === 'points') el.append(group('Points', pointsEditor(o)));
    if (fl.t === 'labels') el.append(group('Labels', labelsEditor(o)));
    if (fl.t === 'commands') el.append(group('Commands', commandsEditor(o)));
    if (fl.t === 'macros') el.append(group('Macros', macrosEditor(o)));
  }

  // Used by
  const ub = h('div', { class: 'refs-out' });
  if (!users.length) ub.append(h('span', { class: 'muted' }, 'Not referenced by any object.'));
  for (const u of users) ub.append(h('div', {}, h('a', { onclick: () => app.select(u.ref.kind === 'child' ? { id: o.id, parentId: u.obj.id, index: u.ref.index } : { id: u.obj.id }) }, objLabel(p, u.obj.id)), h('span', { class: 'muted' }, ` · ${u.ref.label}`)));
  el.append(group('Used by', ub));

  // Issues for this object
  const mine = app.issues.filter((i) => i.id === o.id);
  if (mine.length) el.append(group('Issues', ...mine.map((i) => h('div', { class: 'small', style: 'padding:2px 0' }, h('span', { class: `lvl ${i.level}` }, i.level), ' ', i.msg))));
  if (def.v > ver) el.prepend(h('div', { class: 'small', style: 'padding:8px 12px;background:#fff3f3;color:#c62828' }, `${def.name} needs VT version ${def.v}; the target is ${ver}.`));
}

function alignButtons(parent, index, size) {
  const ps = objectSize(app.project, parent);
  const setXY = (fx, fy) => set(() => {
    const c = getObj(app.project, parent.id).attrs.children[index];
    if (fx !== null) c.x = Math.round(fx);
    if (fy !== null) c.y = Math.round(fy);
  });
  return h('div', { class: 'field' }, h('label', {}, 'Align in parent'), h('div', { class: 'ctl' },
    h('button', { type: 'button', title: 'Left', onclick: () => setXY(0, null) }, '⇤'),
    h('button', { type: 'button', title: 'Centre horizontally', onclick: () => setXY((ps.w - size.w) / 2, null) }, '↔'),
    h('button', { type: 'button', title: 'Right', onclick: () => setXY(ps.w - size.w, null) }, '⇥'),
    h('button', { type: 'button', title: 'Top', onclick: () => setXY(null, 0) }, '⤒'),
    h('button', { type: 'button', title: 'Centre vertically', onclick: () => setXY(null, (ps.h - size.h) / 2) }, '↕'),
    h('button', { type: 'button', title: 'Bottom', onclick: () => setXY(null, ps.h - size.h) }, '⤓')));
}

function fontPreview(o) {
  const [w, hh] = FONT_SIZES[o.attrs.fontSize] ?? [8, 12];
  return h('div', { class: 'muted small', style: 'padding-top:4px' }, `Character cell ${w} × ${hh} px. Text width = characters × ${w}.`);
}

// ---- Actions used by keyboard shortcuts and buttons ---------------------------------------

export function deleteSelected(everywhere = false) {
  const s = app.sel;
  if (!s) return;
  const p = app.project;
  const o = getObj(p, s.id);
  if (!o) return;
  const users = referencedBy(p, o.id);
  const parent = s.parentId !== null ? getObj(p, s.parentId) : null;
  if (!everywhere && parent && users.length > 1 && childListKey(parent.type)) { removeFromParent(); return; }
  const extra = exclusiveDescendants(p, o.id).filter((id) => id !== o.id && OBJECT_TYPES[getObj(p, id).type].size);
  let ids = [o.id];
  if (extra.length && confirm(`Also delete ${extra.length} child object(s) that are only used by ${objLabel(p, o.id)}?`)) ids = ids.concat(extra);
  set((pp) => deleteObjects(pp, ids));
  app.select(parent ? { id: parent.id } : null);
}

export function removeFromParent() {
  const s = app.sel;
  const parent = getObj(app.project, s?.parentId);
  if (!parent) return;
  set(() => {
    const key = childListKey(parent.type);
    getObj(app.project, parent.id).attrs[key].splice(s.index, 1);
  });
  app.select({ id: parent.id });
}

export function duplicateSelected() {
  const s = app.sel;
  if (!s) return;
  let copyId, idx = null;
  set((p) => {
    const copy = duplicateObject(p, s.id, true);
    copyId = copy.id;
    const parent = getObj(p, s.parentId);
    if (parent?.attrs.children?.[s.index]) {
      const c = parent.attrs.children[s.index];
      parent.attrs.children.push({ id: copy.id, x: c.x + 10, y: c.y + 10 });
      idx = parent.attrs.children.length - 1;
    } else if (parent && (parent.type === 4 || parent.type === 35)) {
      parent.attrs.objects.push(copy.id); idx = parent.attrs.objects.length - 1;
    }
  });
  app.select({ id: copyId, parentId: idx !== null ? s.parentId : null, index: idx });
}
