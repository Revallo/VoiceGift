// Page transitions (spec 1.3): direction, tap origin, no transition for automatic redirects or reduced motion.
// Local only:  DEV_LOGIN=1 npm run dev   then   BASE=http://localhost:3000 node tests/transitions.mjs
// Prints "ERRORS none" when everything passed. (No `vg-vt-off` here: the transitions are what is tested.)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
assert(['localhost', '127.0.0.1'].includes(new URL(BASE).hostname), 'Local development only.');
const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); };
const browser = await chromium.launch();
const stamp = Date.now();

const cookieFor = async (label) => {
  const r = await fetch(`${BASE}/api/account`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'dev-login', email: `vt.${label}.${stamp}@example.com`, name: `VT ${label}` }) });
  return (r.headers.getSetCookie?.() || [r.headers.get('set-cookie')]).map((c) => c.split(';')[0]).join('; ');
};
const organizer = await cookieFor('organizer');
const made = await fetch(`${BASE}/api/gifts`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: organizer }, body: JSON.stringify({ recipient: 'Dimas', organizer: 'Sari', occasion: 'birthday', verifyPin: '1234', cake: { family: 'cake', shape: 'classic' } }) }).then((r) => r.json());
assert(made.slug, 'could not make the test gift: ' + JSON.stringify(made));

const context = async (cookie, opts = {}) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, ...opts });
  if (cookie) await c.addCookies(cookie.split('; ').map((kv) => { const i = kv.indexOf('='); return { name: kv.slice(0, i), value: kv.slice(i + 1), url: BASE }; }));
  return c;
};
const arrived = (p) => p.waitForFunction(() => document.documentElement.dataset.vtLast, null, { timeout: 8000 });
const last = (p) => p.evaluate(() => document.documentElement.dataset.vtLast);
const pct = (p, v) => p.evaluate((n) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n)), v);
const centre = async (p, sel) => { const b = await p.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const settle = (p) => p.waitForFunction(() => !document.documentElement.dataset.vt, null, { timeout: 8000 });

try {
  const c = await context(organizer), p = await c.newPage();
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  // 1. a first visit has no transition
  await p.goto(BASE + '/'); await arrived(p);
  check(await last(p) === 'none', `1: first load vtLast ${await last(p)}`);
  // 2. forward, from the tap
  const [x0, y0] = await centre(p, '#makeGift');
  await p.mouse.click(x0, y0);
  await p.waitForURL('**/new'); await arrived(p);
  check(await last(p) === 'fwd', `2: vtLast ${await last(p)}`);
  check(Math.abs(await pct(p, '--vt-x') - x0 / 390 * 100) <= 1, `2: --vt-x ${await pct(p, '--vt-x')} for tap ${x0}`);
  check(Math.abs(await pct(p, '--vt-y') - y0 / 844 * 100) <= 1, `2: --vt-y ${await pct(p, '--vt-y')} for tap ${y0}`);
  await settle(p);
  // 3. the back link goes back in history
  await p.click('#whoBack');
  await p.waitForURL((u) => u.pathname === '/'); await arrived(p);
  check(await last(p) === 'back', `3: vtLast ${await last(p)}`);
  check(await p.evaluate(() => navigation.activation.navigationType) === 'traverse', '3: the back link did not traverse history');
  await settle(p);
  // 4. the browser's own back
  await p.click('#makeGift'); await p.waitForURL('**/new'); await settle(p);
  await p.goBack(); await p.waitForURL((u) => u.pathname === '/'); await arrived(p);
  check(await last(p) === 'back', `4: vtLast ${await last(p)}`);
  await settle(p);
  // 5. the keyboard: the circle starts in the middle
  await p.focus('#makeGift'); await p.keyboard.press('Enter');
  await p.waitForURL('**/new'); await arrived(p);
  check(await last(p) === 'fwd', `5: vtLast ${await last(p)}`);
  check(Math.abs(await pct(p, '--vt-x') - 50) <= 1 && Math.abs(await pct(p, '--vt-y') - 50) <= 1, `5: origin ${await pct(p, '--vt-x')}, ${await pct(p, '--vt-y')}`);
  // 5b. a tap that goes nowhere, then the keyboard within 2 s: the circle still starts in the middle
  await p.goBack(); await p.waitForURL((u) => u.pathname === '/'); await arrived(p); await settle(p);
  await p.mouse.click(5, 300);
  await p.focus('#makeGift'); await p.keyboard.press('Enter');
  await p.waitForURL('**/new'); await settle(p);
  check(Math.abs(await pct(p, '--vt-x') - 50) <= 1, `5b: after a stray tap --vt-x ${await pct(p, '--vt-x')}`);
  await c.close();

  // 6. a guest bounced to the login page: no transition
  const g = await context(''), gp = await g.newPage();
  await gp.goto(BASE + '/new'); await gp.waitForURL((u) => u.pathname === '/login'); await arrived(gp);
  check(await last(gp) === 'skip', `6: /new bounce vtLast ${await last(gp)}`);
  await gp.goto(BASE + '/g/' + made.slug); await gp.waitForURL((u) => u.pathname === '/signup'); await arrived(gp);
  check(await last(gp) === 'skip', `6: /g bounce vtLast ${await last(gp)}`);
  await g.close();

  // 7. reduced motion: never a transition
  const r = await context(organizer, { reducedMotion: 'reduce' }), rp = await r.newPage();
  await rp.goto(BASE + '/'); await arrived(rp);
  await rp.click('#makeGift'); await rp.waitForURL('**/new'); await arrived(rp);
  check(await last(rp) === 'skip', `7: reduced motion vtLast ${await last(rp)}`);
  await r.close();
} catch (e) { errors.push('crashed: ' + e.message.split('\n')[0]); }
await browser.close();
console.log('ERRORS', errors.length ? '\n' + errors.join('\n') : 'none');
process.exit(errors.length ? 1 : 0);
