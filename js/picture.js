// Picture Graphic raw data: decode for preview, encode from an imported image.
import { fromBase64, toBase64 } from './bytes.js';
import { nearest } from './palette.js';

const BPP = [1, 4, 8];

export function rleDecode(data) {
  const out = [];
  for (let i = 0; i + 1 < data.length; i += 2) for (let n = 0; n < data[i]; n++) out.push(data[i + 1]);
  return Uint8Array.from(out);
}

export function rleEncode(data) {
  const out = [];
  for (let i = 0; i < data.length;) {
    let n = 1;
    while (n < 255 && i + n < data.length && data[i + n] === data[i]) n++;
    out.push(n, data[i]);
    i += n;
  }
  return Uint8Array.from(out);
}

// Returns an array of palette indexes (width*height).
export function decodePixels(attrs) {
  const w = attrs.actualWidth, h = attrs.actualHeight, bpp = BPP[attrs.format] ?? 8;
  let data = fromBase64(attrs.data);
  if (attrs.options & 4) data = rleDecode(data);
  const px = new Uint8Array(w * h);
  const rowBytes = Math.ceil(w * bpp / 8);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const bit = x * bpp, b = data[y * rowBytes + (bit >> 3)] ?? 0;
      let v;
      if (bpp === 8) v = b;
      else if (bpp === 4) v = (bit & 7) ? b & 0x0F : b >> 4;
      else v = (b >> (7 - (bit & 7))) & 1;
      px[y * w + x] = v;
    }
  }
  return px;
}

export function encodePixels(px, w, h, format, rle) {
  const bpp = BPP[format];
  const rowBytes = Math.ceil(w * bpp / 8);
  const data = new Uint8Array(rowBytes * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = px[y * w + x], bit = x * bpp, i = y * rowBytes + (bit >> 3);
    if (bpp === 8) data[i] = v;
    else if (bpp === 4) data[i] |= (bit & 7) ? (v & 0x0F) : (v & 0x0F) << 4;
    else if (v) data[i] |= 0x80 >> (bit & 7);
  }
  return rle ? rleEncode(data) : data;
}

// Convert RGBA image data into picture graphic attributes.
// transparent: RGBA pixels with alpha < 128 are mapped to the transparency colour.
export function imageToPicture(rgba, w, h, pal, format, { rle = 'auto', transparencyColour = 1, dither = false } = {}) {
  const count = format === 0 ? 2 : format === 1 ? 16 : 256;
  const px = new Uint8Array(w * h);
  const err = dither ? new Float32Array(w * h * 3) : null;
  let anyTransparent = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (rgba[i * 4 + 3] < 128) { px[i] = transparencyColour; anyTransparent = true; continue; }
    let r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    if (err) { r += err[i * 3]; g += err[i * 3 + 1]; b += err[i * 3 + 2]; }
    let idx;
    if (format === 0) idx = (r * 0.3 + g * 0.59 + b * 0.11) >= 128 ? 1 : 0;
    else idx = nearest(pal, r, g, b, count);
    // Avoid accidental transparency: don't pick the transparency colour for opaque pixels.
    if (idx === transparencyColour && anyTransparent && format !== 0) idx = nearest(pal.map((c, k) => (k === transparencyColour ? [-999, -999, -999] : c)), r, g, b, count);
    px[i] = idx;
    if (err) {
      const c = pal[idx], er = r - c[0], eg = g - c[1], eb = b - c[2];
      const spread = (dx, dy, k) => {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || xx >= w || yy >= h) return;
        const j = (yy * w + xx) * 3;
        err[j] += er * k; err[j + 1] += eg * k; err[j + 2] += eb * k;
      };
      spread(1, 0, 7 / 16); spread(-1, 1, 3 / 16); spread(0, 1, 5 / 16); spread(1, 1, 1 / 16);
    }
  }
  const plain = encodePixels(px, w, h, format, false);
  const packed = encodePixels(px, w, h, format, true);
  const useRle = rle === 'auto' ? packed.length < plain.length : !!rle;
  return {
    actualWidth: w, actualHeight: h, width: w, format,
    data: toBase64(useRle ? packed : plain),
    rle: useRle, transparent: anyTransparent,
  };
}
