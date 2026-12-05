// Entry point: toolbar, add menu, file import/export, keyboard shortcuts, validation panel.
import { app } from './state.js';
import { OBJECT_TYPES, CATEGORIES, typeName, NULL_ID } from './schema.js';
import { createObject, getObj, addChild, starterProject, emptyProject, objLabel, childListKey, nextFreeId } from './pool.js';
import { encodePool, decodePool } from './iop.js';
import { initCanvas, fit, esc } from './canvas.js';
import { initTree } from './tree.js';
import { initProps, deleteSelected, duplicateSelected } from './props.js';
import { initDialogs, openPictureDialog } from './dialogs.js';

const $ = (id) => document.getElementById(id);

function download(name, data, mime) {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const fileBase = () => (app.project.name || 'pool').replace(/[^A-Za-z0-9_.-]+/g, '_');

// ---- Adding objects ----------------------------------------------------------------------------

function addTarget(type) {
  const p = app.project;
  const can = (o) => o && OBJECT_TYPES[o.type].childTypes?.includes(type) && childListKey(o.type);
  const s = app.sel;
  const selObj = getObj(p, s?.id);
  if (can(selObj)) return selObj;
  const par = getObj(p, s?.parentId);
  if (can(par)) return par;
  const view = getObj(p, app.view);
  if (type === 5) {
    if (view?.type === 4) return view;
    if (view?.type === 1 || view?.type === 2) return getObj(p, view.attrs.softKeyMask) ?? 'newSkm';
  }
  if (can(view)) return view;
  return null;
}

function addObject(type) {
  const p = app.project;
  let target = addTarget(type);
  let newId, parentId = null, index = null;
  app.edit((pp) => {
    const o = createObject(pp, type);
    newId = o.id;
    const view = getObj(pp, app.view);
    if (target === 'newSkm') {
      const skm = createObject(pp, 4);
      view.attrs.softKeyMask = skm.id;
      target = skm;
    }
    if (target) {
      const t = getObj(pp, target.id);
      if (childListKey(t.type) === 'objects') { t.attrs.objects.push(o.id); index = t.attrs.objects.length - 1; }
      else {
        const n = t.attrs.children.length;
        const off = 10 + (n % 10) * 10;
        addChild(pp, t.id, o.id, off, off);
        index = t.attrs.children.length - 1;
      }
      parentId = t.id;
      if (type === 5) {
        // New keys get a label
        const txt = createObject(pp, 11);
        const s = pp.settings;
        Object.assign(txt.attrs, { width: s.softKeyWidth - 4, height: Math.min(24, s.softKeyHeight), value: `Key ${index + 1}`, length: 8, options: 1, justification: 1 | (pp.vtVersion >= 4 ? 4 : 0) });
        addChild(pp, o.id, txt.id, 2, Math.max(0, Math.round((s.softKeyHeight - 24) / 2)));
      }
    }
    if (type === 4 && (view?.type === 1 || view?.type === 2) && view.attrs.softKeyMask === NULL_ID) view.attrs.softKeyMask = o.id;
    if (type === 1) { const ws = Object.values(pp.objects).find((x) => x.type === 0); if (ws && !getObj(pp, ws.attrs.activeMask)) ws.attrs.activeMask = o.id; }
  });
  app.select({ id: newId, parentId, index });
  const o = getObj(app.project, newId);
  app.toast(`Added ${typeName(type)} ${newId}${parentId !== null ? ` to ${objLabel(p, parentId)}` : ''}`);
  if (type === 20) openPictureDialog(o.id);
}

function openAddMenu() {
  const menu = $('addMenu');
  const ver = app.project.vtVersion;
  const parts = [];
  const sel = getObj(app.project, app.sel?.id);
  parts.push(`<div class="target">Visual objects are added to the selected mask, container, key or button${sel ? ` (selected: ${esc(objLabel(app.project, sel.id))})` : ''}. Version ${ver} objects shown.</div>`);
  for (const cat of CATEGORIES) {
    const types = Object.entries(OBJECT_TYPES).filter(([, d]) => d.cat === cat);
    parts.push(`<div class="cat"><h4>${cat}</h4>`);
    for (const [t, d] of types) {
      if (d.v > ver) { parts.push(`<button disabled title="Needs VT version ${d.v}"><span class="badge">${d.short}</span>${d.name}<span class="vtag">v${d.v}+</span></button>`); continue; }
      if (+t === 0 && Object.values(app.project.objects).some((o) => o.type === 0)) continue;
      parts.push(`<button data-type="${t}"><span class="badge c-${cat.split(' ')[0]}">${d.short}</span>${d.name}${d.legacy ? '<span class="vtag">legacy</span>' : ''}</button>`);
    }
    parts.push('</div>');
  }
  menu.innerHTML = parts.join('');
  const r = $('btnAdd').getBoundingClientRect();
  menu.style.left = r.left + 'px';
  menu.style.top = r.bottom + 4 + 'px';
  menu.hidden = false;
  menu.onclick = (e) => {
    const b = e.target.closest('button[data-type]');
    if (!b) return;
    menu.hidden = true;
    addObject(+b.dataset.type);
  };
  setTimeout(() => document.addEventListener('mousedown', function close(ev) {
    if (!menu.contains(ev.target)) { menu.hidden = true; document.removeEventListener('mousedown', close); }
  }), 0);
}

// ---- Files --------------------------------------------------------------------------------------

async function openFile(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const isJson = /\.json$/i.test(file.name) || buf[0] === 0x7B;
  try {
    if (isJson) {
      const p = JSON.parse(new TextDecoder().decode(buf));
      if (!p.objects) throw new Error('Not an object pool project file');
      app.load(p);
    } else {
      const objs = decodePool(buf);
      const p = emptyProject();
      p.name = file.name.replace(/\.[^.]+$/, '');
      let maxV = 2;
      for (const o of objs) {
        if (p.objects[o.id]) throw new Error(`Duplicate object ID ${o.id}`);
        p.objects[o.id] = { id: o.id, type: o.type, name: `${typeName(o.type).replace(/[^A-Za-z]/g, '')}_${o.id}`, attrs: o.attrs };
        maxV = Math.max(maxV, OBJECT_TYPES[o.type].v);
      }
      p.vtVersion = Math.max(maxV, 4);
      app.load(p);
    }
    $('projectName').value = app.project.name;
    app.toast(`Opened ${file.name}: ${Object.keys(app.project.objects).length} objects`);
    requestAnimationFrame(fit);
  } catch (e) {
    app.toast(`Could not open ${file.name}: ${e.message}`, 6000);
    console.error(e);
  }
}

function exportIop() {
  const errors = app.issues.filter((i) => i.level === 'error');
  if (errors.length && !confirm(`The pool has ${errors.length} error(s). A VT will probably reject it.\n\nFirst: ${errors[0].msg}\n\nExport anyway?`)) { showIssues(true); return; }
  try {
    const bytes = encodePool(app.project);
    download(`${fileBase()}.iop`, bytes, 'application/octet-stream');
    app.toast(`Exported ${Object.keys(app.project.objects).length} objects, ${bytes.length.toLocaleString()} bytes`);
  } catch (e) { app.toast('Export failed: ' + e.message, 6000); }
}

function exportHeader() {
  const p = app.project;
  const guard = fileBase().toUpperCase().replace(/[^A-Z0-9]/g, '_') + '_H';
  const lines = [`// Object IDs for ${p.name} (ISO 11783-6 VT object pool, VT version ${p.vtVersion})`, `// Generated by the ISOBUS VT Object Pool Editor`, `#ifndef ${guard}`, `#define ${guard}`, ''];
  const used = new Set();
  const objs = Object.values(p.objects).sort((a, b) => a.type - b.type || a.id - b.id);
  let lastType = -1;
  for (const o of objs) {
    if (o.type !== lastType) { lines.push(`\n// ${typeName(o.type)}`); lastType = o.type; }
    let n = (o.name || `${OBJECT_TYPES[o.type].short}_${o.id}`).replace(/[^A-Za-z0-9_]/g, '_');
    if (/^\d/.test(n)) n = '_' + n;
    while (used.has(n)) n += `_${o.id}`;
    used.add(n);
    lines.push(`#define ${n.padEnd(32)} ${o.id}`);
  }
  lines.push('', `#endif // ${guard}`, '');
  download(`${fileBase()}.h`, lines.join('\n'), 'text/x-c');
}

// ---- Validation panel ---------------------------------------------------------------------------

function renderIssues() {
  const btn = $('btnIssues');
  const iss = app.issues;
  const e = iss.filter((i) => i.level === 'error').length, w = iss.filter((i) => i.level === 'warning').length;
  btn.className = 'issues-btn ' + (e ? 'err' : w ? 'warn' : 'ok');
  btn.textContent = e || w ? `${e ? `${e} error${e > 1 ? 's' : ''}` : ''}${e && w ? ' · ' : ''}${w ? `${w} warning${w > 1 ? 's' : ''}` : ''}` : '✓ Pool is valid';
  const list = $('issuesList');
  list.innerHTML = iss.length ? iss.map((i, k) => `<li data-k="${k}"><span class="lvl ${i.level}">${i.level}</span><span>${i.id !== null && i.id !== undefined ? `<b>${esc(objLabel(app.project, i.id))}</b>: ` : ''}${esc(i.msg)}</span></li>`).join('') : '<li class="muted">No problems found.</li>';
}

function showIssues(force) {
  const panel = $('issuesPanel');
  panel.hidden = force ? false : !panel.hidden;
}

function renderToolbar() {
  $('btnUndo').disabled = !app.undoStack.length;
  $('btnRedo').disabled = !app.redoStack.length;
  $('vtVersion').value = app.project.vtVersion;
  if (document.activeElement !== $('projectName')) $('projectName').value = app.project.name;
}

// ---- Keyboard -------------------------------------------------------------------------------------

function onKey(e) {
  const tag = e.target.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) app.redo(); else app.undo(); return; }
  if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); app.redo(); return; }
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); $('btnSave').click(); return; }
  if (typing || document.querySelector('dialog[open]')) return;
  const s = app.sel;
  if ((e.key === 'Delete' || e.key === 'Backspace') && s) { e.preventDefault(); deleteSelected(false); return; }
  if (mod && e.key.toLowerCase() === 'd' && s) { e.preventDefault(); duplicateSelected(); return; }
  if (mod && e.key.toLowerCase() === 'c' && s) { app.clipboard = s.id; app.toast('Copied ' + objLabel(app.project, s.id)); return; }
  if (mod && e.key.toLowerCase() === 'v' && app.clipboard !== null) { pasteClipboard(); return; }
  if (e.key === 'Escape') { const par = getObj(app.project, s?.parentId); if (par) app.select({ id: par.id }); return; }
  if (e.key.startsWith('Arrow') && s) {
    const parent = getObj(app.project, s.parentId);
    const c = parent?.attrs.children?.[s.index];
    if (!c) return;
    e.preventDefault();
    const d = e.shiftKey ? 10 : 1;
    app.edit((p) => {
      const cc = getObj(p, s.parentId).attrs.children[s.index];
      if (e.key === 'ArrowLeft') cc.x -= d; if (e.key === 'ArrowRight') cc.x += d;
      if (e.key === 'ArrowUp') cc.y -= d; if (e.key === 'ArrowDown') cc.y += d;
    });
  }
}

