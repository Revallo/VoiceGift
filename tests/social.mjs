// Usernames, friends and the inbox (lib/accounts.js, lib/social.js, api/account.js, api/manage.js): server only, no browser.
// Local only:  DEV_LOGIN=1 npm run dev   then   BASE=http://localhost:3000 node tests/social.mjs
// Prints "ERRORS none" when everything passed.
import assert from 'node:assert/strict';
const BASE = process.env.BASE || 'http://localhost:3000';
assert(['localhost', '127.0.0.1'].includes(new URL(BASE).hostname), 'Local development only.');
const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); };
const stamp = Date.now().toString(36);
const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

async function call(path, { cookie = '', method = 'GET', body, raw } = {}) {
  const headers = { cookie, ...(raw ? { 'content-type': 'application/octet-stream' } : body !== undefined && { 'content-type': 'application/json' }) };
  const r = await fetch(BASE + path, { method, headers, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, body: json, text };
}
const post = (path, body, cookie) => call(path, { method: 'POST', body, cookie });

// A dev-login account (the stand-in for Google): its cookie and what /api/account says about it.
async function account(local, name, domain = 'example.com') {
  const email = `${local}@${domain}`;
  const r = await fetch(`${BASE}/api/account`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'dev-login', email, name }) });
  assert.equal(r.status, 200, `dev login ${email}: ${r.status} (is the server running with DEV_LOGIN=1?)`);
  const cookie = (r.headers.getSetCookie?.() || [r.headers.get('set-cookie')]).map((c) => c.split(';')[0]).join('; ');
  return { cookie, email, name, user: (await r.json()).user };
}
const me = async (who) => (await call('/api/account?friends=1&inbox=1', { cookie: who.cookie })).body;
const usernamesOf = (list) => (list || []).map((p) => p.username);

// A short 16 kHz mono WAV (a soft tone), as in tests/e2e.mjs.
function wav(sec = 2) {
  const n = 16000 * sec;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / 16000) * 2 * Math.PI * 330) * 3000), 44 + i * 2);
  return b;
}

// ---------- usernames ----------
const ayu = await account(`twin${stamp}`, 'Ayu');
const twin = await account(`twin${stamp}`, 'Ayu Kedua', 'example.org'); // the same local part, another account
const citra = await account(`citra${stamp}`, 'Citra');
const dewi = await account(`dewi${stamp}`, 'Dewi');
const eko = await account(`eko${stamp}`, 'Eko');
const fajar = await account(`fajar${stamp}`, 'Fajar');
const all = [ayu, twin, citra, dewi, eko, fajar];

check(all.every((a) => USERNAME_RE.test(a.user.username || '')), `every new account has a username: ${all.map((a) => a.user.username)}`);
check(ayu.user.username === `twin${stamp}`, `the username comes from the email's local part: ${ayu.user.username}`);
check(twin.user.username !== ayu.user.username && /^\d{2,4}$/.test(twin.user.username.slice(`twin${stamp}`.length)),
  `the same local part gets digits added: ${twin.user.username} vs ${ayu.user.username}`);
check((await me(ayu)).user.username === ayu.user.username, 'GET /api/account returns the username');

