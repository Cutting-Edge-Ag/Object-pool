import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OBJECT_TYPES } from '../js/schema.js';
import { encodeObject, decodeObject, encodePool, decodePool } from '../js/iop.js';
import { Reader, toBase64, fromBase64 } from '../js/bytes.js';
import { emptyProject, createObject, starterProject, validate, changeId, deleteObjects } from '../js/pool.js';
import { defaultCommand, splitCommands, encodeCommand, COMMAND_BY_CODE, decodeCommand } from '../js/macros.js';
import { rleEncode, rleDecode, encodePixels, decodePixels } from '../js/picture.js';

function sample(type) {
  const p = emptyProject();
  p.vtVersion = 6;
  const o = createObject(p, type);
  const a = o.attrs;
  if (a.children) a.children.push({ id: 1234, x: -5, y: 300 });
  if (a.macros) a.macros.push({ event: 1, macro: 7 });
  if (a.objects) a.objects.push(5001, 5002);
  if (a.items) a.items.push(11001, 0xFFFF);
  if (type === 28) a.commands = [defaultCommand(0xA0), encodeCommand(COMMAND_BY_CODE[0xB3], { objectId: 11000, string: 'Hello' }), defaultCommand(0xB4)];
  if (type === 20) { a.actualWidth = 3; a.actualHeight = 2; a.width = 6; a.data = toBase64(Uint8Array.from([1, 2, 3, 4, 5, 6])); }
  if (type === 39) a.indexes = [0, 1, 2, 3];
  if (type === 40) a.labels = [{ id: 1, stringVariable: 22000, fontType: 0, graphic: 0xFFFF }];
  if (type === 45) a.colours = [{ r: 1, g: 2, b: 3, a: 255 }];
  if (type === 38) a.codePlanes = [{ plane: 0, ranges: [{ first: 0x30, last: 0x39 }] }];
  if (type === 47) a.languagePairs = [{ lang: 'en', country: 'US' }];
  if (type === 42) a.name = '0123456789ABCDEF';
  if (type === 16) a.points = [{ x: 1, y: 2 }, { x: 3, y: 4 }];
  if (type === 26) a.validationString = '0123456789';
  if (type === 11) { a.value = 'Hi'; a.length = 5; }
  if (type === 9) { a.scale = 0.5; a.offset = -100; }
  return o;
}

for (const t of Object.keys(OBJECT_TYPES).map(Number)) {
  test(`round-trip ${OBJECT_TYPES[t].name}`, () => {
    const o = sample(t);
    const bytes = encodeObject(o);
    const r = new Reader(bytes);
    const back = decodeObject(r);
    assert.equal(r.pos, bytes.length, 'consumed all bytes');
    assert.equal(back.id, o.id);
    assert.equal(back.type, t);
    const expected = structuredClone(o.attrs);
    if (t === 11) expected.value = 'Hi   '; // padded to length
    if (t === 8 || t === 22) expected.value = ' '.repeat(expected.length);
    assert.deepEqual(back.attrs, expected);
    assert.deepEqual(encodeObject({ ...back }), bytes, 're-encodes identically');
  });
}

test('known encodings', () => {
  // Number Variable 21000 = 0x1234_5678
  const nv = { id: 0x5208, type: 21, attrs: { value: 0x12345678 } };
  assert.deepEqual([...encodeObject(nv)], [0x08, 0x52, 21, 0x78, 0x56, 0x34, 0x12]);
  // Output String: id 1, w 10 h 20 bg 1 font 2 opt 0 var NULL just 0 len 3 "abc" macros 0
  const os = { id: 1, type: 11, attrs: { width: 10, height: 20, backgroundColour: 1, fontAttributes: 2, options: 0, variableReference: 0xFFFF, justification: 0, value: 'abc', length: 3, macros: [] } };
  assert.deepEqual([...encodeObject(os)], [1, 0, 11, 10, 0, 20, 0, 1, 2, 0, 0, 0xFF, 0xFF, 0, 3, 0, 0x61, 0x62, 0x63, 0]);
  // Data mask with one child and one macro
  const dm = { id: 1000, type: 1, attrs: { backgroundColour: 1, softKeyMask: 4000, children: [{ id: 3, x: 10, y: -1 }], macros: [{ event: 1, macro: 2 }] } };
  assert.deepEqual([...encodeObject(dm)], [0xE8, 0x03, 1, 1, 0xA0, 0x0F, 1, 1, 3, 0, 10, 0, 0xFF, 0xFF, 1, 2]);
});

test('starter pool encodes, decodes and validates cleanly', () => {
  const p = starterProject();
  const bytes = encodePool(p);
  const objs = decodePool(bytes);
  assert.equal(objs.length, Object.keys(p.objects).length);
  assert.equal(objs[0].type, 0, 'working set first');
  const errors = validate(p).filter((i) => i.level === 'error');
  assert.deepEqual(errors, []);
});

test('changeId and delete keep references consistent', () => {
  const p = starterProject();
  const dm = Object.values(p.objects).find((o) => o.type === 1);
  changeId(p, dm.id, 1500);
  const ws = Object.values(p.objects).find((o) => o.type === 0);
  assert.equal(ws.attrs.activeMask, 1500);
  const title = Object.values(p.objects).find((o) => o.name === 'Title');
  deleteObjects(p, [title.id]);
  assert.ok(!p.objects[1500].attrs.children.some((c) => c.id === title.id));
});

test('macro command splitting', () => {
  const cmds = [defaultCommand(0xA0), encodeCommand(COMMAND_BY_CODE[0xB3], { objectId: 1, string: 'abc' }), defaultCommand(0xB4), defaultCommand(0xA8)];
  assert.deepEqual(splitCommands(Uint8Array.from(cmds.flat())), cmds);
  assert.equal(decodeCommand(cmds[1]).vals.string, 'abc');
});

test('picture pixels and RLE', () => {
  const px = Uint8Array.from([0, 1, 1, 0, 1, 0, 0, 1, 1, 1]);
  for (const format of [0, 1, 2]) {
    for (const rle of [false, true]) {
      const data = encodePixels(px, 5, 2, format, rle);
      const back = decodePixels({ actualWidth: 5, actualHeight: 2, format, options: rle ? 4 : 0, data: toBase64(data) });
      assert.deepEqual([...back], [...px]);
    }
  }
  const raw = Uint8Array.from([5, 5, 5, 5, 1, 2, 2]);
  assert.deepEqual([...rleDecode(rleEncode(raw))], [...raw]);
  assert.deepEqual([...fromBase64(toBase64(raw))], [...raw]);
});
