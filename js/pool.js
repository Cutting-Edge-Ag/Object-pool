// Object pool model: creation, references, editing helpers and validation.
import { OBJECT_TYPES, NULL_ID, idBase, defaultAttrs, typeName, dataFields, MASK_CHILD_TYPES } from './schema.js';
import { commandRefs, remapCommandRefs, COMMAND_BY_CODE } from './macros.js';
import { encodeObject } from './iop.js';
import { fromBase64 } from './bytes.js';

export const DEFAULT_SETTINGS = { maskWidth: 480, maskHeight: 480, softKeyWidth: 80, softKeyHeight: 80, softKeyCount: 6, softKeyColumns: 1 };

export function emptyProject() {
  return { format: 'isobus-vt-pool', formatVersion: 1, name: 'Untitled pool', vtVersion: 4, settings: { ...DEFAULT_SETTINGS }, objects: {} };
}

export function getObj(project, id) {
  if (id === null || id === undefined || id === NULL_ID) return null;
  return project.objects[id] ?? null;
}

export function objLabel(project, id) {
  const o = getObj(project, id);
  if (!o) return id === NULL_ID || id === null || id === undefined ? 'NULL' : `${id} (missing)`;
  return o.name ? `${o.name} (${o.id})` : `${typeName(o.type)} ${o.id}`;
}

export function nextFreeId(project, type) {
  let id = idBase(type);
  if (type === 28) { while (project.objects[id] && id < 255) id++; if (!project.objects[id]) return id; id = 28000; }
  while (project.objects[id] || id === NULL_ID) id++;
  if (id > 0xFFFE) { id = 1; while (project.objects[id]) id++; }
  return id;
}

export function uniqueName(project, base) {
  const used = new Set(Object.values(project.objects).map((o) => o.name));
  let i = 1;
  while (used.has(`${base}${i}`)) i++;
  return `${base}${i}`;
}

function baseName(type) {
  return typeName(type).replace(/[^A-Za-z0-9]/g, '');
}

// Create an object with defaults. Visual text objects get font/line/fill attributes wired up.
export function createObject(project, type, opts = {}) {
  const id = opts.id ?? nextFreeId(project, type);
  const attrs = defaultAttrs(type);
  const obj = { id, type, name: opts.name ?? uniqueName(project, baseName(type)), attrs };
  project.objects[id] = obj;
  const findOrCreate = (t, init) => {
    const ex = Object.values(project.objects).find((o) => o.type === t && o !== obj);
    if (ex) return ex.id;
    const n = createObject(project, t);
    if (init) init(n);
    return n.id;
  };
  if ('fontAttributes' in attrs) attrs.fontAttributes = findOrCreate(23);
  if (type === 7) attrs.foregroundColour = findOrCreate(23);
  if ('lineAttributes' in attrs) attrs.lineAttributes = findOrCreate(24);
  if (type === 14 || type === 15 || type === 16) attrs.fillAttributes = findOrCreate(25);
  if (type === 11) { attrs.value = 'Text'; attrs.length = 16; }
  if (type === 8) { attrs.value = ''; attrs.length = 16; }
  if (type === 22) { attrs.value = ''; attrs.length = 16; }
  if (type === 16) { const w = attrs.width, h = attrs.height; attrs.points = [{ x: w / 2, y: 0 }, { x: w, y: h }, { x: 0, y: h }]; }
  if (type === 20) { attrs.width = 0; attrs.actualWidth = 0; attrs.actualHeight = 0; }
  if (type === 0) attrs.languages = ['en'];
  return obj;
}

export function canHaveChildren(type) { return !!OBJECT_TYPES[type]?.childTypes; }
export function childListKey(type) {
  const def = OBJECT_TYPES[type];
  if (!def) return null;
  if (def.fields.some((f) => f.t === 'children')) return 'children';
  if (type === 4 || type === 35) return 'objects';
  return null;
}

