// A first visit to the home opens the sample gift, once; bots, #links and logged-in people get the home. The sample's voices
// play in order, each with its caption. BASE=http://localhost:3000 node tests/first-visit.mjs must print "ERRORS none".
// (DEV_LOGIN=1 server.) SHOTS=<folder> also keeps a picture of each voice.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000', SHOTS = process.env.SHOTS;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) errors.push(what); };
// a person's browser: Playwright says it is automated, which the redirect leaves alone
async function person(opts = {}) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, ...opts });
  if (!opts.robot) await c.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  return p;
}
const at = (p) => new URL(p.url()).pathname + new URL(p.url()).search + new URL(p.url()).hash;
const home = (p) => p.locator('#makeGift').waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);

async function firstVisit() {
  const p = await person();
  await p.goto(BASE + '/?utm_source=tt');
  await p.waitForURL('**/r/sample*', { timeout: 15000 }).catch(() => {});
  check(at(p) === '/r/sample?utm_source=tt', `first visit → ${at(p)}`);
  await p.locator('.top-bar:visible a[data-icon="back"]').first().click();
  check(await home(p) && at(p) === '/', `the arrow → the home (${at(p)})`);
  await p.goto(BASE + '/');
  check(await home(p) && at(p) === '/', 'second visit → the home');
}
async function others() {
  const bot = await person({ userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' });
  await bot.goto(BASE + '/'); check(await home(bot) && at(bot) === '/', 'a search engine → the home');
  const hash = await person();
  await hash.goto(BASE + '/#quickSec'); check(await home(hash) && at(hash) === '/#quickSec', 'a link into the home stays');
  const inn = await person();
  const r = await inn.request.post(BASE + '/api/account', { headers: { Origin: BASE }, data: { action: 'dev-login', email: `first${Date.now()}@example.com`, name: 'First Visit' } });
  check(r.ok(), 'logged in'); 
  await inn.goto(BASE + '/'); check(await home(inn) && at(inn) === '/', 'logged in → the home');
}
async function voices() {
  const p = await person();
  await p.goto(BASE + '/r/sample');
  const { messages } = await (await p.request.get(BASE + '/api/reveal?slug=sample')).json();
  check(messages.length === 5, messages.map((m) => `${m.sender} (${m.mood})`).join(', '));
  await p.getByRole('button', { name: 'Open your gift' }).click();
  const heard = [];
  for (const end = Date.now() + 55000; Date.now() < end && heard.length < 5;) {
    const name = await p.locator('.birthday-player .name').textContent({ timeout: 300 }).catch(() => '');
    if (name && !heard.includes(name)) { heard.push(name); if (SHOTS) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOTS}/voice-${heard.length}.png` }); } }
    await p.waitForTimeout(150);
  }
  check(heard.join() === messages.map((m) => m.sender).join(), `played: ${heard.join(', ')}`);
}
await Promise.all([firstVisit(), others(), voices()].map((x) => x.catch((e) => errors.push(e.message))));
console.log('ERRORS', errors.length ? errors : 'none');
await b.close();
process.exit(errors.length ? 1 : 0);
