// Friends and the inbox (2026-12-04): people find each other by @username or Gmail, so an organizer can invite friends
// to record and hand the finished gift to its recipient inside the app, not only by sending links.
//
// users/<id>/social.json        { friends: [userId, …], inbox: [item, …] }
// A file apart from user.json on purpose: other accounts write here (adding you, sending you something), and they must
// never overwrite user.json, which only its owner writes.
// item = { kind: 'gift' | 'invite', slug, from: { name, username }, fromId, recipient, occasion, customTitle, cake, at, k?, pin? }
// One per kind + slug, newest first. Only a gift has k (its openKey) and pin: it is addressed to this account, the same
// link + PIN the organizer would otherwise send by WhatsApp. fromId stays on the server (listInbox drops it).
//
// pending/<sha256(email)>.json  { items: [{ kind, slug, fromId, at }, …] } (2026-12-05): invites and gifts for a Gmail
// with no account here yet. At most 20, one per kind + slug. They move into the inbox when that account logs in
// (claimWaiting, which reads the rest from the gift), and leave when the gift is deleted or sent elsewhere (unhold).

import crypto from 'node:crypto';
import { getJSON, putJSON, deleteObject } from './store.js';
import { HttpError } from './http.js';
import { loadGift, saveGift } from './gifts.js';
import { loadUser, userByUsername, userByEmail, normUsername, publicPerson, USERNAME_RE } from './accounts.js';
import { countFriendAdd, countWaiting } from './limits.js';
import { notify } from './push.js';

const MAX_FRIENDS = 200;
const MAX_INBOX = 50;
const MAX_WAITING = 20;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const socialPath = (id) => `users/${id}/social.json`;
const readSocial = async (id) => ({ friends: [], inbox: [], blocked: [], ...(await getJSON(socialPath(id))) });
const pendingPath = (email) => `pending/${crypto.createHash('sha256').update(email.toLowerCase()).digest('hex')}.json`;

