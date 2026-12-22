// The 2026-12-22 audit's server rules, against a local dev server (DEV_LOGIN=1, a few seconds, no browser):
//   BASE=http://localhost:3000 node tests/audit.mjs      must print ERRORS none
// A gift made without a PIN gets a random one; a PIN that is not four digits is refused; wrong PINs are counted (8 an
// hour per account and gift, then nothing opens, also not through audio or the thank-you); cake and item keys are plain
// strings of the lists; a gift saved before its name moves to a slug with the name. The counter itself: tests/pin.mjs.
const BASE = process.env.BASE || 'http://localhost:3000';
const run = Date.now().toString(36);
let errors = 0;
const check = (ok, what) => { console.log(ok ? 'ok   ' : 'FAIL ', what); if (!ok) errors++; };

async function call(path, { method = 'GET', cookie, body, raw } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (raw) headers['content-type'] = 'application/octet-stream';
  const res = await fetch(BASE + path, { method, headers, body: raw || (body !== undefined ? JSON.stringify(body) : undefined) });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, body: json, text, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}
async function login(name) {
  const r = await call('/api/account', { method: 'POST', body: { action: 'dev-login', email: `${name}.${run}@example.com`, name } });
  if (r.status !== 200) throw new Error(`login ${name}: ${r.status} ${r.text}`);
  return r.cookie;
}
const reveal = (cookie, slug, k, pin) => call(`/api/reveal?${new URLSearchParams({ slug, k, pin })}`, { cookie });

const ayu = await login('ayu'), budi = await login('budi'), cici = await login('cici');

// ---- a gift made without a PIN gets a random one, never "1234" by default
const pins = [];
let gift, manage;
for (let i = 0; i < 3; i++) {
  gift = (await call('/api/gifts', { method: 'POST', cookie: ayu, body: { recipient: 'Dimas', organizer: 'Ayu', occasion: 'birthday', cake: { family: 'cake', flavor: ['rose'], shape: 'constructor', font: ['script'], accent: ['x'] } } })).body;
  manage = (await call(`/api/manage?slug=${gift.slug}&key=${gift.manageKey}`, { cookie: ayu })).body;
  pins.push(manage.gift.verifyPin);
}
check(pins.every((p) => /^\d{4}$/.test(p)) && new Set(pins).size > 1, `no PIN sent: a random one each time (${pins.join(', ')})`);
const c = manage.gift.cake;
check(c.flavor === 'strawberry' && c.shape === '' && c.font === '' && c.accent === '', `cake keys are plain strings of the lists: ${JSON.stringify({ flavor: c.flavor, shape: c.shape, font: c.font, accent: c.accent })}`);

// ---- a PIN that is not four digits is refused, not turned into 1234
const { slug, manageKey: key, openKey: k } = gift;
const pin = manage.gift.verifyPin;
let r = await call('/api/manage', { method: 'POST', body: { slug, key, action: 'update-delivery', verifyPin: '12' } });
check(r.status === 400 && (await call(`/api/manage?slug=${slug}&key=${key}`)).body.gift.verifyPin === pin, `update-delivery "12": ${r.status}, the PIN stays`);
r = await call('/api/manage', { method: 'POST', body: { slug, key, action: 'update-delivery' } });
check(r.status === 400, `update-delivery without a PIN: ${r.status}`);

// ---- wrong PINs are counted: 8 an hour per account on a gift, then nothing gets in, right or wrong
const wrong = pin === '0000' ? '0001' : '0000';
check((await reveal(budi, slug, k, '')).status === 403, 'the link without a PIN: 403, and it costs no try');
const tries = [];
for (let i = 0; i < 8; i++) tries.push((await reveal(budi, slug, k, wrong)).status);
check(tries.every((s) => s === 403), `8 wrong PINs: ${tries.join(' ')}`);
r = await reveal(budi, slug, k, pin);
check(r.status === 429, `the 9th try, with the right PIN: ${r.status} ${r.body?.error}`);
r = await reveal(budi, slug, k, wrong);
check(r.status === 429, `and a wrong one: ${r.status}`);
r = await call('/api/reveal', { method: 'POST', cookie: budi, body: { slug, k, pin, text: 'thanks' } });
check(r.status === 429, `the thank-you is no way round it: ${r.status}`);
r = await call(`/api/thanks?${new URLSearchParams({ slug, k, pin, consent: '1', live: '1' })}`, { method: 'POST', cookie: budi });
check(r.status === 429, `nor the thank-you recorder: ${r.status}`);

