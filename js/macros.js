// VT commands that may be placed in a Macro object (ISO 11783-6 Annex F).
// Commands are stored as plain byte arrays; these definitions give them names
// and editable parameters. Unknown commands are kept as raw bytes.

const p = (k, t, label, extra = {}) => ({ k, t, label, ...extra });
const obj = (k = 'objectId', label = 'Object') => p(k, 'ref', label);

export const COMMANDS = [
  { code: 0xA0, name: 'Hide/Show Object', params: [obj(), p('show', 'u8', 'Show', { options: [[0, 'Hide'], [1, 'Show']] })] },
  { code: 0xA1, name: 'Enable/Disable Object', params: [obj(), p('enable', 'u8', 'Enable', { options: [[0, 'Disable'], [1, 'Enable']] })] },
  { code: 0xA2, name: 'Select Input Object', params: [obj(), p('option', 'u8', 'Option', { def: 0xFF, options: [[0xFF, 'Set focus'], [0, 'Activate for data input']] })] },
  { code: 0xA3, name: 'Control Audio Signal', params: [p('activations', 'u8', 'Activations', { def: 1 }), p('frequency', 'u16', 'Frequency (Hz)', { def: 1000 }), p('onTime', 'u16', 'On time (ms)', { def: 200 }), p('offTime', 'u16', 'Off time (ms)', { def: 200 })] },
  { code: 0xA4, name: 'Set Audio Volume', params: [p('volume', 'u8', 'Volume (%)', { def: 100 })] },
  { code: 0xA5, name: 'Change Child Location', params: [obj('parentId', 'Parent'), obj('childId', 'Child'), p('dx', 'u8', 'Relative X (127 = none)', { def: 127 }), p('dy', 'u8', 'Relative Y (127 = none)', { def: 127 })] },
  { code: 0xA6, name: 'Change Size', params: [obj(), p('width', 'u16', 'Width'), p('height', 'u16', 'Height')] },
  { code: 0xA7, name: 'Change Background Colour', params: [obj(), p('colour', 'colour', 'Colour')] },
  { code: 0xA8, name: 'Change Numeric Value', params: [obj(), p('reserved', 'u8', 'Reserved', { def: 0xFF, hidden: true }), p('value', 'u32', 'Value')] },
  { code: 0xA9, name: 'Change End Point', params: [obj(), p('width', 'u16', 'Width'), p('height', 'u16', 'Height'), p('direction', 'u8', 'Line direction')] },
  { code: 0xAA, name: 'Change Font Attributes', params: [obj(), p('colour', 'colour', 'Colour'), p('size', 'u8', 'Size'), p('type', 'u8', 'Type'), p('style', 'u8', 'Style')] },
  { code: 0xAB, name: 'Change Line Attributes', params: [obj(), p('colour', 'colour', 'Colour'), p('width', 'u8', 'Width', { def: 1 }), p('lineArt', 'u16', 'Line art', { def: 0xFFFF })] },
  { code: 0xAC, name: 'Change Fill Attributes', params: [obj(), p('type', 'u8', 'Fill type'), p('colour', 'colour', 'Colour'), obj('pattern', 'Pattern')] },
  { code: 0xAD, name: 'Change Active Mask', params: [obj('workingSet', 'Working set'), obj('mask', 'Mask')] },
  { code: 0xAE, name: 'Change Soft Key Mask', params: [p('maskType', 'u8', 'Mask type', { def: 1, options: [[1, 'Data mask'], [2, 'Alarm mask']] }), obj('mask', 'Mask'), obj('softKeyMask', 'Soft key mask')] },
  { code: 0xAF, name: 'Change Attribute', params: [obj(), p('aid', 'u8', 'Attribute ID'), p('value', 'u32', 'Value')] },
  { code: 0xB0, name: 'Change Priority', params: [obj(), p('priority', 'u8', 'Priority')] },
  { code: 0xB1, name: 'Change List Item', params: [obj('listId', 'List'), p('index', 'u8', 'Index'), obj('newObject', 'New item')] },
  { code: 0xB3, name: 'Change String Value', params: [obj(), p('string', 'string', 'Text')], variable: true },
  { code: 0xB4, name: 'Change Child Position', params: [obj('parentId', 'Parent'), obj('childId', 'Child'), p('x', 'i16', 'X'), p('y', 'i16', 'Y')], len: 9 },
  { code: 0xB5, name: 'Change Object Label', v: 4, params: [obj(), obj('stringVariable', 'String variable'), p('fontType', 'u8', 'Font type'), obj('graphic', 'Graphic')] },
  { code: 0xB6, name: 'Change Polygon Point', v: 4, params: [obj(), p('index', 'u8', 'Point index'), p('x', 'u16', 'X'), p('y', 'u16', 'Y')] },
  { code: 0xB7, name: 'Change Polygon Scale', v: 4, params: [obj(), p('width', 'u16', 'Width'), p('height', 'u16', 'Height')] },
  { code: 0xBA, name: 'Select Colour Map', v: 4, params: [obj()] },
  { code: 0xBD, name: 'Lock/Unlock Mask', v: 4, params: [p('command', 'u8', 'Command', { options: [[0, 'Unlock'], [1, 'Lock']] }), obj('mask', 'Mask'), p('timeout', 'u16', 'Timeout (ms)')] },
  { code: 0xBE, name: 'Execute Macro', v: 4, params: [p('macro', 'u8', 'Macro ID')] },
  { code: 0xBC, name: 'Execute Extended Macro', v: 5, params: [p('macro', 'u16', 'Macro ID')] },
];

