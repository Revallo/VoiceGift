// The site shell (docs/superpowers/specs/2026-12-04-home-v3-and-site-shell-design.md): no phone frame at any width,
// a 560 px column, sheets as dialogs on desktop. Task 2 adds the capsule checks to the same loop.
// Local only:  DEV_LOGIN=1 npm run dev   then   BASE=http://localhost:3000 node tests/shell.mjs
// Prints "ERRORS none" when everything passed.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
assert(['localhost', '127.0.0.1'].includes(new URL(BASE).hostname), 'Local development only.');
const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); };
const browser = await chromium.launch();
const SIZES = [[390, 844], [768, 1024], [1280, 800]];
const stamp = Date.now();

// A dev-login session cookie for one account, made through the API.
async function cookieFor(label) {
  const r = await fetch(`${BASE}/api/account`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'dev-login', email: `shell.${label}.${stamp}@example.com`, name: `Shell ${label}` }) });
  return (r.headers.getSetCookie?.() || [r.headers.get('set-cookie')]).map((c) => c.split(';')[0]).join('; ');
}
const cookies = { organizer: await cookieFor('organizer'), friend: await cookieFor('friend'), guest: '' };
const made = await fetch(`${BASE}/api/gifts`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookies.organizer }, body: JSON.stringify({ recipient: 'Dimas', organizer: 'Sari', occasion: 'birthday', verifyPin: '1234', cake: { family: 'cake', shape: 'classic' } }) }).then((r) => r.json());
const { slug, manageKey, openKey } = made;
assert(slug && manageKey && openKey, 'could not make the test gift: ' + JSON.stringify(made));

const PAGES = [
  { name: 'home', url: '/?season=off', who: 'guest' },
  { name: 'login', url: '/login', who: 'guest' },
  { name: 'admin', url: '/admin/asr', who: 'guest' },
  { name: 'new', url: '/new', who: 'organizer' },
  { name: 'account', url: '/account', who: 'organizer' },
  { name: 'manage', url: `/m/${slug}?k=${manageKey}`, who: 'organizer' },
  { name: 'record', url: `/g/${slug}`, who: 'friend' },
  { name: 'reveal', url: `/r/${slug}?k=${openKey}`, who: 'friend' },
];

const context = async (who, w, h) => {
  const c = await browser.newContext({ viewport: { width: w, height: h } });
  if (cookies[who]) await c.addCookies(cookies[who].split('; ').map((kv) => { const i = kv.indexOf('='); return { name: kv.slice(0, i), value: kv.slice(i + 1), url: BASE }; }));
  return c;
};

