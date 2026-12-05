// Layout canvas: renders the current mask and handles select / drag / resize / drop.
import { app } from './state.js';
import { Renderer } from './render.js';
import { getObj, objectSize, isResizable, setSize, addChild, objLabel, childListKey } from './pool.js';
import { OBJECT_TYPES, typeName, NULL_ID } from './schema.js';

const PAD = 24;
const ROOT_TYPES = [0, 1, 2, 4, 34, 35, 29, 30, 31, 32];
let canvas, ctx, wrap, hits = [], layout = null, drag = null, lastSel = null;

export function initCanvas() {
  canvas = document.getElementById('canvas');
  wrap = document.getElementById('canvasWrap');
  ctx = canvas.getContext('2d');
  app.views.canvas = render;
  canvas.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  canvas.addEventListener('dblclick', onDbl);
  wrap.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(app.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
  }, { passive: false });
  wrap.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/vt-id')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  wrap.addEventListener('drop', onDrop);
  canvas.addEventListener('mousemove', (e) => {
    const p = toLocal(e);
    document.getElementById('cursorPos').textContent = layout && p.x >= 0 && p.y >= 0 ? `x ${Math.floor(p.x)}  y ${Math.floor(p.y)}` : '';
  });
  canvas.addEventListener('mouseleave', () => { document.getElementById('cursorPos').textContent = ''; });

  document.getElementById('zoomIn').onclick = () => setZoom(app.zoom * 1.25);
  document.getElementById('zoomOut').onclick = () => setZoom(app.zoom / 1.25);
  document.getElementById('zoomFit').onclick = fit;
  document.getElementById('showGrid').onchange = (e) => { app.showGrid = e.target.checked; render(); };
  document.getElementById('showHelpers').onchange = (e) => { app.showHelpers = e.target.checked; render(); };
  document.getElementById('snapSize').onchange = (e) => { app.snap = +e.target.value; render(); };
  document.getElementById('viewSelect').onchange = (e) => { app.view = +e.target.value; app.skPage = 0; lastSel = app.sel?.id; render(); requestAnimationFrame(fit); };
  new ResizeObserver(() => { if (!app._fitted && layout) { app._fitted = true; fit(); } }).observe(wrap);
}

export function setZoom(z) {
  app.zoom = Math.min(8, Math.max(0.1, z));
  render();
}

export function fit() {
  if (!layout) return;
  const z = Math.min((wrap.clientWidth - PAD * 2 - 4) / layout.w, (wrap.clientHeight - PAD * 2 - 4) / layout.h);
  setZoom(Math.max(0.1, Math.min(4, Math.floor(z * 20) / 20)));
}

// Objects reachable (drawn) from a root.
function reachable(p, rootId) {
  const seen = new Set();
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    const o = getObj(p, id);
    if (!o) continue;
    seen.add(id);
    const a = o.attrs;
    a.children?.forEach((c) => stack.push(c.id));
    if (o.type === 4 || o.type === 35) a.objects.forEach((x) => stack.push(x));
    a.items?.forEach((x) => stack.push(x));
    if (o.type === 27) stack.push(a.value);
    if (o.type === 43) stack.push(a.defaultObject);
    if ((o.type === 1 || o.type === 2) && a.softKeyMask !== NULL_ID) stack.push(a.softKeyMask);
  }
  return seen;
}

function ensureView() {
  const p = app.project;
  const sel = app.sel?.id;
  if (sel === lastSel && getObj(p, app.view)) return;
  lastSel = sel;
  const o = getObj(p, sel);
  if (!o) { if (!getObj(p, app.view)) app.view = Object.values(p.objects).find((x) => x.type === 1)?.id ?? null; return; }
  if (ROOT_TYPES.includes(o.type) && o.type !== 4) { if (app.view !== o.id) { app.view = o.id; app.skPage = 0; } return; }
  if (getObj(p, app.view) && reachable(p, app.view).has(sel)) {
    if (o.type === 4 && OBJECT_TYPES[getObj(p, app.view).type].size !== 'mask') app.view = o.id;
    return;
  }
  if (!OBJECT_TYPES[o.type].size) return; // non-visual: keep current view
  const roots = Object.values(p.objects).filter((x) => [1, 2, 34, 0, 29, 30, 31, 32].includes(x.type)).sort((a, b) => a.type - b.type || a.id - b.id);
  const ws = Object.values(p.objects).find((x) => x.type === 0);
  if (ws) { const am = roots.findIndex((r) => r.id === ws.attrs.activeMask); if (am > 0) roots.unshift(roots.splice(am, 1)[0]); }
  const root = roots.find((r) => reachable(p, r.id).has(sel));
  app.view = root ? root.id : (o.type === 4 ? o.id : sel);
  app.skPage = 0;
}

