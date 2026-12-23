// A live stream's task number comes from the page (2026-12-23): naming someone else's must give nothing away and change
// nothing on TWM, and an honest recording must work as before. Node only: a fake TWM (HTTP + socket) in this process, the
// real handlers, a private folder for storage. Also: a post whose Origin is "null" is refused.
//   node tests/live-task.mjs        → must print ERRORS none
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocketServer } from 'ws';

const root = process.cwd(), dir = await mkdtemp(join(tmpdir(), 'vg-live-task-'));
process.chdir(dir);
for (const k of ['VERCEL', 'KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL', 'BLOB_READ_WRITE_TOKEN', 'BLOB_STORE_ID', 'TWM_ASR_LIVE_URL', 'TWM_ASR_MODEL']) delete process.env[k];

let errors = 0;
const check = (ok, what) => { console.log(ok ? 'ok   ' : 'FAIL ', what); if (!ok) errors++; };

// ---- the fake TWM: every task's own words and its correction. It answers the correction when there is one, as TWM does.
const SECRET = 'maaf ya aku belum bisa pulang jangan bilang mama soal operasinya';
const tasks = { 5001: { text: SECRET } }; // Budi's private voice
let next = 9001, down = false;
const twm = http.createServer((req, res) => {
  let b = '';
  req.on('data', (d) => (b += d)).on('end', () => {
    const say = (o) => res.end(JSON.stringify(o));
    if (req.url.endsWith('/api/v1/login')) return say({ code: 200, token: 'tok', expiration: 3600 });
    if (req.url.includes('/access-info')) return say({ code: 200, data: [{ url: `ws://127.0.0.1:${twm.address().port}/ws`, ticket: 't' }] });
    const t = tasks[req.url.match(/tasks\/(\d+)\/subtitle-json/)?.[1]];
    if (!t || down) return say({ code: 500, error: 'no' });
    if (req.method === 'PUT') { t.edited = JSON.parse(b).subtitle[0].text; return say({ code: 200 }); }
    const text = t.edited ?? t.text;
    say({ code: 200, data: text ? text.split('|').map((x, id) => ({ id, speaker: 's1', startTime: '00:00:00.000', endTime: '00:00:02.000', text: x })) : [], extra: [] });
  });
});
new WebSocketServer({ server: twm }).on('connection', (ws) => { // a WAV sent by our server: recognised as a task of its own
  const id = next++;
  ws.send(JSON.stringify({ code: 100, taskId: id }));
  ws.send(JSON.stringify({ code: 180 }));
  ws.on('message', (d, bin) => { if (bin || String(d) !== 'EOS') return; tasks[id] = { text: 'dikenali dari rekamannya sendiri' }; ws.send(JSON.stringify({ code: 200, end: 1, result: [{ segment: 0, transcript: tasks[id].text, final: 1 }] })); });
});
await new Promise((r) => twm.listen(0, '127.0.0.1', r));
Object.assign(process.env, { TWM_ASR_URL: `http://127.0.0.1:${twm.address().port}/gateway`, TWM_ASR_USER: 'u', TWM_ASR_PASSWORD: 'p', DEV_LOGIN: '1' });

const { googleSignIn, startSession } = await import('../lib/accounts.js');
const { createGift } = await import('../lib/gifts.js');
const { getJSON, putJSON } = await import('../lib/store.js');
const { syncCorrection } = await import('../lib/asr.js');
const message = (await import('../api/message.js')).default, thanks = (await import('../api/thanks.js')).default, account = (await import('../api/account.js')).default;

