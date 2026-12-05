// ISO 11783-6 (ISOBUS Virtual Terminal) object definitions.
//
// Every object type is described by an ordered list of fields that matches the
// binary encoding in ISO 11783-6 Annex B (after the common Object ID + Type
// header). The same descriptions drive the IOP encoder/decoder, the property
// editor and validation, so adding or fixing an attribute only happens here.
//
// Field kinds:
//   u8 u16 u32 i16 i32 f32  numeric
//   colour                   u8 palette index
//   bool                     u8 0/1
//   enum                     numeric with a fixed list of options
//   packed                   u8/u16 split into bit parts (flags or small enums)
//   ref                      u16 object reference (0xFFFF = NULL)
//   pstr                     length-prefixed string, `length` stored in attrs.length
//   name8                    8 byte ISO 11783-5 NAME, stored as 16 hex chars
//   count                    element count (or byte count) of a later list field
//   children                 list of {id,x,y}
//   refs                     list of object IDs
//   macros                   list of {event, macro}
//   points                   list of {x,y}
//   langs                    list of 2-char language codes
//   bytes                    raw data, stored as base64
//   u8list                   list of u8 numbers
//   commands                 macro command list (array of byte arrays)
//   palette                  list of {r,g,b,a}
//   labels                   list of object label references
//   codeplanes               extended input attribute code planes (own count)
//   langpairs                list of {lang,country}

export const VT_VERSIONS = [2, 3, 4, 5, 6];
export const NULL_ID = 0xFFFF;

const f = (t, k, label, extra = {}) => ({ t, k, label, ...extra });
const u8 = (k, label, def = 0, extra) => f('u8', k, label, { def, ...extra });
const u16 = (k, label, def = 0, extra) => f('u16', k, label, { def, ...extra });
const i16 = (k, label, def = 0, extra) => f('i16', k, label, { def, ...extra });
const u32 = (k, label, def = 0, extra) => f('u32', k, label, { def, ...extra });
const i32 = (k, label, def = 0, extra) => f('i32', k, label, { def, ...extra });
const f32 = (k, label, def = 1, extra) => f('f32', k, label, { def, ...extra });
const colour = (k, label, def = 0, extra) => f('colour', k, label, { def, ...extra });
const bool = (k, label, def = 0, extra) => f('bool', k, label, { def, ...extra });
const ref = (k, label, types, extra) => f('ref', k, label, { types, def: NULL_ID, ...extra });
const en = (k, label, options, def = 0, extra) => f('enum', k, label, { options, def, size: 1, ...extra });
const packed = (k, label, parts, def = 0, extra) => f('packed', k, label, { parts, def, size: 1, ...extra });
const flag = (shift, label, v) => ({ shift, width: 1, label, v });
const pstr = (k, label, lenSize, extra) => f('pstr', k, label, { lenSize, def: '', ...extra });
const count = (of, size = 1, mode = 'items') => ({ t: 'count', of, size, mode });
const children = (label = 'Child objects') => f('children', 'children', label, { def: [] });
const macros = () => f('macros', 'macros', 'Macros', { def: [] });
const refs = (k, label, types) => f('refs', k, label, { types, def: [] });

// Types that are drawn on a mask.
export const OUTPUT_TYPES = [3, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 27, 36, 37, 43, 44, 48];
export const INPUT_TYPES = [7, 8, 9, 10];
export const MASK_CHILD_TYPES = [...OUTPUT_TYPES, ...INPUT_TYPES, 6];
export const KEY_CHILD_TYPES = OUTPUT_TYPES;
export const ANY = null; // any object type

const FONT_SIZES = [
  [6, 8], [8, 8], [8, 12], [12, 16], [16, 16], [16, 24], [24, 32], [32, 32],
  [32, 48], [48, 64], [64, 64], [64, 96], [96, 128], [128, 128], [128, 192],
];
export { FONT_SIZES };

const HJUST = [{ v: 0, l: 'Left' }, { v: 1, l: 'Middle' }, { v: 2, l: 'Right' }];
const VJUST = [{ v: 0, l: 'Top' }, { v: 1, l: 'Middle' }, { v: 2, l: 'Bottom' }];
const justification = () => packed('justification', 'Justification', [
  { shift: 0, width: 2, label: 'Horizontal', options: HJUST },
  { shift: 2, width: 2, label: 'Vertical', options: VJUST, v: 4 },
]);

