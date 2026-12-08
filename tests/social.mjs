// Usernames, friends and the inbox (lib/accounts.js, lib/social.js, api/account.js, api/manage.js): server only, no browser.
// Also: invites and gifts waiting for a Gmail with no account, the invited list + Remind, Block, and push on / off.
// Local only:  DEV_LOGIN=1 npm run dev   then   BASE=http://localhost:3000 node tests/social.mjs
// Prints "ERRORS none" when everything passed.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
r = await add(`nobody.${stamp}@example.com`, ayu);
check(r.status === 200 && JSON.stringify(r.body) === '{"waiting":true}', `an email with no account waits, and is not sent back: ${r.status} ${r.text}`);
check((await add('not a name!', ayu)).status === 400, 'neither a username nor an email gives 400');
check((await post('/api/account', { action: 'friend-add', who: '@' + citra.user.username })).status === 401, 'friend-add needs a login');

// the person added is told: one "friend" item on their home, however often they are added
const friendCards = async (who, from) => ((await me(who)).inbox || []).filter((i) => i.kind === 'friend' && (!from || i.from?.username === from.user.username));
let [card] = await friendCards(citra, ayu);
check(card && card.from.name === 'Ayu' && card.at && Object.keys(card).sort().join() === 'at,from,kind' && Object.keys(card.from).sort().join() === 'name,username',
  `Citra's inbox says Ayu added her, only { kind, from, at }: ${JSON.stringify(card)}`);
await add('@' + citra.user.username, ayu);
check((await friendCards(citra, ayu)).length === 1, 'adding again adds no second card');
check(!(await friendCards(ayu)).length, 'the adder gets no card');
check((await add('@' + ayu.user.username, citra)).status === 200 && !(await friendCards(ayu)).length, 'adding back someone who is a friend already tells nobody');
check((await post('/api/account', { action: 'inbox-dismiss', kind: 'friend', username: twin.user.username }, citra.cookie)).status === 200 && (await friendCards(citra, ayu)).length === 1, 'dismissing another person\'s card leaves Ayu\'s');
check((await post('/api/account', { action: 'inbox-dismiss', kind: 'friend', username: '@' + ayu.user.username }, citra.cookie)).status === 200 && !(await friendCards(citra, ayu)).length, 'inbox-dismiss { kind: friend, username } removes it');
check((await friendCards(dewi, ayu)).length === 1 && (await friendCards(eko, ayu)).length === 1, 'Dewi and Eko were told too');

let ayuMe = await me(ayu);
check([citra, dewi, eko].every((f) => usernamesOf(ayuMe.friends).includes(f.user.username)), `Ayu's friends: ${JSON.stringify(ayuMe.friends)}`);
check(ayuMe.friends.map((f) => f.name).join() === [...ayuMe.friends.map((f) => f.name)].sort((a, b) => a.localeCompare(b)).join(), 'friends are sorted by name');
for (const who of [citra, dewi, eko]) check(usernamesOf((await me(who)).friends).includes(ayu.user.username), `${who.name} has Ayu as a friend too (mutual)`);
const friendsJson = JSON.stringify(ayuMe.friends);
check(ayuMe.friends.every((f) => Object.keys(f).sort().join() === 'name,username') && !/@|example\.|"id"|email/.test(friendsJson), `friends never hold an email or id: ${friendsJson}`);

check((await post('/api/account', { action: 'friend-remove', username: dewi.user.username }, ayu.cookie)).status === 200, 'friend-remove');
check(!usernamesOf((await me(ayu)).friends).includes(dewi.user.username), 'removed from my friends');
check(!usernamesOf((await me(dewi)).friends).includes(ayu.user.username), 'and I am removed from theirs');
check(!(await friendCards(dewi, ayu)).length, 'the "added you" card left with the friendship');
// a name that finds no one answers like any other: no free test of which usernames exist
for (const action of ['friend-remove', 'block', 'unblock']) {
  r = await post('/api/account', { action, username: `nobody_${stamp}` }, ayu.cookie);
  check(r.status === 200 && r.body.ok, `${action} of an unknown username answers ok: ${r.status} ${r.text}`);
}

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
check(r.body?.failed?.length === 2 && r.body.failed[0].who === `nobody_${stamp}` && r.body.failed[0].error === 'No one here with that username.', `a bad name lands in failed: ${JSON.stringify(r.body?.failed)}`);
check(r.body?.failed?.[1]?.who === '@' + ayu.user.username && r.body.failed[1].error === 'That’s you.', `your own name says so: ${JSON.stringify(r.body?.failed)}`);
check(r.body?.invited?.every((p) => p.recorded === false && Object.keys(p).sort().join() === 'name,recorded,username'), `an invited person is name, username, recorded: ${JSON.stringify(r.body?.invited)}`);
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
// Dewi came by the link (never invited in the app, not a friend): her first saved voice makes her and the owner friends
check(!usernamesOf((await me(ayu)).friends).includes(dewi.user.username), 'Dewi is not Ayu\'s friend before she records');
const recD = await call(`/api/message?slug=${slug}&name=Dewi&consent=1`, { method: 'POST', cookie: dewi.cookie, raw: wav() });
check(usernamesOf((await me(ayu)).friends).includes(dewi.user.username) === false, 'an unsaved recording makes no friends');
r = await call('/api/message', { method: 'PATCH', body: { slug, id: recD.body?.id, token: recD.body?.token, text: 'Selamat ya, Fajar!' } });
check(r.status === 200 && usernamesOf((await me(ayu)).friends).includes(dewi.user.username) && usernamesOf((await me(dewi)).friends).includes(ayu.user.username),
  `a voice saved on Ayu's gift makes Dewi and Ayu friends both ways: ${r.status}`);
