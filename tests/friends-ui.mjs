// Friends in the browser (2026-12-05): add from home's header, the "added you" row on the other person's home, Profile's
// list and its "Invite to a gift" row, a Gmail that waits, a gift sent in the app that opens again after a reload, and
// the Send sheet's chip for someone just invited.
// Chromium at 390x844. Needs a dev server with DEV_LOGIN=1.
// Run: BASE=http://localhost:3000 node tests/friends-ui.mjs   → must print "ERRORS none"
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');

const BASE = process.env.BASE || 'http://localhost:3000';
const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); };
const run = Date.now().toString(36);
const browser = await chromium.launch();

// A dev-login account over HTTP, and a phone-sized browser that is logged in as it.
async function account(local, name) {
  const r = await fetch(`${BASE}/api/account`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'dev-login', email: `${local}.${run}@example.com`, name }) });
  if (r.status !== 200) throw new Error(`dev login: ${r.status} (is the server running with DEV_LOGIN=1?)`);
  const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies(cookie.split('; ').map((c) => ({ name: c.slice(0, c.indexOf('=')), value: c.slice(c.indexOf('=') + 1), url: BASE })));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: page error: ${e.message}`));
  return { cookie, page, user: (await r.json()).user };
}
const post = (path, body, who) => fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie: who.cookie }, body: JSON.stringify(body) }).then((x) => x.json());
const home = async (p) => { await p.goto(BASE + '/'); await p.waitForSelector('body[data-auth="in"]'); };
const toastSays = (p, text) => p.waitForFunction((t) => document.querySelector('.toast')?.textContent === t, text, { timeout: 5000 }).then(() => true, () => false);
const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);

const sari = await account('sari.ui', 'Sari');
const budi = await account('budi.ui', 'Budi');

// ---------- Sari adds Budi from the header ----------
let p = sari.page;
await home(p);
await p.click('#barFriendBtn');
await p.waitForSelector('#barFriend.open');
await p.fill('#barFriendIn', '@' + budi.user.username);
await p.keyboard.press('Enter');
check(await toastSays(p, 'Budi is your friend now'), `header add: the toast says "${await p.textContent('.toast').catch(() => '')}"`);
check(!(await p.$('#barFriend.open')), 'header add: the box stays open after adding');
check(!(await sideways(p)), 'home scrolls sideways after the header add');

// a Gmail with no account yet: it waits, the box closes, no name is shown
await p.click('#barFriendBtn');
await p.fill('#barFriendIn', `nobody.${run}@gmail.com`);
await p.keyboard.press('Enter');
check(await toastSays(p, 'Waits for their first login'), `a new Gmail in the header: the toast says "${await p.textContent('.toast').catch(() => '')}"`);
check(!(await p.$('#barFriend.open')), 'a new Gmail in the header: the box stays open');

// ---------- Budi's home: "Sari added you" pops up once and is a row under For you ----------
p = budi.page;
await home(p);
await p.waitForSelector('#inbox .friend-card');
check((await p.textContent('.sheet-title').catch(() => '')) === 'Sari added you', 'Budi gets no "Sari added you" pop-up');
await p.click('.arrived button.ghost');
await p.waitForSelector('.sheet-title', { state: 'detached' });
const row = p.locator('#inbox .for-you-item');
check((await row.count()) === 1, `Budi's For you has ${await row.count()} rows, not 1`);
check((await row.locator('.mine-text b').textContent()) === 'Sari added you', `the row says "${await row.locator('.mine-text b').textContent()}"`);
check((await row.locator('.mine-text small').textContent()) === `@${sari.user.username} · friends now`, `the small text says "${await row.locator('.mine-text small').textContent()}"`);
check((await row.locator('a.friend-card').getAttribute('href')) === '/new', 'the row does not go to /new');
check(!(await row.locator('.mini').count()), 'the friend row draws a gift');
check(/· 1 for you$/.test(await p.textContent('#heroEyebrow')), `the eyebrow says "${await p.textContent('#heroEyebrow')}"`);
check(!(await sideways(p)), 'Budi\'s home scrolls sideways');
const box = await row.boundingBox(), chip = await row.locator('.mine-chip').boundingBox(), x = await row.locator('.for-you-x').boundingBox();
check(chip.x + chip.width <= x.x && x.x + x.width <= box.x + box.width, 'the row\'s button and × overlap or leave the row');
await p.screenshot({ path: process.env.SHOT || '/dev/null' }).catch(() => {});