export const COMMAND_BY_CODE = Object.fromEntries(COMMANDS.map((c) => [c.code, c]));
const SIZE = { u8: 1, colour: 1, u16: 2, i16: 2, ref: 2, u32: 4 };

export function commandLength(bytes, pos) {
  const code = bytes[pos];
  if (code === 0xB3) {
    if (pos + 5 > bytes.length) return bytes.length - pos;
    return 5 + (bytes[pos + 3] | (bytes[pos + 4] << 8));
  }
  return COMMAND_BY_CODE[code]?.len ?? 8;
}

export function splitCommands(bytes) {
  const out = [];
  let pos = 0;
  while (pos < bytes.length) {
    const n = Math.max(1, Math.min(commandLength(bytes, pos), bytes.length - pos));
    out.push(Array.from(bytes.slice(pos, pos + n)));
    pos += n;
  }
  return out;
}

export function decodeCommand(bytes) {
  const def = COMMAND_BY_CODE[bytes[0]];
  if (!def) return null;
  const vals = {};
  let pos = 1;
  for (const pr of def.params) {
    if (pr.t === 'string') {
      const len = bytes[pos] | (bytes[pos + 1] << 8);
      vals[pr.k] = String.fromCharCode(...bytes.slice(pos + 2, pos + 2 + len));
      pos += 2 + len;
      continue;
    }
    const n = SIZE[pr.t];
    let v = 0;
    for (let i = n - 1; i >= 0; i--) v = v * 256 + (bytes[pos + i] ?? 0xFF);
    if (pr.t === 'i16' && v & 0x8000) v -= 0x10000;
    vals[pr.k] = v;
    pos += n;
  }
  return { def, vals };
}

export function encodeCommand(def, vals) {
  const out = [def.code];
  for (const pr of def.params) {
    let v = vals[pr.k] ?? pr.def ?? (pr.t === 'ref' ? 0xFFFF : pr.t === 'string' ? '' : 0);
    if (pr.t === 'string') {
      const s = String(v);
      out.push(s.length & 0xFF, s.length >> 8, ...[...s].map((c) => c.charCodeAt(0) & 0xFF));
      continue;
    }
    if (v < 0) v += 0x10000;
    for (let i = 0; i < SIZE[pr.t]; i++) { out.push(v & 0xFF); v = Math.floor(v / 256); }
  }
  if (!def.variable) while (out.length < (def.len ?? 8)) out.push(0xFF);
  return out;
}

export function defaultCommand(code) {
  return encodeCommand(COMMAND_BY_CODE[code], {});
}

export function describeCommand(bytes, nameOf = (id) => String(id)) {
  const d = decodeCommand(bytes);
  if (!d) return `Raw command 0x${(bytes[0] ?? 0).toString(16).toUpperCase()}`;
  const parts = d.def.params.filter((pr) => !pr.hidden).map((pr) => {
    const v = d.vals[pr.k];
    if (pr.t === 'ref') return nameOf(v);
    if (pr.t === 'string') return JSON.stringify(v);
    const opt = pr.options?.find(([ov]) => ov === v);
    return opt ? opt[1] : v;
  });
  return `${d.def.name}(${parts.join(', ')})`;
}

// Rewrite object references inside commands (used when an object ID changes).
export function remapCommandRefs(bytes, from, to) {
  const d = decodeCommand(bytes);
  if (!d) return bytes;
  let changed = false;
  for (const pr of d.def.params) if (pr.t === 'ref' && d.vals[pr.k] === from) { d.vals[pr.k] = to; changed = true; }
  return changed ? encodeCommand(d.def, d.vals).concat(d.def.variable ? [] : bytes.slice((d.def.len ?? 8))) : bytes;
}

export function commandRefs(bytes) {
  const d = decodeCommand(bytes);
  if (!d) return [];
  return d.def.params.filter((pr) => pr.t === 'ref').map((pr) => ({ label: pr.label, id: d.vals[pr.k] }));
}
