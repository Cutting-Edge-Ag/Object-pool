// Binary object pool (.iop) encoding and decoding, driven by schema.js.
import { OBJECT_TYPES, NULL_ID, typeName } from './schema.js';
import { Writer, Reader, toBase64, fromBase64, strToBytes, bytesToStr } from './bytes.js';
import { splitCommands } from './macros.js';

const NUM_SIZE = { u8: 1, colour: 1, bool: 1, u16: 2, i16: 2, ref: 2, lineart: 2, u32: 4, i32: 4, f32: 4 };

function writeScalar(w, fl, v) {
  switch (fl.t) {
    case 'u8': case 'colour': case 'bool': w.u8(v); break;
    case 'u16': case 'ref': case 'lineart': w.u16(v); break;
    case 'i16': w.i16(v); break;
    case 'u32': w.u32(v); break;
    case 'i32': w.i32(v); break;
    case 'f32': w.f32(v); break;
    case 'enum': case 'packed': w.uint(v, fl.size); break;
    default: throw new Error(`Not a scalar: ${fl.t}`);
  }
}
function readScalar(r, fl) {
  switch (fl.t) {
    case 'u8': case 'colour': case 'bool': return r.u8();
    case 'u16': case 'ref': case 'lineart': return r.u16();
    case 'i16': return r.i16();
    case 'u32': return r.u32();
    case 'i32': return r.i32();
    case 'f32': return r.f32();
    case 'enum': case 'packed': return r.uint(fl.size);
    default: throw new Error(`Not a scalar: ${fl.t}`);
  }
}

// Encode list-like fields to bytes; returns {bytes, count}.
function encodeList(fl, attrs) {
  const w = new Writer();
  const v = attrs[fl.k] ?? [];
  let count = v.length;
  switch (fl.t) {
    case 'children': for (const c of v) { w.u16(c.id); w.i16(c.x); w.i16(c.y); } break;
    case 'refs': for (const id of v) w.u16(id); break;
    case 'macros': for (const m of v) { w.u8(m.event); w.u8(m.macro); } break;
    case 'points': for (const pt of v) { w.u16(pt.x); w.u16(pt.y); } break;
    case 'langs': for (const l of v) w.bytes(strToBytes((l + '  ').slice(0, 2))); break;
    case 'langpairs': for (const l of v) { w.bytes(strToBytes((l.lang + '  ').slice(0, 2))); w.bytes(strToBytes((l.country + '  ').slice(0, 2))); } break;
    case 'u8list': for (const x of v) w.u8(x); break;
    case 'palette': for (const c of v) { w.u8(c.b); w.u8(c.g); w.u8(c.r); w.u8(c.a ?? 255); } break;
    case 'labels': for (const l of v) { w.u16(l.id); w.u16(l.stringVariable); w.u8(l.fontType); w.u16(l.graphic); } break;
    case 'bytes': { const b = fromBase64(v); w.bytes(b); count = b.length; break; }
    case 'commands': for (const c of v) w.bytes(c); count = w.len; break;
    case 'codeplanes':
      w.u8(v.length);
      for (const cp of v) {
        w.u8(cp.plane); w.u8(cp.ranges.length);
        for (const rg of cp.ranges) { w.u16(rg.first); w.u16(rg.last); }
      }
      break;
    default: throw new Error(`Not a list: ${fl.t}`);
  }
  return { bytes: w.result(), count };
}

function decodeList(r, fl, n, attrs) {
  const out = [];
  switch (fl.t) {
    case 'children': for (let i = 0; i < n; i++) out.push({ id: r.u16(), x: r.i16(), y: r.i16() }); break;
    case 'refs': for (let i = 0; i < n; i++) out.push(r.u16()); break;
    case 'macros': for (let i = 0; i < n; i++) out.push({ event: r.u8(), macro: r.u8() }); break;
    case 'points': for (let i = 0; i < n; i++) out.push({ x: r.u16(), y: r.u16() }); break;
    case 'langs': for (let i = 0; i < n; i++) out.push(bytesToStr(r.bytes(2))); break;
    case 'langpairs': for (let i = 0; i < n; i++) out.push({ lang: bytesToStr(r.bytes(2)), country: bytesToStr(r.bytes(2)) }); break;
    case 'u8list': for (let i = 0; i < n; i++) out.push(r.u8()); break;
    case 'palette': for (let i = 0; i < n; i++) { const b = r.u8(), g = r.u8(), rr = r.u8(), a = r.u8(); out.push({ r: rr, g, b, a }); } break;
    case 'labels': for (let i = 0; i < n; i++) out.push({ id: r.u16(), stringVariable: r.u16(), fontType: r.u8(), graphic: r.u16() }); break;
    case 'bytes': return toBase64(r.bytes(n));
    case 'commands': return splitCommands(r.bytes(n));
    case 'codeplanes': {
      const planes = r.u8();
      for (let i = 0; i < planes; i++) {
        const plane = r.u8(), nr = r.u8(), ranges = [];
        for (let j = 0; j < nr; j++) ranges.push({ first: r.u16(), last: r.u16() });
        out.push({ plane, ranges });
      }
      break;
    }
    default: throw new Error(`Not a list: ${fl.t}`);
  }
  return out;
}

