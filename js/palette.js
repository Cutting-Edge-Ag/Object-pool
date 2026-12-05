// Standard ISO 11783-6 VT colour palette (Table A.3).
const BASE16 = [
  [0, 0, 0], [255, 255, 255], [0, 153, 0], [0, 153, 153], [153, 0, 0], [153, 0, 153], [153, 153, 0], [204, 204, 204],
  [153, 153, 153], [0, 0, 255], [0, 255, 0], [0, 255, 255], [255, 0, 0], [255, 0, 255], [255, 255, 0], [0, 0, 153],
];
export const COLOUR_NAMES = ['Black', 'White', 'Green', 'Teal', 'Maroon', 'Purple', 'Olive', 'Silver', 'Grey', 'Blue', 'Lime', 'Cyan', 'Red', 'Magenta', 'Yellow', 'Navy'];

export const STANDARD_PALETTE = (() => {
  const p = BASE16.slice();
  const lv = [0, 0x33, 0x66, 0x99, 0xCC, 0xFF];
  for (let r = 0; r < 6; r++) for (let g = 0; g < 6; g++) for (let b = 0; b < 6; b++) p.push([lv[r], lv[g], lv[b]]);
  // 232-255 are proprietary; shown as a grey ramp.
  for (let i = 232; i < 256; i++) { const v = Math.round((i - 232) * 255 / 23); p.push([v, v, v]); }
  return p;
})();

export function colourName(i) {
  if (i < 16) return COLOUR_NAMES[i];
  if (i >= 232) return `Proprietary ${i}`;
  return `#${hex(i)}`;
}

function hex(i) {
  return STANDARD_PALETTE[i].map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function makePalette(project) {
  const pal = STANDARD_PALETTE.map((c) => c.slice());
  // Version 6: a Colour Palette object referenced by Working Set Special Controls replaces palette entries.
  const objs = Object.values(project.objects);
  const wssc = objs.find((o) => o.type === 47);
  const cp = wssc && project.objects[wssc.attrs.colourPalette];
  if (cp && project.vtVersion >= 6) cp.attrs.colours.forEach((c, i) => { if (i < 256) pal[i] = [c.r, c.g, c.b]; });
  return pal;
}

export function css(pal, i) {
  const c = pal[i & 0xFF] ?? [0, 0, 0];
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export function nearest(pal, r, g, b, count = 256) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < count; i++) {
    const c = pal[i];
    const d = (c[0] - r) ** 2 * 3 + (c[1] - g) ** 2 * 4 + (c[2] - b) ** 2 * 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