const numberOptions = () => packed('options', 'Options', [
  flag(0, 'Transparent'),
  flag(1, 'Display leading zeros'),
  flag(2, 'Display zero as blank'),
  flag(3, 'Truncate (instead of round)', 4),
]);
const stringOptions = () => packed('options', 'Options', [
  flag(0, 'Transparent'),
  flag(1, 'Auto-wrap'),
  flag(2, 'Wrap on hyphen', 4),
]);
const FORMAT = [{ v: 0, l: 'Fixed decimal' }, { v: 1, l: 'Exponential' }];
const ANGLE = { min: 0, max: 180, help: 'Unit: 2 degrees, counter-clockwise from 3 o\'clock (0-180)' };

const AUX2_TYPES = [
  [0, 'Boolean - latching (maintains)'], [1, 'Analogue (maintains)'], [2, 'Boolean - non-latching'],
  [3, 'Analogue - return to 50%'], [4, 'Analogue - return to 0%'], [5, 'Dual Boolean - both latching'],
  [6, 'Dual Boolean - both non-latching'], [7, 'Dual Boolean - latching up'], [8, 'Dual Boolean - latching down'],
  [9, 'Combined analogue return 50% + dual Boolean latching'], [10, 'Combined analogue maintains + dual Boolean latching'],
  [11, 'Quadrature Boolean - non-latching'], [12, 'Quadrature analogue maintains'], [13, 'Quadrature analogue return to 50%'],
  [14, 'Bidirectional encoder'], [31, 'Remove assignment'],
].map(([v, l]) => ({ v, l }));

const WINDOW_TYPES = [
  'Free form', 'Numeric output value with units 1x1', 'Numeric output value no units 1x1', 'String output value 1x1',
  'Numeric input value with units 1x1', 'Numeric input value no units 1x1', 'String input value 1x1',
  'Horizontal linear bar graph no units 1x1', 'Single button 1x1', 'Double button 1x1',
  'Numeric output value with units 2x1', 'Numeric output value no units 2x1', 'String output value 2x1',
  'Numeric input value with units 2x1', 'Numeric input value no units 2x1', 'String input value 2x1',
  'Horizontal linear bar graph no units 2x1', 'Single button 2x1', 'Double button 2x1',
].map((l, v) => ({ v, l }));