check(!(await friendCards(dewi, ayu)).length && !(await friendCards(ayu, dewi)).length, 'and no "added you" card for either');
check((await itemsFor(eko, 'invite')).length === 1, 'Eko still has his invite');
check((await post('/api/account', { action: 'inbox-dismiss', kind: 'invite', slug }, eko.cookie)).status === 200 && !(await itemsFor(eko, 'invite')).length, 'inbox-dismiss removes it');

// ---------- the server remembers who was invited; the organizer can remind them ----------
let board = (await call(`/api/manage?slug=${slug}&key=${manageKey}`)).body;
const invitedAs = (u) => board?.invited?.find((p) => p.username === u.user.username);
check(invitedAs(citra)?.recorded === true && invitedAs(eko)?.recorded === false && invitedAs(eko).remindedAt === null && board.invited.length === 2,
  `manage GET lists who was invited and who recorded: ${JSON.stringify(board?.invited)}`);
check(board.invited.every((p) => Object.keys(p).sort().join() === 'name,recorded,remindedAt,username') && !board.invitedPending.length, `invited is only name, username, recorded, remindedAt: ${JSON.stringify(board.invited)}`);
check(!(await call(`/api/gift?slug=${slug}`)).text.includes('invited'), 'GET /api/gift never lists who was invited');
// Dewi's voice is on the gift already (she came by the link): inviting her ticks her, but nothing lands on her home
r = await manage({ action: 'invite', to: ['@' + dewi.user.username] }, ayu);
check(r.status === 200 && r.body.invited?.[0]?.username === dewi.user.username && r.body.invited[0].recorded === true, `inviting someone who recorded says so: ${r.status} ${r.text}`);
check(!(await itemsFor(dewi, 'invite')).length, 'and no invite lands on her home');
board = (await call(`/api/manage?slug=${slug}&key=${manageKey}`)).body;
check(invitedAs(dewi)?.recorded === true, `she is listed as invited and recorded: ${JSON.stringify(board?.invited)}`);
const remind = (u, who = ayu) => manage({ action: 'remind', to: u }, who);
check((await manage({ action: 'remind', to: eko.user.username })).status === 401, 'remind needs a login');
check((await remind(citra.user.username)).status === 409, 'Citra recorded already: 409');
check((await remind(fajar.user.username)).status === 404 && (await remind(`nobody_${stamp}`)).status === 404, 'not invited: 404');
r = await remind('@' + eko.user.username);
check(r.status === 200 && r.body.remindedAt, `remind Eko: ${r.status} ${r.text}`);
const [reminded] = await itemsFor(eko, 'invite');
check(reminded && Date.parse(reminded.at) > Date.parse(invite.at) && reminded.from?.username === ayu.user.username, `the invite is back on Eko's home with a new at: ${JSON.stringify(reminded)}`);
check((await remind(eko.user.username)).status === 429, 'a second reminder the same day: 429');
r = await manage({ action: 'invite', to: ['@' + eko.user.username] }, ayu);
check(r.status === 200 && r.body.invited?.[0]?.username === eko.user.username && (await itemsFor(eko, 'invite'))[0]?.at === reminded?.at, 'inviting someone invited already changes nothing');
board = (await call(`/api/manage?slug=${slug}&key=${manageKey}`)).body;
check(Boolean(invitedAs(eko)?.remindedAt), `manage GET has remindedAt: ${JSON.stringify(invitedAs(eko))}`);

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
const sentAt = sent?.at;
[sent] = await itemsFor(fajar, 'gift');
check(sent?.pin === '4321', `the inbox item has the new PIN: ${sent?.pin}`);
check(sent?.at === sentAt, `and keeps its time, so home shows no new pop-up: ${sentAt} → ${sent?.at}`);
// an edit never changes the PIN (an edit page loaded before the change would put the old one back)
r = await call('/api/gifts', { method: 'PATCH', body: { slug, key: manageKey, recipient: 'Fajar', organizer: 'Ayu', occasion: 'birthday', verifyPin: '9999', cake: { family: 'cake', shape: 'classic' } } });
check(r.status === 200 && (await call(`/api/manage?slug=${slug}&key=${manageKey}`)).body?.gift?.verifyPin === '4321', `PATCH /api/gifts leaves the PIN alone: ${r.status} ${r.text}`);
check((await itemsFor(fajar, 'gift'))[0]?.pin === '4321' && (await reveal(fajar, sent?.k, '9999')).status === 403, 'the recipient\'s card still has the right PIN');
check((await reveal(fajar, sent?.k, '1234')).status === 403 && (await reveal(fajar, sent?.k, sent?.pin)).status === 200, 'the old PIN no longer opens it, the new one does');
// Fajar thanks everyone in words: Citra gets the note (and a notification, when she turned them on)
r = await post('/api/reveal', { slug, k: sent?.k, pin: sent?.pin, text: 'Terima kasih semuanya!' }, fajar.cookie);
check(r.status === 200 && r.body.sent === 2, `Fajar's thank-you: ${r.status} ${r.text}`);
check(((await call('/api/account?thanks=1', { cookie: citra.cookie })).body?.thanks || []).some((n) => n.slug === slug), 'Citra has the thank-you note');

