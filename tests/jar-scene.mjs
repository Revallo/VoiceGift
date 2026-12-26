// The wish jar (2026-12-26): how the wishes lie in it, its echoes, how it opens for the recipient (one wish to tap per friend) and closes, and the same in 3D and with reduced motion.
// Local only:  DEV_LOGIN=1 npm run dev   then   BASE=http://localhost:3000 node tests/jar-scene.mjs
// Prints "ERRORS none" when everything passed. Screenshot: tests/screenshots/jar-scene.png
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
import { cleanItem, GIFT_FAMILIES, familyOf } from '../lib/gifts.js';
import * as lists from '../public/assets/item-options.js';
const BASE = process.env.BASE || 'http://localhost:3000';
assert(['localhost', '127.0.0.1'].includes(new URL(BASE).hostname), 'Local development only.');
const errors = [];
// the data on the server
if (!GIFT_FAMILIES.includes('jar') || familyOf({ cake: { family: 'jar' } }) !== 'jar') errors.push('the jar is not a gift on the server');
if (JSON.stringify(cleanItem({ type: 'crane', color: 'pink' })) !== '{"type":"crane","color":"pink"}') errors.push('a crane is not kept');
if (JSON.stringify(cleanItem({ type: 'scroll', color: 'x' })) !== '{"type":"scroll","color":"gold"}') errors.push('an unknown colour does not fall back to gold');
if (cleanItem({ type: ['crane'], color: 'pink' })) errors.push('a list passes as a fold');
for (const other of ['BULB_SHAPES', 'FIREWORK_TYPES', 'ENVELOPE_TYPES', 'KRATHONG_TYPES']) for (const k of Object.keys(lists.WISH_TYPES)) if (k in lists[other]) errors.push(`${k} is also in ${other}`);

