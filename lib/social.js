// Friends and the inbox (2026-12-04): people find each other by @username or Gmail, so an organizer can invite friends
// to record and hand the finished gift to its recipient inside the app, not only by sending links.
//
// users/<id>/social.json        { friends: [userId, …], inbox: [item, …] }
// A file apart from user.json on purpose: other accounts write here (adding you, sending you something), and they must
// never overwrite user.json, which only its owner writes.
// item = { kind: 'gift' | 'invite', slug, from: { name, username }, fromId, recipient, occasion, customTitle, cake, at, k?, pin? }
// One per kind + slug, newest first. Only a gift has k (its openKey) and pin: it is addressed to this account, the same
// link + PIN the organizer would otherwise send by WhatsApp. fromId stays on the server (listInbox drops it).
// item = { kind: 'friend', from: { name, username }, fromId, at } (2026-12-05): "<name> added you as a friend", so the
// person added is told (adding needs no yes). No slug; one per adder. Only a typed friend-add makes it: an invite, a
// gift or a recording that makes two people friends brings its own card.
//
// pending/<sha256(canonEmail)>.json  { items: [{ kind, slug, fromId, at }, …] } (2026-12-05): invites and gifts for a
// Gmail with no account here yet, and { kind: 'friend', fromId, at } for a friend add. At most 20, one per kind + slug
// (a friend add: one per sender). They move into the inbox when that account logs in (claimWaiting, which reads the
// rest from the gift), and leave when the gift is deleted or sent elsewhere (unhold). The address is hashed in its
// canonical form (Gmail: no dots, no +tag), so a Gmail typed another way than Google reports it is still claimed.
//
// locks/<name>.json  { at }: held for a moment by whoever rewrites a social.json or a pending file (alone()).

import crypto from 'node:crypto';
import { getJSON, putJSON, deleteObject } from './store.js';
import { HttpError } from './http.js';
import { loadGift, saveGift } from './gifts.js';
import { loadUser, userByUsername, userByEmail, normUsername, publicPerson, canonEmail, USERNAME_RE } from './accounts.js';
import { countFriendAdd, countWaiting } from './limits.js';
import { notify } from './push.js';

const MAX_FRIENDS = 200;
const MAX_INBOX = 50;
const MAX_WAITING = 20;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const socialPath = (id) => `users/${id}/social.json`;
const readSocial = async (id) => ({ friends: [], inbox: [], blocked: [], ...(await getJSON(socialPath(id))) });
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const pendingPath = (email) => `pending/${sha256(canonEmail(email))}.json`;
// Where a file from before canonEmail may still wait (hashed as typed), besides today's path.
const pendingPaths = (email) => [...new Set([pendingPath(email), `pending/${sha256(String(email).toLowerCase())}.json`])];

// ---------- one writer at a time ----------
// Reading a file, changing it and writing it back is two trips to storage: two requests at the same moment would both
// read the old file and the second write would drop the first one's friend or inbox item. So a writer first makes
// locks/<name>.json (a create that fails when it exists: SET NX), and removes it after. Someone else's lock: wait a
// little and try again; one older than 10 s is a writer that crashed, and is cleared (clearStale).
const LOCK_STALE_MS = 10_000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isStale = (cur) => Boolean(cur) && Date.now() - cur.at > LOCK_STALE_MS;

// Clearing a crashed writer's lock, one waiter at a time: two waiters who both read the old lock must not both delete,
// or the second delete removes the lock the first one has made since. So the delete itself needs a second lock
// (locks/<name>.take.json, also SET NX), and whoever holds it reads the lock again: while it is held nobody else
// deletes, and nobody can make a new lock while the old one is there, so what is deleted is what was just read.
// (A take file left by a crash in these few lines is removed after 10 s, the only step here that is not exact.)
async function clearStale(lock) {
  const take = lock.replace(/\.json$/, '.take.json');
  try {
    await putJSON(take, { at: Date.now() });
  } catch (e) {
    if (!/already exists/.test(e.message)) throw e;
    if (isStale(await getJSON(take))) await deleteObject(take);
    return;
  }
  try {
    if (isStale(await getJSON(lock))) await deleteObject(lock);
  } finally {
    await deleteObject(take).catch((e) => console.error(e));
  }
}

