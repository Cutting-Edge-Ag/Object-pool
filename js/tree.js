// Left panel: layout hierarchy plus every object grouped by category.
import { app } from './state.js';
import { OBJECT_TYPES, CATEGORIES, typeName, NULL_ID } from './schema.js';
import { getObj } from './pool.js';
import { esc } from './canvas.js';

const ROOT_ORDER = [0, 1, 2, 34, 4, 35, 31, 32, 29, 30];
let treeEl, search = '';

export function initTree() {
  treeEl = document.getElementById('tree');
  app.views.tree = render;
  app.views.reveal = reveal;
  document.getElementById('treeSearch').addEventListener('input', (e) => { search = e.target.value.trim().toLowerCase(); render(); });
  treeEl.addEventListener('click', (e) => {
    const n = e.target.closest('.node');
    if (!n) return;
    if (e.target.classList.contains('twisty') && n.dataset.key) {
      const k = n.dataset.key;
      if (app.expanded.has(k)) app.expanded.delete(k); else app.expanded.add(k);
      render();
      return;
    }
    if (n.dataset.group) { const k = n.dataset.key; if (app.expanded.has(k)) app.expanded.delete(k); else app.expanded.add(k); render(); return; }
    const id = +n.dataset.id;
    app.select({ id, parentId: n.dataset.parent === '' ? null : +n.dataset.parent, index: n.dataset.index === '' ? null : +n.dataset.index }, { reveal: false });
  });
  treeEl.addEventListener('dragstart', (e) => {
    const n = e.target.closest('.node');
    if (!n?.dataset.id) return;
    e.dataTransfer.setData('text/vt-id', n.dataset.id);
    e.dataTransfer.effectAllowed = 'copy';
  });
}

// Expand the path to an object so it is visible.
function reveal(id) {
  const p = app.project;
  const o = getObj(p, id);
  if (!o) return;
  app.expanded.add(`cat:${OBJECT_TYPES[o.type]?.cat}`);
  app.expanded.add(`type:${o.type}`);
  // Walk parents in the layout tree
  const parentMap = new Map();
  for (const x of Object.values(p.objects)) {
    const kids = [...(x.attrs.children?.map((c) => c.id) ?? []), ...((x.type === 4 || x.type === 35) ? x.attrs.objects : []), ...(x.attrs.items ?? [])];
    if (x.type === 1 || x.type === 2) kids.push(x.attrs.softKeyMask);
    for (const k of kids) if (!parentMap.has(k)) parentMap.set(k, x.id);
  }
  const chain = [];
  let cur = id, guard = 0;
  while (parentMap.has(cur) && guard++ < 50) { cur = parentMap.get(cur); chain.unshift(cur); }
  let key = 'L';
  for (const c of chain) { key += '/' + c; app.expanded.add(key); }
  requestAnimationFrame(() => treeEl.querySelector('.node.selected')?.scrollIntoView({ block: 'nearest' }));
}

function badge(type) {
  const d = OBJECT_TYPES[type];
  return `<span class="badge c-${(d?.cat ?? '').split(' ')[0]}" title="${esc(typeName(type))}">${d?.short ?? '?'}</span>`;
}

function node(o, { key = '', depth = 0, parent = null, index = null, expandable = false, isRef = false, extra = '' }) {
  const s = app.sel;
  const selected = s && s.id === o.id && (s.parentId === parent && s.index === index);
  const other = s && s.id === o.id && !selected;
  const open = app.expanded.has(key);
  const label = o.name || typeName(o.type);
  return `<div class="node${selected ? ' selected' : other ? ' selected-other' : ''}${isRef ? ' ref' : ''}" draggable="true" style="padding-left:${6 + depth * 14}px"
    data-id="${o.id}" data-parent="${parent ?? ''}" data-index="${index ?? ''}" data-key="${esc(key)}" title="${esc(typeName(o.type))} ${o.id}">
    <span class="twisty">${expandable ? (open ? '▾' : '▸') : ''}</span>${badge(o.type)}<span class="name">${esc(label)}${extra}</span><span class="id">${o.id}</span></div>`;
}

