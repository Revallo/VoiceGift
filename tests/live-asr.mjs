// Live words while recording, against a fake TWM server. The friend's page sends a phrase at a time (assets/live-chunks.js →
// POST /api/message?live=piece → TWM type=file, saveResult=0); /admin/asr's "Test live words" still streams (assets/live-asr.js, type=raw).
// Starts its own fake TWM (port 3999) and its own dev server (port 3101, DEV_LOGIN=1, TWM_ASR_URL → the fake), then records
// in Chromium with a fake mic: the words must appear while recording, the upload is recognised once (saved, with a task),
// the page must show "OK, next" then the twist, and the correction must be written back to that task.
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
const got = { bytes: 0, eos: false, put: null, tickets: 0, pieces: 0, uploads: 0 };
const PIECES = ['halo selamat', 'ulang tahun', 'dimas'];
const LIVE_PIECES = false; // record.js LIVE_PIECES: the friend's page sends pieces (off since 2026-12-04, TWM too slow per piece)

// ---- the fake TWM ----
const fake = http.createServer((req, res) => {
  const json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  if (req.url.endsWith('/api/v1/login')) return json({ code: 200, token: 'tok', expiration: 3600 });
  if (req.url.includes('/streaming/transcript/access-info')) { got.tickets++; return json({ code: 200, data: [{ url: `ws://127.0.0.1:${TWM}/ws/v1/transcript`, ticket: 'tick/et+1' }] }); }
  if (req.url.includes(`/subtitle/tasks/${TASK}/subtitle-json`)) {
    if (req.method === 'PUT') { let b = ''; req.on('data', (c) => (b += c)); return req.on('end', () => { got.put = JSON.parse(b); json({ code: 200 }); }); }
    return json({ code: 200, data: { subtitle: [{ speaker: 'speaker_1', startTime: '00:00:00.200', endTime: '00:00:02.000', text: 'halo selamat ulang tahun dimas' }], speakers: [] } });
  }
  json({ code: 404, error: 'nope' });
});
const wss = new WebSocketServer({ server: fake });
wss.on('connection', (ws, req) => {
  const u = new URL(req.url, 'http://x');
  if (u.searchParams.get('type') === 'file') {
    // a piece (saveResult=0: no task, no file name) or the whole upload (saveResult=1: a task)
    const save = u.searchParams.get('saveResult') === '1';
    if (!save && u.searchParams.get('audioFilename')) errors.push('a piece asked TWM to save a file');
    const n = save ? (got.uploads++, 0) : got.pieces++;
    ws.send(JSON.stringify(save ? { code: 100, taskId: Number(TASK) } : { code: 100 }));
    setTimeout(() => ws.send(JSON.stringify({ code: 180 })), 50);
    ws.on('message', (data, isBinary) => {
      if (isBinary || String(data) !== 'EOS') return;
      const text = save ? 'halo selamat ulang tahun dimas' : PIECES[n % PIECES.length];
      ws.send(JSON.stringify({ code: 200, end: 1, result: [{ segment: 0, transcript: text, final: 1 }] }));
      setTimeout(() => ws.close(), 50);
    });
    return;
  }
  for (const [k, v] of [['type', 'raw'], ['rate', '16000'], ['enableTransient', '1'], ['saveResult', '1'], ['lang', 'id'], ['ticket', 'tick/et+1']]) {
    if (u.searchParams.get(k) !== v) errors.push(`live stream: ${k}=${u.searchParams.get(k)}, expected ${v}`);
  }
  ws.send(JSON.stringify({ code: 100, taskId: Number(TASK) }));
  setTimeout(() => ws.send(JSON.stringify({ code: 180 })), 300);
  let said = 0;
  ws.on('message', (data, isBinary) => {
    if (!isBinary) {
      if (String(data) === 'EOS') {
        got.eos = true;
        ws.send(JSON.stringify({ code: 200, end: 0, result: [{ segment: 0, transcript: 'halo selamat ulang tahun', final: 1 }, { segment: 1, transcript: 'dimas', final: 1 }] }));
        setTimeout(() => { ws.send(JSON.stringify({ code: 204 })); ws.close(); }, 100);
      }
      return;
    }
    got.bytes += data.length;
    // a word every ~0.5 s of audio (16 kHz × 2 bytes), not final yet
    const n = Math.floor(got.bytes / 16000);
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
  // "Record yours" from the gift's page: back goes to it
  await p.goto(`${BASE}/m/${gift.slug}?k=${gift.manageKey}`);
  await p.click('#recordAct');
  await p.waitForSelector('[data-screen="invite"]:not([hidden])');
  const back = await p.getAttribute('[data-screen="invite"] .top-bar a.icon-btn', 'href');
  if (!back?.startsWith(`/m/${gift.slug}`)) errors.push(`Record yours: back goes to ${back}, not the gift's page`);

  await p.check('#consent');
  await p.click('#startBtn');
  await p.waitForSelector('[data-screen="record"]:not([hidden])');
  if (LIVE_PIECES) await p.waitForFunction(() => /halo selamat/.test(document.querySelector('#liveWords')?.textContent || ''), null, { timeout: 10000 }).catch(() => errors.push('no live words while recording'));
  await p.screenshot({ path: 'tests/screenshots/live-recording.png' });
  await p.waitForTimeout(2500);
  await p.click('#stopBtn');
  await p.waitForSelector('[data-screen="caption"]:not([hidden])', { timeout: 15000 });
  const words = await p.inputValue('#captionText');
  if (words !== 'halo selamat ulang tahun dimas') errors.push(`the words box has "${words}", expected TWM's stored words`);
  if (LIVE_PIECES ? got.pieces < 1 : got.pieces) errors.push(`${got.pieces} pieces sent while recording`);
  if (got.uploads !== 1) errors.push(`${got.uploads} saved recognitions, expected 1 (the whole voice, once)`);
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
  if (await p.$('#recordAct') && await p.isVisible('#recordAct')) errors.push('the gift page still offers "Record yours" after the organizer recorded');

  // /admin/asr: how the stream went is kept, and "Test live words" walks through every step
  await p.goto(BASE + '/admin/asr');
  await p.fill('#key', 'live-test-admin-key-123');
  await p.press('#key', 'Enter');
  await p.waitForSelector('text=Live words while recording', { timeout: 30000 });
  const notes = await p.textContent('#out');
  if (LIVE_PIECES && !/pieces [1-9]/.test(notes)) errors.push('/admin/asr: no live note for the recording');
  await p.click('text=Test live words');
  await p.waitForSelector('#out pre:has-text("mic on")', { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(2500);
  await p.click('text=Stop');
  await p.waitForFunction(() => /result: task/.test(document.querySelector('#out pre')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  const log = await p.textContent('#out pre');
  if (!/code 180/.test(log) || !/partial #0/.test(log) || !/result: task 777001/.test(log)) errors.push('/admin/asr live test log: ' + log);
  if (!got.eos) errors.push('"Test live words" never told TWM the voice was over (EOS)');
  await p.screenshot({ path: 'tests/screenshots/live-admin.png', fullPage: true });
} catch (e) {
  errors.push('crash: ' + e.message);
} finally {
  await browser.close();
  app.kill();
  wss.close();
  fake.close();
}
console.log('pieces:', got.pieces, '· saved recognitions:', got.uploads, '· admin test audio:', got.bytes, 'bytes');
console.log('ERRORS', errors.length ? '\n- ' + errors.join('\n- ') : 'none');
process.exit(errors.length ? 1 : 0);
