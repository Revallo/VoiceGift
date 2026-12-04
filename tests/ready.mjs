// "Gift ready" is the friends' page (2026-12-05): after Create gift the organizer lands on /g/<slug> with the mic and
// "Skip, invite friends"; the mic records right there (no page in between), and Add to the gift goes to the gift's page.
// Chromium with a fake microphone. Needs a dev server with DEV_LOGIN=1.
// Run: BASE=http://localhost:3000 node tests/ready.mjs   → must print "ERRORS none"
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');

const BASE = process.env.BASE || 'http://localhost:3000';
const errors = [];
const run = Date.now().toString(36);
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

async function made(viewport, from) {
  const ctx = await browser.newContext({ viewport, permissions: ['microphone'] });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`page error: ${e.message}`));
  await p.goto(`${BASE}/login?next=/new`);
  await p.waitForSelector('#devLoginBtn');
  await p.fill('#devName', 'Sari');
  await p.fill('#devEmail', `sari.ready.${run}.${viewport.width}@example.com`);
  await p.click('#devLoginBtn');
  await p.waitForSelector('#recipient');
  await p.fill('#recipient', 'Mama');
  if (from) await p.fill('#organizer', from);
  await p.click('#createBtn');
  await p.waitForURL(/\/g\/[^/?]+$/, { timeout: 15000 });
  await p.waitForSelector('#skipFold:not([hidden])');
  return p;
}
const stage = (p) => p.getAttribute('[data-screen="invite"]', 'data-stage');
const height = (p, sel) => p.evaluate((s) => document.querySelector(s).offsetHeight, sel);

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  const at = `${viewport.width}px`;
  const p = await made(viewport);
  const slug = new URL(p.url()).pathname.split('/').pop();

  if ((await p.textContent('#invitedBy')) !== 'Gift ready') errors.push(`${at}: the capsule says "${await p.textContent('#invitedBy')}", not "Gift ready"`);
  if (await p.isVisible('#name')) errors.push(`${at}: the name box shows on Gift ready (they just typed From)`);
  if (await p.evaluate(() => /only you and/i.test(document.body.innerText))) errors.push(`${at}: the "Only you and…" line is back`);
  const skip = await p.getAttribute('#skipLink', 'href');
  if (!new RegExp(`^/m/${slug}\\?k=.+&open=invite$`).test(skip)) errors.push(`${at}: Skip goes to ${skip}`);
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) errors.push(`${at}: the page scrolls sideways`);
  await p.reload(); // a reload keeps Gift ready (the note lives until the gift's page opens)
  await p.waitForSelector('#skipFold:not([hidden])');
  if ((await p.textContent('#invitedBy')) !== 'Gift ready') errors.push(`${at}: after a reload the capsule says "${await p.textContent('#invitedBy')}"`);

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
  await p.click('#stopBtn');

  // the words, the twist, then straight to the gift's page with Invite open
  await p.waitForSelector('[data-screen="invite"][data-stage="words"]', { timeout: 30000 });
  await p.click('#sendBtn');
  await p.waitForSelector('[data-screen="invite"][data-stage="twist"]');
  await p.click('#sendBtn');
  await p.waitForURL(new RegExp(`/m/${slug}\\?k=`), { timeout: 15000 });
  await p.waitForSelector('#invitePanel:not([hidden])', { timeout: 15000 });
  if ((await stage(p).catch(() => null)) !== null) errors.push(`${at}: still on the friends' page after Add to the gift`);

  // Skip from a second new gift: the gift's page, Invite open, no voice
  // its From is a group, not the organizer: the name box shows, so their voice is not named after the group
  const q = await made(viewport, 'Keluarga Besar');
  if (!(await q.isVisible('#name')) || (await q.inputValue('#name')) !== 'Keluarga Besar') errors.push(`${at}: a From that is not the account's name: the name box should show it`);
  await q.click('#skipLink');
  await q.waitForURL(/\/m\/.+\?k=/, { timeout: 15000 });
  await q.waitForSelector('#invitePanel:not([hidden])', { timeout: 15000 });
  await p.context().close();
  await q.context().close();
}

await browser.close();
console.log(errors.length ? `ERRORS\n- ${errors.join('\n- ')}` : 'ERRORS none');
process.exit(errors.length ? 1 : 0);