function missing(id, depth) {
  return `<div class="node bad" style="padding-left:${6 + depth * 14}px"><span class="twisty"></span><span class="badge">?</span><span class="name">missing ${id}</span></div>`;
}

function kidsOf(o) {
  const a = o.attrs;
  const out = [];
  a.children?.forEach((c, i) => out.push({ id: c.id, parent: o.id, index: i }));
  if (o.type === 4 || o.type === 35) a.objects.forEach((id, i) => out.push({ id, parent: o.id, index: i }));
  if (o.type === 10 || o.type === 37) a.items.forEach((id) => id !== NULL_ID && out.push({ id, parent: o.id, index: null, ref: true }));
  if (o.type === 27 && a.value !== NULL_ID) out.push({ id: a.value, parent: o.id, index: null, ref: true });
  if (o.type === 43 && a.defaultObject !== NULL_ID) out.push({ id: a.defaultObject, parent: o.id, index: null, ref: true });
  if ((o.type === 1 || o.type === 2) && a.softKeyMask !== NULL_ID) out.push({ id: a.softKeyMask, parent: o.id, index: null, ref: true });
  return out;
}

function layoutBranch(p, o, key, depth, parent, index, isRef, ancestors, html) {
  const kids = kidsOf(o);
  const loop = ancestors.has(o.id);
  html.push(node(o, { key, depth, parent, index, expandable: kids.length > 0 && !loop, isRef, extra: loop ? ' ⟲' : '' }));
  if (!kids.length || loop || !app.expanded.has(key)) return;
  ancestors.add(o.id);
  for (const k of kids) {
    const c = getObj(p, k.id);
    if (!c) { html.push(missing(k.id, depth + 1)); continue; }
    layoutBranch(p, c, `${key}/${k.id}`, depth + 1, k.parent, k.index, !!k.ref, ancestors, html);
  }
  ancestors.delete(o.id);
}

function render() {
  const p = app.project;
  const objs = Object.values(p.objects);
  const html = [];
  if (search) {
    const hits = objs.filter((o) => `${o.name} ${o.id} ${typeName(o.type)}`.toLowerCase().includes(search)).sort((a, b) => a.id - b.id);
    html.push(`<div class="section">${hits.length} match${hits.length === 1 ? '' : 'es'}</div>`);
    for (const o of hits) html.push(node(o, {}));
    treeEl.innerHTML = html.join('');
    return;
  }
  html.push('<div class="section">Layout</div>');
  const roots = objs.filter((o) => ROOT_ORDER.includes(o.type)).sort((a, b) => ROOT_ORDER.indexOf(a.type) - ROOT_ORDER.indexOf(b.type) || a.id - b.id);
  if (!roots.length) html.push('<div class="node muted">No masks yet</div>');
  for (const r of roots) layoutBranch(p, r, `L/${r.id}`, 0, null, null, false, new Set(), html);

  html.push('<div class="section">All objects</div>');
  for (const cat of CATEGORIES) {
    const types = Object.entries(OBJECT_TYPES).filter(([, d]) => d.cat === cat).map(([t]) => +t);
    const inCat = objs.filter((o) => types.includes(o.type));
    if (!inCat.length) continue;
    const ck = `cat:${cat}`;
    html.push(`<div class="node" data-group="1" data-key="${ck}"><span class="twisty">${app.expanded.has(ck) ? '▾' : '▸'}</span><span class="name"><b>${cat}</b></span><span class="id">${inCat.length}</span></div>`);
    if (!app.expanded.has(ck)) continue;
    for (const t of types) {
      const list = inCat.filter((o) => o.type === t).sort((a, b) => a.id - b.id);
      if (!list.length) continue;
      const tk = `type:${t}`;
      html.push(`<div class="node" data-group="1" data-key="${tk}" style="padding-left:20px"><span class="twisty">${app.expanded.has(tk) ? '▾' : '▸'}</span>${badge(t)}<span class="name">${esc(typeName(t))}</span><span class="id">${list.length}</span></div>`);
      if (app.expanded.has(tk)) for (const o of list) html.push(node(o, { depth: 2 }));
    }
  }
  treeEl.innerHTML = html.join('');
}
