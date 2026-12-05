// Canvas rendering of VT objects, approximating how a VT draws them.
import { FONT_SIZES, NULL_ID } from './schema.js';
import { getObj, objectSize } from './pool.js';
import { css, makePalette } from './palette.js';
import { decodePixels } from './picture.js';

const pictureCache = new Map();

function pictureCanvas(obj, pal) {
  const a = obj.attrs;
  const key = `${obj.id}|${a.data.length}|${a.data.slice(0, 64)}|${a.data.slice(-64)}|${a.format}|${a.options}|${a.transparencyColour}|${a.actualWidth}x${a.actualHeight}|${pal.length}`;
  const hit = pictureCache.get(obj.id);
  if (hit && hit.key === key) return hit.canvas;
  if (!a.actualWidth || !a.actualHeight || typeof document === 'undefined') return null;
  const px = decodePixels(a);
  const c = document.createElement('canvas');
  c.width = a.actualWidth; c.height = a.actualHeight;
  const cx = c.getContext('2d');
  const img = cx.createImageData(a.actualWidth, a.actualHeight);
  const transparent = a.options & 1;
  for (let i = 0; i < px.length; i++) {
    const col = pal[px[i]] ?? [0, 0, 0];
    img.data.set([col[0], col[1], col[2], transparent && px[i] === a.transparencyColour ? 0 : 255], i * 4);
  }
  cx.putImageData(img, 0, 0);
  pictureCache.set(obj.id, { key, canvas: c });
  return c;
}

function dashFromLineArt(art, width) {
  if (art === 0xFFFF || art === undefined) return [];
  if (art === 0) return [0, 16 * Math.max(1, width)];
  const runs = [];
  let cur = (art >> 15) & 1, n = 0;
  for (let i = 15; i >= 0; i--) {
    const b = (art >> i) & 1;
    if (b === cur) n++; else { runs.push(n); cur = b; n = 1; }
  }
  runs.push(n);
  if (!((art >> 15) & 1)) runs.unshift(0);
  if (runs.length % 2) runs.push(0);
  return runs.map((r) => r * Math.max(1, width));
}

export class Renderer {
  constructor(project, opts = {}) {
    this.p = project;
    this.pal = makePalette(project);
    this.opts = opts; // {editor: true, time}
    this.hits = [];
  }

  col(i) { return css(this.pal, i); }

  // Draw a mask/object with its top-left at (x, y). path: [{parentId, index}] for hit-testing.
  draw(ctx, id, x, y, depth = 0, parentId = null, index = null, movable = true, hidden = false) {
    const obj = getObj(this.p, id);
    if (!obj || depth > 24) return;
    const size = objectSize(this.p, obj);
    const hit = { id, x, y, w: size.w, h: size.h, parentId, index, depth, movable, hidden };
    this.hits.push(hit);
    if (hidden) return;
    ctx.save();
    try { this.drawObj(ctx, obj, x, y, size, depth); } catch (e) { console.warn('render', id, e); }
    ctx.restore();
  }

  drawChildren(ctx, obj, x, y, depth, clip, hidden = false) {
    const list = obj.attrs.children || [];
    if (clip) { ctx.save(); ctx.beginPath(); ctx.rect(x, y, clip.w, clip.h); ctx.clip(); }
    list.forEach((c, i) => this.draw(ctx, c.id, x + c.x, y + c.y, depth + 1, obj.id, i, true, hidden));
    if (clip) ctx.restore();
  }

