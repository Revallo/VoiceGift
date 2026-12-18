// Recordings in Cloudflare R2 (lib/r2.js + lib/store.js), against a fake Upstash and a fake R2 (no network, no keys):
// a voice goes to R2 and its pathname stays listed in Redis, R2 refusing one keeps it in Redis, an old voice is read
// from Redis, moveAudioToR2() copies, checks and only then removes, a bad copy stays in Redis, delete removes both.
//   node tests/r2.mjs   → must print "ERRORS none"
import http from 'node:http';

const errors = [];
const check = (ok, what) => { if (!ok) errors.push(what); console.log((ok ? 'ok   ' : 'FAIL ') + what); };

// ---------- fake Upstash (only the commands lib/store.js uses here) ----------
const kv = new Map(), zset = new Set();
function command([cmd, ...a]) {
  switch (cmd.toUpperCase()) {
    case 'SET': if (a.includes('NX') && kv.has(a[0])) return null; kv.set(a[0], a[1]); return 'OK';
    case 'GET': return kv.get(a[0]) ?? null;
    case 'DEL': return kv.delete(a[0]) ? 1 : 0;
    case 'EXISTS': return kv.has(a[0]) ? 1 : 0;
    case 'ZADD': zset.add(a[2]); return 1;
    case 'ZREM': return zset.delete(a[1]) ? 1 : 0;
    case 'ZRANGE': { const from = a[1].slice(1), to = a[2].slice(1, -1); return [...zset].filter((p) => p >= from && p.startsWith(to)).sort(); }
    case 'MGET': return a.map((k) => kv.get(k) ?? null);
    default: throw new Error('fake Upstash: ' + cmd);
  }
}
const upstash = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const data = JSON.parse(body);
  const out = req.url === '/pipeline' ? data.map((c) => ({ result: command(c) })) : { result: command(data) };
  res.end(JSON.stringify(out));
});

// ---------- fake R2 ----------
const objects = new Map();
let r2Mode = 'up'; // 'up' | 'refuse' (403 on PUT) | 'corrupt' (GET answers other bytes)
const r2 = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const url = new URL(req.url, 'http://x');
  const key = decodeURIComponent(url.pathname.split('/').slice(2).join('/'));
  if (!req.headers.authorization?.startsWith('AWS4-HMAC-SHA256 Credential=')) { res.statusCode = 403; return res.end(); }
  if (req.method === 'PUT') {
    if (r2Mode === 'refuse') { res.statusCode = 403; return res.end('<Error><Code>AccessDenied</Code></Error>'); }
    if (req.headers['if-none-match'] === '*' && objects.has(key)) { res.statusCode = 412; return res.end(); }
    objects.set(key, Buffer.concat(chunks));
    return res.end();
  }
  if (req.method === 'DELETE') { objects.delete(key); res.statusCode = 204; return res.end(); }
  if (!key) { // ListObjectsV2
    const prefix = url.searchParams.get('prefix') || '';
    const items = [...objects].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => `<Contents><Key>${k}</Key><Size>${v.length}</Size></Contents>`);
    return res.end(`<ListBucketResult>${items.join('')}<IsTruncated>false</IsTruncated></ListBucketResult>`);
  }
  if (!objects.has(key)) { res.statusCode = 404; return res.end(); }
  res.end(r2Mode === 'corrupt' ? Buffer.from('not the same') : objects.get(key));
});

await new Promise((r) => upstash.listen(0, r));
await new Promise((r) => r2.listen(0, r));
Object.assign(process.env, {
  KV_REST_API_URL: `http://127.0.0.1:${upstash.address().port}`, KV_REST_API_TOKEN: 'test',
  R2_ENDPOINT: `http://127.0.0.1:${r2.address().port}`,
  R2_ACCOUNT_ID: 'acc', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'secret', R2_BUCKET: 'bucket'
});
const store = await import('../lib/store.js');
const wav = (n) => Buffer.from(Array.from({ length: n }, (_, i) => (i * 7) % 256));
const K = (p) => 'vg:o:' + p;

check(store.useR2, 'R2 is on with Redis + the four keys');
check(store.isAudio('gifts/a-1234/audio/x.wav') && store.isAudio('gifts/a-1234/thanks-audio/x.wav') && !store.isAudio('gifts/a-1234/gift.json'), 'only recordings are audio');

await store.putJSON('gifts/a-1234/gift.json', { ok: 1 });
check(kv.has(K('gifts/a-1234/gift.json')) && !objects.size, 'JSON stays in Redis');

const fresh = wav(3000);
await store.putObject('gifts/a-1234/audio/new.wav', fresh, 'audio/wav');
check(objects.get('gifts/a-1234/audio/new.wav')?.equals(fresh), 'a new voice is in R2');
check(!kv.has(K('gifts/a-1234/audio/new.wav')), 'and not in Redis');
check((await store.listPaths('gifts/a-1234/')).includes('gifts/a-1234/audio/new.wav'), 'its pathname is still listed');
check((await store.getObject('gifts/a-1234/audio/new.wav'))?.equals(fresh), 'it reads back from R2');
let refused = false;
try { await store.putObject('gifts/a-1234/audio/new.wav', fresh, 'audio/wav'); } catch (e) { refused = /already exists/.test(e.message); }
check(refused, 'a second write without overwrite is refused');

r2Mode = 'refuse';
const old = wav(5000);
await store.putObject('gifts/a-1234/audio/old.wav', old, 'audio/wav');
check(kv.has(K('gifts/a-1234/audio/old.wav')) && !objects.has('gifts/a-1234/audio/old.wav'), 'R2 refusing: the voice is kept in Redis');
check((await store.getObject('gifts/a-1234/audio/old.wav'))?.equals(old), 'a voice only in Redis still plays');
kv.set(K('gifts/a-1234/thanks-audio/t.wav'), wav(800).toString('base64')); zset.add('gifts/a-1234/thanks-audio/t.wav');

r2Mode = 'corrupt';
let r = await store.moveAudioToR2();
check(r.moved === 0 && r.failed === 2 && kv.has(K('gifts/a-1234/audio/old.wav')), 'a copy that reads back different stays in Redis');

r2Mode = 'up';
const report = await store.audioInR2();
check(report?.size >= 1, 'R2 lists what it holds');
r = await store.moveAudioToR2();
check(r.moved === 2 && r.left === 0 && r.failed === 0, 'move: 2 moved, none left');
check(!kv.has(K('gifts/a-1234/audio/old.wav')) && objects.get('gifts/a-1234/audio/old.wav')?.equals(old), 'moved: out of Redis, same bytes in R2');
check(zset.has('gifts/a-1234/audio/old.wav'), 'moved: pathname still listed');
check((await store.getObject('gifts/a-1234/thanks-audio/t.wav'))?.equals(wav(800)), 'a moved thank-you plays');
r = await store.moveAudioToR2();
check(r.moved === 0 && r.left === 0, 'a second move has nothing to do');

await store.deleteObject('gifts/a-1234/audio/old.wav');
check(!objects.has('gifts/a-1234/audio/old.wav') && !zset.has('gifts/a-1234/audio/old.wav'), 'delete removes it from R2 and the list');
check((await store.getObject('gifts/a-1234/audio/old.wav')) === null, 'a deleted voice reads as nothing');

upstash.close(); r2.close();
console.log('ERRORS', errors.length ? errors.join('; ') : 'none');
process.exit(errors.length ? 1 : 0);