export const OBJECT_TYPES = {
  0: {
    name: 'Working Set', short: 'WS', v: 2, cat: 'Top level', size: 'designator',
    childTypes: OUTPUT_TYPES,
    help: 'The root object. Its children make up the working set designator shown in the VT\'s working set selection area.',
    fields: [
      colour('backgroundColour', 'Background colour', 1),
      bool('selectable', 'Selectable', 1),
      ref('activeMask', 'Active mask', [1, 2, 34]),
      count('children'), count('macros'), count('languages'),
      children('Designator objects'), macros(),
      f('langs', 'languages', 'Language codes', { def: [], help: 'ISO 639 two letter codes, e.g. en, de, fr' }),
    ],
  },
  1: {
    name: 'Data Mask', short: 'DM', v: 2, cat: 'Top level', size: 'mask',
    childTypes: MASK_CHILD_TYPES,
    fields: [
      colour('backgroundColour', 'Background colour', 1),
      ref('softKeyMask', 'Soft key mask', [4]),
      count('children'), count('macros'), children(), macros(),
    ],
  },
  2: {
    name: 'Alarm Mask', short: 'AM', v: 2, cat: 'Top level', size: 'mask',
    childTypes: MASK_CHILD_TYPES,
    fields: [
      colour('backgroundColour', 'Background colour', 1),
      ref('softKeyMask', 'Soft key mask', [4]),
      en('priority', 'Priority', [{ v: 0, l: 'High (operator in danger)' }, { v: 1, l: 'Medium (machine malfunction)' }, { v: 2, l: 'Low (information)' }], 1),
      en('acousticSignal', 'Acoustic signal', [{ v: 0, l: 'Highest priority' }, { v: 1, l: 'Medium priority' }, { v: 2, l: 'Lowest priority' }, { v: 3, l: 'None (silent)' }], 3),
      count('children'), count('macros'), children(), macros(),
    ],
  },
  3: {
    name: 'Container', short: 'CO', v: 2, cat: 'Layout', size: 'wh',
    childTypes: MASK_CHILD_TYPES,
    fields: [
      u16('width', 'Width', 100), u16('height', 'Height', 60),
      bool('hidden', 'Hidden'),
      count('children'), count('macros'), children(), macros(),
    ],
  },
  4: {
    name: 'Soft Key Mask', short: 'SKM', v: 2, cat: 'Top level', size: 'skm',
    childTypes: [5, 27, 43],
    fields: [
      colour('backgroundColour', 'Background colour', 8),
      count('objects'), count('macros'),
      refs('objects', 'Keys', [5, 27, 43]), macros(),
    ],
  },
  5: {
    name: 'Key', short: 'K', v: 2, cat: 'Input', size: 'key',
    childTypes: KEY_CHILD_TYPES,
    fields: [
      colour('backgroundColour', 'Background colour', 7),
      u8('keyCode', 'Key code', 1, { help: 'Reported to the ECU in Soft Key Activation messages' }),
      count('children'), count('macros'), children(), macros(),
    ],
  },
  6: {
    name: 'Button', short: 'BU', v: 2, cat: 'Input', size: 'wh',
    childTypes: KEY_CHILD_TYPES,
    fields: [
      u16('width', 'Width', 100), u16('height', 'Height', 40),
      colour('backgroundColour', 'Background colour', 7),
      colour('borderColour', 'Border colour', 8),
      u8('keyCode', 'Key code', 1),
      packed('options', 'Options', [
        flag(0, 'Latchable', 3), flag(1, 'Latched state', 4), flag(2, 'Suppress border', 4),
        flag(3, 'Transparent background', 4), flag(4, 'Disabled', 4), flag(5, 'No border', 4),
      ]),
      count('children'), count('macros'), children(), macros(),
    ],
  },
  7: {
    name: 'Input Boolean', short: 'IB', v: 2, cat: 'Input', size: 'square',
    fields: [
      colour('backgroundColour', 'Background colour', 1),
      u16('width', 'Width', 24),
      ref('foregroundColour', 'Foreground (font attributes)', [23]),
      ref('variableReference', 'Variable reference', [21]),
      bool('value', 'Value'),
      bool('enabled', 'Enabled', 1),
      count('macros'), macros(),
    ],
  },
  8: {
    name: 'Input String', short: 'IS', v: 2, cat: 'Input', size: 'wh',
    fields: [
      u16('width', 'Width', 120), u16('height', 'Height', 24),
      colour('backgroundColour', 'Background colour', 1),
      ref('fontAttributes', 'Font attributes', [23]),
      ref('inputAttributes', 'Input attributes', [26, 38]),
      stringOptions(),
      ref('variableReference', 'Variable reference', [22]),
      justification(),
      pstr('value', 'Value', 1),
      bool('enabled', 'Enabled', 1),
      count('macros'), macros(),
    ],
  },
  9: {
    name: 'Input Number', short: 'IN', v: 2, cat: 'Input', size: 'wh',
    fields: [
      u16('width', 'Width', 80), u16('height', 'Height', 24),
      colour('backgroundColour', 'Background colour', 1),
      ref('fontAttributes', 'Font attributes', [23]),
      numberOptions(),
      ref('variableReference', 'Variable reference', [21]),
      u32('value', 'Value (raw)'),
      u32('minValue', 'Minimum (raw)'),
      u32('maxValue', 'Maximum (raw)', 100),
      i32('offset', 'Offset'),
      f32('scale', 'Scale', 1),
      u8('numberOfDecimals', 'Number of decimals', 0, { max: 7 }),
      en('format', 'Format', FORMAT),
      justification(),
      packed('options2', 'Options 2', [flag(0, 'Enabled'), flag(1, 'Real-time data input', 4)], 1,
        { help: 'Version 2/3 call this byte "Enabled"' }),
      count('macros'), macros(),
    ],
  },
  10: {
    name: 'Input List', short: 'IL', v: 2, cat: 'Input', size: 'wh',
    fields: [
      u16('width', 'Width', 100), u16('height', 'Height', 30),
      ref('variableReference', 'Variable reference', [21]),
      u8('value', 'Selected index'),
      count('items'),
      packed('options', 'Options', [flag(0, 'Enabled'), flag(1, 'Real-time data input', 4)], 1,
        { help: 'Version 2/3 call this byte "Enabled"' }),
      count('macros'),
      refs('items', 'List items', ANY),
      macros(),
    ],
  },
  11: {
    name: 'Output String', short: 'OS', v: 2, cat: 'Output', size: 'wh',
    fields: [
      u16('width', 'Width', 120), u16('height', 'Height', 20),
      colour('backgroundColour', 'Background colour', 1),
      ref('fontAttributes', 'Font attributes', [23]),
      stringOptions(),
      ref('variableReference', 'Variable reference', [22]),
      justification(),
      pstr('value', 'Value', 2),
      count('macros'), macros(),
    ],
  },
  12: {
    name: 'Output Number', short: 'ON', v: 2, cat: 'Output', size: 'wh',
    fields: [
      u16('width', 'Width', 80), u16('height', 'Height', 20),
      colour('backgroundColour', 'Background colour', 1),
      ref('fontAttributes', 'Font attributes', [23]),
      numberOptions(),
      ref('variableReference', 'Variable reference', [21]),
      u32('value', 'Value (raw)'),
      i32('offset', 'Offset'),
      f32('scale', 'Scale', 1),
      u8('numberOfDecimals', 'Number of decimals', 0, { max: 7 }),
      en('format', 'Format', FORMAT),
      justification(),
      count('macros'), macros(),
    ],
  },
  13: {
    name: 'Output Line', short: 'OL', v: 2, cat: 'Shapes', size: 'wh',
    fields: [
      ref('lineAttributes', 'Line attributes', [24]),
      u16('width', 'Width', 80), u16('height', 'Height', 0),
      en('lineDirection', 'Line direction', [{ v: 0, l: 'Top-left to bottom-right' }, { v: 1, l: 'Bottom-left to top-right' }]),
      count('macros'), macros(),
    ],
  },
  14: {
    name: 'Output Rectangle', short: 'OR', v: 2, cat: 'Shapes', size: 'wh',
    fields: [
      ref('lineAttributes', 'Line attributes', [24]),
      u16('width', 'Width', 80), u16('height', 'Height', 50),
      packed('lineSuppression', 'Line suppression', [flag(0, 'Top'), flag(1, 'Right'), flag(2, 'Bottom'), flag(3, 'Left')]),
      ref('fillAttributes', 'Fill attributes', [25]),
      count('macros'), macros(),
    ],
  },
  15: {
    name: 'Output Ellipse', short: 'OE', v: 2, cat: 'Shapes', size: 'wh',
    fields: [
      ref('lineAttributes', 'Line attributes', [24]),
      u16('width', 'Width', 60), u16('height', 'Height', 60),
      en('ellipseType', 'Ellipse type', [{ v: 0, l: 'Closed ellipse' }, { v: 1, l: 'Open (arc)' }, { v: 2, l: 'Closed segment' }, { v: 3, l: 'Closed section (pie)' }]),
      u8('startAngle', 'Start angle', 0, ANGLE),
      u8('endAngle', 'End angle', 180, ANGLE),
      ref('fillAttributes', 'Fill attributes', [25]),
      count('macros'), macros(),
    ],
  },
  16: {
    name: 'Output Polygon', short: 'OP', v: 2, cat: 'Shapes', size: 'wh',
    fields: [
      u16('width', 'Width', 60), u16('height', 'Height', 60),
      ref('lineAttributes', 'Line attributes', [24]),
      ref('fillAttributes', 'Fill attributes', [25]),
      en('polygonType', 'Polygon type', [{ v: 0, l: 'Convex' }, { v: 1, l: 'Non-convex' }, { v: 2, l: 'Complex' }, { v: 3, l: 'Open' }]),
      count('points'), count('macros'),
      f('points', 'points', 'Points', { def: [] }),
      macros(),
    ],
  },
  17: {
    name: 'Output Meter', short: 'OM', v: 2, cat: 'Graphs', size: 'square',
    fields: [
      u16('width', 'Width (diameter)', 100),
      colour('needleColour', 'Needle colour', 12),
      colour('borderColour', 'Border colour', 0),
      colour('arcAndTickColour', 'Arc and tick colour', 0),
      packed('options', 'Options', [flag(0, 'Draw arc'), flag(1, 'Draw border'), flag(2, 'Draw ticks'),
        { shift: 3, width: 1, label: 'Deflection direction', options: [{ v: 0, l: 'Anticlockwise' }, { v: 1, l: 'Clockwise' }] }], 0x0F),
      u8('numberOfTicks', 'Number of ticks', 6),
      u8('startAngle', 'Start angle', 165, ANGLE),
      u8('endAngle', 'End angle', 15, ANGLE),
      u16('minValue', 'Minimum value'), u16('maxValue', 'Maximum value', 100),
      ref('variableReference', 'Variable reference', [21]),
      u16('value', 'Value', 50),
      count('macros'), macros(),
    ],
  },
  18: {
    name: 'Output Linear Bar Graph', short: 'OLBG', v: 2, cat: 'Graphs', size: 'wh',
    fields: [
      u16('width', 'Width', 30), u16('height', 'Height', 100),
      colour('colour', 'Bar colour', 2),
      colour('targetLineColour', 'Target line colour', 12),
      packed('options', 'Options', [flag(0, 'Draw border'), flag(1, 'Draw target line'), flag(2, 'Draw ticks'),
        { shift: 3, width: 1, label: 'Bar type', options: [{ v: 0, l: 'Filled' }, { v: 1, l: 'Line (not filled)' }] },
        { shift: 4, width: 1, label: 'Axis', options: [{ v: 0, l: 'Vertical' }, { v: 1, l: 'Horizontal' }] },
        { shift: 5, width: 1, label: 'Direction', options: [{ v: 0, l: 'Grows up / right' }, { v: 1, l: 'Grows down / left' }] }], 0x03),
      u8('numberOfTicks', 'Number of ticks', 5),
      u16('minValue', 'Minimum value'), u16('maxValue', 'Maximum value', 100),
      ref('variableReference', 'Variable reference', [21]),
      u16('value', 'Value', 60),
      ref('targetValueVariableReference', 'Target value variable', [21]),
      u16('targetValue', 'Target value', 80),
      count('macros'), macros(),
    ],
  },
  19: {
    name: 'Output Arched Bar Graph', short: 'OABG', v: 2, cat: 'Graphs', size: 'wh',
    fields: [
      u16('width', 'Width', 100), u16('height', 'Height', 100),
      colour('colour', 'Bar colour', 2),
      colour('targetLineColour', 'Target line colour', 12),
      packed('options', 'Options', [flag(0, 'Draw border'), flag(1, 'Draw target line'),
        { shift: 3, width: 1, label: 'Bar type', options: [{ v: 0, l: 'Filled' }, { v: 1, l: 'Line (not filled)' }] },
        { shift: 4, width: 1, label: 'Deflection direction', options: [{ v: 0, l: 'Anticlockwise' }, { v: 1, l: 'Clockwise' }] }], 0x13),
      u8('startAngle', 'Start angle', 165, ANGLE),
      u8('endAngle', 'End angle', 15, ANGLE),
      u16('barGraphWidth', 'Bar width', 15),
      u16('minValue', 'Minimum value'), u16('maxValue', 'Maximum value', 100),
      ref('variableReference', 'Variable reference', [21]),
      u16('value', 'Value', 60),
      ref('targetValueVariableReference', 'Target value variable', [21]),
      u16('targetValue', 'Target value', 80),
      count('macros'), macros(),
    ],
  },
  20: {
    name: 'Picture Graphic', short: 'PG', v: 2, cat: 'Graphics', size: 'picture',
    fields: [
      u16('width', 'Display width', 32, { help: 'Picture is scaled to this width, keeping aspect ratio' }),
      u16('actualWidth', 'Actual width', 32, { readonly: true }),
      u16('actualHeight', 'Actual height', 32, { readonly: true }),
      en('format', 'Format', [{ v: 0, l: 'Monochrome (1 bit)' }, { v: 1, l: '16 colour (4 bit)' }, { v: 2, l: '256 colour (8 bit)' }], 2, { readonly: true }),
      packed('options', 'Options', [flag(0, 'Transparent'), flag(1, 'Flashing'), flag(2, 'Run-length encoded')]),
      colour('transparencyColour', 'Transparency colour', 1),
      count('data', 4, 'bytes'), count('macros'),
      f('bytes', 'data', 'Raw data', { def: '' }),
      macros(),
    ],
  },
  21: {
    name: 'Number Variable', short: 'NV', v: 2, cat: 'Variables',
    fields: [u32('value', 'Value')],
  },
  22: {
    name: 'String Variable', short: 'SV', v: 2, cat: 'Variables',
    fields: [pstr('value', 'Value', 2)],
  },
  23: {
    name: 'Font Attributes', short: 'FA', v: 2, cat: 'Attributes',
    fields: [
      colour('fontColour', 'Font colour', 0),
      en('fontSize', 'Font size', FONT_SIZES.map(([w, h], v) => ({ v, l: `${w} x ${h}` })), 3),
      en('fontType', 'Font type', [
        { v: 0, l: 'ISO 8859-1 (Latin 1)' }, { v: 1, l: 'ISO 8859-15 (Latin 9)', vv: 3 }, { v: 2, l: 'ISO 8859-2 (Latin 2)', vv: 4 },
        { v: 4, l: 'ISO 8859-4 (Latin 4)', vv: 4 }, { v: 5, l: 'ISO 8859-5 (Cyrillic)', vv: 4 }, { v: 7, l: 'ISO 8859-7 (Greek)', vv: 4 },
        { v: 0xFF, l: 'Proprietary' },
      ]),
      packed('fontStyle', 'Font style', [flag(0, 'Bold'), flag(1, 'Crossed out'), flag(2, 'Underlined'), flag(3, 'Italic'),
        flag(4, 'Inverted'), flag(5, 'Flashing inverted'), flag(6, 'Flashing hidden'), flag(7, 'Proportional', 4)]),
      count('macros'), macros(),
    ],
  },
  24: {
    name: 'Line Attributes', short: 'LA', v: 2, cat: 'Attributes',
    fields: [
      colour('lineColour', 'Line colour', 0),
      u8('lineWidth', 'Line width', 1),
      f('lineart', 'lineArt', 'Line art', { def: 0xFFFF, help: '16 bit pattern, MSB first. FFFF = solid' }),
      count('macros'), macros(),
    ],
  },
  25: {
    name: 'Fill Attributes', short: 'FIA', v: 2, cat: 'Attributes',
    fields: [
      en('fillType', 'Fill type', [{ v: 0, l: 'No fill' }, { v: 1, l: 'Fill with line colour' }, { v: 2, l: 'Fill with fill colour' }, { v: 3, l: 'Fill with pattern' }], 2),
      colour('fillColour', 'Fill colour', 7),
      ref('fillPattern', 'Fill pattern', [20]),
      count('macros'), macros(),
    ],
  },
  26: {
    name: 'Input Attributes', short: 'IA', v: 2, cat: 'Attributes',
    fields: [
      en('validationType', 'Validation type', [{ v: 0, l: 'Only listed characters are valid' }, { v: 1, l: 'Listed characters are invalid' }]),
      pstr('validationString', 'Characters', 1, { auto: true }),
      count('macros'), macros(),
    ],
  },
  27: {
    name: 'Object Pointer', short: 'PT', v: 2, cat: 'Layout', size: 'pointer',
    fields: [ref('value', 'Points to', ANY)],
  },
  28: {
    name: 'Macro', short: 'MA', v: 2, cat: 'Macros',
    fields: [count('commands', 2, 'bytes'), f('commands', 'commands', 'Commands', { def: [] })],
  },
  29: {
    name: 'Auxiliary Function Type 1', short: 'AF1', v: 2, cat: 'Auxiliary', size: 'key', legacy: true,
    childTypes: OUTPUT_TYPES,
    fields: [
      colour('backgroundColour', 'Background colour', 1),
      en('functionType', 'Function type', [{ v: 0, l: 'Latching Boolean' }, { v: 1, l: 'Analogue' }, { v: 2, l: 'Non-latching Boolean' }]),
      count('children'), children(),
    ],
  },
  30: {
    name: 'Auxiliary Input Type 1', short: 'AI1', v: 2, cat: 'Auxiliary', size: 'key', legacy: true,
    childTypes: OUTPUT_TYPES,
    fields: [
      colour('backgroundColour', 'Background colour', 1),
      en('functionType', 'Function type', [{ v: 0, l: 'Latching Boolean' }, { v: 1, l: 'Analogue' }, { v: 2, l: 'Non-latching Boolean' }]),
      u8('inputId', 'Input ID'),
      count('children'), children(),
    ],
  },
  31: {
    name: 'Auxiliary Function Type 2', short: 'AF2', v: 3, cat: 'Auxiliary', size: 'key',
    childTypes: OUTPUT_TYPES,
    fields: [
      colour('backgroundColour', 'Background colour', 1),
      packed('functionAttributes', 'Function attributes', [
        { shift: 0, width: 5, label: 'Function type', options: AUX2_TYPES },
        flag(5, 'Critical control'), flag(6, 'Assignment restriction'), flag(7, 'Single assignment'),
      ]),
      count('children'), children(),
    ],
  },
  32: {
    name: 'Auxiliary Input Type 2', short: 'AI2', v: 3, cat: 'Auxiliary', size: 'key',
    childTypes: OUTPUT_TYPES,
    fields: [
      colour('backgroundColour', 'Background colour', 1),
      packed('functionAttributes', 'Function attributes', [
        { shift: 0, width: 5, label: 'Function type', options: AUX2_TYPES },
        flag(5, 'Critical control'), flag(7, 'Single assignment'),
      ]),
      count('children'), children(),
    ],
  },
  33: {
    name: 'Auxiliary Control Designator Type 2', short: 'ACD', v: 3, cat: 'Auxiliary', size: 'key',
    fields: [
      en('pointerType', 'Pointer type', [
        { v: 0, l: 'Auxiliary object (designator)' }, { v: 1, l: 'Assigned auxiliary object' },
        { v: 2, l: 'Working set of auxiliary object' }, { v: 3, l: 'Working set of assigned object' },
      ]),
      ref('auxiliaryObjectId', 'Auxiliary object', [31, 32]),
    ],
  },
  34: {
    name: 'Window Mask', short: 'WM', v: 4, cat: 'Top level', size: 'window',
    childTypes: MASK_CHILD_TYPES,
    fields: [
      u8('width', 'Width (cells)', 1), u8('height', 'Height (cells)', 1),
      en('windowType', 'Window type', WINDOW_TYPES),
      colour('backgroundColour', 'Background colour', 1),
      packed('options', 'Options', [flag(0, 'Available'), flag(1, 'Transparent')], 1),
      ref('name', 'Name (output string)', [11, 27]),
      ref('windowTitle', 'Window title', [11, 27]),
      ref('windowIcon', 'Window icon', OUTPUT_TYPES),
      count('objectReferences'), count('children'), count('macros'),
      refs('objectReferences', 'Object references', ANY),
      children(), macros(),
    ],
  },
  35: {
    name: 'Key Group', short: 'KG', v: 4, cat: 'Top level', size: 'skm',
    childTypes: [5, 27, 43],
    fields: [
      packed('options', 'Options', [flag(0, 'Available'), flag(1, 'Transparent')], 1),
      ref('name', 'Name (output string)', [11, 27]),
      ref('keyGroupIcon', 'Key group icon', OUTPUT_TYPES),
      count('objects'), count('macros'),
      refs('objects', 'Keys', [5, 27]), macros(),
    ],
  },
  36: {
    name: 'Graphics Context', short: 'GC', v: 4, cat: 'Graphics', size: 'viewport',
    fields: [
      u16('viewportWidth', 'Viewport width', 100), u16('viewportHeight', 'Viewport height', 100),
      i16('viewportX', 'Viewport X'), i16('viewportY', 'Viewport Y'),
      u16('canvasWidth', 'Canvas width', 100), u16('canvasHeight', 'Canvas height', 100),
      f32('viewportZoom', 'Viewport zoom', 1),
      i16('cursorX', 'Graphics cursor X'), i16('cursorY', 'Graphics cursor Y'),
      colour('foregroundColour', 'Foreground colour', 0),
      colour('backgroundColour', 'Background colour', 1),
      ref('fontAttributes', 'Font attributes', [23]),
      ref('lineAttributes', 'Line attributes', [24]),
      ref('fillAttributes', 'Fill attributes', [25]),
      en('format', 'Format', [{ v: 0, l: 'Monochrome' }, { v: 1, l: '16 colour' }, { v: 2, l: '256 colour' }], 2),
      packed('options', 'Options', [flag(0, 'Transparent'), flag(1, 'Use line/fill/font colours')]),
      colour('transparencyColour', 'Transparency colour', 1),
    ],
  },
  37: {
    name: 'Output List', short: 'OLI', v: 4, cat: 'Output', size: 'wh',
    fields: [
      u16('width', 'Width', 100), u16('height', 'Height', 30),
      ref('variableReference', 'Variable reference', [21]),
      u8('value', 'Selected index'),
      count('items'), count('macros'),
      refs('items', 'List items', ANY), macros(),
    ],
  },
  38: {
    name: 'Extended Input Attributes', short: 'EIA', v: 4, cat: 'Attributes',
    fields: [
      en('validationType', 'Validation type', [{ v: 0, l: 'Listed characters are valid' }, { v: 1, l: 'Listed characters are invalid' }]),
      f('codeplanes', 'codePlanes', 'Code planes', { def: [] }),
    ],
  },
  39: {
    name: 'Colour Map', short: 'CM', v: 4, cat: 'Attributes',
    fields: [count('indexes', 2), f('u8list', 'indexes', 'Colour indexes', { def: [] })],
  },
  40: {
    name: 'Object Label Reference List', short: 'OLRL', v: 4, cat: 'Attributes',
    fields: [count('labels', 2), f('labels', 'labels', 'Labels', { def: [] })],
  },
  41: {
    name: 'External Object Definition', short: 'EOD', v: 5, cat: 'External',
    fields: [
      packed('options', 'Options', [flag(0, 'Enabled')], 1),
      f('name8', 'name', 'Allowed master NAME', { def: 'FFFFFFFFFFFFFFFF' }),
      count('objects'),
      refs('objects', 'Exported objects', ANY),
    ],
  },
  42: {
    name: 'External Reference NAME', short: 'ERN', v: 5, cat: 'External',
    fields: [
      packed('options', 'Options', [flag(0, 'Enabled')], 1),
      f('name8', 'name', 'Referenced working set NAME', { def: '0000000000000000' }),
    ],
  },
  43: {
    name: 'External Object Pointer', short: 'EOP', v: 5, cat: 'External', size: 'pointer',
    fields: [
      ref('defaultObject', 'Default object', ANY),
      ref('externalReferenceName', 'External reference NAME', [42]),
      u16('externalObjectId', 'External object ID', NULL_ID),
    ],
  },
  44: {
    name: 'Animation', short: 'AN', v: 5, cat: 'Graphics', size: 'wh',
    childTypes: OUTPUT_TYPES,
    fields: [
      u16('width', 'Width', 60), u16('height', 'Height', 60),
      u16('refreshInterval', 'Refresh interval (ms)', 500),
      u8('value', 'Current child index'),
      bool('enabled', 'Enabled', 1),
      u8('firstChildIndex', 'First child index'),
      u8('lastChildIndex', 'Last child index'),
      u8('defaultChildIndex', 'Default child index'),
      packed('options', 'Options', [
        { shift: 0, width: 2, label: 'Animation sequence', options: [{ v: 0, l: 'Single shot' }, { v: 1, l: 'Loop' }] },
        { shift: 2, width: 2, label: 'Disabled behaviour', options: [{ v: 0, l: 'Pause' }, { v: 1, l: 'Reset to first' }, { v: 2, l: 'Default object' }, { v: 3, l: 'Blank' }] },
      ], 1),
      count('children'), count('macros'), children('Frames'), macros(),
    ],
  },
  45: {
    name: 'Colour Palette', short: 'CP', v: 6, cat: 'Attributes',
    fields: [u16('options', 'Options'), count('colours', 2), f('palette', 'colours', 'Colours', { def: [] })],
  },
  46: {
    name: 'Graphic Data', short: 'GD', v: 6, cat: 'Graphics',
    fields: [
      en('format', 'Format', [{ v: 0, l: 'PNG' }]),
      count('data', 4, 'bytes'),
      f('bytes', 'data', 'Data', { def: '' }),
    ],
  },
  47: {
    name: 'Working Set Special Controls', short: 'WSSC', v: 6, cat: 'Top level',
    fields: [
      ref('colourMap', 'Colour map', [39]),
      ref('colourPalette', 'Colour palette', [45]),
      count('languagePairs'),
      f('langpairs', 'languagePairs', 'Language pairs', { def: [] }),
    ],
  },
  48: {
    name: 'Scaled Graphic', short: 'SG', v: 6, cat: 'Graphics', size: 'wh',
    fields: [
      u16('width', 'Width', 64), u16('height', 'Height', 64),
      en('scaleType', 'Scale type', [{ v: 0, l: 'No scaling' }, { v: 1, l: 'Scale to width' }, { v: 2, l: 'Scale to height' }, { v: 3, l: 'Scale to fit' }, { v: 4, l: 'Stretch' }], 3),
      packed('options', 'Options', [flag(0, 'Flashing')]),
      ref('value', 'Graphic', [20, 46]),
      count('macros'), macros(),
    ],
  },
};