async function call(handler, method, url, { body, cookie = '', headers = {} } = {}) {
  const out = { head: {} };
  await handler({ method, url, body, socket: {}, headers: { host: 'www.example.test', cookie, ...headers } },
    { setHeader: (k, v) => { out.head[k.toLowerCase()] = v; }, hasHeader: (k) => k.toLowerCase() in out.head, end(b) { out.status = this.statusCode; out.body = JSON.parse(b || 'null'); }, statusCode: 200 });
  return out;
}
let n = 0;
async function login(name) {
  const user = await googleSignIn({ sub: `t:${++n}`, email: `${name}${n}@example.com`, name });
  let cookie = '';
  await startSession({ headers: {} }, { setHeader: (_, v) => { cookie = v.split(';')[0]; } }, user);
  return { user, cookie };
}
const wav = Buffer.alloc(44 + 64000); // 2 s of a tone, 16 kHz mono 16-bit
wav.write('RIFF', 0); wav.writeUInt32LE(36 + 64000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(64000, 40);
for (let i = 0; i < 32000; i++) wav.writeInt16LE(Math.round(9000 * Math.sin(i / 12)), 44 + i * 2);

// one person records on a gift of their own: upload with these live words, then save a caption
async function record(q, caption) {
  const me = await login('ayu'), gift = await createGift({ recipient: 'Dimas', organizer: 'Ayu', occasion: 'birthday', cake: {}, ownerId: me.user.id });
  const up = await call(message, 'POST', `/api/message?${new URLSearchParams({ slug: gift.slug, name: 'Ayu', consent: '1', lang: 'id', ...q })}`, { body: wav, cookie: me.cookie });
  const path = `gifts/${gift.slug}/msg/${up.body.id}.json`;
  const save = (text) => call(message, 'PATCH', '/api/message', { cookie: me.cookie, body: { slug: gift.slug, id: up.body.id, token: up.body.token, text } });
  if (caption) await save(caption);
  return { up, save, stored: () => getJSON(path) };
}

try {
  // ---- someone else's number
  let r = await record({ liveTask: '5001' }, 'teks palsu');
  check(!JSON.stringify(r.up.body).includes('operasinya') && r.up.body.asrText === 'dikenali dari rekamannya sendiri', `someone else's task, no words sent: the WAV is recognised instead ("${r.up.body.asrText}")`);
  check(tasks[5001].edited === undefined && (await r.stored()).asrTaskId === '9001', 'and the correction goes to the new task, not to theirs');
  r = await record({ liveTask: '5001', liveText: 'selamat ulang tahun ya semoga sehat selalu' }, 'teks palsu');
  check(!JSON.stringify(r.up.body).includes('operasinya') && tasks[5001].edited === undefined, 'someone else\'s task, made-up words: nothing read, nothing written');
  r = await record({ liveTask: '5001', liveText: 'maaf ya aku belum bisa pulang jangan bilang mama soal operasi' });
  check(!JSON.stringify([r.up.body, await r.stored()]).includes('operasinya'), 'almost all of their words guessed: still only what was sent comes back');
  tasks[5002] = { text: '' }; // Budi is still speaking: TWM has written nothing yet
  r = await record({ liveTask: '5002', liveText: 'kata kata karangan saya' });
  tasks[5002].text = SECRET;
  await r.save('teks palsu');
  check(tasks[5002].edited === undefined && (await r.stored()).asrSync.ok === false && (await r.stored()).finalText === 'teks palsu', 'a task TWM had not written yet: looked at again on save, not written; the caption itself is kept');

  // ---- an honest recording
  tasks[6001] = { text: 'Halo, selamat ulang tahun|Dimas.' };
  r = await record({ liveTask: '6001', liveText: 'halo selamat ulang tahun dimas' }, 'Halo, selamat ulang tahun Dimas!');
  check(r.up.body.asrText === 'Halo, selamat ulang tahun Dimas.' && (await r.stored()).asrTaskId === '6001' && (await r.stored()).asrLive === true, `own stream: TWM's words and its task are kept ("${r.up.body.asrText}")`);
  check(tasks[6001].edited === 'Halo, selamat ulang tahun Dimas!' && (await r.stored()).asrSync.ok, 'and the correction is written to it');
  await r.save('Sesuatu yang benar-benar lain sekarang');
  check(tasks[6001].edited === 'Sesuatu yang benar-benar lain sekarang', 'and a second, very different correction too (TWM answers with the first one by then)');
  tasks[6002] = { text: 'selamat ulang tahun dimas semoga panjang umur dan sehat selalu ya' };
  r = await record({ liveTask: '6002', liveText: 'selamat ulang tahun dimas semoga panjang umur dan sehat selalu' }, 'ok');
  check(r.up.body.asrText === 'selamat ulang tahun dimas semoga panjang umur dan sehat selalu' && tasks[6002].edited === 'ok', 'a small difference: the page\'s words, the same task');
  tasks[6003] = { text: '生日快樂|祝你 健康' };
  r = await record({ liveTask: '6003', liveText: '生日快樂祝你健康', lang: 'zh' }, '生日快樂！');
  check((await r.stored()).asrTaskId === '6003' && tasks[6003].edited === '生日快樂！', 'a language without spaces, cut another way: still the same words');
  tasks[6004] = { text: '' };
  r = await record({ liveTask: '6004', liveText: 'makasih banyak ya semuanya' });
  check(r.up.body.asrText === 'makasih banyak ya semuanya' && (await r.stored()).asrTaskOwn === undefined, 'TWM has not written it yet: the page\'s words');
  tasks[6004].text = 'makasih banyak ya semuanya';
  await r.save('Makasih banyak ya, semuanya!');
  check(tasks[6004].edited === 'Makasih banyak ya, semuanya!' && (await r.stored()).asrTaskOwn === true, 'and the correction is written once TWM has');

  // ---- TWM down at the save: listed as failed, and Retry on /admin/asr works later; a save that came through late too
  tasks[6005] = { text: '' };
  r = await record({ liveTask: '6005', liveText: 'sampai jumpa besok ya kak' });
  tasks[6005].text = 'sampai jumpa besok ya kak';
  down = true; await r.save('Sampai jumpa besok ya, Kak!'); down = false;
  const failed = await r.stored();
  check(failed.asrSync.ok === false && tasks[6005].edited === undefined, `TWM down: not written ("${failed.asrSync.error.slice(0, 60)}")`);
  check((await syncCorrection({ ...failed, asrSync: null }, failed.finalText)).ok && tasks[6005].edited === failed.finalText, 'Retry writes it');
  check((await syncCorrection({ ...failed, asrSync: null }, failed.finalText)).ok, 'Retry again (it is there already): still fine');

  // ---- a voice from before 2026-12-23 (no asrTaskOwn): its asrText is TWM's, so Retry still works
  tasks[6006] = { text: 'voice lama dari minggu lalu' };
  check((await syncCorrection({ asrProvider: 'twm', asrTaskId: '6006', asrLive: true, asrText: 'voice lama dari minggu lalu', asrSync: { ok: false } }, 'Voice lama!')).ok && tasks[6006].edited === 'Voice lama!', 'a voice from before: Retry works');
  tasks[6007] = { text: 'direkam sebagai file' };
  check((await syncCorrection({ asrProvider: 'twm', asrTaskId: '6007', asrText: '' }, 'Direkam')).ok, 'a WAV our server sent (its own task number): never compared');

  // ---- the thank-you: the same, and a stream TWM had not finished (livePart)
  const owner = await login('sari'), dimas = await login('dimas');
  const gift = await createGift({ recipient: 'Dimas', organizer: 'Sari', occasion: 'birthday', cake: {}, verifyPin: '2411', ownerId: owner.user.id });
  const who = { slug: gift.slug, k: gift.openKey, pin: '2411' };
  async function thank(q, caption) {
    const up = await call(thanks, 'POST', `/api/thanks?${new URLSearchParams({ ...who, consent: '1', lang: 'id', ...q })}`, { body: wav, cookie: dimas.cookie });
    if (caption) await call(thanks, 'PATCH', '/api/thanks', { cookie: dimas.cookie, body: { ...who, id: up.body.id, token: up.body.token, text: caption } });
    return { up, stored: await getJSON(`gifts/${gift.slug}/thanks/${up.body.id}.json`) };
  }
  let t = await thank({ liveTask: '5001', liveText: 'terima kasih semuanya' }, 'teks palsu');
  check(!JSON.stringify(t).includes('operasinya') && tasks[5001].edited === undefined, 'thank-you, someone else\'s task: nothing read, nothing written');
  t = await thank({ liveTask: '5001', liveText: 'terima kasih semuanya', livePart: '1' }, 'teks palsu');
  check(!JSON.stringify(t).includes('operasinya') && tasks[5001].edited === undefined, 'nor as an unfinished stream');
  t = await thank({ liveTask: '5001', livePart: '1' }, 'teks palsu');
  check(t.up.body.asrText === '' && tasks[5001].edited === undefined, 'nor as an unfinished stream without words');
  tasks[7001] = { text: 'makasih semuanya ya aku senang banget sama kadonya' };
  t = await thank({ liveTask: '7001', liveText: 'makasih semuanya ya', livePart: '1' }, 'Makasih semuanya ya, aku senang banget!');
  check(t.up.body.asrText === 'makasih semuanya ya' && tasks[7001].edited === 'Makasih semuanya ya, aku senang banget!', 'own unfinished stream: the words so far, and the correction is written');

  // ---- Origin
  const post = (origin) => call(account, 'POST', '/api/account', { headers: origin ? { origin } : {}, body: { action: 'dev-login', email: 'x@example.com', name: 'X' } });
  const from = { own: (await post('https://www.example.test')).status, other: (await post('https://evil.test')).status, hidden: (await post('null')).status, none: (await post()).status };
  check(from.own === 200 && from.other === 403 && from.hidden === 403 && from.none === 200, `posts from: our page ${from.own}, another site ${from.other}, a page that hides it ${from.hidden}, no browser ${from.none}`);
} catch (e) {
  console.error(e);
  errors++;
} finally {
  process.chdir(root);
  await rm(dir, { recursive: true, force: true });
}
console.log('ERRORS', errors || 'none');
process.exit(errors ? 1 : 0);
