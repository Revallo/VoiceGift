// The wrong-PIN counter (lib/limits.js pinTry, lib/store.js countUp) on the Redis path, node only, no server:
//   node tests/pin.mjs      must print ERRORS none
// A fake Upstash (INCRBY / EXPIRE in a pipeline), then bursts of tries at the same moment: the limit must hold.
import http from 'node:http';
const kv = new Map(), ttl = new Map();
const command = ([cmd, ...a]) => {
  switch (cmd) {
    case 'INCRBY': kv.set(a[0], (Number(kv.get(a[0])) || 0) + Number(a[1])); return kv.get(a[0]);
    case 'EXPIRE': ttl.set(a[0], Number(a[1])); return 1;
    case 'GET': return kv.get(a[0]) ?? null;
    default: return { error: `ERR unknown command ${cmd}` };
  }
};
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    const data = JSON.parse(body);
    const one = (c) => { const r = command(c); return r && r.error ? r : { result: r }; };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(req.url === '/pipeline' ? data.map(one) : one(data)));
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
process.env.KV_REST_API_URL = `http://127.0.0.1:${server.address().port}`;
process.env.KV_REST_API_TOKEN = 'test';
const { pinTry, LIMITS } = await import('../lib/limits.js');
let errors = 0;
const check = (ok, what) => { console.log(ok ? 'ok   ' : 'FAIL ', what); if (!ok) errors++; };

// 60 wrong tries of one account at the same moment: only pinTriesPerHour get as far as the PIN
let res = await Promise.allSettled(Array.from({ length: 60 }, () => pinTry('dimas-ab12', 'u1')));
let through = res.filter((r) => r.status === 'fulfilled').length;
check(through === LIMITS.pinTriesPerHour && res.filter((r) => r.reason?.status === 429).length === 60 - through, `a burst of 60 from one account: ${through} looked at, the rest 429`);
check([...ttl.values()].every((s) => s > 0) && ttl.size === 2, `the counters run out by themselves: ${[...ttl.entries()].map(([k, s]) => `${k.split('/')[1]} ${s}s`).join(', ')}`);

// right PINs give their count back: 30 opens in a row by another account leave nothing counted
for (let i = 0; i < 30; i++) await (await pinTry('sari-cd34', 'u2'))();
check([...kv.entries()].filter(([k]) => k.includes('limits/pin')).filter(([, n]) => n !== 0).length === 2, `30 right PINs on another gift leave its counters at 0: ${JSON.stringify([...kv.values()])}`);

// many accounts on one gift: the gift's own cap stops them (40 a day), a known account is not held by it
res = await Promise.allSettled(Array.from({ length: 80 }, (_, i) => pinTry('rina-ef56', `guess${i}`)));
through = res.filter((r) => r.status === 'fulfilled').length;
check(through === LIMITS.pinTriesPerGiftDay, `80 accounts guessing one gift at once: ${through} looked at`);
const known = await pinTry('rina-ef56', 'recipient', { known: true }).then(() => true, () => false);
check(known, 'the account it was sent to still gets its try');
console.log(errors ? `ERRORS ${errors}` : 'ERRORS none');
server.close();
process.exit(errors ? 1 : 0);
