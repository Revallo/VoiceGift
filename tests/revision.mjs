// The UI revision of 2026-12-03 (docs/superpowers/specs/2026-12-03-ui-revision-design.md, Part A).
// Local only:  DEV_LOGIN=1 npm run dev   then   BASE=http://localhost:3000 node tests/revision.mjs
// Prints "ERRORS none" when everything passed.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
assert(['localhost', '127.0.0.1'].includes(new URL(BASE).hostname), 'Local development only.');
const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); };
const browser = await chromium.launch();
const ctx = async (w, h) => browser.newContext({ viewport: { width: w, height: h } });
const login = async (p) => {
  await p.goto(`${BASE}/login`);
  await p.evaluate(() => fetch('/api/account', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'dev-login', email: `rev.${Date.now()}@example.com`, name: 'Rev Tester' }) }));
};
const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'); }, sel);

try {
  // ---------- Task 1: the home for a guest, login when needed, no duplicates ----------
  {
    const c = await ctx(390, 844), p = await c.newPage();
    p.on('pageerror', (e) => errors.push('guest home pageerror: ' + e.message));
    await p.goto(`${BASE}/`);
    await p.waitForTimeout(1500);
    check(new URL(p.url()).pathname === '/', `guest: / went to ${p.url()}`);
    check(await visible(p, '#heroGift'), 'guest: no hero gift');
    check(!(await visible(p, '#giftsSec')), 'guest: Your gifts shows');
    check(!(await p.$('#giftsNew')), 'home: the + next to Your gifts is still there');
    check(!(await p.evaluate(() => [...document.querySelectorAll('.site-foot a')].some((a) => /profile/i.test(a.textContent)))), 'home: the footer still links Profile');
    await p.click('#makeGift');
    await p.waitForURL(/\/login/);
    check(new URL(p.url()).search === '?next=%2Fnew', `guest: Make a gift went to ${p.url()}`);
    await p.goto(`${BASE}/`);
    await p.waitForSelector('#giftCarousel a');
    const href = await p.$eval('#giftCarousel a', (a) => a.getAttribute('data-href') || a.getAttribute('href'));
    await p.$eval('#giftCarousel a', (a) => a.click());
    await p.waitForURL(/\/login/);
    check(new URL(p.url()).searchParams.get('next') === href.replace(/^.*?(\/new)/, '$1'), `guest: a template went to ${p.url()} (wanted next=${href})`);
    await c.close();
  }
  {
    const c = await ctx(390, 844), p = await c.newPage();
    await login(p);
    await p.goto(`${BASE}/`);
    await p.waitForTimeout(1500);
    check(await visible(p, '#giftsSec'), 'logged in: Your gifts hidden');
    check((await p.$eval('#makeGift', (a) => a.getAttribute('href'))) === '/new', 'logged in: Make a gift does not go to /new');
    await c.close();
  }
  // ---------- Task 2: one screen per part, a hint down to the templates ----------
  for (const [w, hgt] of [[390, 844], [1280, 800]]) {
    const c = await ctx(w, hgt), p = await c.newPage();
    await p.goto(`${BASE}/`);
    await p.waitForSelector('#quickSec');
    await p.waitForTimeout(800);
    const top = await p.$eval('#quickSec', (e) => e.getBoundingClientRect().top);
    check(top >= hgt - 2, `${w}x${hgt}: Quick start peeks into the first screen (top ${Math.round(top)})`);
    const hint = await p.$eval('#scrollHint', (e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.bottom <= innerHeight; }).catch(() => false);
    check(hint, `${w}x${hgt}: the scroll hint is not inside the first screen`);
    await p.click('#scrollHint').catch(() => {});
    await p.waitForTimeout(1200);
    const bar = await p.$eval('.home-bar', (e) => e.getBoundingClientRect().height);
    const after = await p.$eval('#quickSec', (e) => e.getBoundingClientRect().top);
    check(after >= -2 && after <= bar + 6, `${w}x${hgt}: the hint did not bring Quick start up (top ${Math.round(after)}, bar ${Math.round(bar)})`);
    const quickH = await p.$eval('#quickSec', (e) => e.getBoundingClientRect().height);
    check(quickH >= hgt - bar - 2, `${w}x${hgt}: Quick start is shorter than a screen (${Math.round(quickH)})`);
    await c.close();
  }
  // ---------- Task 3a: Create gift in one tap, never twice ----------
  {
    const c = await ctx(390, 844), p = await c.newPage();
    await login(p);
    await p.goto(`${BASE}/new?occasion=birthday&gift=cake`);
    await p.waitForSelector('#recipient');
    await p.fill('#recipient', 'Dimas');
    check(!(await p.$('#createBtn .knob')), 'create: Create gift still has a slide knob');
    let posts = 0;
    p.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/gifts') posts++; });
    await p.dblclick('#createBtn');
    await p.waitForURL(/\/m\//, { timeout: 15000 }).catch(() => {});
    check(/\/m\//.test(p.url()), `create: one tap did not create the gift (${p.url()})`);
    check(posts === 1, `create: a double tap sent ${posts} gifts`);
    await c.close();
  }
  // ---------- Task 3b: photo occasion tiles ----------
  {
    const c = await ctx(390, 844), p = await c.newPage();
    await login(p);
    await p.goto(`${BASE}/new`);
    await p.waitForSelector('#occasions .occ');
    const tiles = await p.$$eval('#occasions .occ', (els) => els.map((e) => ({ v: e.dataset.v, img: e.querySelector('img')?.getAttribute('src') || '', label: e.querySelector('span')?.textContent || '' })));
    check(tiles.length >= 11 && tiles.every((t) => t.img && t.label), `create: every occasion tile needs a photo and a label ${JSON.stringify(tiles.filter((t) => !t.img || !t.label))}`);
    for (const t of tiles) {
      const r = await p.request.get(BASE + t.img);
      const size = (await r.body()).length;
      check(r.ok() && size <= 30000, `create: ${t.img} is ${r.status()} / ${size} bytes`);
    }
    await c.close();
  }
  // ---------- Task 5: the home stays light for a first visit ----------
  {
    const c = await ctx(390, 844), p = await c.newPage();
    let bytes = 0;
    p.on('response', async (r) => { const u = new URL(r.url()); if (/fonts\.(googleapis|gstatic)\.com/.test(u.host)) return; try { bytes += (await r.body()).length; } catch {} });
    await p.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    check(bytes < 400000, `home: a first visit loads ${Math.round(bytes / 1024)} KB (budget 400 KB)`);
    console.log('home first load', Math.round(bytes / 1024), 'KB');
    await c.close();
  }
} finally {
  await browser.close();
}
console.log('ERRORS', errors.length ? errors : 'none');
process.exitCode = errors.length ? 1 : 0;