// a new username: "@" and capitals are accepted and normalised; the old one is free again
const twinOld = twin.user.username;
let r = await call('/api/account', { method: 'PATCH', cookie: twin.cookie, body: { username: `@Kedua_${stamp.toUpperCase()}` } });
check(r.status === 200 && r.body.user.username === `kedua_${stamp}`, `changing a username: ${r.status} ${r.text}`);
twin.user.username = `kedua_${stamp}`;
check((await post('/api/account', { action: 'friend-add', who: '@' + twinOld }, citra.cookie)).status === 404, 'the old username finds no one');
check((await post('/api/account', { action: 'friend-add', who: '@' + twin.user.username }, citra.cookie)).status === 200, 'the new username finds them');
r = await call('/api/account', { method: 'PATCH', cookie: dewi.cookie, body: { username: twinOld } });
check(r.status === 200 && r.body.user.username === twinOld, `the old username is free again: ${r.status} ${r.text}`);
dewi.user.username = twinOld;
r = await call('/api/account', { method: 'PATCH', cookie: dewi.cookie, body: { username: ayu.user.username } });
check(r.status === 409 && r.body.error === 'That username is taken.', `a taken username gives 409: ${r.status} ${r.text}`);
check((await me(dewi)).user.username === twinOld, 'a refused change keeps the username');
r = await call('/api/account', { method: 'PATCH', cookie: ayu.cookie, body: { username: ayu.user.username } });
check(r.status === 200 && r.body.user.username === ayu.user.username, 'the same username again is fine');
for (const bad of ['ab', 'has space', 'x'.repeat(21), 'bad-dash', 'émile', '']) {
  r = await call('/api/account', { method: 'PATCH', cookie: ayu.cookie, body: { username: bad } });
  check(r.status === 400, `invalid username "${bad}": ${r.status}`);
}

// ---------- friends ----------
const add = (who, by) => post('/api/account', { action: 'friend-add', who }, by.cookie);
r = await add('@' + citra.user.username, ayu);
check(r.status === 200 && r.body.friend?.username === citra.user.username && r.body.friend?.name === 'Citra', `add by @username: ${r.status} ${r.text}`);
check(r.body?.friend && Object.keys(r.body.friend).sort().join() === 'name,username', `a friend is only { name, username }: ${r.text}`);
check((await add(dewi.user.username, ayu)).status === 200, 'add by bare username');
check((await add(eko.email.replace(/^e/, 'E'), ayu)).status === 200, 'add by email (any case)');
check((await add('@' + ayu.user.username, ayu)).status === 400, 'adding yourself is refused');
check((await add(`@nobody_${stamp}`, ayu)).status === 404, 'an unknown username gives 404');
check((await add(`nobody.${stamp}@example.com`, ayu)).status === 404, 'an unknown email gives 404');
check((await add('not a name!', ayu)).status === 400, 'neither a username nor an email gives 400');
check((await post('/api/account', { action: 'friend-add', who: '@' + citra.user.username })).status === 401, 'friend-add needs a login');

let ayuMe = await me(ayu);
check([citra, dewi, eko].every((f) => usernamesOf(ayuMe.friends).includes(f.user.username)), `Ayu's friends: ${JSON.stringify(ayuMe.friends)}`);
check(ayuMe.friends.map((f) => f.name).join() === [...ayuMe.friends.map((f) => f.name)].sort((a, b) => a.localeCompare(b)).join(), 'friends are sorted by name');
for (const who of [citra, dewi, eko]) check(usernamesOf((await me(who)).friends).includes(ayu.user.username), `${who.name} has Ayu as a friend too (mutual)`);
const friendsJson = JSON.stringify(ayuMe.friends);
check(ayuMe.friends.every((f) => Object.keys(f).sort().join() === 'name,username') && !/@|example\.|"id"|email/.test(friendsJson), `friends never hold an email or id: ${friendsJson}`);

check((await post('/api/account', { action: 'friend-remove', username: dewi.user.username }, ayu.cookie)).status === 200, 'friend-remove');
check(!usernamesOf((await me(ayu)).friends).includes(dewi.user.username), 'removed from my friends');
check(!usernamesOf((await me(dewi)).friends).includes(ayu.user.username), 'and I am removed from theirs');

// ---------- invites ----------
const gift = await call('/api/gifts', { method: 'POST', cookie: ayu.cookie, body: { recipient: 'Fajar', organizer: 'Ayu', occasion: 'birthday', verifyPin: '1234', cake: { family: 'cake', shape: 'classic' } } });
assert.equal(gift.status, 201, 'could not make the test gift: ' + gift.text);
const { slug, manageKey } = gift.body;
const manage = (body, who) => post('/api/manage', { slug, key: manageKey, ...body }, who?.cookie);
const itemsFor = async (who, kind, s = slug) => ((await me(who)).inbox || []).filter((i) => i.kind === kind && i.slug === s);

