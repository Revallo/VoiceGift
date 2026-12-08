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
await ctx.addInitScript(() => sessionStorage.setItem('vg-vt-off', '1'));
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource: net::ERR/.test(m.text())) errors.push('console: ' + m.text()); });

const visibleH1 = () => p.waitForFunction(() => [...document.querySelectorAll('h1')].some((h) => h.getClientRects().length && h.textContent.trim()));
const shot = (name) => p.screenshot({ path: `${OUT}look-${name}.png` });

// The checks every page shares: the ink page, Archivo titles, no Montserrat, orange buttons with ink text, no sideways scroll.
async function checkPage(name, pg = p) {
  await pg.evaluate(() => document.fonts.ready);
  await pg.waitForTimeout(300);
  const r = await pg.evaluate(() => {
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
  await pg.screenshot({ path: `${OUT}look-${name}.png` });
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
  const lit = await p.evaluate(() => document.querySelectorAll('#topGift .lit').length);
  if (lit) errors.push(`/g/: the top gift shows ${lit} lit item(s) before anyone recorded`);
  await p.goto(`${BASE}/m/${gift.slug}?k=${gift.manageKey}`);
  await p.waitForSelector('.stage-wrap');
  await p.waitForTimeout(800);
  await shot('manage-lanterns');
  // A typed occasion (custom) keeps its case in the pill
  const cres = await fetch(`${BASE}/api/gifts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ recipient: 'Bu Sari', organizer: 'Lia', occasion: 'custom', customTitle: 'Class 6B', verifyPin: '1234', cake: { family: 'cake', shape: 'classic' } }) });
  const cg = await cres.json();
  if (!cg.slug) errors.push(`custom gift: ${cres.status} ${JSON.stringify(cg)}`);
  else {
    await p.goto(`${BASE}/m/${cg.slug}?k=${cg.manageKey}`);
    await p.waitForSelector('.stage-wrap');
    await p.waitForTimeout(500);
    const pill = await p.evaluate(() => { const e = document.querySelector('#occasionPill'); return { tt: getComputedStyle(e).textTransform, txt: e.textContent }; });
    if (pill.tt !== 'none' || pill.txt !== 'Class 6B') errors.push(`/m/ custom pill ${JSON.stringify(pill)}`);
  }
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
      gift3d: !!document.querySelector('[data-screen="home"] .hero-gift .hg-lid'),
      // Safari sizes the hero from its own min-content (an old aspect-ratio in app.css made it ~1300 px): it must fit the screen
      heroMin: (() => {
        const hero = document.querySelector('.home-hero');
        if (!hero) return null;
        hero.style.width = 'min-content';
        const w = hero.getBoundingClientRect().width;
        hero.style.width = '';
        return [Math.round(w), document.documentElement.clientWidth];
      })(),
      logo: (() => { // the wordmark in the bar: one line, nothing drawn over it (no ring, no icon)
        const a = bar?.querySelector('a[href="/"]');
        if (!a) return null;
        const range = document.createRange();
        range.selectNodeContents(a);
        const mark = a.querySelector('.brand-mark'); // the tile beside the words is not a line of text
        if (mark) range.setStartAfter(mark);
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
    if (r.logo.text !== 'VoiceGift') errors.push(`home: the logo reads "${r.logo.text}"`);
    if (!(r.logo.h < 40) || r.logo.lines > 1) errors.push(`home: the logo is ${Math.round(r.logo.h)}px tall on ${r.logo.lines} lines, not one line`);
    if (r.logo.ring) errors.push('home: the logo has a ring or a fill behind it');
    if (r.logo.covered) errors.push(`home: something is drawn over the logo at ${r.logo.covered} of 3 points`);
  }
  if (r.nav) errors.push('home: a .bottom-nav is still there');
  if (!r.gifts) errors.push('home: no #gifts list');
  if (!r.word) errors.push('home: no .site-foot .word wordmark');
  if (!r.avatar) errors.push('home: the top bar has no avatar link to /account');
  if (r.sticky !== 'fixed') errors.push(`home: the top bar is ${r.sticky}, not fixed`); // a floating capsule since 2026-12-04
  if (!r.gift3d) errors.push('home: the hero has no 3D gift');
  if (!r.heroMin || r.heroMin[0] > r.heroMin[1]) errors.push(`home: the hero's min-content width ${JSON.stringify(r.heroMin)} is wider than the screen (Safari pushes it off to the right)`);
}
// the 3D gift opens on a tap, and its voices never make the page scroll sideways
if (await p.$('.hero-gift')) {
  await p.waitForFunction(() => !document.querySelector('.hero-gift .hg-open'), null, { timeout: 9000 }).catch(() => {}); // let an idle opening finish
  await p.click('.hero-gift');
  await p.waitForTimeout(700);
  const g = await p.evaluate(() => ({ open: !!document.querySelector('.hero-gift .hg-open'), doc: [document.documentElement.scrollWidth, document.documentElement.clientWidth] }));
  if (!g.open) errors.push('home: tapping the 3D gift does not open it');
  if (g.doc[0] > g.doc[1]) errors.push(`home: the page scrolls sideways while the gift is open ${JSON.stringify(g.doc)}`);
  await shot('home-gift-open');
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
await fctx.addInitScript(() => sessionStorage.setItem('vg-vt-off', '1'));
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
  // seen on screen: laid out, not hidden, and not folded away (the form folds to no height and visibility: hidden, 2026-12-05)
  const shown = (sel) => f.evaluate((s) => { const el = document.querySelector(s); return !!el && !el.closest('[hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; }, sel);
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
      blocks: ['record', 'caption', 'done'].filter((n) => !document.querySelector(`[data-screen="${n}"]`)?.hidden),
      scenes: document.querySelectorAll('.stage-wrap').length,
      doneCake: !!document.querySelector('#doneCake')
    }));
    if ((r.title || '').trim() !== 'Your voice') errors.push(`/g/: the title reads "${r.title}"`);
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
  // the upload is held back 2.5 s once, so the card can be looked at while the words are still being written down
  let held = false;
  await f.route('**/api/message?**', async (route) => {
    if (!held && route.request().method() === 'POST' && !/[?&]live=1/.test(route.request().url())) { held = true; await new Promise((r) => setTimeout(r, 2500)); }
    await route.continue();
  });
  await f.click('#stopBtn');
  // the words card at once (2026-12-08): no waiting screen; the box waits with a placeholder and can be typed in,
  // the three dots sit small by the line under the title, and "OK, next" waits for the upload's answer
  await f.waitForSelector('[data-screen="caption"]:not([hidden])', { timeout: 2000 }).catch(() => errors.push('/g/ stop: the words card did not show right after Stop'));
  await f.waitForTimeout(400);
  {
    const r = await f.evaluate(() => {
      const vis = (s) => { const e = document.querySelector(s); return Boolean(e && e.getClientRects().length); };
      const ta = document.querySelector('#captionText'), send = document.querySelector('#sendBtn'), dots = document.querySelector('#writingNote .spinner').getBoundingClientRect();
      return { words: document.querySelector('[data-screen="caption"]').dataset.words, box: vis('#captionText'), value: ta.value, placeholder: ta.placeholder, readOnly: ta.readOnly,
        send: send.textContent.trim(), off: send.disabled, note: vis('#writingNote'), tip: vis('#checkTip'), dotsW: Math.round(dots.width), dotsH: Math.round(dots.height),
        dotColor: getComputedStyle(document.querySelector('#writingNote .spinner'), '::before').backgroundColor, play: vis('#playOwn'), again: vis('#againBtn') };
    });
    if (r.words !== 'writing' || !r.box || r.value || !/Writing down what you said/.test(r.placeholder) || r.readOnly) errors.push(`/g/ writing: the words box is not an empty box to type in ${JSON.stringify(r)}`);
    if (r.send !== 'Still writing…' || !r.off) errors.push(`/g/ writing: "OK, next" does not wait ${JSON.stringify(r)}`);
    if (!r.note || r.tip || r.dotsW > 30 || r.dotsH > 8 || !/255, 90, 31/.test(r.dotColor)) errors.push(`/g/ writing: the small three-dot loader + line are not there ${JSON.stringify(r)}`);
    if (!r.play || !r.again) errors.push(`/g/ writing: play or Record again is missing ${JSON.stringify(r)}`);
    await sideways('writing');
    await fshot('friend-writing');
  }
  await f.waitForSelector('[data-screen="caption"][data-words="ready"]', { timeout: 15000 });
  await f.waitForTimeout(900);
  {
    const r = await f.evaluate(() => ({ value: document.querySelector('#captionText').value, send: document.querySelector('#sendBtn').textContent.trim(), off: document.querySelector('#sendBtn').disabled, note: Boolean(document.querySelector('#writingNote').getClientRects().length) }));
    if (!r.value.trim() || r.send !== 'OK, next' || r.off || r.note) errors.push(`/g/ caption: the ASR's words did not land in the box ${JSON.stringify(r)}`);
  }
  {
    // one frame (2026-12-04): the words card takes the mic's place, under the title
    const head = await box('.rec-side .page-head'), cap = await box('[data-screen="caption"]');
    if (!head || !cap || !(cap.top >= head.bottom - 1)) errors.push(`/g/ caption: the words card is not under the title (${JSON.stringify({ head, cap })})`);
    if (await shown('#startBtn') || await shown('#consent')) errors.push('/g/ caption: the form is still shown next to the words');
    const ta = await box('#captionText'), send = await box('#sendBtn');
    if (!ta || !send || !(send.top > ta.bottom)) errors.push(`/g/ caption: Send is not below the words (${JSON.stringify({ ta, send })})`);
    if (await f.$('[data-screen="uploading"]')) errors.push('/g/ caption: the old "Writing it down" screen is back');
    // step 1 (2026-12-04): only the words; the twist comes after "OK, next". The gift is one scene for the whole page
    // (2026-12-05): still here, without their item and without the "How … will see it" line
    const g = await f.evaluate(() => ({ scenes: document.querySelectorAll('.flow-gift .stage-wrap').length, inert: document.querySelector('#topGift').inert, note: !document.querySelector('#sceneBox').hidden }));
    if (g.scenes !== 1 || !g.inert || g.note) errors.push(`/g/ caption (words step): the gift should be one still scene, no line under it ${JSON.stringify(g)}`);
    if (await shown('#twist')) errors.push('/g/ caption (words step): the twist shows before the words are checked');
  }
  const giftAt = await box('#topGift .stage-wrap'); // the gift's place before the twist (it must not move)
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
  await f.waitForSelector('[data-screen="caption"][data-words="ready"]', { timeout: 15000 });
  await f.fill('#captionText', 'Selamat menempuh hidup baru, semoga bahagia selalu.');
  await f.click('#sendBtn'); // OK, next
  await f.waitForSelector('#twist:not([hidden])');
  await f.waitForTimeout(900);
  {
    // the same scene, now live: their own item on it, the line under it, and it has not changed size
    const g = await f.evaluate(() => ({ scenes: document.querySelectorAll('.flow-gift .stage-wrap').length, inert: document.querySelector('#topGift').inert, note: !document.querySelector('#sceneBox').hidden, lit: document.querySelectorAll('#topGift .lit:not(.spot)').length }));
    if (g.scenes !== 1 || g.inert || !g.note || g.lit < 1) errors.push(`/g/ twist step: the gift should be the one scene, live, with their item ${JSON.stringify(g)}`);
    const now = await box('#topGift .stage-wrap');
    if (!giftAt || !now || Math.abs(now.width - giftAt.width) > 1) errors.push(`/g/ twist step: the gift changed size ${JSON.stringify({ giftAt, now })}`);
    if (await shown('#captionText')) errors.push('/g/ twist step: the words box is still open (the words are read-only now)');
  }
  await sideways('twist');
  await fshot('friend-twist');
  await f.click('#sendBtn');
  await f.waitForSelector('[data-screen="done"]:not([hidden])', { timeout: 15000 });
  await f.waitForTimeout(900);
  {
    const r = await f.evaluate(() => ({ ro: document.querySelector('#captionText').hasAttribute('readonly') }));
    if (!r.ro) errors.push('/g/ done: the words can still be edited');
    if (await shown('#diffLine')) errors.push('/g/ done: #diffLine is still shown');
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
      ring: on ? cs(on).boxShadow + ' | ' + cs(on).borderColor + ' | ' + (on.querySelector('img') ? cs(on.querySelector('img')).outlineColor : '') : null, // photo tiles (2026-12-03): the ring is the photo's outline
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
  await p.click('#customizeBtn'); // an orange "Customize" pill by "Pick a look" (2026-12-04)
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

// ---------- Task 5: organizer, recipient, login, admin ----------
{
  const INK2 = 'rgb(22, 20, 18)', PAPER = 'rgb(244, 239, 232)';
  const archivo = (f) => /^"?Archivo"?/.test(f || '');
  // the old /gifts page is gone (it redirects): nothing links to it or prerenders it
  for (const f of ['manage.html', 'reveal.html']) {
    const html = fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
    if (/"\/gifts"/.test(html)) errors.push(`${f}: still links to or prerenders /gifts`);
  }

  // The gift's dashboard (2026-12-04): the numbers, the steps, the main action orange, voices listed, a trash icon
  if (gift.slug) {
    await p.goto(`${BASE}/m/${gift.slug}?k=${gift.manageKey}`);
    await p.waitForSelector('[data-screen="main"]:not([hidden])');
    await p.waitForTimeout(800);
    await checkPage('manage');
    const r = await p.evaluate(() => {
      const t = document.querySelector('[data-screen="main"] h1'), tc = t && getComputedStyle(t);
      const acts = [...document.querySelectorAll('#actions > .btn')];
      return {
        // the gift's name: a display title, the whole name (no ring, no "…")
        title: t && { border: parseFloat(tc.borderTopWidth), bg: tc.backgroundColor, cut: tc.textOverflow === 'ellipsis' || t.scrollWidth > t.clientWidth + 1, font: tc.fontFamily },
        back: document.querySelector('[data-screen="main"] .top-bar a')?.getAttribute('href'),
        stats: document.querySelectorAll('#stats .stat').length,
        steps: document.querySelectorAll('#steps li').length,
        acts: acts.map((a) => ({ id: a.id, bg: getComputedStyle(a).backgroundColor, ghost: a.classList.contains('ghost') })),
        trash: !!document.querySelector('#deleteGift svg.line'),
        textDelete: [...document.querySelectorAll('button, a')].some((b) => /delete this gift/i.test(b.textContent))
      };
    });
    if (!r.title || r.title.border > 0 || r.title.bg !== 'rgba(0, 0, 0, 0)' || r.title.cut || !archivo(r.title.font)) errors.push(`/m/: the title is not a plain display title ${JSON.stringify(r.title)}`);
    if (r.back !== '/#gifts') errors.push(`/m/: the back link goes to ${r.back}, not /#gifts`);
    if (r.stats !== 2 || r.steps !== 4) errors.push(`/m/: ${r.stats} stats and ${r.steps} steps, expected 2 and 4`);
    if (r.acts.length < 2 || r.acts[0].ghost || r.acts[0].bg !== ORANGE || r.acts.slice(1).some((a) => !a.ghost)) errors.push(`/m/: actions ${JSON.stringify(r.acts)} (one orange main action, then rings)`);
    if (!r.trash || r.textDelete) errors.push(`/m/: delete is not a one-colour trash icon (${JSON.stringify({ trash: r.trash, textDelete: r.textDelete })})`);
    await p.click('#sendAct');
    await p.waitForSelector('.bottom-sheet #sendPanel:not([hidden])');
    await p.waitForTimeout(500);
    const sheet = await p.evaluate(() => getComputedStyle(document.querySelector('.bottom-sheet')).backgroundColor);
    if (sheet !== INK2) errors.push(`/m/ sheet: background ${sheet}, not ink-2`);
    await shot('manage-send');

    // a friend's voice, straight through the API, so the recipient has something to open
    const wav = (sec = 2) => {
      const n = 16000 * sec, b = Buffer.alloc(44 + n * 2);
      b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
      b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
      b.write('data', 36); b.writeUInt32LE(n * 2, 40);
      for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / 16000) * 2 * Math.PI * 330) * 3000), 44 + i * 2);
      return b;
    };
    const login = async (name, email) => (await fetch(`${BASE}/api/account`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'dev-login', name, email }) })).headers.get('set-cookie')?.split(';')[0];
    const fc = await login('Dewi', `dewi.look.${RUN}@example.com`);
    const msg = await (await fetch(`${BASE}/api/message?slug=${gift.slug}&name=Dewi&consent=1`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: fc }, body: wav() })).json();
    await fetch(`${BASE}/api/message`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: gift.slug, id: msg.id, token: msg.token, text: 'Selamat ya, semoga bahagia selalu.' }) });

    // The recipient (another account): the PIN, the gift opening, the player, the keepsake, thank everyone
    const rc = await login('Rina', `rina.look.${RUN}@example.com`);
    const rctx = await browser.newContext(phone);