function pasteClipboard() {
  const src = getObj(app.project, app.clipboard);
  if (!src) return;
  const target = addTarget(src.type);
  let newId, idx = null;
  app.edit((p) => {
    // Deep copy so the pasted object can be edited independently.
    const copyOf = (id) => {
      const o = getObj(p, id);
      const n = { id: nextFreeId(p, o.type), type: o.type, name: o.name ? `${o.name}_copy` : '', attrs: structuredClone(o.attrs) };
      p.objects[n.id] = n;
      if (n.attrs.children) n.attrs.children = n.attrs.children.map((c) => ({ ...c, id: getObj(p, c.id) ? copyOf(c.id) : c.id }));
      return n.id;
    };
    newId = copyOf(src.id);
    if (target && target !== 'newSkm') {
      const t = getObj(p, target.id);
      if (childListKey(t.type) === 'objects') { t.attrs.objects.push(newId); idx = t.attrs.objects.length - 1; }
      else { addChild(p, t.id, newId, 10, 10); idx = t.attrs.children.length - 1; }
    }
  });
  app.select({ id: newId, parentId: idx !== null ? target.id : null, index: idx });
}

// ---- Startup ------------------------------------------------------------------------------------

function init() {
  initCanvas();
  initTree();
  initProps();
  initDialogs();
  app.views.issues = renderIssues;
  app.views.toolbar = renderToolbar;
  app.init();
  const ws = Object.values(app.project.objects).find((o) => o.type === 0);
  if (ws) { app.expanded.add(`L/${ws.attrs.activeMask}`); app.expanded.add(`L/${ws.id}`); }
  app.refresh();

  $('btnAdd').onclick = openAddMenu;
  $('btnUndo').onclick = () => app.undo();
  $('btnRedo').onclick = () => app.redo();
  $('vtVersion').onchange = (e) => app.edit((p) => { p.vtVersion = +e.target.value; });
  $('projectName').onchange = (e) => app.edit((p) => { p.name = e.target.value.trim() || 'Untitled pool'; });
  $('btnNew').onclick = () => {
    if (!confirm('Start a new object pool? Unsaved changes in the current pool will be lost (Save first if needed).')) return;
    const p = starterProject();
    p.vtVersion = app.project.vtVersion;
    p.settings = { ...app.project.settings };
    app.load(p);
    requestAnimationFrame(fit);
  };
  $('btnOpen').onclick = () => $('fileOpen').click();
  $('fileOpen').onchange = (e) => { if (e.target.files[0]) openFile(e.target.files[0]); e.target.value = ''; };
  $('btnSave').onclick = () => download(`${fileBase()}.json`, JSON.stringify(app.project, null, 1), 'application/json');
  $('btnExport').onclick = exportIop;
  $('btnHeader').onclick = exportHeader;
  $('btnIssues').onclick = () => showIssues();
  $('issuesClose').onclick = () => { $('issuesPanel').hidden = true; };
  $('issuesList').onclick = (e) => {
    const li = e.target.closest('li[data-k]');
    if (!li) return;
    const iss = app.issues[+li.dataset.k];
    if (iss?.id !== null && iss?.id !== undefined) app.select({ id: iss.id });
  };
  document.addEventListener('keydown', onKey);
  document.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    openFile(e.dataTransfer.files[0]);
  });
  if (!localStorage.getItem('isobus-vt-pool-editor:seenHelp')) {
    localStorage.setItem('isobus-vt-pool-editor:seenHelp', '1');
    $('helpDlg').showModal();
  }
}

init();