// Every reference an object makes: [{kind, key, index, id, label}]
export function refsOf(obj) {
  const out = [];
  for (const fl of dataFields(obj.type)) {
    const v = obj.attrs[fl.k];
    if (fl.t === 'ref' && v !== NULL_ID && v !== null && v !== undefined) out.push({ kind: 'ref', key: fl.k, id: v, label: fl.label });
    if (fl.t === 'children') v.forEach((c, i) => out.push({ kind: 'child', key: fl.k, index: i, id: c.id, label: 'child' }));
    if (fl.t === 'refs') v.forEach((id, i) => id !== NULL_ID && out.push({ kind: 'list', key: fl.k, index: i, id, label: fl.label }));
    if (fl.t === 'macros') v.forEach((m, i) => out.push({ kind: 'macro', key: fl.k, index: i, id: m.macro, label: 'macro' }));
    if (fl.t === 'labels') v.forEach((l, i) => {
      out.push({ kind: 'label', key: fl.k, index: i, id: l.id, label: 'labelled object' });
      if (l.stringVariable !== NULL_ID) out.push({ kind: 'labelsv', key: fl.k, index: i, id: l.stringVariable, label: 'label string' });
      if (l.graphic !== NULL_ID) out.push({ kind: 'labelg', key: fl.k, index: i, id: l.graphic, label: 'label graphic' });
    });
    if (fl.t === 'commands') v.forEach((c, i) => commandRefs(c).forEach((r) => r.id !== NULL_ID && out.push({ kind: 'command', key: fl.k, index: i, id: r.id, label: `command: ${r.label}` })));
  }
  return out;
}

export function referencedBy(project, id) {
  const out = [];
  for (const o of Object.values(project.objects)) for (const r of refsOf(o)) if (r.id === id) out.push({ obj: o, ref: r });
  return out;
}

export function parentsOf(project, id) {
  return referencedBy(project, id).filter((r) => r.ref.kind === 'child' || (r.ref.kind === 'list' && (r.obj.type === 4 || r.obj.type === 35))).map((r) => r.obj);
}

export function changeId(project, oldId, newId) {
  if (oldId === newId) return;
  if (project.objects[newId]) throw new Error(`ID ${newId} is already used by ${objLabel(project, newId)}`);
  if (!(newId >= 0 && newId < NULL_ID && Number.isInteger(newId))) throw new Error('ID must be 0-65534');
  const obj = project.objects[oldId];
  if (obj.type === 0 && newId !== 0) { /* allowed, but conventional ID is 0 */ }
  delete project.objects[oldId];
  obj.id = newId;
  project.objects[newId] = obj;
  for (const o of Object.values(project.objects)) {
    for (const fl of dataFields(o.type)) {
      const v = o.attrs[fl.k];
      if (fl.t === 'ref' && v === oldId) o.attrs[fl.k] = newId;
      if (fl.t === 'children') v.forEach((c) => { if (c.id === oldId) c.id = newId; });
      if (fl.t === 'refs') o.attrs[fl.k] = v.map((x) => (x === oldId ? newId : x));
      if (fl.t === 'macros') v.forEach((m) => { if (m.macro === oldId) m.macro = newId; });
      if (fl.t === 'labels') v.forEach((l) => { for (const k of ['id', 'stringVariable', 'graphic']) if (l[k] === oldId) l[k] = newId; });
      if (fl.t === 'commands') o.attrs[fl.k] = v.map((c) => remapCommandRefs(c, oldId, newId));
    }
  }
}

// Delete objects and clear all references to them.
export function deleteObjects(project, ids) {
  const set = new Set(ids);
  for (const id of ids) delete project.objects[id];
  for (const o of Object.values(project.objects)) {
    for (const fl of dataFields(o.type)) {
      const v = o.attrs[fl.k];
      if (fl.t === 'ref' && set.has(v)) o.attrs[fl.k] = NULL_ID;
      if (fl.t === 'children') o.attrs[fl.k] = v.filter((c) => !set.has(c.id));
      if (fl.t === 'refs') o.attrs[fl.k] = v.filter((x) => !set.has(x));
      if (fl.t === 'macros') o.attrs[fl.k] = v.filter((m) => !set.has(m.macro));
      if (fl.t === 'labels') o.attrs[fl.k] = v.filter((l) => !set.has(l.id));
    }
  }
}