async function alone(name, work) {
  const lock = `locks/${name}.json`;
  const by = crypto.randomUUID(); // whose lock it is
  let held = false;
  for (let i = 0; i < 40 && !held; i++) {
    try {
      await putJSON(lock, { at: Date.now(), by });
      held = true;
    } catch (e) {
      if (!/already exists/.test(e.message)) throw e;
      if (isStale(await getJSON(lock))) await clearStale(lock);
      await wait(30 + Math.random() * 70);
    }
  }
  if (!held) throw new HttpError(503, 'Busy just now. Please try again.');
  try {
    return await work();
  } finally {
    // only our own: after more than 10 s of work it may have been cleared and be someone else's by now
    const cur = await getJSON(lock).catch(() => null);
    if (cur?.by === by) await deleteObject(lock).catch((e) => console.error(e));
  }
}

// Read, change, write back: only when something changed (re-adding a friend writes nothing, and takes no lock).
// `change` may run twice (once to see if there is anything to do, once alone with the file): it only touches `s`.
async function editSocial(id, change) {
  const peek = await readSocial(id);
  const was = JSON.stringify(peek);
  change(peek);
  if (JSON.stringify(peek) === was) return;
  await alone(`social/${id}`, async () => {
    const s = await readSocial(id); // read again, now the only writer
    const before = JSON.stringify(s);
    change(s);
    if (JSON.stringify(s) !== before) await putJSON(socialPath(id), s, { overwrite: true });
  });
}

// ---------- finding people ----------
// What `who` names: "@budi" or "budi" → { username }, "budi@gmail.com" → { email } (lowercased).
function parseWho(who) {
  const s = String(who ?? '').trim();
  const name = normUsername(s);
  if (s.startsWith('@') || USERNAME_RE.test(name)) return { username: name };
  if (EMAIL_RE.test(s) && s.length <= 254) return { email: s.toLowerCase() };
  throw new HttpError(400, 'Type a username or a Gmail address.');
}

// What `who` names, for `me`: { q, user, hidden }. user is null when there is no such account, and also when that
// account blocked me (hidden: true): to me they answer exactly like no one, so a block never shows.
// A Gmail finds its account however its dots or +tag were typed (userByEmail).
async function find(me, who) {
  const q = parseWho(who);
  const found = q.username ? await userByUsername(q.username) : await userByEmail(q.email);
  const hidden = Boolean(found && (await readSocial(found.id)).blocked.includes(me.id));
  return { q, user: found && !hidden ? found : null, hidden };
}

// Did `userId` block `viewerId`? For lists that are not built through find() (who was invited to a gift).
export const isBlockedBy = async (userId, viewerId) => Boolean(viewerId) && (await readSocial(userId)).blocked.includes(viewerId);

// Who an invite or a gift goes to: { user }, or { email, hold } for a Gmail with no account here yet (it waits for
// them). A waiting address has its own daily count (a class is 40 addresses; it used to eat the friend adds), and one
// in `known` (already waiting on this gift) costs nothing. A username that finds no one counts against the friend adds:
// else anyone could test freely which names are here. hold: false = that address has an account that blocked me:
// to me it looks like waiting, but nothing is kept for them (else unblocking me later would deliver it and befriend us).
export async function reach(me, who, { known = [] } = {}) {
  const { q, user, hidden } = await find(me, who);
  if (user) return { user };
  if (!q.email) {
    await countFriendAdd(me.id);
    throw new HttpError(404, 'No one here with that username.');
  }
  if (!known.includes(q.email)) await countWaiting(me.id);
  return { email: q.email, hold: !hidden };
}

// ---------- friends: instant and both ways ----------
// A full list (200) takes no one new: nobody already in it is ever pushed out to make room.
const room = (s, friendId) => s.friends.includes(friendId) || s.friends.length < MAX_FRIENDS;
const link = (id, friendId) => editSocial(id, (s) => {
  if (!s.friends.includes(friendId) && room(s, friendId)) s.friends = [friendId, ...s.friends];
});
// No longer friends; a "… added you" card from them goes too.
const unlink = (id, friendId) => editSocial(id, (s) => {
  s.friends = s.friends.filter((f) => f !== friendId);
  s.inbox = s.inbox.filter((i) => !(i.kind === 'friend' && i.fromId === friendId));
});