export function encodeObject(obj) {
  const def = OBJECT_TYPES[obj.type];
  if (!def) throw new Error(`Cannot encode unknown object type ${obj.type}`);
  const w = new Writer();
  w.u16(obj.id); w.u8(obj.type);
  const a = obj.attrs;
  const lists = {};
  for (const fl of def.fields) if (fl.t !== 'count' && !(fl.t in NUM_SIZE) && !['enum', 'packed', 'pstr', 'name8'].includes(fl.t)) lists[fl.k] = encodeList(fl, a);
  for (const fl of def.fields) {
    if (fl.t === 'count') {
      const l = lists[fl.of];
      const n = fl.mode === 'bytes' ? l.bytes.length : l.count;
      if (fl.size === 1 && n > 255) throw new Error(`${typeName(obj.type)} ${obj.id}: more than 255 entries in ${fl.of}`);
      w.uint(n, fl.size);
    } else if (fl.t === 'pstr') {
      const s = strToBytes(a[fl.k] ?? '');
      const len = fl.auto ? s.length : (a.length ?? s.length);
      w.uint(len, fl.lenSize);
      const out = new Uint8Array(len).fill(0x20);
      out.set(s.subarray(0, len));
      w.bytes(out);
    } else if (fl.t === 'name8') {
      const hex = (a[fl.k] ?? '').padStart(16, '0').slice(-16);
      const bytes = [];
      for (let i = 14; i >= 0; i -= 2) bytes.push(parseInt(hex.slice(i, i + 2), 16) || 0); // NAME is sent LSB first
      w.bytes(bytes);
    } else if (lists[fl.k]) {
      w.bytes(lists[fl.k].bytes);
    } else {
      let v = a[fl.k] ?? fl.def;
      if (fl.t === 'ref' && (v === null || v === undefined)) v = NULL_ID;
      writeScalar(w, fl, Number(v));
    }
  }
  return w.result();
}

export function decodeObject(r) {
  const start = r.pos;
  const id = r.u16();
  const type = r.u8();
  const def = OBJECT_TYPES[type];
  if (!def) throw new Error(`Unknown object type ${type} (object ${id}) at byte ${start}`);
  const attrs = {};
  const counts = {};
  for (const fl of def.fields) {
    if (fl.t === 'count') counts[fl.of] = r.uint(fl.size);
    else if (fl.t === 'pstr') { const len = r.uint(fl.lenSize); attrs.length = len; attrs[fl.k] = bytesToStr(r.bytes(len)); if (fl.auto) delete attrs.length; }
    else if (fl.t === 'name8') { const b = r.bytes(8); attrs[fl.k] = Array.from(b).reverse().map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase(); }
    else if (fl.t in NUM_SIZE || fl.t === 'enum' || fl.t === 'packed') attrs[fl.k] = readScalar(r, fl);
    else attrs[fl.k] = decodeList(r, fl, counts[fl.k], attrs);
  }
  if (def.fields.some((fl) => fl.t === 'pstr' && fl.auto) && attrs.length === undefined) delete attrs.length;
  return { id, type, attrs };
}

export function encodePool(project) {
  const w = new Writer();
  const objs = Object.values(project.objects).sort((a, b) => (a.type === 0 ? -1 : b.type === 0 ? 1 : a.id - b.id));
  for (const o of objs) w.bytes(encodeObject(o));
  return w.result();
}

export function decodePool(bytes) {
  const r = new Reader(bytes);
  const objects = [];
  while (!r.done) objects.push(decodeObject(r));
  return objects;
}
