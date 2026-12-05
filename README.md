# ISOBUS VT Object Pool Editor

A web-based editor for ISO 11783-6 (ISOBUS Virtual Terminal) object pools. It runs entirely in the browser,
needs no build step and has no dependencies.

## Run it

Open `index.html` from any static web server, for example:

```sh
npm start            # python3 -m http.server 8080, then open http://localhost:8080
```

ES modules don't load from `file://`, so a server (or GitHub Pages) is required.

## What it does

- **All 49 object types** from VT version 2 through 6, from Working Set to Scaled Graphic, with every attribute
  editable. Option bytes are broken out into named flags, and justification, colours, fonts and line art each get their own controls.
- **Target VT version.** Object types and option bits newer than the selected version are hidden from the Add
  menu, marked `v4+` and so on in the property panel, and flagged by validation.
- **Visual layout.** Data and alarm masks are drawn with their soft key mask. Drag objects to move them and drag
  the corner handle to resize. Grid snapping, arrow-key nudging and align buttons are built in. You can also drag objects from the
  tree onto the canvas to reuse them in another parent.
- **Preview screen settings** for data mask size, soft key size, keys per page and columns, with presets.
- **Macros.** Event-to-macro lists on every object, plus a command editor for all common VT commands. Unknown commands are kept as raw bytes.
- **Picture import.** PNG, JPEG, GIF or SVG files are converted to 1, 4 or 8 bit VT palette data, with optional dithering,
  run-length encoding and transparency.
- **Validation.** It checks for missing or wrongly typed references, objects outside their parent, version
  mismatches, macro ID limits and unused objects. Click an issue to jump to the object.
- **Files:**
  - *Export .iop*: the binary pool in Annex B encoding that the ECU uploads to the VT.
  - *Export .h*: `#define` object IDs that match your object names.
  - *Save / Open*: a JSON project file that keeps names and preview settings. *Open* also imports existing `.iop` files.
- Undo and redo, copy and paste, duplicate, and autosave to browser storage.

## Layout

```
index.html          UI shell
css/app.css         styles
js/schema.js        object type definitions (fields in Annex B byte order) - the single source of truth
js/iop.js           binary encode/decode driven by the schema
js/pool.js          model helpers, references, validation, starter pool
js/macros.js        macro command definitions
js/render.js        canvas rendering of VT objects
js/picture.js       picture graphic pixel packing and RLE
js/canvas.js, tree.js, props.js, dialogs.js, app.js, state.js   editor UI
tests/              node --test round-trip tests (npm test)
```

## Notes and limits

- The preview approximates a VT. Fonts, borders and button faces differ between terminals, so check on real hardware.
- Event macro lists use 8 bit macro IDs (0–255), so keep macro IDs in that range.
- The VT 5 and 6 additions (external objects, animation, colour palette, graphic data, special controls, scaled
  graphic) follow the published layouts as closely as possible. Verify them against your copy of the standard
  before you rely on them in production.