// A new friend counts against me's daily limit; someone already a friend is free, so inviting friends again never hits it.
// Someone I blocked stays blocked: I unblock them first. Returns whether they are new to my list.
// A full list on either side: nobody is linked (never one way only). An invite or a gift still goes (false);
// `strict` (a typed friend add) says so with a 409.
export async function befriend(me, other, { strict = false } = {}) {
  const [mine, theirs] = await Promise.all([readSocial(me.id), readSocial(other.id)]);
  if (mine.blocked.includes(other.id)) throw new HttpError(409, `You blocked @${other.username}. Unblock them on your profile first.`);
  const full = !room(mine, other.id) ? 'Your friends list is full. Remove someone first.' : !room(theirs, me.id) ? 'Their friends list is full.' : '';
  if (full) {
    if (strict) throw new HttpError(409, full);
    return false;
  }
  const fresh = !mine.friends.includes(other.id);
  if (fresh) await countFriendAdd(me.id);
  await link(me.id, other.id);
  await link(other.id, me.id);
  return fresh;
}

// Two people become friends without either typing a name: they made a gift together (a voice saved on the other's
// gift), or one waited for the other's first login. No daily count. Never across a block, never into a full list.
// Returns whether they are friends who were not before.
export async function connect(aId, bId) {
  if (!aId || !bId || aId === bId) return false;
  const [a, b] = await Promise.all([readSocial(aId), readSocial(bId)]);
  if (a.blocked.includes(bId) || b.blocked.includes(aId)) return false;
  if (!room(a, bId) || !room(b, aId)) return false;
  const were = a.friends.includes(bId) && b.friends.includes(aId);
  await link(aId, bId);
  await link(bId, aId);
  return !were;
}

// "<name> added you as a friend" on the added person's home (and as a notification): adding needs no yes, so they are told.
const friendItem = (from, at = new Date().toISOString()) => ({ kind: 'friend', from: publicPerson(from), fromId: from.id, at });
const tellAdded = (toUserId, from, at) =>
  deliver(toUserId, friendItem(from, at), { title: `${from.name} added you as a friend`, body: 'Voice Gift', url: '/' });

// → { friend: { name, username } }, or { waiting: true } for a Gmail with no account here yet: it waits like an invite
// does and the two are friends at that person's first login (claimWaiting). The same answer when that address blocked
// me, with nothing kept. A username that finds no one is a 404, counted (else anyone could test which names are here).
export async function addFriend(me, who) {
  const { q, user: other, hidden } = await find(me, who);
  if (!other && !q.email) {
    await countFriendAdd(me.id);
    throw new HttpError(404, 'No one here with that username.');
  }
  if (!other) {
    await countWaiting(me.id);
    if (!hidden) await holdFor(q.email, { kind: 'friend', fromId: me.id, at: new Date().toISOString() });
    return { waiting: true };
  }
  if (other.id === me.id) throw new HttpError(400, 'That’s you.');
  const fresh = await befriend(me, other, { strict: true });
  if (fresh) await tellAdded(other.id, me).catch((e) => console.error(e)); // never at the cost of the add
  return { friend: publicPerson(other) };
}

// A name that finds no one answers like any other (here and in block / unblock): these are not counted, so a 404
// would be a free test of which usernames exist, and would show a block ("no one" to add, but "ok" to remove).
export async function removeFriend(me, username) {
  const other = await userByUsername(normUsername(username));
  if (!other) return;
  await unlink(me.id, other.id);
  await unlink(other.id, me.id);
}

// My friends (or the people I blocked) as { name, username }, by name. Accounts that are gone are left out.
async function people(ids) {
  const users = (await Promise.all(ids.map(loadUser))).filter(Boolean);
  return users.map(publicPerson).sort((a, b) => a.name.localeCompare(b.name));
}
export const listFriends = async (me) => people((await readSocial(me.id)).friends);
export const listBlocked = async (me) => people((await readSocial(me.id)).blocked);

