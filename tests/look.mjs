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

// ---------- Task 2: home is one scrolling page, Profile via the avatar, no bottom nav ----------
await p.goto(`${BASE}/`);
await p.waitForSelector('[data-screen="home"]:not([hidden])');
await visibleH1();
{
  const r = await p.evaluate(() => {
    const vis = (el) => !!el && el.getClientRects().length > 0;
    const bar = document.querySelector('[data-screen="home"] .top-bar');
    return {
      nav: !!document.querySelector('.bottom-nav'),
      gifts: !!document.querySelector('#gifts'),
      word: vis(document.querySelector('.site-foot .word')),
      avatar: vis(bar?.querySelector('a[href="/account"]')),
      sticky: bar ? getComputedStyle(bar).position : null,
      burst: vis(document.querySelector('[data-screen="home"] .burst .stage-wrap')),
      logo: (() => { // the wordmark in the bar: one line, nothing drawn over it (no ring, no icon)
        const a = bar?.querySelector('a[href="/"]');
        if (!a) return null;
        const range = document.createRange();
        range.selectNodeContents(a);
        const r = range.getBoundingClientRect(), y = r.top + r.height / 2; // the text itself, not the link's box
        const lines = new Set([...range.getClientRects()].map((q) => Math.round(q.top / 4))).size;
        const xs = [r.left + 3, r.left + r.width / 2, r.right - 3];
        const cs = getComputedStyle(a);
        const ring = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== 'none' || cs.backgroundImage !== 'none';
        return { text: a.textContent, h: r.height, lines, ring, covered: xs.filter((x) => !a.contains(document.elementFromPoint(x, y))).length };
      })()
    };
  });
  if (!r.logo) errors.push('home: no logo link in the top bar');
  else {
    if (r.logo.text !== 'VOICE●GIFT') errors.push(`home: the logo reads "${r.logo.text}"`);
    if (!(r.logo.h < 40) || r.logo.lines > 1) errors.push(`home: the logo is ${Math.round(r.logo.h)}px tall on ${r.logo.lines} lines, not one line`);
    if (r.logo.ring) errors.push('home: the logo has a ring or a fill behind it');
    if (r.logo.covered) errors.push(`home: something is drawn over the logo at ${r.logo.covered} of 3 points`);
  }
  if (r.nav) errors.push('home: a .bottom-nav is still there');
  if (!r.gifts) errors.push('home: no #gifts list');
  if (!r.word) errors.push('home: no .site-foot .word wordmark');
  if (!r.avatar) errors.push('home: the top bar has no avatar link to /account');
  if (r.sticky !== 'sticky') errors.push(`home: the top bar is ${r.sticky}, not sticky`);
  if (!r.burst) errors.push('home: the hero has no live gift on the burst');
}
await p.evaluate(() => document.querySelector('.site-foot')?.scrollIntoView({ block: 'end' }));
await p.waitForTimeout(300);
await shot('home-foot');

// the old /gifts address lands on home's "Your gifts", scrolled to it
await p.goto(`${BASE}/gifts`);
await p.waitForSelector('[data-screen="home"]:not([hidden])', { timeout: 8000 }).catch(() => {});
await p.waitForTimeout(900);
{
  const u = new URL(p.url());
  if (u.pathname !== '/' || u.hash !== '#gifts') errors.push(`/gifts went to ${u.pathname}${u.hash}, not /#gifts`);
  // scrolled so the section is near the top, or as far as the page goes (a short page) with the section in view
  const r = await p.evaluate(() => {
    const sc = document.scrollingElement;
    return { top: document.querySelector('#gifts')?.closest('section')?.getBoundingClientRect().top ?? NaN, y: sc.scrollTop, max: sc.scrollHeight - sc.clientHeight };
  });
  if (!(r.top >= -1 && (r.top < 844 * 0.5 || (r.y >= r.max - 1 && r.y > 0 && r.top < 844 * 0.75)))) errors.push(`/#gifts: the Your gifts section is at ${Math.round(r.top)}px (scrolled ${r.y} of ${r.max}), not scrolled to`);
}
await shot('home-gifts');

await p.goto(`${BASE}/account#gifts`); // old links
await p.waitForURL((u) => new URL(u).pathname === '/' && new URL(u).hash === '#gifts', { timeout: 8000 }).catch(() => errors.push(`/account#gifts stayed on ${p.url()}`));

