// Friends and the inbox (2026-12-04): people find each other by @username or Gmail, so an organizer can invite friends
// to record and hand the finished gift to its recipient inside the app, not only by sending links.
//
// users/<id>/social.json   { friends: [userId, …], inbox: [item, …] }
// A file apart from user.json on purpose: other accounts write here (adding you, sending you something), and they must
// never overwrite user.json, which only its owner writes.
// item = { kind: 'gift' | 'invite', slug, from: { name, username }, recipient, occasion, customTitle, cake, at, k?, pin? }
// One per kind + slug, newest first. Only a gift has k (its openKey) and pin: it is addressed to this account, the same
// link + PIN the organizer would otherwise send by WhatsApp.

import { getJSON, putJSON } from './store.js';
import { HttpError } from './http.js';
import { loadGift } from './gifts.js';
import { loadUser, userByUsername, userByEmail, normUsername, publicPerson, USERNAME_RE } from './accounts.js';
import { countFriendAdd } from './limits.js';

const MAX_FRIENDS = 200;
const MAX_INBOX = 50;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const socialPath = (id) => `users/${id}/social.json`;
const readSocial = async (id) => ({ friends: [], inbox: [], ...(await getJSON(socialPath(id))) });

// Read, change, write back: only when something changed (re-adding a friend writes nothing).
async function editSocial(id, change) {
  const s = await readSocial(id);
  const before = JSON.stringify(s);
  change(s);
  if (JSON.stringify(s) !== before) await putJSON(socialPath(id), s, { overwrite: true });
}

// ---------- finding people ----------
// The account `who` names: "@budi" or "budi" (a username), or "budi@gmail.com".
export async function findPerson(who) {
  const s = String(who ?? '').trim();
  const name = normUsername(s);
  if (s.startsWith('@') || USERNAME_RE.test(name)) {
    const user = await userByUsername(name);
    if (!user) throw new HttpError(404, 'No one here with that username.');
    return user;
  }
  if (EMAIL_RE.test(s) && s.length <= 254) {
    const user = await userByEmail(s);
    if (!user) throw new HttpError(404, 'No account with that email yet. Send them the link instead.');
    return user;
  }
  throw new HttpError(400, 'Type a username or a Gmail address.');
}

// findPerson on behalf of `me`. A lookup that finds no one counts against me's daily limit: else anyone could test
// freely which emails have an account here.
export async function lookUp(me, who) {
  try {
    return await findPerson(who);
  } catch (e) {
    if (e.status === 404) await countFriendAdd(me.id);
    throw e;
  }
}

// ---------- friends: instant and both ways ----------
const link = (id, friendId) => editSocial(id, (s) => {
  if (!s.friends.includes(friendId)) s.friends = [friendId, ...s.friends].slice(0, MAX_FRIENDS);
});
const unlink = (id, friendId) => editSocial(id, (s) => { s.friends = s.friends.filter((f) => f !== friendId); });

// A new friend counts against me's daily limit; someone already a friend is free, so inviting friends again never hits it.
export async function befriend(me, other) {
  if (!(await readSocial(me.id)).friends.includes(other.id)) await countFriendAdd(me.id);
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

// My friends as { name, username }, by name. Accounts that are gone are left out.
export async function listFriends(me) {
  const { friends } = await readSocial(me.id);
  const users = (await Promise.all(friends.map(loadUser))).filter(Boolean);
  return users.map(publicPerson).sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- the inbox: invites to record, and gifts sent to this account ----------
// An item about a gift: enough to draw it and name it, never its messages.
export function inboxItem(kind, gift, from) {
  const item = { kind, slug: gift.slug, from: publicPerson(from), recipient: gift.recipient, occasion: gift.occasion, customTitle: gift.customTitle || '', cake: gift.cake ? { ...gift.cake, dots: [] } : null, at: new Date().toISOString() }; // no old drawing: it can be 2,500 points
  return kind === 'gift' ? { ...item, k: gift.openKey, pin: gift.verifyPin || '1234' } : item;
}

const same = (i, kind, slug) => i.kind === kind && i.slug === slug;

// First in the inbox; the same kind + slug delivered again replaces the old item.
export async function deliver(toUserId, item) {
  await editSocial(toUserId, (s) => {
    s.inbox = [item, ...s.inbox.filter((i) => !same(i, item.kind, item.slug))].slice(0, MAX_INBOX);
  });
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
  return inbox.filter((i) => !gone.has(i.slug));
}