// ---------- block: friends need no yes, so anyone can be stopped ----------
// No longer friends, their items leave my inbox, and from now on they can't find me (find), and nothing of theirs
// reaches my inbox (deliver) or waits for my email (claimWaiting).
// Blocking someone I have nothing from (not a friend, nothing of theirs in my inbox, not blocked already) counts
// against the day's friend adds, like any typed name: the Blocked list shows { name, username }, so it would else be
// a free test of which usernames exist. Someone who blocked me is no one to me, here too: they never show in my list.
export async function block(me, username) {
  const other = await userByUsername(normUsername(username));
  if (other?.id === me.id) throw new HttpError(400, 'That’s you.');
  const fromThem = (i) => (i.fromId ? i.fromId === other.id : i.from?.username === other.username); // items from before fromId
  const mine = await readSocial(me.id);
  const tied = Boolean(other) && (mine.friends.includes(other.id) || mine.blocked.includes(other.id) || mine.inbox.some(fromThem));
  if (!tied) {
    await countFriendAdd(me.id);
    if (!other || (await readSocial(other.id)).blocked.includes(me.id)) return;
  }
  await editSocial(me.id, (s) => {
    if (!s.blocked.includes(other.id)) s.blocked = [other.id, ...s.blocked];
    s.friends = s.friends.filter((f) => f !== other.id);
    s.inbox = s.inbox.filter((i) => !fromThem(i));
  });
  await unlink(other.id, me.id);
}

export async function unblock(me, username) {
  const other = await userByUsername(normUsername(username));
  if (!other) return;
  await editSocial(me.id, (s) => { s.blocked = s.blocked.filter((id) => id !== other.id); });
}

// ---------- the inbox: invites to record, and gifts sent to this account ----------
// An item about a gift: enough to draw it and name it, never its messages.
export function inboxItem(kind, gift, from) {
  const item = { kind, slug: gift.slug, from: publicPerson(from), fromId: from.id, recipient: gift.recipient, occasion: gift.occasion, customTitle: gift.customTitle || '', cake: gift.cake ? { ...gift.cake, dots: [] } : null, at: new Date().toISOString() }; // no old drawing: it can be 2,500 points
  return kind === 'gift' ? { ...item, k: gift.openKey, pin: gift.verifyPin || '1234' } : item;
}

// One item per kind + slug; a 'friend' item has no slug and is one per sender.
const same = (a, b) => a.kind === b.kind && (a.kind === 'friend' ? a.fromId === b.fromId : a.slug === b.slug);

// Over the cap, the sender holding the most items loses their oldest (the list is newest first), so one account can
// never push out what someone else sent.
function trim(list, max) {
  const out = [...list];
  while (out.length > max) {
    const n = {};
    for (const i of out) n[i.fromId] = (n[i.fromId] || 0) + 1;
    const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    out.splice(out.findLastIndex((i) => String(i.fromId) === top), 1);
  }
  return out;
}

// First in the inbox; the same kind + slug delivered again replaces the old item. Nothing from someone they blocked.
// `note` { title, body, url }: a push notification once it is in (lib/push.js). Never a key, PIN or email in it.
// Returns whether it landed, for a caller that sends its notifications later, after saving (invite, remind).
export async function deliver(toUserId, item, note) {
  let landed = false;
  await editSocial(toUserId, (s) => {
    landed = false; // decided by the last run (editSocial may run this twice)
    if (s.blocked.includes(item.fromId)) return;
    s.inbox = trim([item, ...s.inbox.filter((i) => !same(i, item))], MAX_INBOX);
    landed = true;
  });
  if (landed && note) await notify(toUserId, note);
  return landed;
}

// The same item with new contents (a changed PIN): it keeps its time and place, so home shows no new pop-up.
// Not there any more (they took it off their home): nothing is added back.
export async function refresh(toUserId, item) {
  await editSocial(toUserId, (s) => {
    s.inbox = s.inbox.map((i) => (same(i, item) ? { ...item, at: i.at } : i));
  });
}

// `ref` = the gift's slug, or for kind 'friend' the username of who added them (as their item shows it).
export async function dismissInbox(userId, kind, ref) {
  const hit = kind === 'friend'
    ? (i) => i.kind === 'friend' && i.from?.username === normUsername(ref)
    : (i) => i.kind === kind && i.slug === ref;
  await editSocial(userId, (s) => { s.inbox = s.inbox.filter((i) => !hit(i)); });
}