await p.goto(`${BASE}/account`);
await p.waitForSelector('[data-screen="me"]:not([hidden])');
{
  const r = await p.evaluate(() => ({
    nav: !!document.querySelector('.bottom-nav'),
    back: [...document.querySelectorAll('[data-screen="me"] a[href="/"]')].some((a) => a.getClientRects().length)
  }));
  if (r.nav) errors.push('/account: a .bottom-nav is still there');
  if (!r.back) errors.push('/account: no back link to /');
}

// ---------- Task 3: the friend's page is one page: the voice and its words appear under the mic ----------
{
  // a wedding cake (full name, the candle twist) for a couple with a 40-character name
  const recipient = 'Anastasia Kusumawardani & Bayu Prasetiyo';
  if (recipient.length !== 40) errors.push(`task 3: the long name is ${recipient.length} characters`);
  const g = await (await fetch(`${BASE}/api/gifts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ recipient, organizer: 'Lia', occasion: 'wedding', verifyPin: '1234', cake: { family: 'cake', shape: 'classic' } })
  })).json();
  const fctx = await browser.newContext(phone);
  // count the times the mic is opened: a second recording must never start while one is on screen
  await fctx.addInitScript(() => {
    window.__mics = 0;
    const md = navigator.mediaDevices, gum = md?.getUserMedia?.bind(md);
    if (gum) md.getUserMedia = (c) => { window.__mics++; return gum(c); };
  });
  const f = await fctx.newPage();
  f.on('pageerror', (e) => errors.push('friend pageerror: ' + e.message));
  f.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource: net::ERR/.test(m.text())) errors.push('friend console: ' + m.text()); });
  const fshot = (name) => f.screenshot({ path: `${OUT}look-${name}.png` });
  const sideways = async (when) => {
    const r = await f.evaluate(() => {
      const de = document.documentElement, app = document.querySelector('.app');
      return { doc: [de.scrollWidth, de.clientWidth], app: app ? [app.scrollWidth, app.clientWidth] : null };
    });
    if (r.doc[0] > r.doc[1] || (r.app && r.app[0] > r.app[1])) errors.push(`/g/ ${when}: the page scrolls sideways ${JSON.stringify(r)}`);
  };
  const box = (sel) => f.evaluate((s) => { const el = document.querySelector(s); if (!el || !el.getClientRects().length) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }, sel);
  const shown = (sel) => f.evaluate((s) => { const el = document.querySelector(s); return !!el && !el.closest('[hidden]') && el.getClientRects().length > 0; }, sel);
  const mics = () => f.evaluate(() => window.__mics);
  // the form can't change or start anything while a voice is on screen: name + consent locked, Enter does nothing
  const locked = async (when) => {
    const r = await f.evaluate(() => ({ name: document.querySelector('#name').disabled, consent: document.querySelector('#consent').disabled }));
    if (!r.name || !r.consent) errors.push(`/g/ ${when}: the name or consent can still be changed ${JSON.stringify(r)}`);
    const before = await mics();
    await f.evaluate(() => document.querySelector('#inviteForm').requestSubmit()); // what Enter in the name box does
    await f.press('#name', 'Enter').catch(() => {});
    await f.waitForTimeout(700);
    if ((await mics()) !== before) errors.push(`/g/ ${when}: submitting the form opened the mic again`);
  };
  const recordOnce = async () => {
    await f.click('#startBtn');
    await f.waitForSelector('[data-screen="record"]:not([hidden])');
    await f.waitForTimeout(2200);
    return f.click('#stopBtn');
  };

  try {
  await f.goto(`${BASE}/g/${g.slug}`);
  await f.waitForSelector('#devLoginBtn');
  await f.fill('#devName', 'Rani');
  await f.fill('#devEmail', `rani.look.${RUN}@example.com`);
  await f.click('#devLoginBtn');
  await f.waitForSelector('[data-screen="invite"]:not([hidden])');
  await f.waitForTimeout(800);
  {
    const r = await f.evaluate(() => ({
      title: document.querySelector('#inviteTitle')?.textContent,
      blocks: ['record', 'uploading', 'caption', 'done'].filter((n) => !document.querySelector(`[data-screen="${n}"]`)?.hidden),
      scenes: document.querySelectorAll('.stage-wrap').length,
      doneCake: !!document.querySelector('#doneCake')
    }));
    if (!/^Say something for /.test(r.title || '')) errors.push(`/g/: the title reads "${r.title}"`);
    if (r.blocks.length) errors.push(`/g/: blocks shown before recording: ${r.blocks}`);
    if (r.doneCake) errors.push('/g/: #doneCake is still there');
  }
  await sideways('top');
  await fshot('friend-top');
  await f.check('#consent');
  await f.click('#startBtn');
  await f.waitForSelector('[data-screen="record"]:not([hidden])');
  await f.waitForTimeout(2200);
  if (!(await shown('[data-screen="invite"]'))) errors.push('/g/ recording: the invite block is hidden');
  if (await shown('#startBtn')) errors.push('/g/ recording: the mic button is still shown next to the stop button');
  await locked('recording');
  await sideways('recording');
  await fshot('friend-recording');
  await f.click('#stopBtn');
  await f.waitForSelector('[data-screen="caption"]:not([hidden])', { timeout: 15000 });
  await f.waitForTimeout(900);
  {
    const inv = await box('[data-screen="invite"]'), cap = await box('[data-screen="caption"]');
    if (!inv) errors.push('/g/ caption: the invite block is hidden');
    else if (!cap || !(cap.top >= inv.bottom - 1)) errors.push(`/g/ caption: the caption card is not below the invite (${JSON.stringify({ inv, cap })})`);
    const ta = await box('#captionText'), send = await box('#sendBtn');
    if (!ta || !send || !(send.top > ta.bottom)) errors.push(`/g/ caption: Send is not below the words (${JSON.stringify({ ta, send })})`);
    if (await shown('[data-screen="uploading"]')) errors.push('/g/ caption: the uploading card is still shown');
    const scenes = await f.evaluate(() => document.querySelectorAll('#seenScene .stage-wrap').length);
    if (scenes !== 1) errors.push(`/g/ caption: ${scenes} live scenes in #seenScene`);
  }
  await locked('caption');
  if (await shown('[data-screen="record"]')) errors.push('/g/ caption: submitting the form brought the recorder back');
  await sideways('caption');
  await fshot('friend-caption');
  await f.evaluate(() => document.querySelector('#sendRow').scrollIntoView({ block: 'end' }));
  await f.waitForTimeout(300);
  await fshot('friend-send');
  // Record again: the voice goes, back to the mic
  await f.click('#againBtn');
  await f.waitForTimeout(700);
  if (await shown('[data-screen="caption"]')) errors.push('/g/ record again: the caption card is still shown');
  if (!(await shown('#startBtn'))) errors.push('/g/ record again: the mic button is not back');
  {
    const r = await box('#startBtn');
    if (!r || r.top < 0 || r.bottom > 844) errors.push(`/g/ record again: the mic is not in view ${JSON.stringify(r)}`);
    const e = await f.evaluate(() => ({ name: document.querySelector('#name').disabled, consent: document.querySelector('#consent').disabled, start: document.querySelector('#startBtn').disabled }));
    if (e.name || e.consent || e.start) errors.push(`/g/ record again: the form is still locked ${JSON.stringify(e)}`);
  }
  await recordOnce();
  await f.waitForSelector('[data-screen="caption"]:not([hidden])', { timeout: 15000 });
  await f.fill('#captionText', 'Selamat menempuh hidup baru, semoga bahagia selalu.');
  await f.click('#sendBtn');
  await f.waitForSelector('[data-screen="done"]:not([hidden])', { timeout: 15000 });
  await f.waitForTimeout(900);
  {
    const r = await f.evaluate(() => ({ ro: document.querySelector('#captionText').hasAttribute('readonly') }));
    if (!r.ro) errors.push('/g/ done: the words can still be edited');
    if (await shown('#againBtn')) errors.push('/g/ done: Record again is still shown');
    if (await shown('#sendBtn')) errors.push('/g/ done: Send is still shown');
    if (await shown('#twist')) errors.push('/g/ done: the twist is still shown');
    if (!(await shown('[data-screen="invite"]')) || !(await shown('[data-screen="caption"]'))) errors.push('/g/ done: the blocks above are gone');
    const cap = await box('[data-screen="caption"]'), done = await box('[data-screen="done"]');
    if (!cap || !done || !(done.top >= cap.bottom - 1)) errors.push(`/g/ done: the done card is not below the caption card ${JSON.stringify({ cap, done })}`);
  }
  await sideways('done');
  await fshot('friend-done');
  } catch (e) { errors.push(`/g/ one page: ${e.message.split('\n')[0]}`); await fshot('friend-failed').catch(() => {}); }
  await fctx.close();
}

