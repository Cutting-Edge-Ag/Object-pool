// Shared editor state, undo/redo and change notification.
import { starterProject, validate, DEFAULT_SETTINGS, getObj } from './pool.js';

const STORE_KEY = 'isobus-vt-pool-editor:project';

export const app = {
  project: null,
  sel: null, // {id, parentId, index}
  view: null, // id of mask/object shown on the canvas
  zoom: 1,
  snap: 10,
  showGrid: true,
  showHelpers: true,
  skPage: 0,
  expanded: new Set(),
  issues: [],
  undoStack: [],
  redoStack: [],
  views: {}, // render callbacks: tree, props, canvas, issues, toolbar
  clipboard: null,

  init() {
    let p = null;
    try { const s = localStorage.getItem(STORE_KEY); if (s) p = JSON.parse(s); } catch { /* ignore */ }
    this.load(p && p.objects ? p : starterProject(), false);
  },

  load(project, resetUndo = true) {
    project.settings = { ...DEFAULT_SETTINGS, ...(project.settings || {}) };
    for (const o of Object.values(project.objects)) o.name ??= '';
    this.project = project;
    if (resetUndo) { this.undoStack = []; this.redoStack = []; }
    const objs = Object.values(project.objects);
    const ws = objs.find((o) => o.type === 0);
    const first = getObj(project, ws?.attrs.activeMask) ?? objs.find((o) => o.type === 1) ?? ws ?? null;
    this.view = first?.id ?? null;
    this.sel = first ? { id: first.id, parentId: null, index: null } : null;
    this.skPage = 0;
    this.changed(false);
  },

  snapshot() { return JSON.stringify(this.project); },

  // Run a mutation as one undoable step.
  edit(fn) {
    const before = this.snapshot();
    try {
      const r = fn(this.project);
      this.undoStack.push(before);
      if (this.undoStack.length > 200) this.undoStack.shift();
      this.redoStack = [];
      this.changed();
      return r;
    } catch (e) {
      this.project = JSON.parse(before);
      this.changed(false);
      this.toast(e.message);
      throw e;
    }
  },

  // For continuous edits (dragging): call begin() once, mutate, then changed().
  begin() {
    this.undoStack.push(this.snapshot());
    this.redoStack = [];
  },

  undo() {
    if (!this.undoStack.length) return;
    this.redoStack.push(this.snapshot());
    this.project = JSON.parse(this.undoStack.pop());
    this.fixSelection();
    this.changed();
  },
  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(this.snapshot());
    this.project = JSON.parse(this.redoStack.pop());
    this.fixSelection();
    this.changed();
  },

  fixSelection() {
    if (this.sel && !this.project.objects[this.sel.id]) this.sel = null;
    if (this.view !== null && !this.project.objects[this.view]) {
      const o = Object.values(this.project.objects).find((x) => x.type === 1);
      this.view = o?.id ?? null;
    }
  },

  changed(save = true) {
    this.fixSelection();
    this.issues = validate(this.project);
    if (save) this.save();
    this.refresh();
  },

  refresh(only) {
    for (const [k, fn] of Object.entries(this.views)) if (!only || only.includes(k)) fn();
  },

  save() {
    clearTimeout(this._saveT);
    this._saveT = setTimeout(() => {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(this.project)); } catch (e) { this.toast('Could not autosave: ' + e.message); }
    }, 300);
  },

  select(sel, { reveal = true } = {}) {
    this.sel = sel && this.project.objects[sel.id] ? { id: sel.id, parentId: sel.parentId ?? null, index: sel.index ?? null } : null;
    if (this.sel && reveal) this.views.reveal?.(this.sel.id);
    this.refresh(['tree', 'props', 'canvas']);
  },

  toast(msg, ms = 3200) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => { t.hidden = true; }, ms);
  },
};