// sent to someone else: it leaves Fajar's home
r = await manage({ action: 'send-to', to: eko.email }, ayu);
check(r.status === 200 && r.body.sentTo?.username === eko.user.username, `send-to a second person: ${r.status} ${r.text}`);
check(!(await itemsFor(fajar, 'gift')).length && (await itemsFor(eko, 'gift')).length === 1, 'the gift moved from Fajar to Eko');
m = await call(`/api/manage?slug=${slug}&key=${manageKey}`);
check(m.body?.status?.sentTo?.username === eko.user.username, 'status.sentTo is the second person');
// what Fajar still holds (key + PIN from his card) no longer opens it: a new PIN, and his account is refused
const [ekoGift] = await itemsFor(eko, 'gift');
check(r.body.pinChanged === true && /^\d{4}$/.test(ekoGift?.pin || '') && ekoGift.pin !== '4321' && m.body?.gift?.verifyPin === ekoGift.pin && ekoGift.k === sent?.k,
  `sent to a second person: a new PIN, the same link: ${r.text} ${ekoGift?.pin} ${m.body?.gift?.verifyPin}`);
check((await reveal(fajar, sent?.k, sent?.pin)).status === 403, 'the first person\'s key + PIN no longer open the gift');
check((await reveal(fajar, sent?.k, ekoGift?.pin)).status === 403 && (await reveal(eko, ekoGift?.k, ekoGift?.pin)).status === 200, 'even with the new PIN his account is refused; Eko opens it');
check((await post('/api/reveal', { slug, k: sent?.k, pin: ekoGift?.pin, text: 'x' }, fajar.cookie)).status === 403, 'and he cannot send the thank-you');
// the organizer's page gets the new PIN with the answer, so its Send sheet never copies the old one
check(r.body.pin === ekoGift?.pin, `send-to answers the new PIN: ${r.text}`);
// a right and a wrong PIN answer the same to Fajar (else he could try 0000-9999 for the new one), and the voices and the thank-you recorder are closed to him too
const wrongPin = ekoGift?.pin === '0000' ? '0001' : '0000';
const [fRight, fWrong] = [await reveal(fajar, sent?.k, ekoGift?.pin), await reveal(fajar, sent?.k, wrongPin)];
check(fWrong.status === 403 && fWrong.text === fRight.text && /someone else/.test(fWrong.text), `taken back: the same answer whatever the PIN: ${fRight.text} vs ${fWrong.text}`);
check((await call(`/api/audio?slug=${slug}&id=${rec.body?.id}&k=${sent?.k}&pin=${ekoGift?.pin}`, { cookie: fajar.cookie })).status === 403, 'taken back: no voice with the new PIN');
check((await call(`/api/audio?slug=${slug}&id=${rec.body?.id}&k=${ekoGift?.k}&pin=${ekoGift?.pin}`, { cookie: eko.cookie })).status === 200, 'Eko hears the voice');
check((await call(`/api/thanks?slug=${slug}&k=${sent?.k}&pin=${ekoGift?.pin}&consent=1`, { method: 'POST', cookie: fajar.cookie, raw: wav() })).status === 403, 'taken back: no thank-you voice');
// Eko was invited to record (not yet recorded): the gift is his now, so the invite goes and he can't be invited again
check(!(await itemsFor(eko, 'invite')).length && !m.body?.invited?.some((p) => p.username === eko.user.username), `send-to took Eko's invite away: ${JSON.stringify(m.body?.invited)}`);
check((await remind(eko.user.username)).status === 404, 'no reminder for the recipient');
r = await manage({ action: 'invite', to: ['@' + eko.user.username] }, ayu);
check(r.status === 200 && !r.body.invited.length && r.body.failed?.[0]?.error === 'This gift is for them.' && !(await itemsFor(eko, 'invite')).length, `the recipient can't be invited to record: ${r.text}`);