// My inbox, newest first. Items whose gift was deleted are dropped, and the inbox is saved without them.
export async function listInbox(me) {
  const { inbox } = await readSocial(me.id);
  const slugs = [...new Set(inbox.map((i) => i.slug).filter(Boolean))]; // a 'friend' item is about no gift
  const gone = new Set((await Promise.all(slugs.map((slug) => loadGift(slug).then(() => null, (e) => {
    if (e.status !== 404) throw e;
    return slug;
  })))).filter(Boolean));
  if (gone.size) await editSocial(me.id, (s) => { s.inbox = s.inbox.filter((i) => !gone.has(i.slug)); });
  return inbox.filter((i) => !gone.has(i.slug)).map(({ fromId, ...i }) => i);
}

// ---------- waiting for a Gmail with no account yet ----------
// Only what points at the gift is kept: { kind, slug, fromId, at }. Its design, key and PIN are read from the gift at
// the first login (claimWaiting), so no key or PIN sits in a file for an address that may never log in.
// A friend add waits as { kind: 'friend', fromId, at }.
export async function holdFor(email, { kind, slug, fromId, at }) {
  const path = pendingPath(email);
  const item = { kind, slug, fromId, at };
  await alone(path.slice(0, -'.json'.length), async () => {
    const { items = [] } = (await getJSON(path)) || {};
    await putJSON(path, { items: trim([item, ...items.filter((i) => !same(i, item))], MAX_WAITING) }, { overwrite: true });
  });
}

// It no longer waits: the gift was deleted, or sent to someone else. The file goes with its last item.
export async function unhold(email, kind, slug) {
  for (const path of pendingPaths(email)) {
    const hit = (i) => i.kind === kind && i.slug === slug;
    if (!(await getJSON(path))?.items?.some(hit)) continue;
    await alone(path.slice(0, -'.json'.length), async () => {
      const items = ((await getJSON(path))?.items || []).filter((i) => !hit(i));
      if (items.length) await putJSON(path, { items }, { overwrite: true });
      else await deleteObject(path);
    });
  }
}

// At login: what waited for this account's email moves into its inbox, and each sender becomes a friend both ways.
// Each item is rebuilt from its gift as it is now: a deleted gift is dropped, and so is a gift since sent to someone else;
// a gift's PIN is the current one. A sender this account blocked is dropped. Run again after a crash, it converges:
// the files go last. Addresses are compared in their canonical form: the organizer may have typed other dots.
export async function claimWaiting(user) {
  const paths = pendingPaths(user.email);
  const files = (await Promise.all(paths.map(getJSON))).map((f) => f?.items || null);
  if (!files.some(Boolean)) return;
  const items = [];
  for (const item of files.flatMap((f) => f || [])) if (!items.some((i) => same(i, item))) items.push(item);
  const email = canonEmail(user.email);
  const { blocked } = await readSocial(user.id);
  for (const item of items) {
    if (blocked.includes(item.fromId)) continue;
    if (item.kind === 'friend') { // someone added this address as a friend: friends now, and this account is told
      const from = await loadUser(item.fromId);
      if (from && (await connect(user.id, from.id))) await tellAdded(user.id, from, item.at);
      continue;
    }
    const gift = await loadGift(item.slug).catch((e) => { if (e.status === 404) return null; throw e; });
    const from = gift && (await loadUser(item.fromId));
    if (!from || from.id === user.id) continue;
    if (item.kind === 'gift') {
      if (gift.sentTo?.pending ? canonEmail(gift.sentTo.email) !== email : gift.sentToId !== user.id) continue;
      Object.assign(gift, { sentToId: user.id, sentTo: publicPerson(user) });
      if (gift.unsent) gift.unsent = gift.unsent.filter((id) => id !== user.id); // sent back to them (by another spelling of their Gmail): theirs again
    } else {
      gift.invitedPending = (gift.invitedPending || []).filter((e) => canonEmail(e) !== email);
      gift.invited = [{ id: user.id, at: item.at }, ...(gift.invited || []).filter((i) => i.id !== user.id)];
    }
    await saveGift(gift);
    await connect(user.id, from.id);
    await deliver(user.id, { ...inboxItem(item.kind, gift, from), at: item.at });
  }
  await Promise.all(paths.map((p, n) => files[n] && deleteObject(p)));
}
