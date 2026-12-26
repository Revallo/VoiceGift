// Home v3 (docs/superpowers/specs/2026-12-04-home-v3-and-site-shell-design.md, Part 2).
// Local only:  DEV_LOGIN=1 npm run dev   then   BASE=http://localhost:3000 node tests/home-v3.mjs
// Prints "ERRORS none" when everything passed.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
assert(['localhost', '127.0.0.1'].includes(new URL(BASE).hostname), 'Local development only.');
const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); };
const RUN = Date.now().toString(36);
const browser = await chromium.launch();
const norm = (s) => String(s).replace(/\s+/g, ' ').trim().toLowerCase();

// A context: no page transitions (vg-vt-off), optionally logged in through the dev login.
async function open(w, h, { user = null, motion = true } = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: motion ? 'no-preference' : 'reduce' });
  await c.addInitScript(() => sessionStorage.setItem('vg-vt-off', '1'));
  if (user) {
    const r = await c.request.post(`${BASE}/api/account`, { data: { action: 'dev-login', name: user, email: `home3.${user.replace(/\W/g, '')}.${RUN}.${Math.random().toString(36).slice(2, 7)}@example.com` } });
    check(r.ok(), `dev login ${user}: ${r.status()}`);
  }
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror ${w}: ${e.message}`));
  return { c, p };
}
const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'); }, sel);
const home = async (p, season = 'off') => { await p.goto(`${BASE}/?season=${season}`); await p.waitForSelector('[data-screen="home"]:not([hidden])'); await p.waitForSelector('.flip-card .mini > *', { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(400); };
const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

try {
  // ---------- Task 4: guest, phone ----------
  {
    const { c, p } = await open(390, 844);
    await home(p);
    check(!(await p.textContent('body')).includes('No app to install'), 'the "No app to install" line is still there');
    check(norm(await p.innerText('#heroEyebrow')) === norm('Birthdays · Weddings · Lebaran'), `guest eyebrow on a phone: ${await p.innerText('#heroEyebrow')}`);
    check((await p.textContent('#heroSec h1')).replace(/\s+/g, ' ').trim() === 'The gift your closest one can hear', 'hero title');
    check((await p.$eval('#heroSec h1 em', (e) => getComputedStyle(e).color)) === 'rgb(255, 90, 31)', '"can hear" is not orange');
    check((await p.$$eval('#howSec .how-step h3', (e) => e.map((x) => x.textContent).join('|'))) === 'Make a gift|Friends record|It opens at once', 'How it works steps');
    check(await visible(p, '#loginChip') && !(await visible(p, '#meChip')), 'guest chips');
    check((await p.$eval('.home-bar', (e) => getComputedStyle(e).position)) === 'fixed', 'the home bar is not fixed');
    for (const id of ['#heroSec', '#howSec', '#quickSec']) check((await p.$eval(id, (e) => e.getBoundingClientRect().height)) >= 844 - 1, `${id} is shorter than a screen`);
    check((await p.$$('.flip-card')).length === 5, 'not five quick-start cards');
    check(await p.$$eval('.flip-card .flip-front .mini', (m) => m.every((x) => x.children.length > 0)), 'a card front has no gift drawn');
    // 2026-12-05: every card is the same box, both faces fill it, the front names the gift alone in one size
    const boxes = await p.$$eval('.flip-card', (cs) => cs.map((c) => [c.offsetWidth, c.offsetHeight, c.querySelector('.flip-front').offsetHeight, c.querySelector('.flip-back').offsetHeight, c.querySelector('.flip-art').offsetHeight].join('x')));
    check(new Set(boxes).size === 1, `quick-start cards differ in size: ${[...new Set(boxes)].join(', ')}`);
    check(await p.$$eval('.flip-card', (cs) => cs.every((c) => c.offsetHeight === c.querySelector('.flip-front').offsetHeight && c.offsetHeight === c.querySelector('.flip-back').offsetHeight)), 'a card face does not fill its card');
    check((await p.$$eval('.flip-label', (ls) => ls.map((l) => l.textContent).join('|'))) === 'Cake|Bouquet|Lanterns|Tumpeng|Angpao', `card fronts: ${await p.$$eval('.flip-label', (ls) => ls.map((l) => l.textContent).join('|'))}`);
    check(await p.$$eval('.flip-label', (ls) => new Set(ls.map((l) => l.style.fontSize)).size === 1 && ls.every((l) => l.scrollWidth <= l.clientWidth)), 'the gift names on the cards differ in size or are cut off');
    check(!(await p.$('.flip-front .flip-tag')), 'a card front names an occasion again');
    check((await p.$eval('.home-grain', (e) => [getComputedStyle(e).position, getComputedStyle(e).pointerEvents].join())) === 'fixed,none', 'grain');
    check((await sideways(p)) <= 0, 'guest 390: scrolls sideways');
    await p.click('#scrollHint'); await p.waitForTimeout(1200);
    check(Math.abs(await p.$eval('#howSec', (e) => e.getBoundingClientRect().top)) <= 2, `the guest hint does not bring How it works up (${await p.$eval('#howSec', (e) => e.getBoundingClientRect().top)})`);
    await c.close();
  }
  // New Year (season.js, 2026-12-26): on by the date alone; the banner over a guest's home, the header under it, gone after login
  {
    const { season } = await import('../public/assets/season.js');
    for (const [d, want] of [['2026-12-25', null], ['2026-12-26', 'newyear'], ['2026-12-31', 'newyear'], ['2027-01-02', 'newyear'], ['2027-01-03', null], ['2027-07-01', null]]) check(season(new Date(`${d}T12:00`), '') === want, `season on ${d}: ${season(new Date(`${d}T12:00`), '')}`);
  }
  await Promise.all([[390, 844], [360, 640], [1280, 800]].map(async ([w, ht]) => {
    const { c, p } = await open(w, ht);
    await home(p, 'newyear');
    await p.waitForSelector('.ny-banner', { timeout: 10000 }).catch(() => errors.push(`newyear ${w}: no banner`));
    await p.waitForTimeout(500);
    const box = (sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; });
    const [ban, bar, hero, hint, words, count] = await Promise.all(['.ny-banner', '.home-bar', '#heroSec', '#scrollHint', '.ny-words', '.ny-count'].map(box));
    check(ban.top >= 0 && ban.top < 20, `newyear ${w}: the banner is not at the top (${ban.top}); the page starts scrolled?`);
    check(bar.top >= ban.bottom, `newyear ${w}: the header covers the banner (${bar.top} vs ${ban.bottom})`);
    check(hero.bottom <= ht + 1, `newyear ${w}: banner and hero are taller than the screen (${hero.bottom})`);
    check(hint.bottom <= ht, `newyear ${w}: the scroll hint is below the first screen`);
    check(w < 500 ? words.bottom <= count.top : words.right < count.left, `newyear ${w}: the words and the countdown touch`);
    check(words.right <= ban.right && count.bottom <= ban.bottom, `newyear ${w}: something sticks out of the banner`);
    check(/^\d\d$/.test(await p.$eval('.ny-sec .ny-tile .u b', (e) => e.textContent)), `newyear ${w}: the countdown shows no number`);
    check((await sideways(p)) <= 0, `newyear ${w}: scrolls sideways`);
    check((await p.$$('.flip-card')).length === 5 && !(await p.$('[data-tpl="christmas"]')), `newyear ${w}: the Christmas card is still there`);
    await p.click('.ny-banner', { position: { x: 30, y: 20 } });
    check(norm(await p.textContent('.login-why', { timeout: 8000 }).catch(() => '')) === 'log in to make your wish jar.', `newyear ${w}: the banner does not ask to log in`);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(400);
    await p.evaluate(() => document.querySelector('#howSec').scrollIntoView({ behavior: 'instant' }));
    await p.waitForTimeout(300);
    const after = await box('.home-bar');
    check(after.top >= 0 && after.top < 24 && (await p.$eval('.home-bar', (e) => getComputedStyle(e).position)) === 'fixed', `newyear ${w}: the header is not fixed after the banner (${after.top})`);
    await c.close();
  }));
  // midnight turns the words; an account sees no banner
  {
    const { c, p } = await open(390, 844);
    await p.clock.install({ time: new Date(2026, 11, 31, 23, 59, 50) });
    await p.goto(`${BASE}/`);
    await p.waitForSelector('.ny-banner', { timeout: 15000 });
    await p.clock.runFor(15000);
    check((await p.textContent('.ny-words strong')) === 'Happy New Year 2027', `newyear: after midnight it says ${await p.textContent('.ny-words strong')}`);
    await c.close();
    const l = await open(390, 844, { user: 'Rev Tester' });
    await home(l.p, 'newyear');
    await l.p.waitForTimeout(800);
    check(!(await l.p.$('.ny-banner')) && (await l.p.$eval('#heroSec', (e) => e.getBoundingClientRect().top)) === 0, 'newyear: a logged-in home has the banner');
    await l.c.close();
  }
  // guest, laptop
  {
    const { c, p } = await open(1280, 800);
    await home(p);
    check(norm(await p.innerText('#heroEyebrow')) === norm('Birthdays · Graduations · Weddings · Lebaran'), `guest eyebrow on a laptop: ${await p.innerText('#heroEyebrow')}`);
    const [eb, gift] = await Promise.all([p.$eval('#heroEyebrow', (e) => e.getBoundingClientRect().right), p.$eval('#heroGift', (e) => e.getBoundingClientRect().left)]);
    check(eb < gift, `1280: the words are not left of the 3D box (${eb} vs ${gift})`);
    check((await sideways(p)) <= 0, 'guest 1280: scrolls sideways');
    await c.close();
  }
  // guest, small phone (Review Focus 1)
  {
    const { c, p } = await open(360, 640);
    await home(p);
    check((await p.$eval('#scrollHint', (e) => e.getBoundingClientRect().bottom)) <= 640, '360×640: the scroll hint is below the first screen');
    check((await sideways(p)) <= 0, '360×640: scrolls sideways');
    await c.close();
  }
  // logged in, phone and laptop
  for (const [w, h] of [[390, 844], [1280, 800]]) {
    const { c, p } = await open(w, h, { user: 'Rev Tester' });
    await home(p);
    check(norm(await p.innerText('#heroEyebrow')) === norm('Hi Rev'), `logged-in eyebrow ${w}: ${await p.innerText('#heroEyebrow')}`);
    check(!(await visible(p, '#howSec')), `${w}: How it works shows when logged in`);
    check(await visible(p, '#meChip') && (await p.getAttribute('#meChip', 'href')) === '/account', `${w}: no avatar chip to /account`);
    check(/^R/.test((await p.textContent('#meChip .chip-ava')).trim()), `${w}: avatar initials`);
    if (w < 900) check(!(await visible(p, '#meChip .me-name')), '390: the name shows in the chip');
    else check(await visible(p, '#meChip .me-name') && norm(await p.textContent('#meChip .me-name')) === 'rev', '1280: no first name in the chip');
    await p.click('#scrollHint'); await p.waitForTimeout(1200);
    check(Math.abs(await p.$eval('#quickSec', (e) => e.getBoundingClientRect().top)) <= 2, `${w}: the hint does not bring Quick start up`);
    check((await sideways(p)) <= 0, `logged in ${w}: scrolls sideways`);
    await c.close();
  }
} finally {
  await browser.close();
}
console.log('ERRORS', errors.length ? errors : 'none');
process.exitCode = errors.length ? 1 : 0;
