// Little-endian byte helpers and base64 that work in browsers and Node.

export class Writer {
  constructor() { this.buf = new Uint8Array(1024); this.len = 0; }
  ensure(n) {
    if (this.len + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.len + n) size *= 2;
    const b = new Uint8Array(size); b.set(this.buf.subarray(0, this.len)); this.buf = b;
  }
  u8(v) { this.ensure(1); this.buf[this.len++] = v & 0xFF; }
  u16(v) { this.u8(v); this.u8(v >>> 8); }
  u32(v) { this.u16(v & 0xFFFF); this.u16((v >>> 16) & 0xFFFF); }
  i16(v) { this.u16(v & 0xFFFF); }
  i32(v) { this.u32(v >>> 0); }
  f32(v) { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, v, true); this.bytes(new Uint8Array(d.buffer)); }
  uint(v, size) { if (size === 1) this.u8(v); else if (size === 2) this.u16(v); else this.u32(v); }
  bytes(arr) { this.ensure(arr.length); this.buf.set(arr, this.len); this.len += arr.length; }
  result() { return this.buf.slice(0, this.len); }
}

export class Reader {
  constructor(bytes, pos = 0) { this.b = bytes; this.pos = pos; }
  need(n) { if (this.pos + n > this.b.length) throw new Error(`Unexpected end of data at byte ${this.pos}`); }
  u8() { this.need(1); return this.b[this.pos++]; }
  u16() { this.need(2); const v = this.b[this.pos] | (this.b[this.pos + 1] << 8); this.pos += 2; return v; }
  u32() { const lo = this.u16(); const hi = this.u16(); return (hi * 0x10000 + lo) >>> 0; }
  i16() { const v = this.u16(); return v & 0x8000 ? v - 0x10000 : v; }
  i32() { return this.u32() | 0; }
  f32() { this.need(4); const d = new DataView(this.b.buffer, this.b.byteOffset + this.pos, 4); this.pos += 4; return d.getFloat32(0, true); }
  uint(size) { return size === 1 ? this.u8() : size === 2 ? this.u16() : this.u32(); }
  bytes(n) { this.need(n); const r = this.b.slice(this.pos, this.pos + n); this.pos += n; return r; }
  get done() { return this.pos >= this.b.length; }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    s += B64[a >> 2] + B64[((a & 3) << 4) | ((b ?? 0) >> 4)];
    s += b === undefined ? '=' : B64[((b & 15) << 2) | ((c ?? 0) >> 6)];
    s += c === undefined ? '=' : B64[c & 63];
  }
  return s;
}
export function fromBase64(s) {
  if (!s) return new Uint8Array(0);
  s = s.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor(s.length * 3 / 4));
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const n = [0, 1, 2, 3].map((k) => (i + k < s.length ? B64.indexOf(s[i + k]) : -1));
    out[o++] = (n[0] << 2) | (n[1] >> 4);
    if (n[2] >= 0) out[o++] = ((n[1] & 15) << 4) | (n[2] >> 2);
    if (n[3] >= 0) out[o++] = ((n[2] & 3) << 6) | n[3];
  }
  return out.slice(0, o);
}

// VT strings are 8 bit (ISO 8859-x). Characters above 0xFF are replaced.
export function strToBytes(s) { return Uint8Array.from([...s], (c) => { const v = c.charCodeAt(0); return v > 0xFF ? 0x3F : v; }); }
export function bytesToStr(b) { let s = ''; for (const v of b) s += String.fromCharCode(v); return s; }

export const hex2 = (v) => v.toString(16).toUpperCase().padStart(2, '0');
export const hexBytes = (arr) => Array.from(arr, hex2).join(' ');
export function parseHex(s) {
  const clean = s.replace(/0x/gi, '').replace(/[^0-9a-f]/gi, '');
  if (clean.length % 2) throw new Error('Odd number of hex digits');
  const out = [];
  for (let i = 0; i < clean.length; i += 2) out.push(parseInt(clean.slice(i, i + 2), 16));
  return out;
}