check((await manage({ action: 'invite', to: ['@' + citra.user.username] })).status === 401, 'invite needs a login');
check((await manage({ action: 'invite', to: [] }, ayu)).status === 400, 'an empty invite gives 400');
check((await manage({ action: 'invite', to: Array(21).fill('@' + citra.user.username) }, ayu)).status === 400, 'more than 20 gives 400');
r = await manage({ action: 'invite', to: ['@' + citra.user.username, `nobody_${stamp}`, eko.email, '@' + ayu.user.username, citra.user.username] }, ayu);
check(r.status === 200 && r.body.ok, `invite: ${r.status} ${r.text}`);
check(usernamesOf(r.body?.invited).sort().join() === [citra.user.username, eko.user.username].sort().join(), `invited = Citra + Eko, yourself and doubles skipped: ${JSON.stringify(r.body?.invited)}`);
check(r.body?.failed?.length === 1 && r.body.failed[0].who === `nobody_${stamp}` && r.body.failed[0].error === 'No one here with that username.', `a bad name lands in failed: ${JSON.stringify(r.body?.failed)}`);
const [invite] = await itemsFor(citra, 'invite');
check(invite && invite.from?.username === ayu.user.username && invite.from?.name === 'Ayu' && invite.recipient === 'Fajar' && invite.occasion === 'birthday' && invite.cake?.family === 'cake' && invite.at,
  `Citra's inbox has the invite: ${JSON.stringify(invite)}`);
check(invite && !('k' in invite) && !('pin' in invite) && Object.keys(invite.from).sort().join() === 'name,username', `an invite carries no key, PIN, email or id: ${JSON.stringify(invite)}`);

// saving a caption (the real upload flow) takes the invite off Citra's home
const rec = await call(`/api/message?slug=${slug}&name=Citra&consent=1`, { method: 'POST', cookie: citra.cookie, raw: wav() });
check(rec.status === 201, `Citra records: ${rec.status} ${rec.text}`);
r = await call('/api/message', { method: 'PATCH', body: { slug, id: rec.body?.id, token: rec.body?.token, text: 'Selamat ulang tahun, Fajar!' } });
check(r.status === 200, `Citra saves her caption: ${r.status} ${r.text}`);
check(!(await itemsFor(citra, 'invite')).length, 'saving the caption removed the invite');
check((await itemsFor(eko, 'invite')).length === 1, 'Eko still has his invite');
check((await post('/api/account', { action: 'inbox-dismiss', kind: 'invite', slug }, eko.cookie)).status === 200 && !(await itemsFor(eko, 'invite')).length, 'inbox-dismiss removes it');

// ---------- send-to ----------
const reveal = (who, k, pin) => call(`/api/reveal?slug=${slug}&k=${k}&pin=${pin}`, { cookie: who.cookie });
check((await manage({ action: 'send-to', to: '@' + fajar.user.username })).status === 401, 'send-to needs a login');
r = await manage({ action: 'send-to', to: '@' + ayu.user.username }, ayu);
check(r.status === 400 && r.body.error === 'You can’t send your own gift to yourself.', `self-send is refused: ${r.status} ${r.text}`);
check((await manage({ action: 'send-to', to: '@' + ayu.user.username }, dewi)).status === 400, 'a co-organizer cannot send it to its owner');
r = await manage({ action: 'send-to', to: '@' + fajar.user.username }, ayu);
check(r.status === 200 && r.body.ok && r.body.sentTo?.username === fajar.user.username && Object.keys(r.body.sentTo).sort().join() === 'name,username', `send-to: ${r.status} ${r.text}`);
let [sent] = await itemsFor(fajar, 'gift');
check(sent && /^[a-z0-9]{6,}$/.test(sent.k || '') && sent.pin === '1234' && sent.from?.username === ayu.user.username, `Fajar's inbox has the gift with k + pin: ${JSON.stringify(sent)}`);
r = await reveal(fajar, sent?.k, sent?.pin);
check(r.status === 200 && r.body.messages?.some((m) => m.sender === 'Citra'), `k + pin from the inbox open the gift for Fajar: ${r.status} ${r.text.slice(0, 200)}`);
check((await reveal(ayu, sent?.k, sent?.pin)).status === 403, 'the organizer still gets 403');
check(usernamesOf((await me(fajar)).friends).includes(ayu.user.username), 'send-to made them friends');