await rctx.addInitScript(() => sessionStorage.setItem('vg-vt-off', '1'));
    await rctx.addCookies([{ name: rc.split('=')[0], value: rc.split('=').slice(1).join('='), url: BASE }]);
    const r2 = await rctx.newPage();
    r2.on('pageerror', (e) => errors.push('reveal pageerror: ' + e.message));
    r2.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource: net::ERR/.test(m.text())) errors.push('reveal console: ' + m.text()); });
    const rshot = (name) => r2.screenshot({ path: `${OUT}look-${name}.png` });
    const look = (sel, props) => r2.evaluate(([s, ps]) => {
      const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length);
      if (!el) return null;
      const c = getComputedStyle(el);
      return Object.fromEntries(ps.map((k) => [k, c[k]]));
    }, [sel, props]);
    try {
      await r2.goto(`${BASE}/r/${gift.slug}?k=${gift.openKey}`);
      await r2.waitForSelector('[data-screen="verify"]:not([hidden])');
      // reuse the shared checks on this page
      await checkPage('reveal-pin', r2);
      const d = await look('.pin-digit', ['backgroundColor', 'fontFamily', 'color']);
      if (!d || d.backgroundColor !== INK2) errors.push(`/r/ PIN: key background ${d?.backgroundColor}, not ink-2`);
      if (!d || !archivo(d.fontFamily)) errors.push(`/r/ PIN: digit font ${d?.fontFamily}`);
      await r2.click('.pin-digit >> nth=0');
      await r2.keyboard.type('1234');
      await r2.waitForSelector('text=Open your gift');
      await r2.waitForTimeout(600);
      await checkPage('reveal-ready', r2);
      const rg = await r2.evaluate(() => getComputedStyle(document.querySelector('#cake .stage-wrap')).backgroundImage);
      if (!rg.includes('255, 90, 31')) errors.push(`/r/ ready: the gift stands in no orange glow (${rg})`);
      await r2.click('text=Open your gift');
      await r2.waitForSelector('#blowBtn', { timeout: 30000 });
      await r2.click('.friend >> nth=0');
      await r2.waitForTimeout(1200);
      const play = await look('.birthday-player', ['fontFamily']);
      if (!play || !/^"?Inter"?/.test(play.fontFamily)) errors.push(`/r/ player: font ${play?.fontFamily}`);
      await rshot('reveal-playing');
      await r2.waitForTimeout(2200);
      await r2.click('#blowBtn');
      await r2.waitForSelector('.holdbtn');
      await r2.click('.holdbtn');
      await r2.waitForSelector('text=With love from', { timeout: 15000 });
      await r2.waitForTimeout(1500);
      const k = await look('.birthday-keep-title', ['fontFamily']);
      if (!k || !archivo(k.fontFamily)) errors.push(`/r/ keepsake: title font ${k?.fontFamily}`);
      await rshot('reveal-keepsake');
      await r2.click('text=Thank everyone');
      await r2.waitForSelector('.bottom-sheet .thanks-friend');
      await r2.waitForTimeout(500);
      const t = await look('.bottom-sheet .thanks-top b', ['fontFamily']);
      if (!t || !archivo(t.fontFamily)) errors.push(`/r/ thank everyone: title font ${t?.fontFamily}`);
      await rshot('reveal-thanks');
    } catch (e) { errors.push(`/r/: ${e.message.split('\n')[0]}`); await rshot('reveal-failed').catch(() => {}); }
    await rctx.close();
  }

  // Login: Google's button on a paper pill; inside an app's browser, the "open in Chrome or Safari" hint
  for (const inApp of [false, true]) {
    const lctx = await browser.newContext({ ...phone, ...(inApp && { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0' }) });
await lctx.addInitScript(() => sessionStorage.setItem('vg-vt-off', '1'));
    // pretend Google is set up: the server's answer gets a client id, Google's script is a stand-in that draws a button
    await lctx.route('**/api/account', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const res = await route.fetch();
      const j = await res.json();
      route.fulfill({ response: res, json: { ...j, googleClientId: 'look-test.apps.googleusercontent.com', devLogin: false } });
    });
    await lctx.route('https://accounts.google.com/gsi/client', (route) => route.fulfill({ contentType: 'text/javascript', body: `window.google = { accounts: { id: { initialize() {}, renderButton(el, o) {
      window.__gsi = o; const b = document.createElement('div'); b.textContent = 'Continue with Google';
      b.style.cssText = 'height:40px;width:' + o.width + 'px;border-radius:20px;display:grid;place-items:center;font:500 14px Arial;' + (o.theme === 'filled_black' ? 'background:#131314;color:#e3e3e3' : 'background:#fff;color:#1f1f1f;box-shadow:inset 0 0 0 1px #747775');
      el.append(b); } } } };` }));
    const l = await lctx.newPage();
    l.on('pageerror', (e) => errors.push('login pageerror: ' + e.message));
    await l.goto(`${BASE}/login`);
    const name = inApp ? 'login-inapp' : 'login-google';
    try {
      await l.waitForSelector(inApp ? '#inAppHint' : '#googleBtn > div', { timeout: 8000 });
      await l.evaluate(() => document.fonts.ready);
      await l.waitForTimeout(300);
      const r = await l.evaluate(() => {
        const cs = (s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? getComputedStyle(e) : null; };
        const g = cs('#googleBtn'), hint = cs('#inAppHint'), copy = cs('#inAppHint .btn'), h1 = cs('#authTitle');
        return {
          h1: h1?.fontFamily, body: getComputedStyle(document.body).backgroundColor,
          g: g && { bg: g.backgroundColor, radius: g.borderTopLeftRadius }, theme: window.__gsi?.theme,
          hint: hint && { bg: hint.backgroundColor, border: hint.borderTopWidth }, copy: copy && { bg: copy.backgroundColor, color: copy.color, ring: copy.boxShadow },
          doc: [document.documentElement.scrollWidth, document.documentElement.clientWidth]
        };
      });
      if (r.body !== INK) errors.push(`${name}: body ${r.body}`);
      if (!archivo(r.h1)) errors.push(`${name}: title font ${r.h1}`);
      if (r.doc[0] > r.doc[1]) errors.push(`${name}: scrolls sideways`);
      if (!inApp) {
        if (!r.g || r.g.bg !== PAPER || parseFloat(r.g.radius) !== 10) errors.push(`${name}: Google's button is not on a paper rectangle ${JSON.stringify(r.g)}`);
      } else {
        if (!r.hint || r.hint.bg !== INK2 || parseFloat(r.hint.border) > 0) errors.push(`${name}: the in-app hint is not an ink-2 surface ${JSON.stringify(r.hint)}`);
        if (!r.copy || r.copy.bg !== 'rgba(0, 0, 0, 0)' || r.copy.color !== PAPER) errors.push(`${name}: the copy-link button is not a ring button ${JSON.stringify(r.copy)}`);
      }
    } catch (e) { errors.push(`${name}: ${e.message.split('\n')[0]}`); }
    await l.screenshot({ path: `${OUT}look-${name}.png` });
    await lctx.close();
  }

  // The team's ASR page: the same look
  await p.goto(`${BASE}/admin/asr`);
  await p.waitForSelector('#keyForm:not([hidden]), #out > *', { timeout: 8000 }).catch(() => {});
  await checkPage('admin');
  {
    const r = await p.evaluate(() => {
      const f = document.querySelector('#keyForm');
      return f && f.getClientRects().length ? { bg: getComputedStyle(f).backgroundColor, border: getComputedStyle(f).borderTopWidth } : null;
    });
    if (r && (r.bg !== INK2 || parseFloat(r.border) > 0)) errors.push(`/admin/asr: the key box is not an ink-2 surface ${JSON.stringify(r)}`);
  }
}

await browser.close();
console.log('ERRORS', errors.length ? errors : 'none');
process.exitCode = errors.length ? 1 : 0;