// ---------- a Gmail with no account yet: the invite and the gift wait for their first login ----------
const newEmail = `new${stamp}@example.net`;
r = await manage({ action: 'invite', to: [newEmail.toUpperCase()] }, ayu);
check(r.status === 200 && !r.body.invited?.length && !r.body.failed?.length && r.body.waiting?.join() === newEmail, `an invite to a new Gmail waits: ${r.status} ${r.text}`);
const toEmail = `rani${stamp}@example.net`; // the recipient-to-be: invited first, by mistake
r = await manage({ action: 'invite', to: [toEmail] }, ayu);
check(r.status === 200 && r.body.waiting?.join() === toEmail, `a second waiting invite: ${r.status} ${r.text}`);
r = await manage({ action: 'send-to', to: toEmail }, ayu);
check(r.status === 200 && r.body.sentTo?.pending === true && r.body.sentTo.email === toEmail, `send-to a new Gmail waits: ${r.status} ${r.text}`);
check(!(await itemsFor(eko, 'gift')).length, 'sent to the new Gmail: it left Eko\'s home');
r = await manage({ action: 'invite', to: [toEmail] }, ayu);
check(r.status === 200 && !r.body.waiting.length && r.body.failed?.[0]?.error === 'This gift is for them.', `the Gmail the gift waits for can't be invited: ${r.text}`);
m = await call(`/api/manage?slug=${slug}&key=${manageKey}`, { cookie: ayu.cookie });
check(m.body?.status?.sentTo?.pending === true && m.body.status.sentTo.email === toEmail && m.body.invitedPending?.join() === newEmail, `the gift's owner sees who it waits for: ${JSON.stringify([m.body?.status, m.body?.invitedPending])}`);
m = await call(`/api/manage?slug=${slug}&key=${manageKey}`); // the key alone (a co-organizer's link): the address is masked
check(m.body?.status?.sentTo?.pending === true && !m.text.includes(newEmail) && !m.text.includes(toEmail) && m.body.status.sentTo.email.startsWith('ra•••@') && m.body.invitedPending?.[0]?.startsWith('ne•••@'), `the key alone never shows a typed Gmail whole: ${JSON.stringify([m.body?.status, m.body?.invitedPending])}`);
r = await manage({ action: 'invite', to: [newEmail] }, ayu); // inviting the same waiting Gmail again still answers "waiting"
check(r.status === 200 && r.body.waiting?.join() === newEmail && !r.body.failed?.length, `a second invite to a waiting Gmail: ${r.status} ${r.text}`);
check(!(await call(`/api/gift?slug=${slug}`)).text.includes(newEmail), 'GET /api/gift never shows the waiting email');
check((await manage({ action: 'update-delivery', verifyPin: '5678' }, ayu)).status === 200, 'a new PIN while it waits');
check((await manage({ action: 'send-to', to: `nobody_${stamp}` }, ayu)).status === 404, 'an unknown username still fails');

const newbie = await account(`new${stamp}`, 'Nadia', 'example.net'); // their first login
let nadia = await me(newbie);
const [waitedInvite] = nadia.inbox.filter((i) => i.kind === 'invite' && i.slug === slug);
check(waitedInvite?.from?.username === ayu.user.username && !('fromId' in waitedInvite), `the invite waited for Nadia: ${JSON.stringify(waitedInvite)}`);
check(usernamesOf(nadia.friends).includes(ayu.user.username) && usernamesOf((await me(ayu)).friends).includes(newbie.user.username), 'Nadia and Ayu are friends both ways');
const rani = await account(`rani${stamp}`, 'Rani', 'example.net'); // the recipient's first login
const raniInbox = ((await me(rani)).inbox || []).filter((i) => i.slug === slug);
const [waitedGift] = raniInbox;
check(raniInbox.length === 1 && waitedGift.kind === 'gift' && waitedGift.pin === '5678' && waitedGift.k && waitedGift.from?.username === ayu.user.username, `only the gift waited for Rani, with today's PIN: ${JSON.stringify(raniInbox)}`);
m = await call(`/api/manage?slug=${slug}&key=${manageKey}`);
check(m.body?.status?.sentTo?.username === rani.user.username && !('email' in m.body.status.sentTo), `status.sentTo is Rani now: ${JSON.stringify(m.body?.status)}`);
check(m.body?.invited?.some((p) => p.username === newbie.user.username) && !m.body.invited.some((p) => p.username === rani.user.username) && !m.body.invitedPending?.length, `the waiting invite became Nadia's: ${JSON.stringify([m.body?.invited, m.body?.invitedPending])}`);
check((await reveal(rani, waitedGift?.k, waitedGift?.pin)).status === 200, 'Rani opens the gift with what waited for her');
await account(`new${stamp}`, 'Nadia', 'example.net'); // a second login changes nothing
nadia = await me(newbie);
check(nadia.inbox.filter((i) => i.slug === slug).length === 1, `a second login adds nothing: ${JSON.stringify(nadia.inbox.map((i) => [i.kind, i.slug]))}`);