// Objects only reachable through `id` (used for "delete with children").
export function exclusiveDescendants(project, id) {
  const result = new Set([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const o of Object.values(project.objects)) {
      if (result.has(o.id)) continue;
      const users = referencedBy(project, o.id).map((r) => r.obj.id);
      if (users.length && users.every((u) => result.has(u))) { result.add(o.id); changed = true; }
    }
  }
  return [...result];
}

export function duplicateObject(project, id, deep = false) {
  const src = project.objects[id];
  const copy = createObjectRaw(project, src.type, structuredClone(src.attrs), src.name);
  if (deep && copy.attrs.children) {
    copy.attrs.children = copy.attrs.children.map((c) => ({ ...c, id: duplicateObject(project, c.id, true).id }));
  }
  return copy;
}

export function createObjectRaw(project, type, attrs, name) {
  const id = nextFreeId(project, type);
  const obj = { id, type, name: uniqueName(project, (name || baseName(type)).replace(/\d+$/, '')), attrs };
  project.objects[id] = obj;
  return obj;
}

export function addChild(project, parentId, childId, x = 0, y = 0) {
  const parent = project.objects[parentId];
  const key = childListKey(parent.type);
  if (key === 'children') parent.attrs.children.push({ id: childId, x: Math.round(x), y: Math.round(y) });
  else if (key === 'objects') parent.attrs.objects.push(childId);
}

// Size of an object as drawn (in pixels), using preview settings.
export function objectSize(project, obj, depth = 0) {
  if (!obj || depth > 16) return { w: 0, h: 0 };
  const a = obj.attrs, s = project.settings;
  switch (obj.type) {
    case 0: return { w: s.softKeyWidth, h: s.softKeyHeight };
    case 1: case 2: return { w: s.maskWidth, h: s.maskHeight };
    case 5: case 29: case 30: case 31: case 32: return { w: s.softKeyWidth, h: s.softKeyHeight };
    case 7: case 17: return { w: a.width, h: a.width };
    case 20: return { w: a.width, h: a.actualWidth ? Math.round(a.actualHeight * a.width / a.actualWidth) : a.actualHeight };
    case 27: return objectSize(project, getObj(project, a.value), depth + 1);
    case 43: return objectSize(project, getObj(project, a.defaultObject), depth + 1);
    case 34: return { w: a.width * Math.floor(s.maskWidth / 2), h: a.height * Math.floor(s.maskHeight / 6) };
    case 36: return { w: a.viewportWidth, h: a.viewportHeight };
    default: return 'width' in a ? { w: a.width, h: a.height ?? a.width } : { w: 0, h: 0 };
  }
}

export function isResizable(type) {
  return [3, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 37, 44, 48].includes(type);
}

export function setSize(obj, w, h) {
  const a = obj.attrs;
  w = Math.max(0, Math.round(w)); h = Math.max(0, Math.round(h));
  if (obj.type === 7 || obj.type === 17 || obj.type === 20) { a.width = w; return; }
  if (obj.type === 16 && a.width && a.height) {
    const sx = w / a.width, sy = h / a.height;
    a.points = a.points.map((p) => ({ x: Math.round(p.x * sx), y: Math.round(p.y * sy) }));
  }
  a.width = w; a.height = h;
}

// --- Validation ---------------------------------------------------------------------------