function viewLayout(r) {
  const p = app.project, s = p.settings;
  const root = getObj(p, app.view);
  if (!root) return null;
  if (root.type === 1 || root.type === 2) {
    const skm = getObj(p, root.attrs.softKeyMask);
    const perCol = Math.ceil(s.softKeyCount / s.softKeyColumns);
    const skW = s.softKeyColumns * (s.softKeyWidth + 4) + 4;
    const skH = Math.max(s.maskHeight, perCol * (s.softKeyHeight + 4) + 4);
    return {
      w: s.maskWidth + 10 + skW, h: Math.max(s.maskHeight, skH), root,
      draw: () => { r.draw(ctx, root.id, 0, 0); r.drawSoftKeys(ctx, skm?.id ?? NULL_ID, s.maskWidth + 10, 0, s, app.skPage); },
      areas: [{ x: 0, y: 0, w: s.maskWidth, h: s.maskHeight }],
      pages: skm ? Math.ceil(skm.attrs.objects.length / s.softKeyCount) : 1,
    };
  }
  if (root.type === 4 || root.type === 35) {
    const perCol = Math.ceil(s.softKeyCount / s.softKeyColumns);
    const w = s.softKeyColumns * (s.softKeyWidth + 4) + 4, h = Math.max(s.maskHeight, perCol * (s.softKeyHeight + 4) + 4);
    return { w, h, root, draw: () => r.drawSoftKeys(ctx, root.id, 0, 0, s, app.skPage), areas: [], pages: Math.ceil(root.attrs.objects.length / s.softKeyCount) || 1 };
  }
  const size = objectSize(p, root);
  const w = Math.max(size.w, 16), h = Math.max(size.h, 16);
  return { w, h, root, draw: () => r.draw(ctx, root.id, 0, 0), areas: [{ x: 0, y: 0, w: size.w, h: size.h }], pages: 1 };
}