// a gift that waited, then went to someone else, is not handed over at login
const lateEmail = `late${stamp}@example.net`;
check((await manage({ action: 'send-to', to: lateEmail }, ayu)).status === 200, 'send-to a second new Gmail');
check(!(await itemsFor(rani, 'gift')).length, 'it left Rani\'s home');
check((await reveal(rani, waitedGift?.k, waitedGift?.pin)).status === 403, 'and what she held no longer opens it');
check((await manage({ action: 'send-to', to: '@' + rani.user.username }, ayu)).status === 200, 'and back to Rani');
const [again] = await itemsFor(rani, 'gift');
check(again && (await reveal(rani, again.k, again.pin)).status === 200, 'sent back to her, she can open it again');
const late = await account(`late${stamp}`, 'Lia', 'example.net');
check(!((await me(late)).inbox || []).some((i) => i.slug === slug), 'Lia gets nothing: the gift went to Rani');

// ---------- a deleted gift leaves every inbox ----------
const other = await call('/api/gifts', { method: 'POST', cookie: ayu.cookie, body: { recipient: 'Gita', organizer: 'Ayu', occasion: 'wedding', cake: { family: 'lanterns' } } });
check((await post('/api/manage', { slug: other.body?.slug, key: other.body?.manageKey, action: 'invite', to: ['@' + eko.user.username] }, ayu.cookie)).status === 200, 'a second gift invites Eko');
check((await manage({ action: 'delete-gift' }, ayu)).status === 200, 'delete-gift');
const ekoInbox = (await me(eko)).inbox || [];
check(!ekoInbox.some((i) => i.slug === slug), `the deleted gift is off Eko's inbox: ${JSON.stringify(ekoInbox.map((i) => [i.kind, i.slug]))}`);
check(ekoInbox.some((i) => i.kind === 'invite' && i.slug === other.body?.slug), 'the other gift\'s invite stays');
await post('/api/manage', { slug: other.body?.slug, key: other.body?.manageKey, action: 'delete-gift' }, ayu.cookie);

// ---------- block: Gina stops Hadi ----------
const gina = await account(`gina${stamp}`, 'Gina');
const hadi = await account(`hadi${stamp}`, 'Hadi');
check((await add('@' + gina.user.username, hadi)).status === 200, 'Hadi adds Gina');
const hGift = (await call('/api/gifts', { method: 'POST', cookie: hadi.cookie, body: { recipient: 'Ina', organizer: 'Hadi', occasion: 'birthday', cake: { family: 'cake' } } })).body;
const hManage = (body) => post('/api/manage', { slug: hGift.slug, key: hGift.manageKey, ...body }, hadi.cookie);
check((await hManage({ action: 'invite', to: ['@' + gina.user.username] })).status === 200 && (await itemsFor(gina, 'invite', hGift.slug)).length === 1, 'Hadi invites Gina');

const block = (username, by = gina) => post('/api/account', { action: 'block', username }, by.cookie);
check((await post('/api/account', { action: 'block', username: hadi.user.username })).status === 401, 'block needs a login');
check((await block(gina.user.username)).status === 400, 'block: yourself 400');
check((await block('@' + hadi.user.username)).status === 200, 'Gina blocks Hadi');
let ginaMe = await me(gina);
check(!usernamesOf(ginaMe.friends).includes(hadi.user.username) && !usernamesOf((await me(hadi)).friends).includes(gina.user.username), 'no longer friends, both ways');
check(!ginaMe.inbox.some((i) => i.from?.username === hadi.user.username), `Hadi's invite left Gina's home: ${JSON.stringify(ginaMe.inbox)}`);
check(usernamesOf(ginaMe.blocked).join() === hadi.user.username && Object.keys(ginaMe.blocked[0]).sort().join() === 'name,username', `?friends=1 lists who Gina blocked: ${JSON.stringify(ginaMe.blocked)}`);
// Hadi can't put Gina on his Blocked list (it would show her name: she is no one to him now); the answer is the same ok
check((await block(gina.user.username, hadi)).status === 200 && !(await me(hadi)).blocked.length, 'blocking someone who blocked you stores and shows nothing');