export function validate(project) {
  const issues = [];
  const v = project.vtVersion;
  const add = (level, id, msg) => issues.push({ level, id, msg });
  const objs = Object.values(project.objects);
  const ws = objs.filter((o) => o.type === 0);
  if (ws.length !== 1) add('error', ws[1]?.id ?? null, `The pool must contain exactly one Working Set object (found ${ws.length}).`);
  if (!objs.some((o) => o.type === 1)) add('error', null, 'The pool has no Data Mask.');
  const referenced = new Set();

  for (const o of objs) {
    const def = OBJECT_TYPES[o.type];
    if (!def) { add('error', o.id, `Unknown object type ${o.type}.`); continue; }
    if (def.v > v) add('error', o.id, `${def.name} requires VT version ${def.v} or later (target is ${v}).`);
    if (def.legacy && v >= 3) add('warning', o.id, `${def.name} is deprecated from VT version 3; use the Type 2 auxiliary objects.`);

    for (const fl of dataFields(o.type)) {
      const val = o.attrs[fl.k];
      if (fl.t === 'packed' && fl.parts) for (const part of fl.parts) {
        const pv = (val >> part.shift) & ((1 << part.width) - 1);
        if (pv && part.v && part.v > v) add('warning', o.id, `"${fl.label}: ${part.label}" needs VT version ${part.v}+.`);
      }
      if (fl.t === 'enum' && fl.options && !fl.options.some((op) => op.v === val)) add('warning', o.id, `${fl.label} has non-standard value ${val}.`);
      if (fl.t === 'enum' && fl.options) { const op = fl.options.find((x) => x.v === val); if (op?.vv > v) add('warning', o.id, `${fl.label} "${op.l}" needs VT version ${op.vv}+.`); }
      if (fl.t === 'pstr' && !fl.auto && (o.attrs[fl.k] ?? '').length > (o.attrs.length ?? 0)) add('warning', o.id, `Text is longer than its Length (${o.attrs.length}); it will be truncated.`);
      if (fl.t === 'pstr' && fl.lenSize === 1 && (o.attrs.length ?? (val ?? '').length) > 255) add('error', o.id, 'Length must be 255 or less.');
      if (fl.t === 'macros') for (const m of val) if (m.macro > 255) add('error', o.id, `Macro ${m.macro} is referenced from an event list but event lists hold 8 bit macro IDs (0-255).`);
    }

    for (const r of refsOf(o)) {
      referenced.add(r.id);
      const t = getObj(project, r.id);
      if (!t) { add('error', o.id, `Reference "${r.label}" points to missing object ${r.id}.`); continue; }
      if (r.kind === 'ref') {
        const fl = dataFields(o.type).find((x) => x.k === r.key);
        if (fl.types && !fl.types.includes(t.type) && !(t.type === 27)) add('error', o.id, `${fl.label} must be a ${fl.types.map(typeName).join(' / ')}, not ${typeName(t.type)}.`);
      }
      if (r.kind === 'macro' && t.type !== 28) add('error', o.id, `Event macro ${r.id} is a ${typeName(t.type)}, not a Macro.`);
      if (r.kind === 'child' && def.childTypes && !def.childTypes.includes(t.type)) add('warning', o.id, `${typeName(t.type)} ${t.id} is not an allowed child of a ${def.name}.`);
      if (r.kind === 'list' && (o.type === 4 || o.type === 35) && ![5, 27, 43].includes(t.type)) add('error', o.id, `Soft key masks can only contain Keys or Object Pointers (found ${typeName(t.type)} ${t.id}).`);
    }

    // Layout checks
    if (o.attrs.children && def.size !== 'designator') {
      const ps = objectSize(project, o);
      if (ps.w && ps.h) for (const c of o.attrs.children) {
        const co = getObj(project, c.id);
        if (!co) continue;
        const cs = objectSize(project, co);
        if (c.x < 0 || c.y < 0 || c.x + cs.w > ps.w || c.y + cs.h > ps.h) add('warning', o.id, `${objLabel(project, c.id)} at (${c.x}, ${c.y}) is outside the ${ps.w}x${ps.h} area and will be clipped.`);
      }
    }
    if (o.type === 4 && o.attrs.objects.length > 64) add('error', o.id, 'A soft key mask may contain at most 64 keys.');
    if ((o.type === 4) && o.attrs.objects.length > project.settings.softKeyCount) add('info', o.id, `${o.attrs.objects.length} keys, but the preview VT shows ${project.settings.softKeyCount} per page; the VT will page them.`);
    if (o.type === 20) {
      const data = fromBase64(o.attrs.data);
      if (!data.length) add('warning', o.id, 'Picture has no image data. Use "Import image".');
    }
    if (o.type === 28) {
      for (const c of o.attrs.commands) {
        const cd = COMMAND_BY_CODE[c[0]];
        if (cd?.v > v) add('warning', o.id, `Command ${cd.name} needs VT version ${cd.v}+.`);
      }
      if (o.id > 255 && v < 5) add('warning', o.id, 'Macro IDs above 255 need VT version 5+ and cannot be used in event lists.');
    }
    if (o.type === 0) {
      const am = getObj(project, o.attrs.activeMask);
      if (!am) add('error', o.id, 'Working Set has no active mask.');
    }
    if ((o.type === 9) && o.attrs.minValue > o.attrs.maxValue) add('error', o.id, 'Minimum value is greater than maximum.');
    if ((o.type === 10 || o.type === 37) && o.attrs.items.length && o.attrs.value !== 255 && o.attrs.value >= o.attrs.items.length) add('warning', o.id, 'Selected index is past the end of the list.');
    try { encodeObject(o); } catch (e) { add('error', o.id, e.message); }
  }

  for (const o of objs) {
    if (o.type === 0 || referenced.has(o.id)) continue;
    if ([1, 2, 34, 4, 35, 29, 30, 31, 32, 41, 42, 47].includes(o.type)) continue;
    add('info', o.id, `${objLabel(project, o.id)} is not used by any other object.`);
  }
  const order = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.level] - order[b.level]);
}