try {
  for (const { name, url, who } of PAGES) for (const [w, h] of SIZES) {
    const c = await context(who, w, h), p = await c.newPage();
    p.on('pageerror', (e) => errors.push(`${name} ${w}: pageerror ${e.message}`));
    await p.goto(BASE + url);
    try {
      await p.waitForFunction(() => [...document.querySelectorAll('.app > section')].some((s) => !s.hidden && s.dataset.screen !== 'loading'), null, { timeout: 8000 });
    } catch { errors.push(`${name} ${w}: no screen showed`); await c.close(); continue; }
    await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      const app = document.querySelector('.app'), cs = getComputedStyle(app), de = document.documentElement;
      const sec = [...document.querySelectorAll('.app > section')].find((s) => !s.hidden && s.dataset.screen !== 'loading');
      return { radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, appY: cs.overflowY, bodyY: getComputedStyle(document.body).overflowY,
        side: de.scrollWidth - de.clientWidth, secW: sec.getBoundingClientRect().width, screen: sec.dataset.screen };
    });
    check(r.radius === '0px' && r.shadow === 'none', `${name} ${w}: .app is still a frame (${r.radius} / ${r.shadow})`);
    check(!['auto', 'scroll'].includes(r.appY) && r.bodyY !== 'hidden', `${name} ${w}: .app scrolls, not the window`);
    check(r.side <= 0, `${name} ${w}: scrolls sideways by ${r.side}px`);
    const WIDE_SCREENS = ['who', 'decorate', 'main', 'caption', 'invite', 'ready', 'me']; // two columns from 900 px (the friend's page and "ready" since 2026-12-04)
    if (w >= 520 && r.screen !== 'home' && !(WIDE_SCREENS.includes(r.screen) && w >= 900)) check(r.secW <= 561, `${name} ${w}: column ${r.secW}px, not ≤ 560`);
    const bar = await p.evaluate(() => {
      const vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
      const b = [...document.querySelectorAll('.top-bar')].find(vis);
      const named = [...document.querySelectorAll('*')].filter((e) => { const n = getComputedStyle(e).viewTransitionName; return e !== document.documentElement && vis(e) && n && n !== 'none'; });
      const cs = b && getComputedStyle(b);
      return b && { radius: parseFloat(cs.borderTopLeftRadius), pos: cs.position, h: b.getBoundingClientRect().height, blur: cs.backdropFilter, named: named.length };
    });
    check(bar && bar.radius === 0 && !/blur/.test(bar.blur), `${name} ${w}: the top bar is still a capsule (plain bar since 2026-12-05)`);
    check(bar && Math.abs(bar.h - (w >= 900 ? 60 : 56)) <= 1, `${name} ${w}: the bar is ${bar?.h}px tall`);
    check(bar && (name === 'home' ? ['sticky', 'fixed'] : ['sticky']).includes(bar.pos), `${name} ${w}: the bar is ${bar?.pos}`);
    check(bar && bar.named === 0, `${name} ${w}: ${bar?.named} visible elements have a view-transition-name`);
    if (name === 'manage' && w === 390) {
      await p.evaluate(() => {
        // a short page cannot scroll: make sure it can by at least 20 px, then scroll as far as it allows (max 600)
        const room = document.documentElement.scrollHeight - innerHeight;
        if (room < 20) { const sp = document.createElement('div'); sp.style.cssText = `flex:none;height:${innerHeight}px`; document.querySelector('.app').append(sp); }
        scrollTo(0, Math.min(600, document.documentElement.scrollHeight - innerHeight));
      });
      await p.waitForTimeout(300);
      const s = await p.evaluate(() => { const b = [...document.querySelectorAll('.top-bar')].find((e) => e.getClientRects().length); return { top: b.getBoundingClientRect().top, y: scrollY, cls: document.documentElement.classList.contains('scrolled') }; });
      check(s.y >= 20 && Math.abs(s.top - 12) <= 1 && s.cls, `manage: after scrolling ${s.y}px the bar top is ${s.top} and scrolled=${s.cls}`);
    }
    await c.close();
  }

  // Every page loads vt.js in <head> before its first module script, and look.css has no @view-transition
  check(!/@view-transition\b/.test(readFileSync('public/assets/look.css', 'utf8')), 'look.css still contains @view-transition');
  for (const f of readdirSync('public').filter((n) => n.endsWith('.html'))) {
    const html = readFileSync('public/' + f, 'utf8'), head = html.slice(0, html.indexOf('</head>'));
    const i = head.indexOf('<script src="/assets/vt.js"></script>'), m = html.indexOf('<script type="module"');
    check(i >= 0 && (m < 0 || i < m), `${f}: vt.js is not in <head> before the first module script`);
  }

  // Sheets: a bottom sheet on a phone, a centred dialog from 900 px
  for (const [w, h] of SIZES) {
    const c = await context('guest', w, h), p = await c.newPage();
    await p.goto(BASE + '/');
    await p.waitForSelector('#openToggle');
    await p.click('#openToggle');
    await p.waitForSelector('.bottom-sheet');
    await p.waitForTimeout(500);
    const b = await p.$eval('.bottom-sheet', (e) => { const r = e.getBoundingClientRect(); return { width: r.width, top: r.top, bottom: r.bottom, ih: innerHeight }; });
    check(b.width <= 441, `sheet ${w}: ${b.width}px wide, not ≤ 441`);
    if (w === 390) check(Math.abs(b.bottom - b.ih) <= 1, `sheet ${w}: not touching the bottom (${b.bottom} of ${b.ih})`);
    if (w === 1280) {
      check(b.top >= 40 && b.ih - b.bottom >= 40, `sheet ${w}: not floating (top ${b.top}, gap ${b.ih - b.bottom})`);
      check(Math.abs((b.top + b.bottom) / 2 - b.ih / 2) <= 40, `sheet ${w}: not centred`);
    }
    await c.close();
  }
} finally { await browser.close(); }
console.log('ERRORS', errors.length ? '\n' + errors.join('\n') : 'none');
process.exit(errors.length ? 1 : 0);
