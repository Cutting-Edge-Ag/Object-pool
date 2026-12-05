// Picture import and screen settings dialogs.
import { app } from './state.js';
import { getObj } from './pool.js';
import { makePalette } from './palette.js';
import { imageToPicture, decodePixels } from './picture.js';

let picTarget = null, picImage = null;

export function initDialogs() {
  const dlg = document.getElementById('pictureDlg');
  const fileIn = document.getElementById('picFile');
  const wIn = document.getElementById('picW'), hIn = document.getElementById('picH');
  fileIn.onchange = () => {
    const f = fileIn.files[0];
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      picImage = img;
      // Default: keep size but cap to the data mask.
      const max = app.project.settings.maskWidth;
      const scale = Math.min(1, max / img.width, max / img.height);
      wIn.value = Math.max(1, Math.round(img.width * scale));
      hIn.value = Math.max(1, Math.round(img.height * scale));
      updatePreview();
    };
    img.src = URL.createObjectURL(f);
  };
  wIn.oninput = () => { if (picImage) hIn.value = Math.max(1, Math.round(wIn.value * picImage.height / picImage.width)); updatePreview(); };
  hIn.oninput = () => { if (picImage) wIn.value = Math.max(1, Math.round(hIn.value * picImage.width / picImage.height)); updatePreview(); };
  for (const id of ['picFormat', 'picDither', 'picRle', 'picTrans']) document.getElementById(id).onchange = updatePreview;
  dlg.addEventListener('close', () => {
    if (dlg.returnValue !== 'ok' || !picImage || picTarget === null) return;
    const res = convert();
    app.edit((p) => {
      const o = getObj(p, picTarget);
      Object.assign(o.attrs, { width: res.width, actualWidth: res.actualWidth, actualHeight: res.actualHeight, format: res.format, data: res.data, transparencyColour: +document.getElementById('picTrans').value });
      o.attrs.options = (o.attrs.options & ~5) | (res.rle ? 4 : 0) | (res.transparent ? 1 : 0);
    });
    app.toast(`Imported ${res.actualWidth} × ${res.actualHeight} image`);
  });

  // Settings
  const sd = document.getElementById('settingsDlg');
  document.getElementById('btnSettings').onclick = () => {
    for (const [k, v] of Object.entries(app.project.settings)) { const i = sd.querySelector(`[name=${k}]`); if (i) i.value = v; }
    sd.showModal();
  };
  sd.querySelectorAll('[data-preset]').forEach((b) => {
    b.onclick = () => {
      const v = b.dataset.preset.split(',').map(Number);
      ['maskWidth', 'maskHeight', 'softKeyWidth', 'softKeyHeight', 'softKeyCount', 'softKeyColumns'].forEach((k, i) => { sd.querySelector(`[name=${k}]`).value = v[i]; });
    };
  });
  sd.addEventListener('close', () => {
    if (sd.returnValue !== 'ok') return;
    app.edit((p) => {
      for (const k of Object.keys(p.settings)) { const i = sd.querySelector(`[name=${k}]`); if (i && +i.value > 0) p.settings[k] = +i.value; }
    });
    app._fitted = false;
    requestAnimationFrame(() => document.getElementById('zoomFit').click());
  });
  document.getElementById('btnHelp').onclick = () => document.getElementById('helpDlg').showModal();
}

function convert() {
  const w = +document.getElementById('picW').value, h = +document.getElementById('picH').value;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d');
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(picImage, 0, 0, w, h);
  const rgba = cx.getImageData(0, 0, w, h).data;
  const rleSel = document.getElementById('picRle').value;
  return imageToPicture(rgba, w, h, makePalette(app.project), +document.getElementById('picFormat').value, {
    rle: rleSel === 'auto' ? 'auto' : rleSel === '1',
    dither: document.getElementById('picDither').checked,
    transparencyColour: +document.getElementById('picTrans').value,
  });
}

function updatePreview() {
  if (!picImage) return;
  const res = convert();
  const pv = document.getElementById('picPreview');
  drawPixels(pv, { ...res, options: (res.rle ? 4 : 0) | (res.transparent ? 1 : 0), transparencyColour: +document.getElementById('picTrans').value });
  const bytes = Math.floor(res.data.length * 3 / 4);
  document.getElementById('picInfo').textContent = `${res.actualWidth} × ${res.actualHeight}, ${bytes.toLocaleString()} bytes${res.rle ? ' (run-length encoded)' : ''}${bytes > 100000 ? ' — large pictures slow down pool upload; consider fewer colours or a smaller size.' : ''}`;
}

function drawPixels(canvas, attrs) {
  const pal = makePalette(app.project);
  const px = decodePixels(attrs);
  canvas.width = attrs.actualWidth; canvas.height = attrs.actualHeight;
  const cx = canvas.getContext('2d');
  const img = cx.createImageData(attrs.actualWidth, attrs.actualHeight);
  for (let i = 0; i < px.length; i++) {
    const c = pal[px[i]];
    img.data.set([c[0], c[1], c[2], (attrs.options & 1) && px[i] === attrs.transparencyColour ? 0 : 255], i * 4);
  }
  cx.putImageData(img, 0, 0);
}

export function openPictureDialog(id) {
  picTarget = id;
  picImage = null;
  document.getElementById('picFile').value = '';
  document.getElementById('picInfo').textContent = 'Choose a PNG, JPEG, GIF or SVG file.';
  const pv = document.getElementById('picPreview'); pv.width = pv.height = 0;
  const o = getObj(app.project, id);
  if (o) document.getElementById('picTrans').value = o.attrs.transparencyColour;
  document.getElementById('pictureDlg').showModal();
}

export function pictureThumb(o) {
  const c = document.createElement('canvas');
  c.className = 'pic-thumb';
  try { drawPixels(c, o.attrs); } catch { /* bad data */ }
  return c;
}