// Build a starter pool: working set, data mask, soft key mask with one key, and a title.
export function starterProject() {
  const p = emptyProject();
  const ws = createObject(p, 0, { name: 'WorkingSet' });
  const fa = createObject(p, 23, { name: 'FontNormal' });
  fa.attrs.fontSize = 3;
  const faBig = createObject(p, 23, { name: 'FontTitle' });
  faBig.attrs.fontSize = 5; faBig.attrs.fontStyle = 1;
  createObject(p, 24, { name: 'LineBlack' });
  createObject(p, 25, { name: 'FillGrey' });
  const dm = createObject(p, 1, { name: 'MainMask' });
  ws.attrs.activeMask = dm.id;
  const skm = createObject(p, 4, { name: 'MainSoftKeys' });
  dm.attrs.softKeyMask = skm.id;
  const key = createObject(p, 5, { name: 'KeyStart' });
  skm.attrs.objects.push(key.id);
  const keyText = createObject(p, 11, { name: 'KeyStartText' });
  Object.assign(keyText.attrs, { width: 70, height: 24, value: 'Start', length: 5, fontAttributes: fa.id, justification: 1, options: 1 });
  addChild(p, key.id, keyText.id, 5, 28);
  const title = createObject(p, 11, { name: 'Title' });
  Object.assign(title.attrs, { width: 440, height: 30, value: 'My Implement', length: 20, fontAttributes: faBig.id, justification: 1, backgroundColour: 15, options: 0 });
  faBig.attrs.fontColour = 1;
  addChild(p, dm.id, title.id, 20, 10);
  const wsText = createObject(p, 11, { name: 'WsName' });
  Object.assign(wsText.attrs, { width: 76, height: 20, value: 'Impl', length: 4, fontAttributes: fa.id, justification: 1 | 4, options: 1 });
  addChild(p, ws.id, wsText.id, 2, 30);
  return p;
}

export { MASK_CHILD_TYPES };
