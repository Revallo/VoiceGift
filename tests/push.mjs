// Web Push (lib/push.js): the encryption against RFC 8291's own worked example, the VAPID JWT, the subscription
// allowlist, and notify() dropping dead subscriptions and never throwing or hanging. Node only: no server, no browser,
// no network (notify gets a fake fetch). Storage goes to a throwaway folder.
// Run: node tests/push.mjs  → prints "ERRORS none"
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { createDecipheriv, createECDH, createHmac, createPublicKey, randomBytes, verify } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { HttpError } from '../lib/http.js';

// lib/store.js keeps objects in ./.data under the working directory when no Redis or Blob is configured.
for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'BLOB_READ_WRITE_TOKEN',
  'BLOB_STORE_ID', 'VERCEL', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT']) delete process.env[k];
const tmp = mkdtempSync(path.join(tmpdir(), 'vg-push-'));
process.chdir(tmp);
const { pushPublicKey, savePushSub, dropPushSub, notify, encryptPayload } = await import('../lib/push.js');
const { getJSON } = await import('../lib/store.js');

const errors = [];
async function test(name, fn) {
  try {
    await fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    errors.push(`${name}: ${err.message}`);
    console.log(`FAIL  ${name}\n      ${err.message.split('\n').join('\n      ')}`);
  }
}
const b64 = (s) => Buffer.from(s, 'base64url');

// ---- RFC 8291 section 5 and Appendix A (https://www.rfc-editor.org/rfc/rfc8291.txt), whitespace removed
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  ciphertext: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
  message: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
};

// The browser's side (RFC 8291 section 3 pseudocode, HMAC step by step), written apart from lib/push.js.
function receive(message, uaPrivate, auth) {
  const salt = message.subarray(0, 16), rs = message.readUInt32BE(16), idlen = message[20];
  const asPublic = message.subarray(21, 21 + idlen), sealed = message.subarray(21 + idlen);
  assert.equal(idlen, 65, 'keyid is the 65-byte sender key');
  assert.ok(sealed.length <= rs, 'one record');
  const ua = createECDH('prime256v1');
  ua.setPrivateKey(uaPrivate);
  const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
  const prkKey = hmac(auth, ua.computeSecret(asPublic));
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(sealed.subarray(-16));
  const padded = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
  assert.equal(padded.at(-1), 2, 'padding delimiter 0x02');
  return padded.subarray(0, -1);
}

// A browser: a receiver key pair + auth secret, and the subscription it would hand to the page.
function browser(endpoint) {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return { priv: ecdh.getPrivateKey(), auth, sub: { endpoint, keys: { p256dh: ecdh.getPublicKey('base64url'), auth: auth.toString('base64url') } } };
}

// A fake push service: records each request and answers with the status picked per endpoint.
function pushService(statusFor = () => 201) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(null, { status: statusFor(url) });
  };
  return { calls, fetch };
}

// The key pair command documented at the top of lib/push.js, run as written.
const keyCommand = readFileSync(new URL('../lib/push.js', import.meta.url), 'utf8').match(/^\/\/\s+(node -e .+)$/m)?.[1];
function makeKeys() {
  const out = execSync(keyCommand, { encoding: 'utf8' });
  return Object.fromEntries(out.trim().split('\n').map((line) => line.split('=')));
}

await test('RFC 8291 example: the receiver in this test decrypts the RFC message', () => {
  assert.equal(receive(b64(RFC.message), b64(RFC.uaPrivate), b64(RFC.auth)).toString(), RFC.plaintext);
});

await test('RFC 8291 example: encryptPayload gives the RFC message byte for byte', () => {
  const sender = createECDH('prime256v1');
  sender.setPrivateKey(b64(RFC.asPrivate));
  assert.equal(sender.getPublicKey('base64url'), RFC.asPublic, 'vector keys copied right');
  const out = encryptPayload(Buffer.from(RFC.plaintext), { p256dh: RFC.uaPublic, auth: RFC.auth }, { salt: b64(RFC.salt), senderPrivateKey: b64(RFC.asPrivate) });
  assert.equal(out.length, 144);
  assert.equal(out.subarray(86).toString('base64url'), RFC.ciphertext, 'Appendix A ciphertext');
  assert.equal(out.toString('base64url'), RFC.message, 'section 5 message');
});

await test('the key command in lib/push.js makes keys that pushPublicKey() accepts', () => {
  assert.ok(keyCommand, 'command found in the header comment');
  assert.equal(pushPublicKey(), null, 'no keys set');
  for (let i = 0; i < 20; i++) {
    const keys = makeKeys();
    process.env.VAPID_PUBLIC_KEY = keys.VAPID_PUBLIC_KEY;
    process.env.VAPID_PRIVATE_KEY = keys.VAPID_PRIVATE_KEY;
    assert.equal(pushPublicKey(), keys.VAPID_PUBLIC_KEY);
    assert.equal(b64(keys.VAPID_PUBLIC_KEY).length, 65);
    assert.equal(b64(keys.VAPID_PUBLIC_KEY)[0], 4);
  }
});