await fs.mkdir('tests/screenshots', { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async (query, reducedMotion) => {
  const c = await browser.newContext({ viewport: { width: 1240, height: 780 }, reducedMotion });
  const page = await c.newPage();
  page.on('pageerror', (e) => errors.push(`${query}: ${e.message}`));
  await page.route(/\/jar-review/, (r) => r.fulfill({ contentType: 'text/html', body: '<link rel="stylesheet" href="/assets/app.css"><link rel="stylesheet" href="/assets/gifts.css"><link rel="stylesheet" href="/assets/look.css"><style>body{display:block!important;height:auto!important;overflow:visible!important;padding:16px!important}#g{display:grid;grid-template-columns:repeat(3,390px);gap:16px}</style><main id="g"></main>' }));
  await page.goto(`${BASE}/jar-review${query}`);
  return page;
};
const flat = async () => {
  const page = await open('?gl=0', 'no-preference');
  errors.push(...await page.evaluate(async () => {
    const { wishSpots, freeSpots, OPEN_SCALE, profile, jarHeight, SHAPES, createWishJar } = await import('/assets/wish-jar.js');
    const out = [], check = (ok, msg) => { if (!ok && out.length < 25) out.push(msg); };
    for (const shape of Object.keys(SHAPES)) for (const n of [1, 2, 7, 14, 15, 20, 24, 30, 35, 40]) {
      const s = wishSpots(n, shape), pts = profile(shape);
      check(s.length === n, `${shape}/${n}: ${s.length} wishes`);
      const rad = (y) => pts.find((p) => p[1] >= y)?.[0] ?? 0;
      for (const p of s) {
        check(Math.abs(p.x) + p.s * 0.8 <= rad(p.y) + 0.02, `${shape}/${n}: wish ${p.i} pokes out of the glass`);
        check(p.y - p.s * 0.8 >= -0.02 && p.y + p.s < jarHeight(shape), `${shape}/${n}: wish ${p.i} is under the floor or in the cork`);
        check(p.s * 216 >= 22, `${shape}/${n}: wish ${p.i} is only ${(p.s * 216).toFixed(0)} px`);
      }
      for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) check(Math.hypot(s[a].x - s[b].x, s[a].y - s[b].y) >= s[a].s * 1.1, `${shape}/${n}: wishes ${a} and ${b} hide each other`);
    }
    // out of the jar: on the picture, over the small jar, none on top of another
    for (let n = 1; n <= 16; n++) {
      const f = freeSpots(n);
      check(f.length === n, `free/${n}: ${f.length} places`);
      for (const [i, p] of f.entries()) {
        check(Math.abs(p.x) + p.s < 1.75 && p.y + p.s < 3.05, `free/${n}: wish ${i} is off the picture`);
        check(p.s * 216 >= 40, `free/${n}: wish ${i} is only ${(p.s * 216).toFixed(0)} px`);
        for (let b = i + 1; b < n; b++) check(Math.hypot(p.x - f[b].x, p.y - f[b].y) >= p.s * 1.7, `free/${n}: wishes ${i} and ${b} hide each other`);
      }
    }
    const g = document.querySelector('#g');
    const add = (o) => { const d = document.createElement('div'); g.append(d); return createWishJar(d, o); };
    const one = add({ name: 'Dimas' });
    let tapped = null;
    one.setCandles(1, { items: [{ type: 'crane', color: 'blue' }], onTap: (i) => { tapped = i; } });
    const looks = () => new Set(one.candles.map((el) => el.innerHTML + el.style.getPropertyValue('--c')));
    check(one.candles.length >= 14 && looks().size === 1, 'one voice does not fill the jar');
    const before = [...looks()][0];
    one.setItemStyle(0, { type: 'foldheart', color: 'pink' });
    check(looks().size === 1 && [...looks()][0] !== before, 'a new pick does not change every wish');
    one.light(0);
    check(one.litCount() === one.candles.length, 'lighting one voice does not light the jar');
    one.candles[5].click();
    check(tapped === 0, 'an echo does not play its voice');
    one.setShape('pear');
    check(one.litCount() === one.candles.length && [...looks()].length === 1, 'another jar loses the lit wishes or the pick');
    one.openUp();
    check(one.candles.filter((el) => el.classList.contains('free')).length === 1 && one.candles[0].classList.contains('free'), 'open: not exactly the one voice is out of the jar');
    one.finaleOut(0);
    check(one.candles.every((el) => el.classList.contains('out')), 'the finale leaves echoes behind');
    one.reset();
    check(!one.candles.some((el) => el.classList.contains('out')), 'reset');
    const none = add({}); none.setCandles(0, { spots: 1 });
    check(none.candles.every((el) => el.classList.contains('spot')), 'no voice: the places are not empty');
    const three = add({ shape: 'round', flavor: 'rose', pattern: 'hearts' }); three.setCandles(3, {}); three.light(1);
    check(three.candles[4].classList.contains('lit') && !three.candles[0].classList.contains('lit'), 'three voices: the second lights the wrong wishes');
    return out;
  }));
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/screenshots/jar-scene.png' });
};
// the real 3D jar comes up; with reduced motion too, where the finale jumps to its end
const solid = async () => {
  const page = await open('', 'reduce');
  errors.push(...await page.evaluate(async () => {
    const { createScene } = await import('/assets/themes.js');
    const out = [], host = document.createElement('div'); document.querySelector('#g').append(host);
    const sc = createScene(host, { occasion: 'newyear', recipient: 'Dimas', cake: { family: 'jar', name: 'Happy New Year' } }, {});
    const taps = []; sc.setCandles(20, { onTap: (i) => taps.push(i) }); sc.lightAll();
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 80 && !host.querySelector('.gl-on'); i++) await wait(250);
    if (!host.querySelector('.gl-on')) return ['the 3D jar did not come up'];
    await wait(600);
    const at = () => sc.candles.slice(0, 16).map((e) => [parseFloat(e.style.left), parseFloat(e.style.top)]);
    const a = at();
    if (a.some(([x, y]) => x < 60 || x > 320 || y < 60 || y > 300)) out.push(`3D: a wish is outside the jar: ${JSON.stringify(a)}`);
    sc.openUp();
    await wait(1500);
    const b = at();
    if (!b.every(([x, y], i) => Math.hypot(x - a[i][0], y - a[i][1]) > 20)) out.push('3D: a wish did not fly out with reduced motion');
    // a tap in the middle of each friend's wish (16) or little star (4 more) plays that friend
    sc.candles.forEach((el, i) => { const r = el.getBoundingClientRect(); document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button')?.click(); if (taps.at(-1) !== i || taps.length !== i + 1) { out.push(`3D: tapping voice ${i} plays ${taps[i]}`); taps.length = i; taps.push(i); } });
    if (sc.candles.length !== 20) out.push(`3D: ${sc.candles.length} items for 20 voices`);
    window.closeJar = async () => {
      sc.finaleOrder(20).forEach((i) => sc.finaleOut(i));
      await wait(2600);
      return at().every(([x, y], i) => Math.hypot(x - a[i][0], y - a[i][1]) < 4) ? [] : ['3D: the finale does not put the wishes back in the jar'];
    };
    return out;
  }));
  await page.screenshot({ path: 'tests/screenshots/jar-scene-3d.png' });
  errors.push(...await page.evaluate(() => window.closeJar()));
};
try { await Promise.all([flat(), solid()]); } finally { await browser.close(); }
console.log('ERRORS', errors.length ? errors : 'none');
process.exitCode = errors.length ? 1 : 0;
