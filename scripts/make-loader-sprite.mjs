// Renders our 8 real 3D gifts into a single transparent WebP sprite strip for the CSS loading animation.
// Local only, needs the dev server:
//   DEV_LOGIN=1 PORT=3457 node dev.mjs   then   BASE=http://localhost:3457 node scripts/make-loader-sprite.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:3000';
const OUT = path.join(process.cwd(), 'public/assets/loader-gifts.webp');
const FRAME = 240;

const GIFTS = [
  { label: 'cake', gift: { occasion: 'birthday', recipient: '', cake: { family: 'cake', shape: 'drip', flavor: 'berry', accent: 'cream', topper: 'none', name: '' } }, n: 6 },
  { label: 'bouquet', gift: { occasion: 'graduation', recipient: '', cake: { family: 'bouquet', shape: 'classic', flavor: 'blush', greens: 'leaf', name: '' } }, n: 8 },
  { label: 'giftbox', gift: { occasion: 'birthday', recipient: '', cake: { family: 'giftbox', shape: 'classic', flavor: 'crimson', accent: 'gold', name: '' } }, n: 8 },
  { label: 'tumpeng', gift: { occasion: 'birthday', recipient: '', cake: { family: 'tumpeng', shape: 'classic', flavor: 'kuning', name: '' } }, n: 8 },
  { label: 'lanterns', gift: { occasion: 'wedding', recipient: '', cake: { family: 'lanterns', shape: 'classic', flavor: 'gold', name: '' } }, n: 8 },
  { label: 'angpao', gift: { occasion: 'imlek', recipient: '', cake: { family: 'angpao', shape: 'imlek', flavor: 'red', name: '' } }, n: 8 },
  { label: 'tree', gift: { occasion: 'christmas', recipient: '', cake: { family: 'tree', shape: 'classic', flavor: 'pine', topper: 'star', name: '' } }, n: 10 }
];

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));

await page.route('**/gl-loader-sprite', (r) => r.fulfill({
  contentType: 'text/html',
  body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/assets/app.css"><link rel="stylesheet" href="/assets/gifts.css"><link rel="stylesheet" href="/assets/look.css"><style>body{display:block!important;height:auto!important;overflow:visible!important;background:transparent!important}#g{display:grid;grid-template-columns:repeat(4,390px);gap:12px}.stage-wrap{background:none!important}</style><main id="g"></main>'
}));

await page.goto(BASE + '/gl-loader-sprite');
const result = await page.evaluate(async ({ gifts, frame }) => {
  const { createScene } = await import('/assets/themes.js');
  const hosts = [];
  for (const item of gifts) {
    const w = document.createElement('div');
    document.querySelector('#g').append(w);
    const sc = createScene(w, item.gift, {});
    sc.setCandles(item.n, { spots: item.n, names: Array.from({ length: item.n }, (_, i) => 'F' + i) });
    sc.lightAll();
    hosts.push({ label: item.label, w });
  }

  // Wait until every gift has rendered its 3D canvas.
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const ready = hosts.every(({ w }) => {
      const wrap = w.querySelector('.stage-wrap');
      const cv = w.querySelector('canvas.gl-canvas');
      return wrap?.classList.contains('gl-on') && cv && cv.width > 0 && cv.height > 0;
    });
    if (ready) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  await new Promise((r) => setTimeout(r, 800));

  const strip = document.createElement('canvas');
  strip.width = frame * hosts.length;
  strip.height = frame;
  const ctx = strip.getContext('2d');
  const status = [];

  for (let i = 0; i < hosts.length; i++) {
    const { label, w } = hosts[i];
    const cv = w.querySelector('canvas.gl-canvas');
    if (!cv) { status.push({ label, ok: false }); continue; }

    // Find tight non-transparent bounding box so every 3D gift fills its tile evenly.
    const tmp = document.createElement('canvas');
    tmp.width = cv.width;
    tmp.height = cv.height;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(cv, 0, 0);
    const { data, width, height } = tctx.getImageData(0, 0, tmp.width, tmp.height);
    let x0 = width, y0 = height, x1 = 0, y1 = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] > 14) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    const bw = Math.max(1, x1 - x0 + 1);
    const bh = Math.max(1, y1 - y0 + 1);
    const pad = Math.round(frame * 0.08);
    const maxDim = frame - pad * 2;
    const scale = Math.min(maxDim / bw, maxDim / bh);
    const dw = Math.round(bw * scale);
    const dh = Math.round(bh * scale);
    const dx = i * frame + Math.round((frame - dw) / 2);
    const dy = Math.round((frame - dh) / 2);
    ctx.drawImage(tmp, x0, y0, bw, bh, dx, dy, dw, dh);
    status.push({ label, ok: true, box: [bw, bh] });
  }

  return { dataUrl: strip.toDataURL('image/webp', 0.86), status };
}, { gifts: GIFTS, frame: FRAME });

await browser.close();

if (errs.length) throw new Error('Page errors: ' + errs.join('; '));
const b64 = result.dataUrl.replace(/^data:image\/webp;base64,/, '');
const buf = Buffer.from(b64, 'base64');
await fs.writeFile(OUT, buf);
console.log(`Wrote ${OUT} (${(buf.length / 1024).toFixed(1)} KB)`);
console.log(result.status.map((s) => `${s.ok ? 'OK' : 'FAIL'} ${s.label} ${s.box ? s.box.join('x') : ''}`).join('\n'));