await Promise.all([p.waitForResponse((r) => r.url().endsWith('/api/account') && r.request().method() === 'POST'), row.locator('.for-you-x').click()]);
check(await p.isHidden('#forYouSec'), 'For you still shows after the row is dismissed');
await p.reload();
await p.waitForSelector('body[data-auth="in"]');
await p.waitForSelector('#gifts > *:not(.muted)');
check(!(await p.$('#inbox .friend-card')) && !(await p.$('.sheet-title')), 'the dismissed row (or its pop-up) is back after a reload');

// ---------- Profile lists the friend; its sheet starts with "Invite to a gift" ----------
for (const [who, other] of [[budi, 'Sari'], [sari, 'Budi']]) {
  await who.page.goto(BASE + '/account');
  const ok = await who.page.waitForFunction((n) => [...document.querySelectorAll('#friendList .friend-row b')].some((b) => b.textContent === n), other, { timeout: 5000 }).then(() => true, () => false);
  check(ok, `Profile of ${who.user.name} does not list ${other}`);
}
p = sari.page;
check((await p.textContent('#friendCount')) === '1', `Sari's friend count is "${await p.textContent('#friendCount')}" (the waiting Gmail must not count)`);
await p.click('#friendList .friend-row .del');
await p.waitForSelector('.friend-acts');
check((await p.locator('.friend-acts .nav-row b').allTextContents()).join() === 'Invite to a gift,Remove,Block', `the friend's sheet has: ${await p.locator('.friend-acts .nav-row b').allTextContents()}`);
await p.click('.friend-acts .nav-row');
await p.waitForURL(BASE + '/#gifts', { timeout: 5000 }).catch(() => errors.push(`Invite to a gift went to ${p.url()}`));

// Profile's own box with a Gmail that has no account: the toast, no row
await p.goto(BASE + '/account');
await p.waitForSelector('#friendList .friend-row');
await p.fill('#friendAdd input', `nobody2.${run}@gmail.com`);
await p.keyboard.press('Enter');
check(await toastSays(p, 'Waits for their first login'), 'a new Gmail on Profile: no "Waits for their first login" toast');
check((await p.locator('#friendList .friend-row').count()) === 1, 'a new Gmail on Profile added a row');

// ---------- a gift sent in the app opens without typing the PIN, also on a reload (no copy in the tab) ----------
const gift = await post('/api/gifts', { recipient: 'Budi', organizer: 'Sari', occasion: 'birthday', verifyPin: '2468', cake: { family: 'cake', shape: 'classic' } }, sari);
const sent = await post('/api/manage', { slug: gift.slug, key: gift.manageKey, action: 'send-to', to: '@' + budi.user.username }, sari);
check(sent.sentTo?.username === budi.user.username, `send-to: ${JSON.stringify(sent)}`);
p = budi.page;
await home(p);
await p.waitForSelector('.arrived .btn');
await p.click('.arrived .btn'); // "Open it"
const opened = () => p.waitForSelector('[data-screen="scene"]:not([hidden])', { timeout: 15000 }).then(() => true, () => false);
check(p.url().includes(`/r/${gift.slug}`) || (await p.waitForURL(new RegExp(`/r/${gift.slug}`)).then(() => true, () => false)), 'Open it does not go to the gift');
check(await opened(), 'the gift does not open from the card');
await p.reload();
check(await opened(), 'after a reload the gift asks for the PIN again');

// ---------- no typing a username or Gmail on the gift's page (2026-12-09): friends are chips, in Invite and in Send ----------
p = sari.page;
await p.goto(`${BASE}/m/${gift.slug}?k=${gift.manageKey}`);
await p.waitForSelector('#inviteAct');
await p.click('#inviteAct');
await p.waitForSelector('#inviteChips .friend-chip', { state: 'attached', timeout: 5000 }).catch(() => check(false, 'the Invite sheet shows no friend chips'));
check(!(await p.$('#inviteWho, #sendWho, .bottom-sheet input')), 'a typed username / Gmail box is still in the Invite sheet');
check(await p.isVisible('#inviteToSend'), 'the Invite sheet does not end with Send');
// Budi (a friend since the top of this test) has a chip under Send
const budiChip = await p.waitForSelector(`#sendChips .friend-chip[title="@${budi.user.username}"]`, { state: 'attached', timeout: 5000 }).then(() => true, () => false);
check(budiChip, 'a friend has no chip under Send');
await browser.close();
console.log('ERRORS', errors.length ? '\n' + errors.join('\n') : 'none');
process.exit(errors.length ? 1 : 0);