export function render() {
  if (!canvas) return;
  ensureView();
  updateViewSelect();
  const p = app.project;
  const r = new Renderer(p, { editor: app.showHelpers });
  layout = viewLayout(r);
  const hint = document.getElementById('emptyHint');
  if (!layout) {
    canvas.width = canvas.height = 0;
    hint.hidden = false; hint.textContent = 'Nothing to show. Add a Data Mask with ＋ Add.';
    hits = []; return;
  }
  hint.hidden = true;
  const dpr = window.devicePixelRatio || 1, z = app.zoom;
  const cw = Math.ceil(layout.w * z + PAD * 2), ch = Math.ceil(layout.h * z + PAD * 2);
  canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
  canvas.width = Math.ceil(cw * dpr); canvas.height = Math.ceil(ch * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.setTransform(dpr * z, 0, 0, dpr * z, PAD * dpr, PAD * dpr);
  ctx.imageSmoothingEnabled = z < 1;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 8 / z;
  for (const a of layout.areas) { ctx.fillStyle = '#fff'; ctx.fillRect(a.x, a.y, a.w, a.h); }
  ctx.restore();
  layout.draw();
  hits = r.hits;
  drawGrid();
  drawSelection();
  updatePager();
  document.getElementById('zoomLabel').textContent = Math.round(z * 100) + '%';
}

function drawGrid() {
  const g = Math.max(app.snap, 10), z = app.zoom;
  if (!app.showGrid || g * z < 6) return;
  ctx.save();
  ctx.lineWidth = 1 / z;
  for (const a of layout.areas) {
    for (let x = g; x < a.w; x += g) { ctx.strokeStyle = x % (g * 5) ? 'rgba(0,0,0,0.06)' : 'rgba(0,0,0,0.13)'; ctx.beginPath(); ctx.moveTo(a.x + x, a.y); ctx.lineTo(a.x + x, a.y + a.h); ctx.stroke(); }
    for (let y = g; y < a.h; y += g) { ctx.strokeStyle = y % (g * 5) ? 'rgba(0,0,0,0.06)' : 'rgba(0,0,0,0.13)'; ctx.beginPath(); ctx.moveTo(a.x, a.y + y); ctx.lineTo(a.x + a.w, a.y + y); ctx.stroke(); }
  }
  ctx.restore();
}

function primaryHit() {
  const s = app.sel;
  if (!s) return null;
  const same = hits.filter((h) => h.id === s.id);
  return same.find((h) => h.parentId === s.parentId && h.index === s.index) ?? same[0] ?? null;
}

function drawSelection() {
  const s = app.sel;
  if (!s) return;
  const z = app.zoom;
  const prim = primaryHit();
  ctx.save();
  ctx.lineWidth = 2 / z;
  for (const h of hits) {
    if (h.id !== s.id) continue;
    ctx.strokeStyle = '#ff7a00';
    ctx.setLineDash(h === prim ? [] : [4 / z, 3 / z]);
    ctx.strokeRect(h.x - 1 / z, h.y - 1 / z, Math.max(h.w, 2) + 2 / z, Math.max(h.h, 2) + 2 / z);
  }
  if (prim && isResizable(getObj(app.project, prim.id)?.type) && prim.movable) {
    const hs = 8 / z;
    ctx.setLineDash([]);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ff7a00';
    ctx.fillRect(prim.x + prim.w - hs / 2, prim.y + prim.h - hs / 2, hs, hs);
    ctx.strokeRect(prim.x + prim.w - hs / 2, prim.y + prim.h - hs / 2, hs, hs);
  }
  // Parent outline for context
  if (prim?.parentId !== null && prim?.parentId !== undefined) {
    const ph = hits.find((h) => h.id === prim.parentId && h.depth === prim.depth - 1 && prim.x >= h.x && prim.y >= h.y);
    if (ph && ph.depth > 0) { ctx.strokeStyle = 'rgba(37,99,235,0.6)'; ctx.setLineDash([2 / z, 2 / z]); ctx.lineWidth = 1 / z; ctx.strokeRect(ph.x, ph.y, ph.w, ph.h); }
  }
  ctx.restore();
}

function toLocal(e) {
  const rc = canvas.getBoundingClientRect();
  return { x: (e.clientX - rc.left - PAD) / app.zoom, y: (e.clientY - rc.top - PAD) / app.zoom };
}

function hitAt(pt, filter = () => true) {
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (h.hidden && !app.showHelpers) continue;
    if (pt.x >= h.x && pt.y >= h.y && pt.x < h.x + Math.max(h.w, 3) && pt.y < h.y + Math.max(h.h, 3) && filter(h)) return h;
  }
  return null;
}

const snapV = (v) => (app.snap > 1 ? Math.round(v / app.snap) * app.snap : Math.round(v));

function onDown(e) {
  if (e.button !== 0) return;
  const pt = toLocal(e);
  const prim = primaryHit();
  const hs = 8 / app.zoom;
  if (prim && prim.movable && isResizable(getObj(app.project, prim.id)?.type) && Math.abs(pt.x - (prim.x + prim.w)) <= hs && Math.abs(pt.y - (prim.y + prim.h)) <= hs) {
    const o = getObj(app.project, prim.id);
    drag = { mode: 'resize', start: pt, w: prim.w, h: prim.h, id: o.id, began: false };
    e.preventDefault();
    return;
  }
  let h = hitAt(pt);
  if (h && e.altKey && h.parentId !== null) {
    const parent = hits.find((x) => x.id === h.parentId && x.depth === h.depth - 1 && pt.x >= x.x && pt.y >= x.y && pt.x < x.x + x.w && pt.y < x.y + x.h);
    if (parent) h = parent;
  }
  if (!h) { app.select(layout?.root ? { id: layout.root.id } : null); return; }
  app.select({ id: h.id, parentId: h.parentId, index: h.index });
  const parent = getObj(app.project, h.parentId);
  if (h.movable && parent && parent.attrs.children?.[h.index]) {
    const c = parent.attrs.children[h.index];
    drag = { mode: 'move', start: pt, ox: c.x, oy: c.y, parentId: h.parentId, index: h.index, began: false };
    e.preventDefault();
  }
}