const keys = makeKeys();
const other = makeKeys();
const setKeys = (pub, priv) => {
  for (const [k, v] of [['VAPID_PUBLIC_KEY', pub], ['VAPID_PRIVATE_KEY', priv]]) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
};

await test('pushPublicKey() is null unless both keys are set and form one pair', () => {
  setKeys(keys.VAPID_PUBLIC_KEY, undefined);
  assert.equal(pushPublicKey(), null, 'public only');
  setKeys(undefined, keys.VAPID_PRIVATE_KEY);
  assert.equal(pushPublicKey(), null, 'private only');
  setKeys(keys.VAPID_PUBLIC_KEY, other.VAPID_PRIVATE_KEY);
  assert.equal(pushPublicKey(), null, 'mismatched pair');
  setKeys(keys.VAPID_PUBLIC_KEY.slice(0, 40), keys.VAPID_PRIVATE_KEY);
  assert.equal(pushPublicKey(), null, 'short public key');
  setKeys('not base64url!', keys.VAPID_PRIVATE_KEY);
  assert.equal(pushPublicKey(), null, 'garbage');
  setKeys(`${keys.VAPID_PUBLIC_KEY}\n`, `${keys.VAPID_PRIVATE_KEY}\n`);
  assert.equal(pushPublicKey(), keys.VAPID_PUBLIC_KEY, 'a trailing newline from a pasted env value');
  setKeys(keys.VAPID_PUBLIC_KEY, keys.VAPID_PRIVATE_KEY);
  assert.equal(pushPublicKey(), keys.VAPID_PUBLIC_KEY);
});

