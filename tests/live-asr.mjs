// Live words while recording (assets/live-asr.js + POST /api/message?live=1), against a fake TWM server.
// Starts its own fake TWM (port 3999) and its own dev server (port 3101, DEV_LOGIN=1, TWM_ASR_URL → the fake), then records
// in Chromium with a fake mic: the words must appear while recording, the words card must show at once after Stop with
// the live words as a first draft and "OK, next" waiting (2026-12-08), the upload must keep the stream's task + TWM's
// words, the page must show "OK, next" then the twist, and the correction must be written back to the same task.
// /admin/asr must show the Timing block; its numbers are measured only when "Measure" is tapped (no ticket is taken by
// loading the page) and never give the ticket away.
//   node tests/live-asr.mjs        → prints "ERRORS none"
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const { WebSocketServer } = require('ws');

const errors = [];
const TWM = 3999, APP = 3101, BASE = `http://localhost:${APP}`;
const TASK = '777001';
const got = { bytes: 0, eos: false, put: null, tickets: 0, slow: false, lang: 'id', words: '' }; // slow: TWM never says done and its HTTP API hangs (2026-12-07)

// ---- the fake TWM ----
const fake = http.createServer((req, res) => {
  const json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  if (req.url.endsWith('/api/v1/login')) return json({ code: 200, token: 'tok', expiration: 3600 });
  if (req.url.includes('/streaming/transcript/access-info')) { got.tickets++; return json({ code: 200, data: [{ url: `ws://127.0.0.1:${TWM}/ws/v1/transcript`, ticket: 'tick/et+1' }] }); }
  if (req.url.includes(`/subtitle/tasks/${TASK}/subtitle-json`)) {
    if (got.slow) return; // never answers
    if (req.method === 'PUT') { let b = ''; req.on('data', (c) => (b += c)); return req.on('end', () => { got.put = JSON.parse(b); json({ code: 200 }); }); }
    return json({ code: 200, data: { subtitle: [{ speaker: 'speaker_1', startTime: '00:00:00.200', endTime: '00:00:02.000', text: got.words }], speakers: [] } });
  }
  json({ code: 404, error: 'nope' });
});
const wss = new WebSocketServer({ server: fake });
wss.on('connection', (ws, req) => {
  const u = new URL(req.url, 'http://x');
  for (const [k, v] of [['type', 'raw'], ['rate', '16000'], ['enableTransient', '1'], ['saveResult', '1'], ['lang', got.lang], ['targetLang', got.lang], ['ticket', 'tick/et+1']]) {
    if (u.searchParams.get(k) !== v) errors.push(`live stream: ${k}=${u.searchParams.get(k)}, expected ${v}`);
  }
  ws.send(JSON.stringify({ code: 100, taskId: Number(TASK) }));
  setTimeout(() => ws.send(JSON.stringify({ code: 180 })), 300);
  let said = 0, bytes = 0; // per stream: the page's and the admin test's
  ws.on('message', (data, isBinary) => {
    if (!isBinary) {
      if (String(data) === 'EOS') {
        got.eos = true;
        got.words = got.slow ? 'makasih semua' : 'halo selamat ulang tahun dimas'; // what TWM keeps for the task: this stream's words (2026-12-23: they are compared)
        if (got.slow) { ws.send(JSON.stringify({ code: 200, end: 0, result: [{ segment: 0, transcript: 'makasih semua', final: 1 }] })); return; } // and no 204
        ws.send(JSON.stringify({ code: 200, end: 0, result: [{ segment: 0, transcript: 'halo selamat ulang tahun', final: 1 }, { segment: 1, transcript: 'dimas', final: 1 }] }));
        setTimeout(() => { ws.send(JSON.stringify({ code: 204 })); ws.close(); }, 100);
      }
      return;
    }
    got.bytes += data.length;
    bytes += data.length;
    // a word every ~0.5 s of audio (16 kHz × 2 bytes), not final yet
    const n = Math.floor(bytes / 16000);
    if (n > said && n <= 4) { said = n; ws.send(JSON.stringify({ code: 200, end: 0, result: [{ segment: 0, transcript: ['halo', 'halo selamat', 'halo selamat ulang', 'halo selamat ulang tahun'][n - 1], final: 0 }] })); }
  });
});
await new Promise((r) => fake.listen(TWM, r));