// ---------- Task 4: Create + Customize ----------
{
  await p.goto(`${BASE}/new?occasion=birthday&gift=cake`);
  await p.waitForSelector('#recipient');
  await p.waitForTimeout(800);
  const q = () => p.evaluate(() => {
    const vis = (el) => !!el && el.getClientRects().length > 0;
    const cs = (el) => (el ? getComputedStyle(el) : null);
    const titles = [...document.querySelectorAll('.make-step')].filter(vis);
    const on = document.querySelector('#occasions .on');
    const slide = document.querySelector('#createBtn');
    return {
      titles: titles.map((t) => cs(t).fontFamily),
      ring: on ? cs(on).boxShadow + ' | ' + cs(on).borderColor : null,
      track: slide ? cs(slide).backgroundColor : null,
      body: cs(document.body).backgroundColor,
      doc: [document.documentElement.scrollWidth, document.documentElement.clientWidth]
    };
  });
  const a = await q();
  if (a.titles.length < 3) errors.push('/new: step titles missing');
  for (const f of a.titles) if (!/^"?Archivo"?/.test(f)) errors.push(`/new: step title font ${f}`);
  if (!a.ring || !a.ring.includes('255, 90, 31')) errors.push(`/new: picked occasion has no orange ring (${a.ring})`);
  if (a.track !== ORANGE) errors.push(`/new: slide track is not orange (${a.track})`);
  const tiles = await p.$$('#occasions > *');
  if (tiles.length > 3) { await tiles[3].click(); await p.waitForTimeout(500); }
  const b = await q();
  if (b.body !== a.body) errors.push(`/new: body background changed with the occasion ${a.body} -> ${b.body}`);
  if (b.doc[0] > b.doc[1]) errors.push('/new: scrolls sideways');
  await shot('new-top');
  await p.evaluate(() => { document.querySelector('#createBtn').scrollIntoView({ block: 'end' }); });
  await p.waitForTimeout(300);
  await shot('new-bottom');
  // Customize: dark round icon tabs, orange when active
  await p.goto(`${BASE}/new?occasion=birthday&gift=cake`);
  await p.waitForSelector('#recipient');
  await p.evaluate(() => { const b = [...document.querySelectorAll('button,a')].find((e) => /customi[sz]e/i.test(e.textContent) && e.getClientRects().length); if (b) b.click(); });
  await p.waitForSelector('[data-screen="decorate"]:not([hidden])');
  await p.waitForTimeout(900);
  const tabsSel = '#toolTabs .tool-tab';
  const tabs = await p.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => {
    const c = getComputedStyle(e); return { bg: c.backgroundColor, color: c.color, on: e.classList.contains('on') };
  }), tabsSel);
  if (tabs.length < 8) errors.push(`customize: only ${tabs.length} icon tabs found`);
  const act = tabs.filter((t) => t.on);
  if (act.length !== 1 || act[0].bg !== ORANGE || act[0].color !== INK) errors.push(`customize: active tab is not orange with ink ${JSON.stringify(act)}`);
  for (const t of tabs.filter((t) => !t.on)) if (t.bg === 'rgba(0, 0, 0, 0)' || t.bg === ORANGE) errors.push(`customize: idle tab is not a dark button ${t.bg}`);
  await shot('customize-style');
  for (const [i, name] of [[1, 'tool2'], [tabs.length - 3, 'tool3']]) {
    await p.evaluate(([sel, n]) => document.querySelectorAll(sel)[n]?.click(), [tabsSel, i]);
    await p.waitForTimeout(500);
    await shot('customize-' + name);
  }
  if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) errors.push('customize: scrolls sideways');
}

await browser.close();
console.log('ERRORS', errors.length ? errors : 'none');
process.exitCode = errors.length ? 1 : 0;