await test('savePushSub refuses anything but a real push service and well-formed keys', async () => {
  const good = browser('https://fcm.googleapis.com/fcm/send/abc').sub;
  const refused = async (sub, why) => {
    await assert.rejects(savePushSub('u-bad', sub), (err) => err instanceof HttpError && err.status === 400, why);
  };
  const at = (endpoint) => ({ ...good, endpoint });
  await refused(at('http://fcm.googleapis.com/fcm/send/abc'), 'plain http');
  await refused(at('https://example.com/push'), 'a non-push host');
  await refused(at('https://fcm.googleapis.com.evil.example/x'), 'push host as a prefix');
  await refused(at('https://evil.example/fcm.googleapis.com'), 'push host in the path');
  await refused(at('https://evilpush.apple.com/x'), 'suffix without the dot');
  await refused(at('https://push.apple.com/x'), 'the bare parent domain');
  await refused(at('https://user:pw@fcm.googleapis.com/x'), 'credentials in the url');
  await refused(at('https://fcm.googleapis.com:8443/x'), 'another port');
  await refused(at('https://127.0.0.1/x'), 'an IP');
  await refused(at(`https://fcm.googleapis.com/${'a'.repeat(1010)}`), 'longer than 1024');
  await refused({ ...good, keys: { ...good.keys, p256dh: good.keys.p256dh.slice(0, -3) } }, 'p256dh too short');
  await refused({ ...good, keys: { ...good.keys, p256dh: Buffer.concat([Buffer.from([2]), b64(good.keys.p256dh).subarray(1)]).toString('base64url') } }, 'p256dh not 0x04');
  await refused({ ...good, keys: { ...good.keys, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url') } }, 'p256dh off the curve');
  await refused({ ...good, keys: { ...good.keys, auth: randomBytes(15).toString('base64url') } }, 'auth 15 bytes');
  await refused({ endpoint: good.endpoint }, 'no keys');
  await refused(null, 'nothing');
  assert.equal(await getJSON('users/u-bad/push.json'), null, 'nothing stored');
  for (const endpoint of ['https://fcm.googleapis.com/wp/x', 'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) {
    await savePushSub('u-good', { ...good, endpoint, expirationTime: null });
  }
  assert.equal((await getJSON('users/u-good/push.json')).subs.length, 4);
});

await test('savePushSub keeps 5 per account, newest first; the same endpoint replaces', async () => {
  const subs = Array.from({ length: 7 }, (_, i) => browser(`https://fcm.googleapis.com/fcm/send/s${i}`).sub);
  for (const sub of subs) await savePushSub('u-five', sub);
  let stored = (await getJSON('users/u-five/push.json')).subs;
  assert.deepEqual(stored.map((s) => s.endpoint.split('/').pop()), ['s6', 's5', 's4', 's3', 's2']);
  assert.deepEqual(Object.keys(stored[0]).sort(), ['at', 'endpoint', 'keys']);
  await savePushSub('u-five', subs[3]);
  stored = (await getJSON('users/u-five/push.json')).subs;
  assert.deepEqual(stored.map((s) => s.endpoint.split('/').pop()), ['s3', 's6', 's5', 's4', 's2']);
  await dropPushSub('u-five', subs[6].endpoint);
  stored = (await getJSON('users/u-five/push.json')).subs;
  assert.deepEqual(stored.map((s) => s.endpoint.split('/').pop()), ['s3', 's5', 's4', 's2']);
});

await test('notify sends an encrypted, VAPID-signed message the browser can read', async () => {
  const b = browser('https://fcm.googleapis.com/fcm/send/reader');
  await savePushSub('u-send', b.sub);
  const service = pushService();
  const before = Math.floor(Date.now() / 1000);
  await notify('u-send', { title: 'T'.repeat(200), body: 'B'.repeat(400), url: '/g/dimas-k3f9' }, { fetch: service.fetch });
  assert.equal(service.calls.length, 1);
  const { url, init } = service.calls[0];
  assert.equal(url, b.sub.endpoint);
  assert.equal(init.method, 'POST');
  assert.equal(init.redirect, 'manual', 'a redirect from the push service is not followed');
  assert.equal(init.headers.TTL, '86400');
  assert.equal(init.headers['Content-Encoding'], 'aes128gcm');

  const m = init.headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.ok(m, `Authorization: ${init.headers.Authorization.slice(0, 40)}…`);
  assert.equal(m[2], keys.VAPID_PUBLIC_KEY);
  const [h, c, s] = m[1].split('.');
  assert.deepEqual(JSON.parse(b64(h)), { typ: 'JWT', alg: 'ES256' });
  const claims = JSON.parse(b64(c));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.equal(claims.sub, 'https://myvoicegift.com');
  assert.ok(claims.exp > before && claims.exp <= before + 24 * 3600 + 5, `exp within 24 h (${claims.exp - before} s)`);
  const pub = b64(keys.VAPID_PUBLIC_KEY);
  const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') } });
  assert.ok(verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, b64(s)), 'JWT signature verifies with the public key');
  assert.ok(!verify('sha256', Buffer.from(`${h}.${c}x`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, b64(s)), 'and fails for other claims');

  const payload = JSON.parse(receive(init.body, b.priv, b.auth).toString());
  assert.deepEqual(payload, { title: 'T'.repeat(80), body: 'B'.repeat(160), url: '/g/dimas-k3f9' });
});

await test('VAPID_SUBJECT sets the JWT subject', async () => {
  process.env.VAPID_SUBJECT = 'mailto:team@example.com';
  const service = pushService();
  await notify('u-send', { title: 'x' }, { fetch: service.fetch });
  delete process.env.VAPID_SUBJECT;
  const jwt = service.calls[0].init.headers.Authorization.match(/t=([^,]+)/)[1];
  assert.equal(JSON.parse(b64(jwt.split('.')[1])).sub, 'mailto:team@example.com');
});

await test('notify drops a subscription the push service answers 410 or 404 for, keeps the rest', async () => {
  const gone = browser('https://fcm.googleapis.com/fcm/send/gone').sub;
  const missing = browser('https://updates.push.services.mozilla.com/wpush/v2/missing').sub;
  const live = browser('https://web.push.apple.com/live').sub;
  const failing = browser('https://fcm.googleapis.com/fcm/send/failing').sub;
  for (const sub of [gone, missing, live, failing]) await savePushSub('u-drop', sub);
  const status = { [gone.endpoint]: 410, [missing.endpoint]: 404, [live.endpoint]: 201, [failing.endpoint]: 500 };
  const first = pushService((url) => status[url]);
  await notify('u-drop', { title: 'hi' }, { fetch: first.fetch });
  assert.equal(first.calls.length, 4);
  const second = pushService();
  await notify('u-drop', { title: 'again' }, { fetch: second.fetch });
  assert.deepEqual(second.calls.map((c) => c.url).sort(), [failing.endpoint, live.endpoint].sort(), 'a 500 is kept, 404 and 410 are dropped');
});

await test('notify resolves (never throws) when the send fails', async () => {
  const t0 = Date.now();
  const result = await notify('u-send', { title: 'x' }, { fetch: async () => { throw new TypeError('fetch failed'); } });
  assert.equal(result, undefined);
  assert.ok(Date.now() - t0 < 1000, 'quickly');
});

await test('notify resolves within about 3 s when the push service hangs', async () => {
  const t0 = Date.now();
  let guard;
  await Promise.race([
    notify('u-drop', { title: 'x' }, { fetch: () => new Promise(() => {}) }),
    new Promise((_, reject) => { guard = setTimeout(() => reject(new Error('notify still waiting after 6 s')), 6000); })
  ]).finally(() => clearTimeout(guard));
  const ms = Date.now() - t0;
  assert.ok(ms >= 2900 && ms < 3600, `took ${ms} ms`);
});

await test('notify does nothing without keys or without subscriptions', async () => {
  const service = pushService();
  await notify('u-nobody', { title: 'x' }, { fetch: service.fetch });
  assert.equal(service.calls.length, 0, 'no subscriptions');
  setKeys(undefined, undefined);
  await notify('u-send', { title: 'x' }, { fetch: service.fetch });
  assert.equal(service.calls.length, 0, 'no keys');
  setKeys(keys.VAPID_PUBLIC_KEY, keys.VAPID_PRIVATE_KEY);
});

try { rmSync(tmp, { recursive: true, force: true }); } catch {} // Windows: an antivirus may still hold the folder
console.log(errors.length ? `ERRORS ${errors.length}\n${errors.join('\n')}` : 'ERRORS none');
process.exit(errors.length ? 1 : 0);