// to Hadi, Gina is now exactly like someone who isn't here
const same = async (label, a, b) => {
  const [x, y] = await Promise.all([a, b]);
  check(x.status === y.status && JSON.stringify(x.body) === JSON.stringify(y.body), `${label}: ${x.status} ${x.text} vs ${y.status} ${y.text}`);
};
const unknownEmail = () => `nobody.${stamp}.${Math.random().toString(36).slice(2, 8)}@example.com`;
await same('friend-add by username', add('@' + gina.user.username, hadi), add(`@nobody_${stamp}`, hadi));
await same('friend-add by email', add(gina.email, hadi), add(unknownEmail(), hadi));
await same('friend-remove', post('/api/account', { action: 'friend-remove', username: gina.user.username }, hadi.cookie), post('/api/account', { action: 'friend-remove', username: `nobody_${stamp}` }, hadi.cookie));
await same('block', post('/api/account', { action: 'block', username: `nobody2_${stamp}` }, hadi.cookie), post('/api/account', { action: 'unblock', username: `nobody_${stamp}` }, hadi.cookie));
// a recording never makes friends across a block
const gGift = (await call('/api/gifts', { method: 'POST', cookie: gina.cookie, body: { recipient: 'Joko', organizer: 'Gina', occasion: 'birthday', cake: { family: 'cake' } } })).body;
const recH = await call(`/api/message?slug=${gGift.slug}&name=Hadi&consent=1`, { method: 'POST', cookie: hadi.cookie, raw: wav() });
r = await call('/api/message', { method: 'PATCH', body: { slug: gGift.slug, id: recH.body?.id, token: recH.body?.token, text: 'Halo Joko' } });
check(r.status === 200 && !usernamesOf((await me(gina)).friends).includes(hadi.user.username) && !usernamesOf((await me(hadi)).friends).includes(gina.user.username), 'Hadi\'s voice on Gina\'s gift does not befriend them: she blocked him');
await post('/api/manage', { slug: gGift.slug, key: gGift.manageKey, action: 'delete-gift' }, gina.cookie);
await same('send-to by username', hManage({ action: 'send-to', to: '@' + gina.user.username }), hManage({ action: 'send-to', to: `@nobody_${stamp}` }));
r = await hManage({ action: 'invite', to: ['@' + gina.user.username, `@nobody_${stamp}`] });
check(r.status === 200 && r.body.failed?.length === 2 && r.body.failed[0].error === r.body.failed[1].error, `invite by username fails like an unknown one: ${r.text}`);
const fakeEmail = unknownEmail();
r = await hManage({ action: 'invite', to: [gina.email, fakeEmail] });
check(r.status === 200 && r.body.waiting?.join() === [gina.email, fakeEmail].join() && !r.body.invited.length, `invite by email waits, like an unknown Gmail: ${r.text}`);
r = await hManage({ action: 'send-to', to: gina.email });
check(r.status === 200 && r.body.sentTo?.pending === true, `send-to by email waits, like an unknown Gmail: ${r.text}`);
// Gina was invited before the block: she is off the list Hadi sees (her name may be new), with or without his login
const hBoard = (cookie) => call(`/api/manage?slug=${hGift.slug}&key=${hGift.manageKey}`, { cookie });
check([await hBoard(hadi.cookie), await hBoard('')].every((b) => b.status === 200 && !b.body.invited.length), 'a blocker is not in the gift\'s invited list');
await same('remind', hManage({ action: 'remind', to: gina.user.username }), hManage({ action: 'remind', to: `nobody_${stamp}` }));
const h2 = (await call('/api/gifts', { method: 'POST', cookie: hadi.cookie, body: { recipient: 'Ina', organizer: 'Hadi', occasion: 'birthday', cake: { family: 'cake' } } })).body;
const h2Manage = (body) => post('/api/manage', { slug: h2.slug, key: h2.manageKey, ...body }, hadi.cookie);
check((await h2Manage({ action: 'invite', to: [gina.email] })).body?.waiting?.join() === gina.email, 'a second gift: her Gmail "waits" while she blocks him');
await account(`gina${stamp}`, 'Gina'); // Gina logs in again: what Hadi left for her email is dropped
ginaMe = await me(gina);
check(!ginaMe.inbox.some((i) => i.slug === hGift.slug) && !usernamesOf(ginaMe.friends).includes(hadi.user.username), `nothing from Hadi reaches Gina: ${JSON.stringify(ginaMe.inbox.map((i) => [i.kind, i.slug]))}`);
check((await add('@' + hadi.user.username, gina)).status === 409, 'Gina can\'t add Hadi while he is blocked');

