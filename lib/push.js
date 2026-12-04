// Web Push (notifications outside the app), 2026-12-05. No library and no third-party account, node:crypto only:
// RFC 8291 encrypts the message for one browser (ECDH P-256 + HKDF + AES-128-GCM, "aes128gcm") and RFC 8292 (VAPID)
// signs an ES256 JWT so the push service knows it comes from us. Off until VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set
// (optional VAPID_SUBJECT, an https: or mailto: contact). Make a key pair with this (prints both lines, writes nothing):
//   node -e "const j=require('crypto').generateKeyPairSync('ec',{namedCurve:'P-256'}).privateKey.export({format:'jwk'}),b=s=>Buffer.from(s,'base64url');console.log('VAPID_PUBLIC_KEY='+Buffer.concat([Buffer.from([4]),b(j.x),b(j.y)]).toString('base64url')+'\nVAPID_PRIVATE_KEY='+j.d)"
// Contract, fixed 2026-12-05:
//   pushPublicKey()                      → the VAPID public key (base64url) or null when push is not set up
//   savePushSub(userId, sub)             → keeps a browser's subscription { endpoint, keys: { p256dh, auth } }; 400 if bad
//   dropPushSub(userId, endpoint)        → forgets it
//   notify(userId, { title, body, url }) → sends to every browser of that account; never throws, done within 3 s
// Stored in users/<id>/push.json = { subs: [{ endpoint, keys, at }] }, newest first, 5 at most.
// The endpoint is the only URL a user hands us that the server fetches, so only real push services are allowed.
import { ECDH, createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';
import { HttpError, cleanText } from './http.js';
import { getJSON, putJSON } from './store.js';

const MAX_SUBS = 5;
const LIMIT_MS = 3000; // Vercel freezes a function once it answered, so callers await notify()
const RECORD_SIZE = 4096;
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
const B64URL = /^[A-Za-z0-9_-]+=*$/;

const bytes = (s) => (typeof s === 'string' && B64URL.test(s.trim()) ? Buffer.from(s.trim(), 'base64url') : null);
const file = (userId) => `users/${userId}/push.json`;
const subsOf = async (userId) => (await getJSON(file(userId)))?.subs || [];

let warned = false;
function vapid() {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
  if (!VAPID_PUBLIC_KEY && !VAPID_PRIVATE_KEY) return null;
  const pub = bytes(VAPID_PUBLIC_KEY), priv = bytes(VAPID_PRIVATE_KEY);
  try {
    if (pub?.length !== 65 || priv?.length !== 32) throw new Error('length');
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(priv);
    if (!ecdh.getPublicKey().equals(pub)) throw new Error('not one pair');
    const b64 = (buf) => buf.toString('base64url');
    const jwk = { kty: 'EC', crv: 'P-256', d: b64(priv), x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)) };
    return { key: createPrivateKey({ key: jwk, format: 'jwk' }), k: b64(pub) };
  } catch {
    if (!warned) console.warn('push: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must both be set and form one P-256 key pair. Push stays off.');
    warned = true;
    return null;
  }
}

export function pushPublicKey() {
  return vapid()?.k ?? null;
}

function parseSub(sub) {
  const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint : '';
  const p256dh = bytes(sub?.keys?.p256dh), auth = bytes(sub?.keys?.auth);
  let url = null;
  try { url = new URL(endpoint); } catch {}
  const onCurve = () => {
    try { return Boolean(ECDH.convertKey(p256dh, 'prime256v1')); } catch { return false; }
  };
  const ok = url && endpoint.length <= 1024 && url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    PUSH_HOSTS.some((re) => re.test(url.hostname)) && auth?.length === 16 && p256dh?.length === 65 && p256dh[0] === 4 && onCurve();
  if (!ok) throw new HttpError(400, 'This browser gave a notification address we cannot use.');
  return { endpoint, keys: { p256dh: p256dh.toString('base64url'), auth: auth.toString('base64url') } };
}

export async function savePushSub(userId, sub) {
  const clean = parseSub(sub);
  const others = (await subsOf(userId)).filter((s) => s.endpoint !== clean.endpoint);
  await putJSON(file(userId), { subs: [{ ...clean, at: new Date().toISOString() }, ...others].slice(0, MAX_SUBS) }, { overwrite: true });
}

export async function dropPushSub(userId, endpoint) {
  const subs = await subsOf(userId);
  const left = subs.filter((s) => s.endpoint !== String(endpoint));
  if (left.length < subs.length) await putJSON(file(userId), { subs: left }, { overwrite: true });
}

// RFC 8291 section 3 + RFC 8188: one record, padding delimiter 0x02, the sender's public key as the header's keyid.
// salt and senderPrivateKey are only passed by the test (RFC 8291 section 5 example); normally both are fresh per message.
export function encryptPayload(plaintext, keys, { salt = randomBytes(16), senderPrivateKey } = {}) {
  const uaPublic = Buffer.from(keys.p256dh, 'base64url');
  const sender = createECDH('prime256v1');
  if (senderPrivateKey) sender.setPrivateKey(senderPrivateKey);
  else sender.generateKeys();
  const asPublic = sender.getPublicKey();
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = hkdfSync('sha256', sender.computeSecret(uaPublic), Buffer.from(keys.auth, 'base64url'), keyInfo, 32);
  const cek = hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12);
  const cipher = createCipheriv('aes-128-gcm', Buffer.from(cek), Buffer.from(nonce));
  const sealed = Buffer.concat([cipher.update(Buffer.concat([plaintext, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header[20] = asPublic.length;
  return Buffer.concat([header, asPublic, sealed]);
}

// RFC 8292: a JWT for this push service's origin, valid 12 h (the limit is 24 h), signed with the VAPID private key.
function vapidAuthorization(endpoint, { key, k }) {
  const part = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const claims = {
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: process.env.VAPID_SUBJECT || 'https://voicegift-one.vercel.app'
  };
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`;
  const signature = sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `vapid t=${unsigned}.${signature}, k=${k}`;
}

async function deliver(userId, { title, body, url } = {}, fetchImpl) {
  const v = vapid();
  const subs = v ? await subsOf(userId) : [];
  const payload = Buffer.from(JSON.stringify({ title: cleanText(title, 80), body: cleanText(body, 160), url: cleanText(url, 512) || '/' }));
  const gone = [];
  await Promise.all(subs.map(async (s) => {
    const host = new URL(s.endpoint).hostname;
    try {
      const res = await fetchImpl(s.endpoint, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(LIMIT_MS),
        headers: {
          TTL: '86400',
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          Authorization: vapidAuthorization(s.endpoint, v)
        },
        body: encryptPayload(payload, s.keys)
      });
      if (res.status === 404 || res.status === 410) gone.push(s.endpoint);
      else if (!res.ok) console.warn(`push: ${host} answered ${res.status}`);
    } catch (err) {
      console.warn(`push: ${host} failed: ${err.message}`);
    }
  }));
  for (const endpoint of gone) await dropPushSub(userId, endpoint);
}

// fetch is only passed by the test.
export async function notify(userId, message, { fetch: fetchImpl = globalThis.fetch } = {}) {
  let timer;
  const deadline = new Promise((resolve) => { timer = setTimeout(resolve, LIMIT_MS); });
  await Promise.race([deliver(userId, message, fetchImpl).catch((err) => console.warn('push:', err.message)), deadline]);
  clearTimeout(timer);
}