// ---- the app, pointed at the fake ----
const app = spawn(process.execPath, ['dev.mjs'], {
  env: { ...process.env, PORT: String(APP), DEV_LOGIN: '1', TWM_ASR_URL: `http://127.0.0.1:${TWM}/gateway`, TWM_ASR_USER: 'u', TWM_ASR_PASSWORD: 'p', ADMIN_KEY: 'live-test-admin-key-123' },
  stdio: ['ignore', 'pipe', 'pipe']
});
app.stderr.on('data', (d) => process.stderr.write(d));
for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'] });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await p.goto(BASE + '/login');
  const post = (body) => p.evaluate((b) => fetch('/api/account', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json()), body);
  await post({ action: 'dev-login', email: `live.${Date.now()}@example.com`, name: 'Ayu' });
  const gift = await p.evaluate(() => fetch('/api/gifts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ recipient: 'Dimas', organizer: 'Sari', occasion: 'birthday', verifyPin: '2411', cake: { family: 'cake', shape: 'classic' } }) }).then((r) => r.json()));
  if (!gift.slug) throw new Error('no gift: ' + JSON.stringify(gift));
  // the organizer on the friends' page, come from the gift's page (as after Create: vg-back): back goes to it
  await p.goto(`${BASE}/m/${gift.slug}?k=${gift.manageKey}`);
  await p.evaluate((s) => sessionStorage.setItem(`vg-back:${s.slug}`, `/m/${s.slug}?k=${s.manageKey}`), gift);
  await p.goto(`${BASE}/g/${gift.slug}`);
  await p.waitForSelector('[data-screen="invite"]:not([hidden])');
  const back = await p.getAttribute('[data-screen="invite"] .top-bar a.icon-btn', 'href');
  if (!back?.startsWith(`/m/${gift.slug}`)) errors.push(`Record yours: back goes to ${back}, not the gift's page`);

  await p.check('#consent');
  await p.click('#startBtn');
  await p.waitForSelector('[data-screen="record"]:not([hidden])');
  await p.waitForFunction(() => /halo selamat/.test(document.querySelector('#liveWords')?.textContent || ''), null, { timeout: 8000 }).catch(() => errors.push('no live words while recording'));
  await p.screenshot({ path: 'tests/screenshots/live-recording.png' });
  await p.waitForTimeout(2500); // headless audio runs slower than the clock: a short wait can make a voice "too short"
  // the upload is held back 2 s here, so the card can be seen while the words are still being written down
  await p.route('**/api/message?**', async (route) => {
    if (route.request().method() === 'POST' && !/[?&]live=1/.test(route.request().url())) await new Promise((r) => setTimeout(r, 2000));
    await route.continue();
  });
  await p.click('#stopBtn');
  // the words card at once (2026-12-08), no waiting screen: what was heard live is in the box as a first draft
  await p.waitForSelector('[data-screen="caption"]:not([hidden])', { timeout: 2000 }).catch(() => errors.push('the words card did not show right after Stop'));
  await p.waitForTimeout(700); // TWM's last sentences (the fake sends them at EOS)
  const early = await p.evaluate(() => ({ words: document.querySelector('[data-screen="caption"]').dataset.words, box: document.querySelector('#captionText').value, send: document.querySelector('#sendBtn').textContent.trim(), off: document.querySelector('#sendBtn').disabled }));
  if (early.words !== 'writing' || early.box !== 'halo selamat ulang tahun dimas' || early.send !== 'Still writing…' || !early.off) errors.push(`while the words are written down: ${JSON.stringify(early)}`);
  await p.screenshot({ path: 'tests/screenshots/live-writing.png' });
  await p.waitForSelector('[data-screen="caption"][data-words="ready"]', { timeout: 15000 });
  await p.unroute('**/api/message?**');
  const words = await p.inputValue('#captionText');
  if (words !== 'halo selamat ulang tahun dimas') errors.push(`the words box has "${words}", expected TWM's stored words`);
  if (!got.eos) errors.push('the page never told TWM the voice was over (EOS)');
  if (got.tickets !== 1) errors.push(`${got.tickets} stream tickets, expected 1 (the upload must not recognise the WAV again)`);
  if (!(await p.isHidden('#twist'))) errors.push('the twist shows before OK');
  if ((await p.textContent('#sendBtn')).trim() !== 'OK, next') errors.push('the first button is not "OK, next"');
  await p.screenshot({ path: 'tests/screenshots/live-words.png' });
  await p.fill('#captionText', 'Halo, selamat ulang tahun Dimas!');
  await p.click('#sendBtn');
  await p.waitForSelector('#twist:not([hidden])');
  await p.waitForTimeout(800);
  await p.screenshot({ path: 'tests/screenshots/live-twist.png' });
  await p.click('#sendBtn');
  // the organizer's own voice (2026-12-04): no done card, straight back to the gift's page
  await p.waitForURL(new RegExp(`/m/${gift.slug}`), { timeout: 15000 }).catch(() => errors.push(`after adding: still on ${p.url()}, not the gift's page`));
  await p.waitForSelector('[data-screen="main"]:not([hidden])', { timeout: 15000 });
  if (got.put?.subtitle?.[0]?.text !== 'Halo, selamat ulang tahun Dimas!') errors.push(`the correction written to TWM: ${JSON.stringify(got.put)}`);
  if (await p.$('#recordAct')) errors.push('the gift page still has "Record yours" (gone since 2026-12-09)');

  // the recipient's thank-you (2026-12-05) records the same way: live words while speaking, TWM's words to check after
  const rctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'] });
  const r = await rctx.newPage();
  r.on('pageerror', (e) => errors.push('thank-you pageerror: ' + e.message));
  await r.goto(BASE + '/login');
  await r.evaluate((b) => fetch('/api/account', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }), { action: 'dev-login', email: `dimas.${Date.now()}@example.com`, name: 'Dimas' });
  await r.goto(`${BASE}/r/${gift.slug}?k=${gift.openKey}`);
  await r.waitForSelector('[data-screen="verify"]:not([hidden])');
  await r.click('.pin-digit >> nth=0');
  await r.keyboard.type('2411');
  await r.click('text=Open your gift');
  await r.waitForSelector('#blowBtn', { timeout: 30000 });
  await r.click('#blowBtn');
  const hb = await (await r.waitForSelector('.holdbtn')).boundingBox();
  await r.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await r.mouse.down();
  // held until the ring is full: the fill moves per frame, and a busy machine draws few frames a second
  await r.waitForFunction(() => { const b = document.querySelector('.holdbtn'); return !b || /360deg/.test(b.style.background); }, null, { timeout: 30000 }).catch(() => {});
  await r.mouse.up();
  await r.waitForSelector('text=With love from', { timeout: 15000 });
  await r.click('text=Thank everyone');
  await r.click('#thanksRecord');
  // any language (2026-12-08): the speaker picks it; it goes to TWM as lang + targetLang and is kept for the next recording
  const thanksUploads = [];
  r.on('request', (q) => { if (q.method() === 'POST' && /\/api\/thanks\?/.test(q.url()) && !/live=1/.test(q.url())) thanksUploads.push(new URL(q.url()).searchParams.get('lang')); });
  if (await r.inputValue('.bottom-sheet .lang-select') !== 'id') errors.push('thank-you: the language does not start as Indonesian');
  await r.selectOption('.bottom-sheet .lang-select', 'jw');
  got.lang = 'jw';
  await r.check('.bottom-sheet .check input');
  const before = got.tickets;
  await r.click('#thanksMic');
  await r.waitForSelector('#thanksStop');
  await r.waitForFunction(() => /halo selamat/.test(document.querySelector('.bottom-sheet .live-words')?.textContent || ''), null, { timeout: 8000 }).catch(() => errors.push('thank-you: no live words while recording'));
  await r.screenshot({ path: 'tests/screenshots/live-thanks-recording.png' });
  await r.waitForTimeout(2500);
  await r.click('#thanksStop');
  await r.waitForSelector('#thanksWords', { timeout: 20000 });
  const tw = await r.inputValue('#thanksWords');
  if (tw !== 'halo selamat ulang tahun dimas') errors.push(`thank-you: the words box has "${tw}", expected TWM's stored words`);
  if (got.tickets !== before + 1) errors.push(`thank-you: ${got.tickets - before} stream tickets, expected 1`);
  await r.screenshot({ path: 'tests/screenshots/live-thanks-words.png' });
  // TWM slow (2026-12-07: a five-word thank-you sat on "Writing it down" for over a minute): the page waits 12 s at most,
  // keeps the stream's words so far, and the server reads TWM back for 4 s at most, never recognising the WAV again
  await r.click('text=Record again');
  if (await r.inputValue('.bottom-sheet .lang-select') !== 'jw') errors.push('thank-you: the picked language was not kept for the next recording');
  got.slow = true;
  const ticketsSlow = got.tickets;
  await r.click('#thanksMic');
  await r.waitForSelector('#thanksStop');
  await r.waitForTimeout(2500);
  const slowAt = Date.now();
  await r.click('#thanksStop');
  await r.waitForSelector('#thanksWords', { timeout: 40000 }).catch(() => errors.push('thank-you, slow TWM: no words step'));
  const slowSec = (Date.now() - slowAt) / 1000;
  console.log(`thank-you with a slow TWM: Stop → words in ${slowSec.toFixed(1)} s`);
  if (slowSec > 20) errors.push(`thank-you, slow TWM: Stop → words took ${slowSec.toFixed(1)} s`);
  const sw = await r.inputValue('#thanksWords').catch(() => '');
  if (sw !== 'makasih semua') errors.push(`thank-you, slow TWM: the words box has "${sw}", expected the stream's words so far`);
  if (got.tickets !== ticketsSlow + 1) errors.push(`thank-you, slow TWM: ${got.tickets - ticketsSlow} tickets, expected 1 (no second recognition)`);
  got.slow = false;
  if (thanksUploads.join() !== 'jw,jw') errors.push(`thank-you: the uploads carried lang ${thanksUploads.join() || 'none'}, expected jw twice`);
  got.lang = 'id';
  await r.fill('#thanksWords', 'Makasih semuanya!');
  await r.click('#thanksSave'); // "Send to …": the corrected words go to TWM, then the thank-you goes out (2026-12-09)
  await r.waitForSelector('text=Thank-you sent');
  if (got.put?.subtitle?.[0]?.text !== 'Makasih semuanya!') errors.push(`thank-you: the correction written to TWM: ${JSON.stringify(got.put)}`);
  await rctx.close();

  // /admin/asr: how the stream went is kept, and "Test live words" walks through every step
  await p.goto(BASE + '/admin/asr');
  await p.fill('#key', 'live-test-admin-key-123');
  await p.press('#key', 'Enter');
  await p.waitForSelector('text=Live words while recording', { timeout: 30000 });
  const notes = await p.textContent('#out');
  if (!/words shown live/.test(notes) || !/[0-9]+ partial/.test(notes)) errors.push('/admin/asr: no live note for the recording');
  // Timing (2026-12-08): the region, and three round trips in ms measured by the server when "Measure" is tapped.
  // Loading the page measures nothing (it took a TWM ticket on every load); the ticket itself never leaves the server
  if (!/Timing/.test(notes) || !/The functions run in local; TWM’s server is in Taiwan\./.test(notes)) errors.push('/admin/asr: no Timing block');
  const asr = await p.evaluate(() => fetch('/api/asr', { headers: { 'X-Admin-Key': 'live-test-admin-key-123' } }).then((r) => r.json()));
  if (asr.region !== 'local' || asr.timing) errors.push(`/admin/asr: loading the page measured (or gave no region): ${JSON.stringify({ region: asr.region, timing: asr.timing })}`);
  await p.click('#out button:has-text("Measure")');
  await p.waitForFunction(() => /TWM stream ticket/.test(document.querySelector('#out')?.textContent || ''), null, { timeout: 30000 }).catch(() => errors.push('/admin/asr: Measure showed no numbers'));
  if (!/[0-9]+ ms/.test(await p.textContent('#out'))) errors.push('/admin/asr: Measure showed no ms');
  const tm = (await p.evaluate(() => fetch('/api/asr', { method: 'POST', headers: { 'X-Admin-Key': 'live-test-admin-key-123', 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'timing' }) }).then((r) => r.json()))).timing || {};
  if (tm.region !== 'local' || ![tm.storage, tm.twmHealth, tm.twmTicket].every((x) => x && Number.isInteger(x.ms) && x.ms >= 0)) errors.push(`/admin/asr timing: ${JSON.stringify(tm)}`);
  if (/tick|ws:\/\/|wss:\/\/|"tok"/.test(JSON.stringify(tm))) errors.push(`/admin/asr timing gives something away: ${JSON.stringify(tm)}`);
  await p.click('text=Test live words');
  await p.waitForSelector('#out pre:has-text("mic on")', { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(2500);
  await p.click('button:text-is("Stop")');
  await p.waitForFunction(() => /result: task/.test(document.querySelector('#out pre')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  const log = await p.textContent('#out pre');
  if (!/code 180/.test(log) || !/partial #0/.test(log) || !/result: task 777001/.test(log)) errors.push('/admin/asr live test log: ' + log);
  await p.screenshot({ path: 'tests/screenshots/live-admin.png', fullPage: true });
} catch (e) {
  errors.push('crash: ' + e.message);
} finally {
  await browser.close();
  app.kill();
  wss.close();
  fake.close();
}
console.log('audio sent live:', got.bytes, 'bytes');
console.log('ERRORS', errors.length ? '\n- ' + errors.join('\n- ') : 'none');
process.exit(errors.length ? 1 : 0);
