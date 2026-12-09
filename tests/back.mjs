// Back buttons (2026-12-05): every page's top-bar back goes where it should, and the phone's back (history) does too:
// it closes an open sheet instead of leaving the page, never lands on a second "Create gift", and from a new gift's
// page it goes back to "Gift ready" (2026-12-09), then home.
//   DEV_LOGIN=1 npm run dev, then BASE=http://localhost:3000 node tests/back.mjs   → prints "ERRORS none"
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');

const BASE = process.env.BASE || 'http://localhost:3000';
const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); };
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const path = (p) => { const u = new URL(p.url()); return u.pathname + u.search + u.hash; };
const backHref = (p) => p.evaluate(() => [...document.querySelectorAll('.top-bar a.icon-btn[data-icon="back"], .top-bar button[data-back]')].find((e) => e.getClientRects().length)?.getAttribute('href') ?? 'button');

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'] });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

  await p.goto(BASE + '/login');
  await p.evaluate(() => fetch('/api/account', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'dev-login', email: `back.${Date.now()}@example.com`, name: 'Sari' }) }));

  // home → /account → back: home again (history, not a new entry)
  await p.goto(BASE + '/');
  await p.waitForSelector('[data-screen="home"]:not([hidden])');
  const len0 = await p.evaluate(() => history.length);
  await p.click('a[href="/account"]');
  await p.waitForSelector('[data-screen="me"]:not([hidden])');
  check(await backHref(p) === '/', `/account: back goes to ${await backHref(p)}`);
  await p.click('[data-screen="me"] .top-bar a.icon-btn');
  await p.waitForURL(BASE + '/');
  check(await p.evaluate(() => history.length) === len0 + 1, '/account back: the history grew (it should step back to home)');

  // /new: back to home; Customize back to the first step
  await p.goto(BASE + '/new?occasion=birthday&gift=cake');
  await p.waitForSelector('[data-screen="who"]:not([hidden])');
  check(await p.getAttribute('#whoBack', 'href') === '/', `/new: back goes to ${await p.getAttribute('#whoBack', 'href')}`);
  await p.click('#customizeBtn');
  await p.waitForSelector('[data-screen="decorate"]:not([hidden])');
  await p.click('[data-screen="decorate"] [data-back]');
  await p.waitForSelector('[data-screen="who"]:not([hidden])');
  await p.goBack(); // the phone's back on the first step: home
  await p.waitForURL(BASE + '/');

  // make a gift; "Gift ready" (/g/) then Skip: the phone's back never returns to it or to /new's steps
  await p.goto(BASE + '/new?occasion=birthday&gift=cake');
  await p.waitForSelector('[data-screen="who"]:not([hidden])');
  await p.fill('#recipient', 'Dimas');
  await p.click('#createBtn');
  await p.waitForSelector('[data-screen="invite"]:not([hidden]) #skipLink', { timeout: 15000 });
  const manage = await backHref(p);
  check(/^\/m\/[^?]+\?k=[^&]+$/.test(manage), `Gift ready: back goes to ${manage}, not the gift's page`);
  await p.click('#skipLink');
  await p.waitForSelector('[data-screen="main"]:not([hidden]) #stats .stat', { timeout: 15000 });
  await p.click('#inviteAct');
  await p.waitForSelector('.bottom-sheet #invitePanel', { timeout: 15000 });
  // the phone's back with the Invite sheet open: the sheet closes, the page stays
  await p.goBack().catch(() => {});
  await p.waitForTimeout(500);
  check(!(await p.$('.sheet-backdrop:not(.closing)')), 'phone back with a sheet open: the sheet is still open');
  check(new URL(p.url()).pathname.startsWith('/m/'), `phone back with a sheet open: left the page for ${p.url()}`);
  // closing a sheet with × leaves no extra step: one back from the gift's page leaves it
  await p.click('#inviteAct').catch(() => p.click('[data-act="invite"]'));
  await p.waitForSelector('.bottom-sheet .sheet-close');
  await p.click('.bottom-sheet .sheet-close');
  await p.waitForTimeout(400);
  check(new URL(p.url()).pathname.startsWith('/m/'), `closing the sheet moved to ${p.url()}`);
  check(await backHref(p) === '/#gifts', `/m/: back goes to ${await backHref(p)}`);
  // the phone's back from the new gift's page: "Gift ready" (2026-12-09), then home; never /new
  await p.goBack();
  await p.waitForSelector('[data-screen="invite"]:not([hidden]) #skipLink', { timeout: 15000 }).catch(() => {});
  check(new URL(p.url()).pathname.startsWith('/g/'), `back from the new gift's page went to ${p.url()}, not Gift ready`);
  // …and Forward shows the gift's page again, not "Gift ready" under the gift's page's address
  await p.goForward();
  await p.waitForSelector('[data-screen="main"]:not([hidden]) #stats .stat', { timeout: 15000 }).catch(() => {});
  check(new URL(p.url()).pathname.startsWith('/m/') && await p.$('[data-screen="main"]:not([hidden])'), `forward from Gift ready: ${p.url()} does not show the gift's page`);
  await p.goBack();
  await p.waitForSelector('[data-screen="invite"]:not([hidden]) #skipLink', { timeout: 15000 }).catch(() => {});
  // its arrow goes on to the gift's page again; from there the phone's back is Gift ready once more (no loop to /new)
  await p.click('[data-screen="invite"] .top-bar a.icon-btn');
  await p.waitForSelector('[data-screen="main"]:not([hidden])');
  await p.goBack();
  await p.waitForSelector('[data-screen="invite"]:not([hidden]) #skipLink', { timeout: 15000 }).catch(() => {});
  check(new URL(p.url()).pathname.startsWith('/g/'), `/g/ → /m/ → back went to ${p.url()}`);
  await p.goBack();
  await p.waitForTimeout(800);
  check(!/^\/(new|m|g)\b/.test(new URL(p.url()).pathname), `back from Gift ready went to ${p.url()}, not home`);

  // a friend's /g/ and the recipient's /r/: back to home
  const slug = manage.split('/')[2].split('?')[0];
  await p.goto(`${BASE}/g/${slug}`);
  await p.waitForSelector('[data-screen="invite"]:not([hidden]) #startBtn');
  await p.evaluate((s) => sessionStorage.removeItem(`vg-back:${s}`), slug);
  await p.reload();
  await p.waitForSelector('[data-screen="invite"]:not([hidden]) #startBtn');
  check(await backHref(p) === '/', `/g/ for a friend: back goes to ${await backHref(p)}`);
  await ctx.close();
} catch (e) {
  errors.push('crash: ' + e.message);
} finally {
  await browser.close();
}
console.log('ERRORS', errors.length ? '\n- ' + errors.join('\n- ') : 'none');
process.exit(errors.length ? 1 : 0);