function onMove(e) {
  if (!drag) return;
  const pt = toLocal(e);
  const dx = pt.x - drag.start.x, dy = pt.y - drag.start.y;
  if (!drag.began) {
    if (Math.abs(dx) * app.zoom < 3 && Math.abs(dy) * app.zoom < 3) return;
    app.begin(); drag.began = true;
  }
  const p = app.project;
  if (drag.mode === 'move') {
    const c = getObj(p, drag.parentId).attrs.children[drag.index];
    c.x = e.shiftKey ? Math.round(drag.ox + dx) : snapV(drag.ox + dx);
    c.y = e.shiftKey ? Math.round(drag.oy + dy) : snapV(drag.oy + dy);
    document.getElementById('cursorPos').textContent = `x ${c.x}  y ${c.y}`;
  } else {
    const o = getObj(p, drag.id);
    const w = Math.max(1, e.shiftKey ? drag.w + dx : snapV(drag.w + dx));
    const h = Math.max(1, e.shiftKey ? drag.h + dy : snapV(drag.h + dy));
    setSize(o, w, h);
    document.getElementById('cursorPos').textContent = `w ${Math.round(w)}  h ${Math.round(h)}`;
  }
  render();
}

function onUp() {
  if (drag?.began) app.changed();
  drag = null;
}

function onDbl(e) {
  const h = hitAt(toLocal(e));
  if (!h) return;
  const o = getObj(app.project, h.id);
  // Double-click a pointer/list item to jump to its target; a container to open it alone.
  if (o && (o.type === 3 || o.type === 4) && h.depth > 0) { app.view = o.id; lastSel = o.id; app.select({ id: o.id }); fit(); }
}

function onDrop(e) {
  e.preventDefault();
  const id = +e.dataTransfer.getData('text/vt-id');
  const o = getObj(app.project, id);
  if (!o || !layout) return;
  const pt = toLocal(e);
  const p = app.project;
  if (o.type === 5) {
    const skm = layout.root.type === 4 ? layout.root : getObj(p, layout.root.attrs.softKeyMask);
    if (skm) { app.edit(() => skm.attrs.objects.push(id)); app.select({ id, parentId: skm.id, index: skm.attrs.objects.length - 1 }); }
    return;
  }
  const target = hitAt(pt, (h) => {
    const t = getObj(p, h.id);
    return t && childListKey(t.type) === 'children' && OBJECT_TYPES[t.type].childTypes?.includes(o.type) && !reachable(p, id).has(h.id) && !h.hidden;
  });
  if (!target) { app.toast(`A ${typeName(o.type)} can't be placed here.`); return; }
  const x = snapV(pt.x - target.x), y = snapV(pt.y - target.y);
  app.edit(() => addChild(p, target.id, id, x, y));
  const parent = getObj(p, target.id);
  app.select({ id, parentId: target.id, index: parent.attrs.children.length - 1 });
  app.toast(`Placed ${objLabel(p, id)} in ${objLabel(p, target.id)}`);
}

function updateViewSelect() {
  const sel = document.getElementById('viewSelect');
  const p = app.project;
  const roots = Object.values(p.objects).filter((o) => ROOT_TYPES.includes(o.type)).sort((a, b) => a.type - b.type || a.id - b.id);
  const cur = getObj(p, app.view);
  const list = cur && !roots.includes(cur) ? [...roots, cur] : roots;
  const html = list.map((o) => `<option value="${o.id}">${typeName(o.type)}: ${esc(o.name || o.id)}</option>`).join('');
  if (sel._html !== html) { sel.innerHTML = html; sel._html = html; }
  sel.value = app.view ?? '';
}

function updatePager() {
  const el = document.getElementById('skPager');
  const n = layout?.pages ?? 1;
  if (n <= 1) { el.innerHTML = ''; app.skPage = 0; return; }
  el.innerHTML = `<span class="sep"></span>Keys page <button id="skPrev">‹</button> ${app.skPage + 1}/${n} <button id="skNext">›</button>`;
  el.querySelector('#skPrev').onclick = () => { app.skPage = (app.skPage + n - 1) % n; render(); };
  el.querySelector('#skNext').onclick = () => { app.skPage = (app.skPage + 1) % n; render(); };
}

export function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
