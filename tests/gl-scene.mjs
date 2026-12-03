// Render 3D gifts (gl.js) in a grid and save a screenshot. Local only, needs the dev server.
//   BASE=http://localhost:3000 node tests/gl-scene.mjs out.png '[{"label":"..","gift":{"occasion":"birthday","cake":{"family":"cake","shape":"classic"}},"n":6}]'
// Each item: label, gift (as stored: occasion, recipient, cake{family, flavor, shape, accent, pattern, topper, age, name, local…}),
// n (voices, default 6), spots, items/styles/flowers/lanterns/dishes (per-voice picks, passed to setCandles),
// lit (default true: lightAll), active (index to setActive), after (JS run with `sc` = the scene), wait (ms, default 2500).
// Prints the page errors and, per gift, whether the 3D layer came up (gl-on) and the item buttons' positions.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
const [out, json, width = '1240'] = process.argv.slice(2);
const items = JSON.parse(json);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: Number(width), height: 900 } });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await p.route('**/gl-review', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/assets/app.css"><link rel="stylesheet" href="/assets/gifts.css"><link rel="stylesheet" href="/assets/look.css"><style>body{display:block!important;height:auto!important;overflow:visible!important;padding:12px!important}#g{display:grid;grid-template-columns:repeat(auto-fill,390px);gap:14px}.c b{font:12px sans-serif;color:#ddd}</style><main id="g"></main>' }));
await p.goto(BASE + '/gl-review');
await p.evaluate(() => { globalThis.__glPreview = true; }); // render models that are not switched on yet
const report = await p.evaluate(async (items) => {
  const { createScene } = await import('/assets/themes.js');
  const out = [];
  for (const it of items) {
    const w = document.createElement('div'); w.className = 'c'; w.innerHTML = '<b></b><div></div>'; w.firstChild.textContent = it.label || ''; document.querySelector('#g').append(w);
    const sc = createScene(w.lastChild, { occasion: 'birthday', recipient: 'Dimas', ...it.gift }, {});
    const n = it.n ?? 6;
    sc.setCandles(n, { spots: it.spots ?? n, items: it.items, styles: it.styles, flowers: it.flowers, lanterns: it.lanterns, dishes: it.dishes, names: Array.from({ length: n }, (_, i) => 'Friend ' + i) });
    if (it.lit !== false) sc.lightAll();
    if (it.active != null) sc.setActive(it.active, true);
    if (it.after) new Function('sc', it.after)(sc);
    out.push({ sc, w, it });
  }
  await new Promise((r) => setTimeout(r, Math.max(...items.map((i) => i.wait ?? 2500))));
  return out.map(({ sc, w, it }) => ({ label: it.label, gl: w.querySelector('.stage-wrap').classList.contains('gl-on'),
    buttons: (sc.candles || []).slice(0, 4).map((e) => e && `${Math.round(parseFloat(e.style.left))},${Math.round(parseFloat(e.style.top))}`).join(' ') }));
}, items);
await p.screenshot({ path: out, fullPage: true });
for (const r of report) console.log(r.gl ? '3D ' : '2D!', r.label, '| buttons', r.buttons);
console.log('ERRS', errs.length ? errs : 'none');
await b.close();