let m = await call(`/api/manage?slug=${slug}&key=${manageKey}`);
check(m.body?.status?.sentTo?.username === fajar.user.username && m.body.status.sentTo.name === 'Fajar' && m.body.status.sentAt, `manage GET has status.sentTo: ${JSON.stringify(m.body?.status)}`);
const pub = await call(`/api/gift?slug=${slug}`);
check(pub.status === 200 && !pub.text.includes('sentToId') && !pub.text.includes('sentTo'), `GET /api/gift has no sentTo / sentToId: ${pub.text.slice(0, 300)}`);
check(!m.text.includes('sentToId'), 'manage GET has no sentToId');

// a new PIN reaches the item on Fajar's home
check((await manage({ action: 'update-delivery', verifyPin: '4321' }, ayu)).status === 200, 'update-delivery');
[sent] = await itemsFor(fajar, 'gift');
check(sent?.pin === '4321', `the inbox item has the new PIN: ${sent?.pin}`);
check((await reveal(fajar, sent?.k, '1234')).status === 403 && (await reveal(fajar, sent?.k, sent?.pin)).status === 200, 'the old PIN no longer opens it, the new one does');

// sent to someone else: it leaves Fajar's home
r = await manage({ action: 'send-to', to: eko.email }, ayu);
check(r.status === 200 && r.body.sentTo?.username === eko.user.username, `send-to a second person: ${r.status} ${r.text}`);
check(!(await itemsFor(fajar, 'gift')).length && (await itemsFor(eko, 'gift')).length === 1, 'the gift moved from Fajar to Eko');
m = await call(`/api/manage?slug=${slug}&key=${manageKey}`);
check(m.body?.status?.sentTo?.username === eko.user.username, 'status.sentTo is the second person');

// ---------- a deleted gift leaves every inbox ----------
const other = await call('/api/gifts', { method: 'POST', cookie: ayu.cookie, body: { recipient: 'Gita', organizer: 'Ayu', occasion: 'wedding', cake: { family: 'lanterns' } } });
check((await post('/api/manage', { slug: other.body?.slug, key: other.body?.manageKey, action: 'invite', to: ['@' + eko.user.username] }, ayu.cookie)).status === 200, 'a second gift invites Eko');
check((await manage({ action: 'delete-gift' }, ayu)).status === 200, 'delete-gift');
const ekoInbox = (await me(eko)).inbox || [];
check(!ekoInbox.some((i) => i.slug === slug), `the deleted gift is off Eko's inbox: ${JSON.stringify(ekoInbox.map((i) => [i.kind, i.slug]))}`);
check(ekoInbox.some((i) => i.kind === 'invite' && i.slug === other.body?.slug), 'the other gift\'s invite stays');
await post('/api/manage', { slug: other.body?.slug, key: other.body?.manageKey, action: 'delete-gift' }, ayu.cookie);

// logged out: no friends or inbox
const anon = await call('/api/account?friends=1&inbox=1');
check(anon.body?.user === null && !('friends' in anon.body) && !('inbox' in anon.body), 'logged out: nothing about friends');

console.log('ERRORS', errors.length ? '\n' + errors.join('\n') : 'none');
process.exit(errors.length ? 1 : 0);
