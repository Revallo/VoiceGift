// The look (orange & black, 2026-12-02): checks the computed styles every page shares, at 390×844.
// Each redesign task adds its own checks below (inline, nothing exported).
// Run:  DEV_LOGIN=1 npm run dev   (in another terminal)
//       BASE=http://localhost:3000 node tests/look.mjs
// Screenshots go to tests/screenshots/look-*.png. It prints "ERRORS none" when everything passed.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');

const BASE = process.env.BASE || 'http://localhost:3000';
const OUT = fileURLToPath(new URL('./screenshots/', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
const RUN = Date.now().toString(36);

const INK = 'rgb(11, 10, 9)';
const ORANGE = 'rgb(255, 90, 31)';

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['microphone'] };
const ctx = await browser.newContext(phone);
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource: net::ERR/.test(m.text())) errors.push('console: ' + m.text()); });

const visibleH1 = () => p.waitForFunction(() => [...document.querySelectorAll('h1')].some((h) => h.getClientRects().length && h.textContent.trim()));
const shot = (name) => p.screenshot({ path: `${OUT}look-${name}.png` });

// The checks every page shares: the ink page, Archivo titles, no Montserrat, orange buttons with ink text, no sideways scroll.
async function checkPage(name) {
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  const r = await p.evaluate(() => {
    const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const h1 = [...document.querySelectorAll('h1')].find(vis);
    const btns = [...document.querySelectorAll('.btn:not(.ghost):not(.link)')].filter(vis);
    const app = document.querySelector('.app');
    const de = document.documentElement;
    return {
      bg: getComputedStyle(document.body).backgroundColor,
      h1: h1 ? getComputedStyle(h1).fontFamily : null,
      montserrat: [...document.fonts].filter((f) => /montserrat/i.test(f.family)).length,
      btns: btns.map((b) => ({ text: b.textContent.trim().slice(0, 30), bg: getComputedStyle(b).backgroundColor, color: getComputedStyle(b).color })),
      doc: [de.scrollWidth, de.clientWidth],
      app: app ? [app.scrollWidth, app.clientWidth] : null
    };
  });
  if (r.bg !== INK) errors.push(`${name}: body background ${r.bg}, not ink`);
  if (!r.h1) errors.push(`${name}: no visible h1`);
  else if (!/^"?Archivo"?/.test(r.h1)) errors.push(`${name}: h1 font is ${r.h1}`);
  if (r.montserrat) errors.push(`${name}: ${r.montserrat} Montserrat font faces`);
  for (const b of r.btns) {
    if (b.bg !== ORANGE || b.color !== INK) errors.push(`${name}: .btn "${b.text}" is ${b.bg} / ${b.color}`);
  }
  if (r.doc[0] > r.doc[1]) errors.push(`${name}: the page scrolls sideways ${JSON.stringify(r.doc)}`);
  if (r.app && r.app[0] > r.app[1]) errors.push(`${name}: .app scrolls sideways ${JSON.stringify(r.app)}`);
  await shot(name);
  return r;
}

// ---------- Task 1: the base look ----------
// Logged out: the login page
await p.goto(`${BASE}/login`);
await p.waitForSelector('#devLoginBtn');
await checkPage('login');
// log in with the dev form (stands in for Google), like e2e.mjs
await p.fill('#devName', 'Lia');
await p.fill('#devEmail', `lia.look.${RUN}@example.com`);
await p.click('#devLoginBtn');
await p.waitForURL((u) => new URL(u).pathname === '/');
await visibleH1();
await checkPage('home');

await p.goto(`${BASE}/new?occasion=birthday&gift=cake`);
await p.waitForSelector('#recipient');
await p.waitForTimeout(600);
await checkPage('new-cake');
// the gift stands in a soft orange glow on the plain stage
const glow = await p.evaluate(() => {
  const w = document.querySelector('#kinds .kind.on .stage-wrap:not(.with-backdrop)') || document.querySelector('.stage-wrap:not(.with-backdrop)');
  return w ? getComputedStyle(w).backgroundImage : null;
});
if (!glow || !glow.includes('radial-gradient')) errors.push(`/new: the cake's stage has no glow (${glow})`);

await p.goto(`${BASE}/account`);
await visibleH1();
await checkPage('account');

// A lantern gift (plain stage, no backdrop): the friend's page and the organizer's page
const cookie = (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
const res = await fetch(`${BASE}/api/gifts`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
  body: JSON.stringify({ recipient: 'Rina & Bayu', organizer: 'Lia', occasion: 'wedding', verifyPin: '1234', cake: { family: 'lanterns', shape: 'classic' } })
});
const gift = await res.json();
if (!gift.slug) errors.push(`making a gift: ${res.status} ${JSON.stringify(gift)}`);
else {
  await p.goto(`${BASE}/g/${gift.slug}`);
  await p.waitForSelector('#startBtn');
  await p.waitForTimeout(800);
  const r = await p.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, montserrat: [...document.fonts].filter((f) => /montserrat/i.test(f.family)).length }));
  if (r.bg !== INK) errors.push(`/g/: body background ${r.bg}`);
  if (r.montserrat) errors.push('/g/: Montserrat loaded');
  await shot('friend-lanterns');
  await p.goto(`${BASE}/m/${gift.slug}?k=${gift.manageKey}`);
  await p.waitForSelector('.stage-wrap');
  await p.waitForTimeout(800);
  await shot('manage-lanterns');
}

await browser.close();
console.log('ERRORS', errors.length ? errors : 'none');
process.exitCode = errors.length ? 1 : 0;
