// The UI revision of 2026-12-03 (docs/superpowers/specs/2026-12-03-ui-revision-design.md, Part A).
// Local only:  DEV_LOGIN=1 npm run dev   then   BASE=http://localhost:3000 node tests/revision.mjs
// Prints "ERRORS none" when everything passed.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { gzipSync } from 'node:zlib';
const BASE = process.env.BASE || 'http://localhost:3000';
assert(['localhost', '127.0.0.1'].includes(new URL(BASE).hostname), 'Local development only.');
const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); };
const browser = await chromium.launch();
const ctx = async (w, h) => { const c = await browser.newContext({ viewport: { width: w, height: h } }); await c.addInitScript(() => sessionStorage.setItem('vg-vt-off', '1')); return c; };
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
    // a guest's Make a gift and templates open the log-in pop-up (2026-12-04), the address stays /
    await p.click('#makeGift');
    await p.waitForSelector('.bottom-sheet .login-sheet');
    check((await p.textContent('.login-sheet .login-why')) === 'Log in to make your gift.', 'guest: Make a gift has no reason line');
    check(new URL(p.url()).pathname === '/', `guest: Make a gift went to ${p.url()}`);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(400);
    await p.$eval('#giftCarousel a', (a) => a.click());
    await p.waitForSelector('.bottom-sheet .login-sheet');
    check(/Log in to start the/.test(await p.textContent('.login-sheet .login-why')), 'guest: a template has no reason line');
    check(new URL(p.url()).pathname === '/', `guest: a template went to ${p.url()}`);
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
    // a guest's hint brings How it works up (2026-12-04), the next part after the hero
    const after = await p.$eval('#howSec', (e) => e.getBoundingClientRect().top);
    check(after >= -2 && after <= bar + 6, `${w}x${hgt}: the hint did not bring How it works up (top ${Math.round(after)}, bar ${Math.round(bar)})`);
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
    await p.waitForURL(/\/g\//, { timeout: 15000 }).catch(() => {}); // 2026-12-05: the friends' page, as "Gift ready"
    check(/\/g\//.test(p.url()), `create: one tap did not create the gift (${p.url()})`);
    check(posts === 1, `create: a double tap sent ${posts} gifts`);
    await c.close();
  }
  // (Task 3b, photo occasion tiles: switched off 2026-12-03, no photos by other people)
  // ---------- Task 5: the home stays light for a first visit ----------
  {
    const c = await ctx(390, 844), p = await c.newPage();
    let bytes = 0;
    p.on('response', async (r) => { const u = new URL(r.url()); if (/fonts\.(googleapis|gstatic)\.com/.test(u.host)) return; try { bytes += gzipSync(await r.body()).length; } catch {} }); // what travels: Vercel compresses responses
    await p.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    check(bytes < 400000, `home: a first visit transfers ${Math.round(bytes / 1024)} KB gzip (budget 400 KB)`);
    console.log('home first load', Math.round(bytes / 1024), 'KB');
    await c.close();
  }
} finally {
  await browser.close();
}
console.log('ERRORS', errors.length ? errors : 'none');
process.exitCode = errors.length ? 1 : 0;