  drawObj(ctx, o, x, y, size, depth) {
    const a = o.attrs, { w, h } = size;
    switch (o.type) {
      case 0: case 5: case 29: case 30: case 31: case 32:
        ctx.fillStyle = this.col(a.backgroundColour); ctx.fillRect(x, y, w, h);
        this.drawChildren(ctx, o, x, y, depth, size);
        break;
      case 1: case 2:
        ctx.fillStyle = this.col(a.backgroundColour); ctx.fillRect(x, y, w, h);
        this.drawChildren(ctx, o, x, y, depth, size);
        break;
      case 34: {
        if (!(a.options & 2)) { ctx.fillStyle = this.col(a.backgroundColour); ctx.fillRect(x, y, w, h); }
        this.drawChildren(ctx, o, x, y, depth, size);
        break;
      }
      case 3:
        if (a.hidden) {
          if (this.opts.editor) { this.outline(ctx, x, y, w, h, '#c77', [4, 3]); this.drawChildren(ctx, o, x, y, depth, size, true); }
          break;
        }
        this.drawChildren(ctx, o, x, y, depth, size);
        break;
      case 6: this.drawButton(ctx, o, x, y, w, h, depth); break;
      case 7: this.drawInputBoolean(ctx, o, x, y, w); break;
      case 8: case 11: {
        let text = a.value ?? '';
        const v = getObj(this.p, a.variableReference);
        if (v?.type === 22) text = v.attrs.value;
        const len = v?.type === 22 ? v.attrs.length : a.length;
        text = text.slice(0, len).replace(/ +$/, '');
        this.drawText(ctx, text, x, y, w, h, getObj(this.p, a.fontAttributes), a.justification, { transparent: a.options & 1, bg: a.backgroundColour, wrap: a.options & 2 });
        if (o.type === 8 && this.opts.editor) this.outline(ctx, x, y, w, h, 'rgba(0,0,0,0.25)');
        break;
      }
      case 9: case 12: {
        let raw = a.value;
        const v = getObj(this.p, a.variableReference);
        if (v?.type === 21) raw = v.attrs.value;
        const text = formatNumber(raw, a.offset, a.scale, a.numberOfDecimals, a.format, a.options, w, getObj(this.p, a.fontAttributes));
        this.drawText(ctx, text, x, y, w, h, getObj(this.p, a.fontAttributes), a.justification, { transparent: a.options & 1, bg: a.backgroundColour });
        if (o.type === 9 && this.opts.editor) this.outline(ctx, x, y, w, h, 'rgba(0,0,0,0.25)');
        break;
      }
      case 10: case 37: {
        let idx = a.value;
        const v = getObj(this.p, a.variableReference);
        if (v?.type === 21) idx = v.attrs.value;
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        const item = a.items[idx];
        if (item !== undefined && item !== NULL_ID) this.draw(ctx, item, x, y, depth + 1, o.id, null, false);
        ctx.restore();
        if (this.opts.editor) this.outline(ctx, x, y, w, h, o.type === 10 ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,160,0.18)', [3, 3]);
        break;
      }
      case 13: this.drawLine(ctx, o, x, y, w, h); break;
      case 14: this.drawRect(ctx, o, x, y, w, h); break;
      case 15: this.drawEllipse(ctx, o, x, y, w, h); break;
      case 16: this.drawPolygon(ctx, o, x, y); break;
      case 17: this.drawMeter(ctx, o, x, y, w); break;
      case 18: this.drawLinearBar(ctx, o, x, y, w, h); break;
      case 19: this.drawArchedBar(ctx, o, x, y, w, h); break;
      case 20: {
        const c = pictureCanvas(o, this.pal);
        if (c) { ctx.imageSmoothingEnabled = false; ctx.drawImage(c, x, y, w, h); }
        else if (this.opts.editor) this.placeholder(ctx, x, y, Math.max(w, 24), Math.max(h, 24), 'PG');
        break;
      }
      case 27: if (a.value !== NULL_ID) this.draw(ctx, a.value, x, y, depth + 1, o.id, null, false); else if (this.opts.editor) this.placeholder(ctx, x, y, 24, 24, 'NULL'); break;
      case 43: if (a.defaultObject !== NULL_ID) this.draw(ctx, a.defaultObject, x, y, depth + 1, o.id, null, false); break;
      case 36: {
        if (!(a.options & 1)) { ctx.fillStyle = this.col(a.backgroundColour); ctx.fillRect(x, y, w, h); }
        if (this.opts.editor) this.outline(ctx, x, y, w, h, 'rgba(0,0,0,0.3)', [2, 2]);
        break;
      }
      case 44: {
        const frames = a.children;
        const i = frames[a.value] ? a.value : a.defaultChildIndex;
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        frames.forEach((c, k) => this.draw(ctx, c.id, x + c.x, y + c.y, depth + 1, o.id, k, true, k !== i));
        ctx.restore();
        break;
      }
      case 48: {
        const g = getObj(this.p, a.value);
        if (g?.type === 20) {
          const c = pictureCanvas(g, this.pal);
          if (c) {
            let dw = w, dh = h;
            const ar = c.width / c.height;
            if (a.scaleType === 0) { dw = c.width; dh = c.height; }
            else if (a.scaleType === 1) dh = w / ar;
            else if (a.scaleType === 2) dw = h * ar;
            else if (a.scaleType === 3) { if (w / h > ar) dw = h * ar; else dh = w / ar; }
            ctx.imageSmoothingEnabled = false; ctx.drawImage(c, x, y, dw, dh);
          }
        } else if (this.opts.editor) this.placeholder(ctx, x, y, w, h, 'SG');
        break;
      }
      default:
        break;
    }
  }