export const CATEGORIES = ['Top level', 'Layout', 'Output', 'Input', 'Shapes', 'Graphs', 'Graphics', 'Attributes', 'Variables', 'Macros', 'Auxiliary', 'External'];

// Range used when allocating IDs for a new object of each type, to keep pools readable.
export function idBase(type) {
  if (type === 0) return 0;
  if (type === 28) return 0; // macros: event lists reference macros with 8 bit IDs
  return type * 1000;
}

export function typeName(type) {
  return OBJECT_TYPES[type]?.name ?? `Unknown type ${type}`;
}

export function dataFields(type) {
  return (OBJECT_TYPES[type]?.fields ?? []).filter((fl) => fl.t !== 'count');
}

export function defaultAttrs(type) {
  const attrs = {};
  for (const fl of dataFields(type)) {
    attrs[fl.k] = structuredClone(fl.def);
    if (fl.t === 'pstr' && !fl.auto) attrs.length = 0;
  }
  return attrs;
}

// Macro events (ISO 11783-6 Table A.2)
export const EVENTS = [
  [1, 'On Activate'], [2, 'On Deactivate'], [3, 'On Show'], [4, 'On Hide'], [5, 'On Enable'], [6, 'On Disable'],
  [7, 'On Change Active Mask'], [8, 'On Change Soft Key Mask'], [9, 'On Change Attribute'], [10, 'On Change Background Colour'],
  [11, 'On Change Font Attributes'], [12, 'On Change Line Attributes'], [13, 'On Change Fill Attributes'],
  [14, 'On Change Child Location'], [15, 'On Change Size'], [16, 'On Change Value'], [17, 'On Change Priority'],
  [18, 'On Change End Point'], [19, 'On Input Field Selection'], [20, 'On Input Field Deselection'], [21, 'On ESC'],
  [22, 'On Entry of a Value'], [23, 'On Entry of a New Value'], [24, 'On Key Press'], [25, 'On Key Release'],
  [26, 'On Change Child Position'], [27, 'On Pointing Event Press'], [28, 'On Pointing Event Release'],
].map(([v, l]) => ({ v, l }));