check((await post('/api/account', { action: 'unblock', username: hadi.user.username }, gina.cookie)).status === 200 && !(await me(gina)).blocked.length, 'Gina unblocks Hadi');
check(!(await friendCards(gina, hadi)).length, 'the friend add Hadi typed while blocked (by email) left nothing for Gina');
check((await add('@' + gina.user.username, hadi)).status === 200, 'Hadi finds Gina again');
check((await hBoard(hadi.cookie)).body?.invited?.some((p) => p.username === gina.user.username), 'and she is back in the invited list');
// invited again, now found as an account: the dashed "waits" chip for her address goes
r = await h2Manage({ action: 'invite', to: ['@' + gina.user.username] });
m = await call(`/api/manage?slug=${h2.slug}&key=${h2.manageKey}`, { cookie: hadi.cookie });
check(r.body?.invited?.[0]?.username === gina.user.username && !m.body?.invitedPending?.length && m.body.invited.length === 1, `her address no longer waits on that gift: ${JSON.stringify([m.body?.invited, m.body?.invitedPending])}`);
await h2Manage({ action: 'delete-gift' });
await post('/api/manage', { slug: hGift.slug, key: hGift.manageKey, action: 'delete-gift' }, hadi.cookie);

// ---------- add a friend by a Gmail with no account yet: friends at their first login ----------
const soonLocal = `soon${stamp}`;
r = await add(`${soonLocal}@example.net`, citra);
check(r.status === 200 && r.body.waiting === true && !('friend' in r.body) && !r.text.includes('@'), `friend-add of a new Gmail waits: ${r.status} ${r.text}`);
check((await add(`${soonLocal}@example.net`, citra)).status === 200 && (await add(`${soonLocal}@example.net`, eko)).status === 200, 'typed again, and by a second person');
const soon = await account(soonLocal, 'Sinta', 'example.net'); // their first login
let soonMe = await me(soon);
check([citra, eko].every((f) => usernamesOf(soonMe.friends).includes(f.user.username)) && usernamesOf((await me(citra)).friends).includes(soon.user.username) && usernamesOf((await me(eko)).friends).includes(soon.user.username),
  `at the first login they are friends both ways: ${JSON.stringify(soonMe.friends)}`);
const soonCards = soonMe.inbox.filter((i) => i.kind === 'friend');
check(soonCards.length === 2 && soonCards.some((i) => i.from.username === citra.user.username) && soonCards.every((i) => Object.keys(i).sort().join() === 'at,from,kind'),
  `and Sinta is told who added her, one card each: ${JSON.stringify(soonCards)}`);
await account(soonLocal, 'Sinta', 'example.net');
check((await me(soon)).inbox.filter((i) => i.kind === 'friend').length === 2, 'a second login adds nothing');

// ---------- a Gmail typed with other dots, a +tag or @googlemail.com is the same mailbox ----------
const dotty = await account(`ka.dek.${stamp}`, 'Kadek', 'gmail.com'); // has an account: found however it is typed
r = await add(`kadek${stamp}+gift@googlemail.com`, citra);
check(r.status === 200 && r.body.friend?.username === dotty.user.username, `a Gmail finds its account without the dots, with a +tag: ${r.status} ${r.text}`);
check((await add(`kadek.${stamp}@example.com`, citra)).body?.waiting === true, 'dots still matter outside Gmail');
const wGift = (await call('/api/gifts', { method: 'POST', cookie: citra.cookie, body: { recipient: 'Made', organizer: 'Citra', occasion: 'birthday', cake: { family: 'cake' } } })).body;
const wManage = (body) => post('/api/manage', { slug: wGift.slug, key: wGift.manageKey, ...body }, citra.cookie);
const typed = `made${stamp}@gmail.com`; // no account yet; Google will report it with a dot
r = await wManage({ action: 'invite', to: [typed] });
check(r.status === 200 && r.body.waiting?.join() === typed, `the invite waits under the address as typed: ${r.status} ${r.text}`);
const w2 = (await call('/api/gifts', { method: 'POST', cookie: citra.cookie, body: { recipient: 'Made', organizer: 'Citra', occasion: 'birthday', cake: { family: 'cake' } } })).body; // the recipient is never also invited
const wManage2 = (body) => post('/api/manage', { slug: w2.slug, key: w2.manageKey, ...body }, citra.cookie);
r = await wManage2({ action: 'send-to', to: typed });
check(r.status === 200 && r.body.sentTo?.pending === true && r.body.sentTo.email === typed, `send-to waits: ${r.status} ${r.text}`);
const made = await account(`ma.de${stamp}`, 'Made', 'gmail.com');
const madeInbox = ((await me(made)).inbox || []).filter((i) => i.slug === wGift.slug || i.slug === w2.slug).map((i) => i.kind).sort().join();
check(madeInbox === 'gift,invite', `Made logs in as ma.de…@gmail.com and gets what waited for made…@gmail.com: ${madeInbox}`);
m = await call(`/api/manage?slug=${w2.slug}&key=${w2.manageKey}`, { cookie: citra.cookie });
check(m.body?.status?.sentTo?.username === made.user.username && !(await call(`/api/manage?slug=${wGift.slug}&key=${wGift.manageKey}`, { cookie: citra.cookie })).body?.invitedPending?.length, `the dashboard shows Made, nothing waits: ${JSON.stringify([m.body?.status?.sentTo, m.body?.invitedPending])}`);
await wManage({ action: 'delete-gift' });
await wManage2({ action: 'delete-gift' });

