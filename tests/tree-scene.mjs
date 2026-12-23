// The Christmas tree scene (2026-12-03): bulbs on a string wound round the tree, 1–40 voices.
// Local only:  DEV_LOGIN=1 npm run dev   then   BASE=http://localhost:3000 node tests/tree-scene.mjs
// Screenshots go to tests/screenshots/tree-*.png. Prints "ERRORS none" when everything passed.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
assert(['localhost', '127.0.0.1'].includes(new URL(BASE).hostname), 'Local development only.');
await fs.mkdir('tests/screenshots', { recursive: true });
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1240, height: 860 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/tree-review', (r) => r.fulfill({ contentType: 'text/html', body: '<link rel="stylesheet" href="/assets/app.css"><link rel="stylesheet" href="/assets/gifts.css"><link rel="stylesheet" href="/assets/look.css"><style>body{display:block!important;height:auto!important;overflow:visible!important;padding:16px!important}#g{display:grid;grid-template-columns:repeat(3,390px);gap:16px}h2{font-size:14px;margin:0 0 6px}</style><main id="g"></main>' }));
  await page.goto(BASE + '/tree-review');
  const failures = await page.evaluate(async () => {
    const { bulbSpots, SHAPES, createXmasTree } = await import('/assets/xmas-tree.js');
    const out = [];
    const check = (ok, msg) => { if (!ok && out.length < 30) out.push(msg); };
    for (const shape of Object.keys(SHAPES)) for (let n = 0; n <= 40; n++) {
      const s = bulbSpots(n, shape);
      check(s.length === n, `${shape}/${n}: ${s.length} spots`);
      for (const p of s) {
        check(p.size >= 22, `${shape}/${n}: bulb ${p.i} is ${p.size}px`);
        check(n > 3 || p.size >= 36, `${shape}/${n}: a few bulbs should be big (${p.size}px)`);
        check(p.x >= 0 && p.x <= 390 && p.y >= 0 && p.y <= 340, `${shape}/${n}: bulb ${p.i} off the stage`);
      }
      for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
        const d = Math.hypot(s[a].x - s[b].x, s[a].y - s[b].y);
        check(d >= 0.8 * s[a].size, `${shape}/${n}: bulbs ${a} and ${b} overlap (${d.toFixed(1)}px)`);
      }
      if (n >= 2) check(s[0].y > s[n - 1].y, `${shape}/${n}: the string should climb`);
    }
    const g = document.querySelector('#g');
    const add = (label) => { const sec = document.createElement('section'); const h = document.createElement('h2'); h.textContent = label; sec.append(h); g.append(sec); return sec; };
    const few = createXmasTree(add('classic, 3 of 12'), { name: 'Maria' });
    few.setCandles(3, { spots: 12, items: [{ type: 'round', color: 'gold' }, { type: 'star', color: 'pink' }, { type: 'heart', color: 'blue' }] });
    check(document.querySelectorAll('section:last-child .bulb').length === 12, 'classic: 12 sockets');
    check(document.querySelectorAll('section:last-child .bulb.echo').length === 9 && !document.querySelector('section:last-child .bulb.spot'), 'classic: 3 voices, 9 echoes, no empty socket');
    few.lightAll();
    few.setShape('slim');
    check(document.querySelectorAll('section:last-child .bulb.lit').length === 12, 'setShape keeps the lit bulbs');
    // the reveal and the record page pass no spots: one voice still fills the whole string
    const one = createXmasTree(add('classic, 1, no spots given'), {});
    let tapped = null;
    one.setCandles(1, { items: [{ type: 'round', color: 'gold' }], onTap: (i) => { tapped = i; } });
    check(document.querySelectorAll('section:last-child .bulb').length >= 12, 'one voice: the whole string');
    const all = [...document.querySelectorAll('section:last-child .bulb')], hues = () => new Set(all.map((el) => el.style.getPropertyValue('--c') + el.querySelector('.b-glass').tagName));
    check(hues().size === 1, 'one voice: every bulb is the picked one');
    const before = [...hues()][0];
    one.setItemStyle(0, { type: 'star', color: 'pink' });
    check(hues().size === 1 && [...hues()][0] !== before, 'one voice: a new pick changes every bulb');
    one.light(0);
    check(all.every((el) => el.classList.contains('lit')), 'one voice: lighting it lights the tree');
    all[7].click();
    check(tapped === 0, 'an echo plays its voice');
    const two = createXmasTree(document.createElement('div'), {}); two.setCandles(2, { items: [{ type: 'round', color: 'gold' }, { type: 'star', color: 'pink' }] });
    two.setItemStyle(1, { type: 'heart', color: 'blue' }); two.light(1);
    check(two.candles.filter((el) => el.classList.contains('lit')).length === 6 && !two.candles[0].classList.contains('lit'), 'two voices: the second has every other bulb, the first is untouched');
    const none = createXmasTree(document.createElement('div'), {}); none.setCandles(0, {});
    check(none.candles.every((el) => el.classList.contains('spot')), 'no voice: empty sockets');
    const shapes = ['round', 'drop', 'star', 'heart'], colors = ['gold', 'pink', 'mint', 'blue', 'lilac', 'coral', 'white'];
    const items = (n) => Array.from({ length: n }, (_, i) => ({ type: shapes[i % 4], color: colors[i % 7] }));
    const big = createXmasTree(add('slim, 40'), { shape: 'slim', name: 'Selamat Natal', flavor: 'frosted' }); big.setCandles(40, { items: items(40) }); big.lightAll();
    const mid = createXmasTree(add('plump, 20, local id'), { shape: 'plump', flavor: 'spruce', local: 'id', accent: 'plaid', pattern: 'baubles' }); mid.setCandles(20, { items: items(20) }); mid.lightAll();
    const cone = createXmasTree(add('cone, 8, pink, bows'), { shape: 'cone', flavor: 'pink', pattern: 'bows', topper: 'bow' }); cone.setCandles(8, { items: items(8) }); cone.lightAll();
    const dark = createXmasTree(add('classic, 10, unlit (the start of the reveal)'), { pattern: 'candy' }); dark.setCandles(10, { items: items(10) });
    const fin = createXmasTree(add('finale'), { backdrop: 'night', flavor: 'forest' }); fin.setCandles(16, { items: items(16) }); fin.lightAll(); fin.finaleStart(); fin.finaleOrder(16).forEach((i) => fin.finaleOut(i));
    await new Promise((r) => setTimeout(r, 1200));
    return out;
  });
  errors.push(...failures);
  await page.screenshot({ path: 'tests/screenshots/tree-scene.png', fullPage: true });
} finally {
  await browser.close();
}
console.log('ERRORS', errors.length ? errors : 'none');
process.exitCode = errors.length ? 1 : 0;
