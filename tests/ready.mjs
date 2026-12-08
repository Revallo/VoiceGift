// "Gift ready" is the friends' page (2026-12-05): after Create gift the organizer lands on /g/<slug> with the mic and
// "Skip"; the mic records right there (no page in between), and Add to the gift goes to the gift's page (no sheet open, 2026-12-09).
// One gift from Create to Send (2026-12-05, assets/flow.js): the document /new loaded is never left on the way
// (window.__doc set on /new is still there on /g/ and on /m/), there is exactly one drawing of the gift in its slot,
// and it stands in the same box on Gift ready, at the words, at the twist and on the gift's page. A reload on either
// page puts it in that box too. Forward into a step /new left behind (Customize) stays on Gift ready, and Skip tapped
// twice is one hop; one gift is made.
// Chromium with a fake microphone. Needs a dev server with DEV_LOGIN=1.
// Run: BASE=http://localhost:3000 node tests/ready.mjs   → must print "ERRORS none"
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');

const BASE = process.env.BASE || 'http://localhost:3000';
const errors = [];
const run = Date.now().toString(36);
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

async function made(viewport, from, customized) {
  const ctx = await browser.newContext({ viewport, permissions: ['microphone'] });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`page error: ${e.message}`));
  await p.goto(`${BASE}/login?next=/new`);
  await p.waitForSelector('#devLoginBtn');
  await p.fill('#devName', 'Sari');
  await p.fill('#devEmail', `sari.ready.${run}.${viewport.width}@example.com`);
  await p.click('#devLoginBtn');
  await p.waitForSelector('#recipient');
  await p.evaluate(() => { window.__doc = 'the document /new loaded'; });
  p.__gifts = 0;
  p.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/gifts') p.__gifts++; });
  if (customized) { // Customize opened and left before Create: its step stays ahead in the history
    await p.click('#customizeBtn');
    await p.waitForSelector('[data-screen="decorate"]:not([hidden])');
    await p.goBack();
    await p.waitForSelector('[data-screen="who"]:not([hidden])');
  }
  await p.fill('#recipient', 'Mama');
  if (from) await p.fill('#organizer', from);
  await p.click('#createBtn');
  await p.waitForURL(/\/g\/[^/?]+$/, { timeout: 15000 });
  await p.waitForSelector('#skipFold:not([hidden])');
  await p.waitForTimeout(900); // the gift's glide into its slot
  return p;
}
const stage = (p) => p.getAttribute('[data-screen="invite"]', 'data-stage');
const height = (p, sel) => p.evaluate((s) => document.querySelector(s).offsetHeight, sel);
const sameDoc = (p) => p.evaluate(() => window.__doc === 'the document /new loaded');
// The gift's box: on a wide screen where it is in the window (it is held there while the panel scrolls), on a phone
// where it is in the page (the page scrolls under the finger, the gift with it). `one`: one drawing, in the slot.
const gift = (p, sel) => p.evaluate((s) => {
  const r = document.querySelector(s)?.getBoundingClientRect();
  const all = [...document.querySelectorAll('.stage-wrap')].filter((w) => w.getClientRects().length);
  return r && { x: Math.round(r.left * 10) / 10, y: Math.round((r.top + (innerWidth < 900 ? scrollY : 0)) * 10) / 10, w: Math.round(r.width * 10) / 10, one: all.length === 1 && document.querySelectorAll('.flow-gift .stage-wrap').length === 1 };
}, sel);
const moved = (a, b) => (a && b ? Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w)) : Infinity);
function still(at, where, was, now) {
  if (!now?.one) errors.push(`${at}: ${where}: not exactly one drawing of the gift in its slot`);
  if (moved(was, now) >= 2) errors.push(`${at}: ${where}: the gift moved ${JSON.stringify(was)} → ${JSON.stringify(now)}`);
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  const at = `${viewport.width}px`;
  const p = await made(viewport);
  const slug = new URL(p.url()).pathname.split('/').pop();

  if ((await p.textContent('#invitedBy')) !== 'Gift ready') errors.push(`${at}: the capsule says "${await p.textContent('#invitedBy')}", not "Gift ready"`);
  if (await p.isVisible('#name')) errors.push(`${at}: the name box shows on Gift ready (they just typed From)`);
  if (await p.evaluate(() => /only you and/i.test(document.body.innerText))) errors.push(`${at}: the "Only you and…" line is back`);
  // any language (2026-12-08): a Language field instead of "in Indonesian", and no "e.g." example
  if (!(await p.isVisible('.lang-field select'))) errors.push(`${at}: no Language field on Gift ready`);
  if (await p.evaluate(() => { const c = document.querySelector('.rec-side').cloneNode(true); c.querySelectorAll('select').forEach((x) => x.remove()); return /indonesian|e\.g\./i.test(c.textContent); })) errors.push(`${at}: the friends' page still says "Indonesian" or "e.g."`);
  const skip = await p.getAttribute('#skipLink', 'href');
  if (!new RegExp(`^/m/${slug}\\?k=[^&]+$`).test(skip)) errors.push(`${at}: Skip goes to ${skip}`);
  if ((await p.textContent('#skipLink')).trim() !== 'Skip') errors.push(`${at}: the Skip button says "${(await p.textContent('#skipLink')).trim()}"`);
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) errors.push(`${at}: the page scrolls sideways`);
  // the same document as /new, the same gift: one drawing, in its slot
  if (!(await sameDoc(p))) errors.push(`${at}: Gift ready is a newly loaded page (the gift was drawn again)`);
  const ready = await gift(p, '#topGift .stage-wrap');
  if (!ready?.one) errors.push(`${at}: Gift ready: not exactly one drawing of the gift in its slot ${JSON.stringify(ready)}`);
  if ((await p.evaluate(() => document.body.className)) !== 'calm record-page') errors.push(`${at}: Gift ready: the body classes are not the friends' page's own`);

  // the mic records in place: same address, the tick and Skip fold away, the time runs
  await p.check('#consent');
  await p.click('#startBtn');
  await p.waitForSelector('[data-screen="invite"][data-stage="rec"]', { timeout: 10000 });
  if (!p.url().endsWith(`/g/${slug}`)) errors.push(`${at}: recording moved to ${p.url()}`);
  await p.waitForTimeout(2600);
  if ((await height(p, '#skipFold')) > 1) errors.push(`${at}: Skip still shows while recording`);
  if ((await height(p, '#inviteForm .fold')) > 1) errors.push(`${at}: the tick still shows while recording`);
  if ((await p.textContent('#timer')) === '0:00') errors.push(`${at}: the time does not run`);
  if (!(await p.isVisible('#stopBtn'))) errors.push(`${at}: no stop button`);
  still(at, 'recording', ready, await gift(p, '#topGift .stage-wrap'));
  await p.click('#stopBtn');

  // the words card at once (2026-12-08: no waiting screen), the gift still in its box while the words are written down
  await p.waitForSelector('[data-screen="invite"][data-stage="words"]', { timeout: 2000 }).catch(() => errors.push(`${at}: the words card did not show right after Stop`));
  still(at, 'the words card, right after Stop', ready, await gift(p, '#topGift .stage-wrap'));
  // the words, the twist (the same gift, now with their own item), then the gift's page (no sheet open)
  await p.waitForSelector('[data-screen="caption"][data-words="ready"]', { timeout: 30000 });
  await p.waitForTimeout(600);
  still(at, 'the words', ready, await gift(p, '#topGift .stage-wrap'));
  await p.click('#sendBtn');
  await p.waitForSelector('[data-screen="invite"][data-stage="twist"]');
  await p.waitForTimeout(900);
  still(at, 'the twist', ready, await gift(p, '#topGift .stage-wrap'));
  if (!(await p.evaluate(() => document.querySelectorAll('#topGift .lit:not(.spot)').length))) errors.push(`${at}: the twist: their own item is not on the gift`);
  await p.click('#sendBtn');
  await p.waitForURL(new RegExp(`/m/${slug}\\?k=`), { timeout: 15000 });
  await p.waitForSelector('[data-screen="main"]:not([hidden]) #stats .stat', { timeout: 15000 });
  if (await p.$('.bottom-sheet')) errors.push(`${at}: a sheet opened by itself after Add to the gift`);
  // the numbers (2026-12-09): how many voices (no "of 12") and the total length; no "Last voice"
  const stats = await p.$$eval('#stats .stat', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  if (stats.length !== 2 || !/^1 Voice$/i.test(stats[0]) || !/Total length$/i.test(stats[1])) errors.push(`${at}: the gift's numbers read ${JSON.stringify(stats)}`);
  await p.click('#inviteAct');
  await p.waitForSelector('.bottom-sheet #invitePanel:not([hidden])', { timeout: 5000 });
  if (await p.$('#inviteWho, #sendWho')) errors.push(`${at}: a typed username / Gmail box is still on the page`);
  if ((await stage(p).catch(() => null)) !== null) errors.push(`${at}: still on the friends' page after Add to the gift`);
  await p.waitForTimeout(900);
  if (!(await sameDoc(p))) errors.push(`${at}: the gift's page is a newly loaded page after Add to the gift`);
  still(at, "the gift's page", ready, await gift(p, '#cake .stage-wrap'));
  if ((await p.evaluate(() => document.body.className)) !== '') errors.push(`${at}: the gift's page: the friends' page's body classes are still on`);
  if (/[?&](open|added)=/.test(p.url())) errors.push(`${at}: the gift's page keeps ${p.url()}`);
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) errors.push(`${at}: the gift's page scrolls sideways`);
  // the Invite sheet only invites (2026-12-09: no Send in it) and says "Voice Gift", not "app"; no Record yours on the page
  if (await p.evaluate(() => /\bapp\b/i.test(document.querySelector('.bottom-sheet').innerText))) errors.push(`${at}: the Invite sheet says "app"`);
  if (await p.evaluate(() => /\bsend\b/i.test(document.querySelector('.bottom-sheet').innerText))) errors.push(`${at}: the Invite sheet has a Send in it`);
  if (await p.$('#recordAct')) errors.push(`${at}: the gift's page still has Record yours`);
  // Refresh keeps the drawing (it used to be drawn again), and works with the organizer's own voice on the gift
  await p.click('.sheet-close');
  await p.evaluate(() => { document.querySelector('#cake .stage-wrap').dataset.kept = '1'; });
  await p.click('#refresh');
  await p.waitForTimeout(900);
  if (!(await p.evaluate(() => document.querySelector('#cake .stage-wrap')?.dataset.kept === '1'))) errors.push(`${at}: Refresh drew the gift again`);
  // a reload there: the gift in the same box
  await p.reload();
  await p.waitForSelector('#cake .stage-wrap');
  await p.waitForTimeout(1500);
  still(at, "the gift's page after a reload", ready, await gift(p, '#cake .stage-wrap'));
  // the phone's back from the gift's page: "Gift ready" again (2026-12-09), not home or the first login
  await p.goBack();
  await p.waitForURL(new RegExp(`/g/${slug}$`), { timeout: 15000 }).catch(() => errors.push(`${at}: back from the gift's page went to ${p.url()}`));
  await p.waitForSelector('#skipLink', { state: 'visible', timeout: 15000 }).catch(() => errors.push(`${at}: back from the gift's page: not "Gift ready"`));
  if ((await p.textContent('#invitedBy').catch(() => '')) !== 'Gift ready') errors.push(`${at}: back from the gift's page: the capsule says "${await p.textContent('#invitedBy').catch(() => '')}"`);

  // Skip from a second new gift: the gift's page, Invite open, no voice; still the same document and the same gift
  // its From is a group, not the organizer: the name box shows, so their voice is not named after the group
  await p.context().close(); // done with it: its live 3D gift kept the (software-drawn) browser too busy for the next one
  const q = await made(viewport, 'Keluarga Besar', true);
  if (!(await q.isVisible('#name')) || (await q.inputValue('#name')) !== 'Keluarga Besar') errors.push(`${at}: a From that is not the account's name: the name box should show it`);
  const before = await gift(q, '#topGift .stage-wrap');
  // Forward into the old Customize step: still Gift ready, the same document, the same gift (a reload here, then
  // Back, left an empty Make a gift under this address, where Create made a second gift)
  await q.goForward().catch(() => {});
  await q.waitForTimeout(1200);
  if (!/\/g\/[^/?]+$/.test(q.url()) || !(await sameDoc(q)) || !(await q.isVisible('#skipLink'))) errors.push(`${at}: Forward into an old Make a gift step left Gift ready (${q.url()})`);
  still(at, 'Gift ready after Forward into an old step', before, await gift(q, '#topGift .stage-wrap'));
  // Skip tapped twice while the panel fades: one hop (the second one used to swap the page again, under the script)
  await q.evaluate(() => { const a = document.querySelector('#skipLink'); a.click(); setTimeout(() => a.click(), 60); });
  await q.waitForURL(/\/m\/.+\?k=/, { timeout: 15000 });
  await q.waitForSelector('[data-screen="main"]:not([hidden]) #stats .stat', { timeout: 15000 });
  await q.waitForTimeout(900);
  if (!(await sameDoc(q))) errors.push(`${at}: Skip loaded a new page`);
  if (await q.$('.bottom-sheet')) errors.push(`${at}: a sheet opened by itself after Skip`);
  still(at, 'after Skip', before, await gift(q, '#cake .stage-wrap'));
  const twice = await q.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); return { dup: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))], main: !document.querySelector('[data-screen="main"]').hidden, body: document.body.getAttribute('style') }; });
  if (twice.dup.length || !twice.main || twice.body) errors.push(`${at}: Skip tapped twice: ${JSON.stringify(twice)}`);
  // the arrow on the gift's page, straight after Skip: back to "Gift ready" (2026-12-09), to record their own voice there
  await q.click('[data-screen="main"] .top-bar a.icon-btn[data-icon="back"]');
  await q.waitForURL(/\/g\/[^/?]+$/, { timeout: 15000 }).catch(() => errors.push(`${at}: the arrow after Skip went to ${q.url()}`));
  await q.waitForSelector('#skipLink', { state: 'visible', timeout: 15000 }).catch(() => errors.push(`${at}: the arrow after Skip: not "Gift ready"`));
  if (q.__gifts !== 1) errors.push(`${at}: ${q.__gifts} gifts were made, not 1`);

  // a third: a reload on Gift ready keeps Gift ready (the note lives until the gift's page opens) and the gift's box;
  // from there Skip is a plain page load, and lands the gift in that box again
  const r = await made(viewport);
  const first = await gift(r, '#topGift .stage-wrap');
  await r.reload();
  await r.waitForSelector('#skipFold:not([hidden])');
  await r.waitForTimeout(1500);
  if ((await r.textContent('#invitedBy')) !== 'Gift ready') errors.push(`${at}: after a reload the capsule says "${await r.textContent('#invitedBy')}"`);
  still(at, 'Gift ready after a reload', first, await gift(r, '#topGift .stage-wrap'));
  await r.click('#skipLink');
  await r.waitForURL(/\/m\/.+\?k=/, { timeout: 15000 });
  await r.waitForSelector('[data-screen="main"]:not([hidden]) #stats .stat', { timeout: 15000 });
  await r.waitForTimeout(1500);
  still(at, "the gift's page, loaded the plain way", first, await gift(r, '#cake .stage-wrap'));
  await q.context().close();
  await r.context().close();
}

await browser.close();
console.log(errors.length ? `ERRORS\n- ${errors.join('\n- ')}` : 'ERRORS none');
process.exit(errors.length ? 1 : 0);