// ---------- many people add one person at the same moment: nobody is lost (one writer at a time) ----------
const crowd = [ayu, twin, dewi, eko, fajar, gina, hadi, soon];
const star = await account(`star${stamp}`, 'Bu Sari');
const added = await Promise.all(crowd.map((who) => add('@' + star.user.username, who)));
check(added.every((x) => x.status === 200), `eight adds at once all answer 200: ${added.map((x) => x.status)}`);
const starMe = await me(star);
check(crowd.every((who) => usernamesOf(starMe.friends).includes(who.user.username)), `all eight are in her friends: ${usernamesOf(starMe.friends)}`);
check(starMe.inbox.filter((i) => i.kind === 'friend').length === 8, `and she has eight "added you" cards: ${starMe.inbox.filter((i) => i.kind === 'friend').length}`);

// ---------- notifications: a browser's subscription on and off (lib/push.js); its own account, so nothing is sent ----------
const pushy = await account(`push${stamp}`, 'Putri');
check('pushKey' in ((await me(pushy)) || {}), 'GET /api/account has pushKey when logged in');
const ecdh = crypto.createECDH('prime256v1');
ecdh.generateKeys();
const sub = { endpoint: `https://fcm.googleapis.com/fcm/send/vg-test-${stamp}`, keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
check((await post('/api/account', { action: 'push-on', sub })).status === 401 && (await post('/api/account', { action: 'push-off', endpoint: sub.endpoint })).status === 401, 'push-on / push-off need a login');
check((await post('/api/account', { action: 'push-on', sub: { endpoint: 'https://example.com/x', keys: sub.keys } }, pushy.cookie)).status === 400, 'a subscription to a host that is not a push service: 400');
r = await post('/api/account', { action: 'push-on', sub }, pushy.cookie);
check(r.status === 200, `push-on: ${r.status} ${r.text}`);
r = await post('/api/account', { action: 'push-off', endpoint: sub.endpoint }, pushy.cookie);
check(r.status === 200, `push-off: ${r.status} ${r.text}`);

// ---------- opening a gift makes its maker and the one who opened it friends (2026-12-09), never across a block ----------
const maker = await account(`maker${stamp}`, 'Mira');
const opener = await account(`opener${stamp}`, 'Okta');
const shy = await account(`shy${stamp}`, 'Sinta');
const openGift = async (who) => {
  const g = (await call('/api/gifts', { method: 'POST', cookie: maker.cookie, body: { recipient: 'Okta', organizer: 'Mira', occasion: 'birthday', verifyPin: '2468', cake: { family: 'cake', shape: 'classic' } } })).body;
  const ok = (await call(`/api/manage?slug=${g.slug}&key=${g.manageKey}`)).body.openKey;
  return call(`/api/reveal?slug=${g.slug}&k=${ok}&pin=2468`, { cookie: who.cookie });
};
check(!usernamesOf((await me(maker)).friends).includes(opener.user.username), 'the opener is not a friend before');
r = await openGift(opener);
check(r.status === 200 && !('openedBy' in (r.body.gift || {})), `the gift opens, and openedBy stays on the server: ${r.status}`);
check(usernamesOf((await me(maker)).friends).includes(opener.user.username) && usernamesOf((await me(opener)).friends).includes(maker.user.username), 'after opening, the maker and the opener are friends both ways');
check((await post('/api/account', { action: 'block', username: maker.user.username }, shy.cookie)).status === 200, 'block the maker');
r = await openGift(shy);
check(r.status === 200 && !usernamesOf((await me(maker)).friends).includes(shy.user.username), 'someone who blocked the maker opens the gift but does not become a friend');

// logged out: no friends or inbox
const anon = await call('/api/account?friends=1&inbox=1');
check(anon.body?.user === null && !('friends' in anon.body) && !('inbox' in anon.body), 'logged out: nothing about friends');

console.log('ERRORS', errors.length ? '\n' + errors.join('\n') : 'none');
process.exit(errors.length ? 1 : 0);
