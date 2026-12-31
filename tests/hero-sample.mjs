// The sample heard on the home itself (hero-sample.js), as a guest on a phone and a laptop: the home stays the home, a tap
// plays the five voices in place with their words, the hero's text and buttons don't move, Stop stops, a candle plays its own
// voice, leaving the hero stops. BASE=http://localhost:3000 node tests/hero-sample.mjs must print "ERRORS none".
// GL=d3d11 draws with the real graphics card (much faster on Windows). SHOTS=<folder> keeps pictures. ?season=off: without the New Year banner; the last one has it.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000', SHOTS = process.env.SHOTS;
const b = await chromium.launch({ args: [`--use-angle=${process.env.GL || 'swiftshader'}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) errors.push(what); };
const NAMES = ['Penagih Utang', 'Budi', 'Kurir', 'Operator', 'Mama'];

async function run(tag, width, height, query, whole) {
  const p = await (await b.newContext({ viewport: { width, height } })).newPage();
  p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  const shot = (n) => SHOTS && p.screenshot({ path: `${SHOTS}/hs-${tag}-${n}.png` });
  await p.goto(`${BASE}/${query}`);
  await p.locator('#heroSample').waitFor({ state: 'visible', timeout: 15000 });
  await p.waitForTimeout(1500);
  check(new URL(p.url()).pathname === '/', `${tag}: a first visit stays on the home`);
  const boxes = () => p.evaluate(() => ['.home-hero h1', '#makeGift', '#heroSample'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top)));
  const before = await boxes();
  await shot('idle');
  check(await p.locator('.hero-nudge').isVisible(), `${tag}: the box says "Click here"`);
  // the cake's width on its way out of the box
  await p.evaluate(() => { window.__w = []; const f = () => { const c = document.querySelector('.hero-cake'); if (c && c.style.opacity !== '0') __w.push(c.getBoundingClientRect().width / c.offsetWidth); if (!document.querySelector('.has-cake')) requestAnimationFrame(f); }; f(); });
  const hero = p.locator('#heroSec'), label = p.locator('#heroSample span'), who = p.locator('#heroWho');
  await (whole ? p.locator('#heroSample') : p.locator('.hero-gift')).click();
  const heard = [], moved = [];
  for (const end = Date.now() + 50000; Date.now() < end;) {
    const name = await who.textContent();
    if (NAMES.includes(name) && !heard.includes(name)) { heard.push(name); await p.waitForTimeout(500); await shot(heard.length); }
    const now = await boxes();
    if (now.some((y, i) => Math.abs(y - before[i]) > 1)) moved.push(`${name}: ${before} → ${now}`);
    if (!whole && heard.length === 1) break;
    if (heard.length && !(await hero.getAttribute('class')).includes('playing')) break;
    await p.waitForTimeout(150);
  }
  check(heard.join() === (whole ? NAMES : NAMES.slice(0, 1)).join(), `${tag}: heard ${heard.join(', ')}`);
  const w = await p.evaluate(() => [Math.min(...__w), document.querySelector('.hero-cake').getBoundingClientRect().width / document.querySelector('.hero-cake').offsetWidth]);
  check(w[0] < 0.5 && Math.abs(w[1] - 1) < 0.01, `${tag}: the cake starts small in the box and ends at its full size (${w.map((x) => x.toFixed(2))})`);
  check(!await p.locator('.hero-nudge').count() && await p.locator('#heroGift').isHidden(), `${tag}: "Click here" and the box are gone`);
  check(!moved.length, `${tag}: nothing moves ${moved[0] || ''}`);
  if (!whole) {
    check(await label.textContent() === 'Stop', `${tag}: the button says Stop`);
    await p.locator('#heroSample').click();
  }
  check(await label.textContent() === 'Hear it again' && await p.locator('#heroLead').isVisible(), `${tag}: the hero's words are back`);
  await p.locator('.hero-cake .candle').nth(3).click({ force: true });
  await p.waitForFunction(() => document.querySelector('#heroWho').textContent === 'Operator', null, { timeout: 8000 }).catch(() => {});
  check(await who.textContent() === 'Operator', `${tag}: a candle plays its own voice (${await who.textContent()})`);
  await p.locator('#quickSec').scrollIntoViewIfNeeded();
  await p.evaluate(() => scrollTo(0, 3000)); await p.waitForTimeout(700);
  check(!(await hero.getAttribute('class')).includes('playing'), `${tag}: scrolling on stops it`);
  check(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${tag}: no sideways scroll`);
}
await Promise.all([run('phone', 390, 844, '?season=off', true), run('laptop', 1280, 800, '?season=off', false), run('newyear', 390, 844, '?season=newyear', false)]
  .map((x) => x.catch((e) => errors.push(e.message))));
console.log('ERRORS', errors.length ? errors : 'none');
await b.close();
process.exit(errors.length ? 1 : 0);