// Read, change, write back: only when something changed (re-adding a friend writes nothing).
async function editSocial(id, change) {
  const s = await readSocial(id);
  const before = JSON.stringify(s);
  change(s);
  if (JSON.stringify(s) !== before) await putJSON(socialPath(id), s, { overwrite: true });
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
async function find(me, who) {
  const q = parseWho(who);
  const found = q.username ? await userByUsername(q.username) : await userByEmail(q.email);
  const hidden = Boolean(found && (await readSocial(found.id)).blocked.includes(me.id));
  return { q, user: found && !hidden ? found : null, hidden };
}

// The account `who` names, looked up for `me`. Finding no one counts against me's daily limit: else anyone could test
// freely which emails have an account here.
export async function lookUp(me, who) {
  const { q, user } = await find(me, who);
  if (user) return user;
  await countFriendAdd(me.id);
  throw new HttpError(404, q.username ? 'No one here with that username.' : 'No account with that email yet. Send them the link instead.');
}

// Who an invite or a gift goes to: { user }, or { email, hold } for a Gmail with no account here yet (it waits for
// them). A waiting address has its own daily count (a class is 40 addresses; it used to eat the friend adds), and one
// in `known` (already waiting on this gift) costs nothing. hold: false = that address has an account that blocked me:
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
const link = (id, friendId) => editSocial(id, (s) => {
  if (!s.friends.includes(friendId)) s.friends = [friendId, ...s.friends].slice(0, MAX_FRIENDS);
});
const unlink = (id, friendId) => editSocial(id, (s) => { s.friends = s.friends.filter((f) => f !== friendId); });

// A new friend counts against me's daily limit; someone already a friend is free, so inviting friends again never hits it.
// Someone I blocked stays blocked: I unblock them first.
export async function befriend(me, other) {
  const mine = await readSocial(me.id);
  if (mine.blocked.includes(other.id)) throw new HttpError(409, `You blocked @${other.username}. Unblock them on your profile first.`);
  if (!mine.friends.includes(other.id)) await countFriendAdd(me.id);
  await link(me.id, other.id);
  await link(other.id, me.id);
}

export async function addFriend(me, who) {
  const other = await lookUp(me, who);
  if (other.id === me.id) throw new HttpError(400, 'That’s you.');
  await befriend(me, other);
  return publicPerson(other);
}

export async function removeFriend(me, username) {
  const other = await userByUsername(normUsername(username));
  if (!other) throw new HttpError(404, 'No one here with that username.');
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
// No longer friends, their items leave my inbox, and from now on they can't find me (lookUp), and nothing of theirs
// reaches my inbox (deliver) or waits for my email (claimWaiting).
export async function block(me, username) {
  const other = await userByUsername(normUsername(username));
  if (!other) throw new HttpError(404, 'No one here with that username.');
  if (other.id === me.id) throw new HttpError(400, 'That’s you.');
  const fromThem = (i) => (i.fromId ? i.fromId === other.id : i.from?.username === other.username); // items from before fromId
  await editSocial(me.id, (s) => {
    if (!s.blocked.includes(other.id)) s.blocked = [other.id, ...s.blocked];
    s.friends = s.friends.filter((f) => f !== other.id);
    s.inbox = s.inbox.filter((i) => !fromThem(i));
  });
  await unlink(other.id, me.id);
}

export async function unblock(me, username) {
  const other = await userByUsername(normUsername(username));
  if (!other) throw new HttpError(404, 'No one here with that username.');
  await editSocial(me.id, (s) => { s.blocked = s.blocked.filter((id) => id !== other.id); });
}

// ---------- the inbox: invites to record, and gifts sent to this account ----------
// An item about a gift: enough to draw it and name it, never its messages.
export function inboxItem(kind, gift, from) {
  const item = { kind, slug: gift.slug, from: publicPerson(from), fromId: from.id, recipient: gift.recipient, occasion: gift.occasion, customTitle: gift.customTitle || '', cake: gift.cake ? { ...gift.cake, dots: [] } : null, at: new Date().toISOString() }; // no old drawing: it can be 2,500 points
  return kind === 'gift' ? { ...item, k: gift.openKey, pin: gift.verifyPin || '1234' } : item;
}

const same = (i, kind, slug) => i.kind === kind && i.slug === slug;

// First in the inbox; the same kind + slug delivered again replaces the old item. Nothing from someone they blocked.
// `note` { title, body, url }: a push notification once it is in (lib/push.js). Never a key, PIN or email in it.
// Returns whether it landed, for a caller that sends its notifications later, after saving (invite, remind).
export async function deliver(toUserId, item, note) {
  let landed = false;
  await editSocial(toUserId, (s) => {
    if (s.blocked.includes(item.fromId)) return;
    s.inbox = [item, ...s.inbox.filter((i) => !same(i, item.kind, item.slug))].slice(0, MAX_INBOX);
    landed = true;
  });
  if (landed && note) await notify(toUserId, note);
  return landed;
}

export async function dismissInbox(userId, kind, slug) {
  await editSocial(userId, (s) => { s.inbox = s.inbox.filter((i) => !same(i, kind, slug)); });
}

// My inbox, newest first. Items whose gift was deleted are dropped, and the inbox is saved without them.
export async function listInbox(me) {
  const { inbox } = await readSocial(me.id);
  const slugs = [...new Set(inbox.map((i) => i.slug))];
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
export async function holdFor(email, { kind, slug, fromId, at }) {
  const path = pendingPath(email);
  const { items = [] } = (await getJSON(path)) || {};
  await putJSON(path, { items: [{ kind, slug, fromId, at }, ...items.filter((i) => !same(i, kind, slug))].slice(0, MAX_WAITING) }, { overwrite: true });
}

// It no longer waits: the gift was deleted, or sent to someone else. The file goes with its last item.
export async function unhold(email, kind, slug) {
  const path = pendingPath(email);
  const waiting = await getJSON(path);
  if (!waiting?.items?.some((i) => same(i, kind, slug))) return;
  const items = waiting.items.filter((i) => !same(i, kind, slug));
  if (items.length) await putJSON(path, { items }, { overwrite: true });
  else await deleteObject(path);
}

// At login: what waited for this account's email moves into its inbox, and each sender becomes a friend both ways.
// Each item is rebuilt from its gift as it is now: a deleted gift is dropped, and so is a gift since sent to someone else;
// a gift's PIN is the current one. A sender this account blocked is dropped. Run again after a crash, it converges:
// the file goes last.
export async function claimWaiting(user) {
  const path = pendingPath(user.email);
  const waiting = await getJSON(path);
  if (!waiting) return;
  const email = user.email.toLowerCase();
  const { blocked } = await readSocial(user.id);
  for (const item of waiting.items || []) {
    const gift = await loadGift(item.slug).catch((e) => { if (e.status === 404) return null; throw e; });
    const from = gift && !blocked.includes(item.fromId) && (await loadUser(item.fromId));
    if (!from || from.id === user.id) continue;
    if (item.kind === 'gift') {
      if (gift.sentTo?.pending ? gift.sentTo.email !== email : gift.sentToId !== user.id) continue;
      Object.assign(gift, { sentToId: user.id, sentTo: publicPerson(user) });
    } else {
      gift.invitedPending = (gift.invitedPending || []).filter((e) => e !== email);
      gift.invited = [{ id: user.id, at: item.at }, ...(gift.invited || []).filter((i) => i.id !== user.id)];
    }
    await saveGift(gift);
    await link(user.id, from.id);
    await link(from.id, user.id);
    await deliver(user.id, { ...inboxItem(item.kind, gift, from), at: item.at });
  }
  await deleteObject(path);
}