  outline(ctx, x, y, w, h, colour, dash = []) {
    ctx.save(); ctx.strokeStyle = colour; ctx.lineWidth = 1; ctx.setLineDash(dash);
    ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1)); ctx.restore();
  }

  placeholder(ctx, x, y, w, h, label) {
    ctx.save();
    ctx.fillStyle = 'rgba(128,128,128,0.15)'; ctx.fillRect(x, y, w, h);
    this.outline(ctx, x, y, w, h, 'rgba(0,0,0,0.4)', [3, 3]);
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2);
    ctx.restore();
  }

  drawText(ctx, text, x, y, w, h, fa, just = 0, { transparent = false, bg = 1, wrap = false } = {}) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    if (!transparent) { ctx.fillStyle = this.col(bg); ctx.fillRect(x, y, w, h); }
    if (!fa) { ctx.restore(); return; }
    const fs = fa.attrs;
    const [cw, ch] = FONT_SIZES[fs.fontSize] ?? [8, 12];
    const style = fs.fontStyle;
    const proportional = style & 0x80;
    const fontCss = `${style & 8 ? 'italic ' : ''}${style & 1 ? 'bold ' : ''}${Math.round(ch * 0.92)}px ${proportional ? 'Arial, sans-serif' : '"DejaVu Sans Mono", Consolas, monospace'}`;
    ctx.font = fontCss;
    ctx.textBaseline = 'alphabetic';
    const measure = (s) => (proportional ? ctx.measureText(s).width * (cw / ctx.measureText('M').width) * 0.8 : s.length * cw);
    // Line breaking
    let lines = text.split('\n');
    if (wrap) {
      const maxChars = Math.max(1, Math.floor(w / cw));
      lines = lines.flatMap((ln) => {
        const out = []; let cur = '';
        for (const word of ln.split(/(?<=[ -])/)) {
          if (measure(cur + word) > w && cur) { out.push(cur.replace(/ +$/, '')); cur = ''; }
          let wd = word;
          while (measure(wd) > w && wd.length > maxChars) { out.push(wd.slice(0, maxChars)); wd = wd.slice(maxChars); }
          cur += wd;
        }
        out.push(cur);
        return out;
      });
    }
    const hj = just & 3, vj = (just >> 2) & 3;
    const totalH = lines.length * ch;
    let ty = y + (vj === 1 ? (h - totalH) / 2 : vj === 2 ? h - totalH : 0);
    const colour = this.col(fs.fontColour);
    for (const ln of lines) {
      const tw = measure(ln);
      let tx = x + (hj === 1 ? (w - tw) / 2 : hj === 2 ? w - tw : 0);
      if (style & 0x10) { ctx.fillStyle = colour; ctx.fillRect(tx, ty, tw, ch); ctx.fillStyle = this.col(transparent ? 1 : bg); }
      else ctx.fillStyle = colour;
      if (proportional) {
        ctx.save(); ctx.translate(tx, ty + ch * 0.8); ctx.scale(tw / Math.max(1, ctx.measureText(ln).width), 1); ctx.fillText(ln, 0, 0); ctx.restore();
      } else {
        for (let i = 0; i < ln.length; i++) {
          const c = ln[i];
          const mw = ctx.measureText(c).width || cw;
          ctx.save(); ctx.translate(tx + i * cw, ty + ch * 0.8); ctx.scale(Math.min(1.2, cw / mw), 1); ctx.fillText(c, 0, 0); ctx.restore();
        }
      }
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = Math.max(1, ch / 16);
      if (style & 2) { ctx.beginPath(); ctx.moveTo(tx, ty + ch * 0.55); ctx.lineTo(tx + tw, ty + ch * 0.55); ctx.stroke(); }
      if (style & 4) { ctx.beginPath(); ctx.moveTo(tx, ty + ch * 0.92); ctx.lineTo(tx + tw, ty + ch * 0.92); ctx.stroke(); }
      ty += ch;
    }
    ctx.restore();
  }

  lineStyle(ctx, la) {
    if (!la) return 0;
    const lw = la.attrs.lineWidth;
    ctx.strokeStyle = this.col(la.attrs.lineColour);
    ctx.lineWidth = lw;
    ctx.setLineDash(dashFromLineArt(la.attrs.lineArt, lw));
    return lw;
  }

  fillStyle(ctx, fill, la) {
    if (!fill) return false;
    const t = fill.attrs.fillType;
    if (t === 0) return false;
    if (t === 1) ctx.fillStyle = la ? this.col(la.attrs.lineColour) : this.col(0);
    else if (t === 2) ctx.fillStyle = this.col(fill.attrs.fillColour);
    else {
      const pg = getObj(this.p, fill.attrs.fillPattern);
      const c = pg && pictureCanvas(pg, this.pal);
      if (!c) { ctx.fillStyle = this.col(fill.attrs.fillColour); return true; }
      ctx.fillStyle = ctx.createPattern(c, 'repeat');
    }
    return true;
  }

  drawLine(ctx, o, x, y, w, h) {
    const la = getObj(this.p, o.attrs.lineAttributes);
    const lw = this.lineStyle(ctx, la);
    if (!lw) return;
    const off = lw / 2;
    ctx.beginPath();
    if (o.attrs.lineDirection === 0) { ctx.moveTo(x + off, y + off); ctx.lineTo(x + Math.max(off, w - off), y + Math.max(off, h - off)); }
    else { ctx.moveTo(x + off, y + Math.max(off, h - off)); ctx.lineTo(x + Math.max(off, w - off), y + off); }
    ctx.stroke();
  }

  drawRect(ctx, o, x, y, w, h) {
    const la = getObj(this.p, o.attrs.lineAttributes);
    const fill = getObj(this.p, o.attrs.fillAttributes);
    if (this.fillStyle(ctx, fill, la)) ctx.fillRect(x, y, w, h);
    const lw = this.lineStyle(ctx, la);
    if (!lw) return;
    const s = o.attrs.lineSuppression, o2 = lw / 2;
    const L = x + o2, R = x + w - o2, T = y + o2, B = y + h - o2;
    const seg = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
    if (!(s & 1)) seg(x, T, x + w, T);
    if (!(s & 2)) seg(R, y, R, y + h);
    if (!(s & 4)) seg(x, B, x + w, B);
    if (!(s & 8)) seg(L, y, L, y + h);
  }

  drawEllipse(ctx, o, x, y, w, h) {
    const a = o.attrs;
    const la = getObj(this.p, a.lineAttributes);
    const fill = getObj(this.p, a.fillAttributes);
    const lw = la ? la.attrs.lineWidth : 0;
    const cx = x + w / 2, cy = y + h / 2, rx = Math.max(0, w / 2 - lw / 2), ry = Math.max(0, h / 2 - lw / 2);
    const s = -a.startAngle * 2 * Math.PI / 180, e = -a.endAngle * 2 * Math.PI / 180;
    ctx.beginPath();
    if (a.ellipseType === 0 || a.startAngle === a.endAngle) ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    else {
      if (a.ellipseType === 3) ctx.moveTo(cx, cy);
      ctx.ellipse(cx, cy, rx, ry, 0, s, e, true);
      if (a.ellipseType >= 2) ctx.closePath();
    }
    if (a.ellipseType !== 1 && this.fillStyle(ctx, fill, la)) ctx.fill();
    if (this.lineStyle(ctx, la)) ctx.stroke();
  }

  drawPolygon(ctx, o, x, y) {
    const a = o.attrs;
    if (!a.points.length) return;
    const la = getObj(this.p, a.lineAttributes);
    const fill = getObj(this.p, a.fillAttributes);
    ctx.beginPath();
    a.points.forEach((pt, i) => (i ? ctx.lineTo(x + pt.x, y + pt.y) : ctx.moveTo(x + pt.x, y + pt.y)));
    if (a.polygonType !== 3) { ctx.closePath(); if (this.fillStyle(ctx, fill, la)) ctx.fill(a.polygonType === 2 ? 'evenodd' : 'nonzero'); }
    if (this.lineStyle(ctx, la)) ctx.stroke();
  }

  drawMeter(ctx, o, x, y, w) {
    const a = o.attrs;
    const r = w / 2, cx = x + r, cy = y + r;
    const cw = a.options & 8;
    const sa = a.startAngle * 2, ea = a.endAngle * 2;
    let span = cw ? sa - ea : ea - sa;
    if (span <= 0) span += 360;
    const ang = (frac) => (sa + (cw ? -1 : 1) * span * frac) * Math.PI / 180;
    const pt = (deg, rad) => [cx + Math.cos(deg) * rad, cy - Math.sin(deg) * rad];
    ctx.lineWidth = 1;
    if (a.options & 2) { ctx.strokeStyle = this.col(a.borderColour); ctx.beginPath(); ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2); ctx.stroke(); }
    ctx.strokeStyle = this.col(a.arcAndTickColour);
    const rr = r * 0.82;
    if (a.options & 1) {
      ctx.beginPath();
      ctx.arc(cx, cy, rr, -ang(0), -ang(1), !cw);
      ctx.stroke();
    }
    if (a.options & 4 && a.numberOfTicks) {
      const n = a.numberOfTicks;
      for (let i = 0; i < n; i++) {
        const d = ang(n === 1 ? 0 : i / (n - 1));
        const [x1, y1] = pt(d, rr), [x2, y2] = pt(d, rr * 0.86);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
    }
    let v = a.value;
    const nv = getObj(this.p, a.variableReference);
    if (nv?.type === 21) v = nv.attrs.value;
    const frac = a.maxValue > a.minValue ? Math.min(1, Math.max(0, (v - a.minValue) / (a.maxValue - a.minValue))) : 0;
    const [nx, ny] = pt(ang(frac), rr * 0.95);
    ctx.strokeStyle = this.col(a.needleColour); ctx.lineWidth = Math.max(2, w / 50);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(nx, ny); ctx.stroke();
    ctx.fillStyle = this.col(a.needleColour); ctx.beginPath(); ctx.arc(cx, cy, Math.max(2, w / 30), 0, Math.PI * 2); ctx.fill();
  }

  barValue(a, key, refKey) {
    let v = a[key];
    const nv = getObj(this.p, a[refKey]);
    if (nv?.type === 21) v = nv.attrs.value;
    return a.maxValue > a.minValue ? Math.min(1, Math.max(0, (v - a.minValue) / (a.maxValue - a.minValue))) : 0;
  }

  drawLinearBar(ctx, o, x, y, w, h) {
    const a = o.attrs, opt = a.options;
    const horiz = opt & 16, neg = opt & 32, line = opt & 8;
    const f = this.barValue(a, 'value', 'variableReference');
    const t = this.barValue(a, 'targetValue', 'targetValueVariableReference');
    const pos = (fr) => (horiz ? (neg ? x + w - fr * w : x + fr * w) : (neg ? y + fr * h : y + h - fr * h));
    ctx.fillStyle = ctx.strokeStyle = this.col(a.colour);
    ctx.lineWidth = 2;
    const p = pos(f);
    if (line) { ctx.beginPath(); if (horiz) { ctx.moveTo(p, y); ctx.lineTo(p, y + h); } else { ctx.moveTo(x, p); ctx.lineTo(x + w, p); } ctx.stroke(); }
    else if (horiz) ctx.fillRect(Math.min(p, neg ? x + w : x), y, Math.abs(p - (neg ? x + w : x)), h);
    else ctx.fillRect(x, Math.min(p, neg ? y : y + h), w, Math.abs(p - (neg ? y : y + h)));
    ctx.lineWidth = 1;
    if (opt & 4 && a.numberOfTicks) {
      ctx.strokeStyle = this.col(a.colour);
      for (let i = 0; i < a.numberOfTicks; i++) {
        const q = pos(a.numberOfTicks === 1 ? 0 : i / (a.numberOfTicks - 1));
        ctx.beginPath();
        if (horiz) { ctx.moveTo(q, y + h); ctx.lineTo(q, y + h - h / 4); } else { ctx.moveTo(x, q); ctx.lineTo(x + w / 4, q); }
        ctx.stroke();
      }
    }
    if (opt & 2) {
      const q = pos(t);
      ctx.strokeStyle = this.col(a.targetLineColour); ctx.lineWidth = 2;
      ctx.beginPath(); if (horiz) { ctx.moveTo(q, y); ctx.lineTo(q, y + h); } else { ctx.moveTo(x, q); ctx.lineTo(x + w, q); } ctx.stroke();
    }
    if (opt & 1) { ctx.strokeStyle = this.col(a.colour); ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); }
  }

  drawArchedBar(ctx, o, x, y, w, h) {
    const a = o.attrs, opt = a.options;
    const cw = opt & 16;
    const cx = x + w / 2, cy = y + h / 2, rx = w / 2 - 1, ry = h / 2 - 1;
    const sa = a.startAngle * 2, ea = a.endAngle * 2;
    let span = cw ? sa - ea : ea - sa;
    if (span <= 0) span += 360;
    const ang = (fr) => -(sa + (cw ? -1 : 1) * span * fr) * Math.PI / 180;
    const bw = a.barGraphWidth;
    const f = this.barValue(a, 'value', 'variableReference');
    const arcBand = (f0, f1) => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, ang(f0), ang(f1), !cw);
      ctx.ellipse(cx, cy, Math.max(0, rx - bw), Math.max(0, ry - bw), 0, ang(f1), ang(f0), !!cw);
      ctx.closePath();
    };
    ctx.fillStyle = ctx.strokeStyle = this.col(a.colour);
    if (opt & 8) {
      const d = ang(f);
      ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(cx + Math.cos(d) * (rx - bw), cy + Math.sin(d) * (ry - bw)); ctx.lineTo(cx + Math.cos(d) * rx, cy + Math.sin(d) * ry); ctx.stroke();
    } else if (f > 0) { arcBand(0, f); ctx.fill(); }
    if (opt & 1) { ctx.lineWidth = 1; arcBand(0, 1); ctx.stroke(); }
    if (opt & 2) {
      const d = ang(this.barValue(a, 'targetValue', 'targetValueVariableReference'));
      ctx.strokeStyle = this.col(a.targetLineColour); ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(cx + Math.cos(d) * (rx - bw - 2), cy + Math.sin(d) * (ry - bw - 2)); ctx.lineTo(cx + Math.cos(d) * (rx + 1), cy + Math.sin(d) * (ry + 1)); ctx.stroke();
    }
  }

  drawButton(ctx, o, x, y, w, h, depth) {
    const a = o.attrs, opt = a.options;
    const latched = opt & 2;
    if (!(opt & 8)) { ctx.fillStyle = this.col(a.backgroundColour); ctx.fillRect(x, y, w, h); }
    if (!(opt & 4) && !(opt & 32)) {
      const b = 3;
      ctx.fillStyle = this.col(a.borderColour);
      ctx.fillRect(x, y, w, b); ctx.fillRect(x, y, b, h); ctx.fillRect(x, y + h - b, w, b); ctx.fillRect(x + w - b, y, b, h);
      ctx.fillStyle = latched ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.35)';
      ctx.fillRect(x + b, y + b, w - 2 * b, 2); ctx.fillRect(x + b, y + b, 2, h - 2 * b);
      ctx.fillStyle = latched ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.25)';
      ctx.fillRect(x + b, y + h - b - 2, w - 2 * b, 2); ctx.fillRect(x + w - b - 2, y + b, 2, h - 2 * b);
    }
    this.drawChildren(ctx, o, x, y, depth, { w, h });
    if (opt & 16) { ctx.fillStyle = 'rgba(200,200,200,0.5)'; ctx.fillRect(x, y, w, h); }
  }

  drawInputBoolean(ctx, o, x, y, w) {
    const a = o.attrs;
    ctx.fillStyle = this.col(a.backgroundColour); ctx.fillRect(x, y, w, w);
    const fa = getObj(this.p, a.foregroundColour);
    const fg = this.col(fa ? fa.attrs.fontColour : 0);
    ctx.strokeStyle = fg; ctx.lineWidth = Math.max(1, w / 16);
    ctx.strokeRect(x + ctx.lineWidth / 2, y + ctx.lineWidth / 2, w - ctx.lineWidth, w - ctx.lineWidth);
    let v = a.value;
    const nv = getObj(this.p, a.variableReference);
    if (nv?.type === 21) v = nv.attrs.value;
    if (v) {
      ctx.lineWidth = Math.max(2, w / 8); ctx.beginPath();
      ctx.moveTo(x + w * 0.2, y + w * 0.52); ctx.lineTo(x + w * 0.42, y + w * 0.75); ctx.lineTo(x + w * 0.8, y + w * 0.25); ctx.stroke();
    }
    if (!a.enabled) { ctx.fillStyle = 'rgba(200,200,200,0.5)'; ctx.fillRect(x, y, w, w); }
  }

  // Soft keys, laid out in columns down the side of the mask.
  drawSoftKeys(ctx, skmId, x, y, settings, page = 0) {
    const skm = getObj(this.p, skmId);
    const { softKeyWidth: kw, softKeyHeight: kh, softKeyCount: n, softKeyColumns: cols = 1 } = settings;
    const gap = 4;
    const perCol = Math.ceil(n / cols);
    const areaW = cols * (kw + gap) + gap, areaH = Math.max(settings.maskHeight, perCol * (kh + gap) + gap);
    ctx.fillStyle = skm ? this.col(skm.attrs.backgroundColour ?? 8) : '#999';
    ctx.fillRect(x, y, areaW, areaH);
    if (skm) this.hits.push({ id: skmId, x, y, w: areaW, h: areaH, parentId: null, index: null, depth: 0, movable: false });
    const keys = skm ? skm.attrs.objects.slice(page * n, page * n + n) : [];
    for (let i = 0; i < n; i++) {
      const col = Math.floor(i / perCol), row = i % perCol;
      const kx = x + gap + col * (kw + gap), ky = y + gap + row * (kh + gap);
      const id = keys[i];
      if (id === undefined || id === NULL_ID) { ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.setLineDash([3, 3]); ctx.strokeRect(kx + 0.5, ky + 0.5, kw - 1, kh - 1); ctx.setLineDash([]); continue; }
      ctx.save(); ctx.beginPath(); ctx.rect(kx, ky, kw, kh); ctx.clip();
      this.draw(ctx, id, kx, ky, 1, skmId, page * n + i, false);
      ctx.restore();
    }
    return { w: areaW, h: areaH };
  }
}

export function formatNumber(raw, offset, scale, decimals, format, options, width, fa) {
  let v = (Number(raw) + Number(offset)) * Number(scale);
  if (options & 4 && v === 0) return '';
  let s;
  if (format === 1) s = v.toExponential(decimals);
  else {
    if (options & 8) { const m = 10 ** decimals; v = Math.trunc(v * m) / m; }
    s = v.toFixed(decimals);
  }
  if (options & 2 && fa) {
    const cw = (FONT_SIZES[fa.attrs.fontSize] ?? [8])[0];
    const chars = Math.floor(width / cw);
    const neg = s.startsWith('-');
    let body = neg ? s.slice(1) : s;
    while (body.length + (neg ? 1 : 0) < chars) body = '0' + body;
    s = (neg ? '-' : '') + body;
  }
  return s;
}