// ---- someone else with the right PIN is not locked out by Budi's guesses
r = await reveal(cici, slug, k, pin);
check(r.status === 200, `another account, right PIN: ${r.status}`);
for (let i = 0; i < 12; i++) r = await reveal(cici, slug, k, pin);
check(r.status === 200, `opening it again and again never uses the tries up: ${r.status}`);
r = await reveal(ayu, slug, k, pin);
check(r.status === 403, `the organizer still can't open it: ${r.status}`);
const pub = (await call(`/api/gift?slug=${slug}`)).body.gift;
check(!('pinOk' in pub) && !('openedBy' in pub) && !('verifyPin' in pub), 'who opened it is not in the public gift');

// ---- a new PIN: the one who opened it before is counted again, the right new PIN opens
r = await call('/api/manage', { method: 'POST', body: { slug, key, action: 'update-delivery', verifyPin: pin === '7391' ? '7392' : '7391' } });
const pin2 = pin === '7391' ? '7392' : '7391';
check(r.status === 200 && (await reveal(cici, slug, k, pin)).status === 403 && (await reveal(cici, slug, k, pin2)).status === 200, 'after a new PIN: the old one is wrong, the new one opens');

// ---- a friend's item: keys are plain strings (an array is not kept)
const sec = 2, rate = 16000, data = Buffer.alloc(sec * rate * 2);
for (let i = 0; i < sec * rate; i++) data.writeInt16LE(Math.round(Math.sin(i / 12) * 9000), i * 2);
const head = Buffer.alloc(44);
head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16);
head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28);
head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
const up = await call(`/api/message?${new URLSearchParams({ slug, name: 'Budi', consent: '1' })}`, { method: 'POST', cookie: budi, raw: Buffer.concat([head, data]) });
check(up.status === 201, `a voice uploads: ${up.status} ${up.text.slice(0, 120)}`);
r = await call('/api/message', { method: 'PATCH', body: { slug, id: up.body.id, token: up.body.token, text: 'Selamat ulang tahun', flower: { type: ['tulip'], color: ['gold'] }, lantern: { color: ['blue'] } } });
const look = (await call(`/api/manage?slug=${slug}&key=${key}`)).body.messages.find((m) => m.id === up.body.id);
check(r.status === 200 && look.flower.type === 'round' && look.flower.color === 'pink' && look.lantern.color === 'gold', `an item's keys given as arrays fall back: ${JSON.stringify({ flower: look.flower, lantern: look.lantern })}`);
r = await call('/api/message', { method: 'PATCH', body: { slug, id: up.body.id, token: up.body.token, text: 'Selamat ulang tahun', flower: { type: 'tulip', color: 'gold' } } });
const look2 = (await call(`/api/manage?slug=${slug}&key=${key}`)).body.messages.find((m) => m.id === up.body.id);
check(look2.flower.type === 'tulip' && look2.flower.color === 'gold', `a real pick is kept: ${JSON.stringify(look2.flower)}`);
// the recipient's page still plays it (audio goes through the counted check too)
r = await call(`/api/audio?${new URLSearchParams({ slug, id: up.body.id, k, pin: pin2 })}`, { cookie: cici });
check(r.status === 200, `the recipient plays the voice: ${r.status}`);
r = await call(`/api/audio?${new URLSearchParams({ slug, id: up.body.id, k, pin: wrong })}`, { cookie: budi });
check(r.status === 429, `a locked account gets no voice either: ${r.status}`);
r = await call(`/api/audio?${new URLSearchParams({ slug, id: up.body.id, token: up.body.token })}`);
check(r.status === 200, `the speaker still hears their own (token): ${r.status}`);

// ---- a gift saved before its name was typed moves to a slug with the name, and the old one is gone
const draft = (await call('/api/gifts', { method: 'POST', cookie: ayu, body: { draft: true, recipient: '', organizer: '', occasion: 'birthday', cake: { family: 'cake' } } })).body;
r = await call('/api/gifts', { method: 'PATCH', body: { slug: draft.slug, key: draft.manageKey, done: true, recipient: 'Sari', organizer: 'Ayu', occasion: 'birthday', cake: { family: 'cake' } } });
const moved = r.body?.slug;
check(/^gift-/.test(draft.slug) && /^sari-/.test(moved || ''), `draft ${draft.slug} → ${moved}`);
check((await call(`/api/gift?slug=${draft.slug}`)).status === 404 && (await call(`/api/manage?slug=${moved}&key=${draft.manageKey}`)).body?.gift?.slug === moved, 'the old slug is gone, the new one has the gift (its own slug inside)');
const mine = (await call('/api/account?gifts=1', { cookie: ayu })).body.gifts.map((g) => g.slug);
check(mine.includes(moved) && !mine.includes(draft.slug), 'the account lists the new slug only');

console.log(errors ? `ERRORS ${errors}` : 'ERRORS none');
process.exit(errors ? 1 : 0);
