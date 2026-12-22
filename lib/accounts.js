// Accounts: "Continue with Google", for everyone: the organizer, every friend who records and the recipient.
// Google has already confirmed the email, so there are no passwords, confirm emails or resets here (lib/google.js
// checks the token). Accounts from the email + password days join their Google account by the same email.
//
// users/<id>/user.json            one per account { id, name, email, username, googleSub, gifts: [slug], thanks: [slug], … }
// users/<id>/gifts/<slug>.json    older accounts only: one per gift they made (now the `gifts` list in user.json)
// users/<id>/thanks/<slug>.json   one per thank-you the account received (its slug is also in user.json `thanks`)
// emails/<sha256(email)>.json     { id }: finds the account by email, and keeps emails unique
// emails-canon/<sha256>.json     { id }: the same for a Gmail typed with other dots, a +tag or @googlemail.com (canonEmail);
//                                 written at login, only read when the exact address finds no one
// usernames/<username>.json       { id }: finds the account by @username, and keeps usernames unique
// sessions/<sha256(token)>.json   { userId, createdAt, expiresAt }: one per logged-in browser (the token itself is only in its cookie)
// (friends and the inbox: users/<id>/social.json, lib/social.js)

import crypto from 'node:crypto';
import { priorLogins, recordActivity } from './activity.js';
import { getJSON, putJSON, listPaths, deleteObject } from './store.js';
import { HttpError, cleanText } from './http.js';
import { rid } from './gifts.js';

const SESSION_DAYS = 30;
const COOKIE = 'vg_session';
const COOKIE_RE = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{43})(?:;|$)`); // 32 random bytes, base64url

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const userPath = (id) => `users/${id}/user.json`;
const emailPath = (email) => `emails/${sha256(email)}.json`;
const canonPath = (email) => `emails-canon/${sha256(canonEmail(email))}.json`;
const sessionPath = (token) => `sessions/${sha256(token)}.json`;
const giftPath = (userId, slug) => `users/${userId}/gifts/${slug}.json`;
const usernamePath = (name) => `usernames/${name}.json`;

// Gmail ignores dots and +tags, and googlemail.com is the same mailbox: one form, so an address typed another way than
// Google reports it still finds its person. Only for finding an account and for pending/ (lib/social.js); accounts
// themselves stay under the address Google gave. Other domains are only lowercased (dots matter there).
export function canonEmail(email) {
  const s = String(email ?? '').trim().toLowerCase();
  const at = s.lastIndexOf('@');
  const domain = s.slice(at + 1);
  if (at < 1 || (domain !== 'gmail.com' && domain !== 'googlemail.com')) return s;
  return `${s.slice(0, at).split('+')[0].replace(/\./g, '')}@gmail.com`;
}

// ---------- accounts ----------
const saveUser = (user) => putJSON(userPath(user.id), user, { overwrite: true });
export const loadUser = (id) => getJSON(userPath(id));

// What the pages may see of their own account.
export const publicUser = (user) => ({
  name: user.name,
  username: user.username,
  email: user.email,
  picture: user.picture || '',
  bio: user.bio || '',
  createdAt: user.createdAt,
  prefs: {
    asrLang: user.prefs?.asrLang || 'id-ID',
    autoHighlight: user.prefs?.autoHighlight !== false,
    shareCorpus: user.prefs?.shareCorpus !== false
  }
});

// What anyone else may see of an account: never its email or id.
export const publicPerson = (user) => ({ name: user.name, username: user.username });

// ---------- usernames: how friends find each other (@budi) ----------
export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const normUsername = (s) => String(s ?? '').trim().replace(/^@/, '').toLowerCase();

// Takes `name` for account `id`; false when another account has it. An entry that is already this account's is a
// retry (or two requests at once) and counts as taken by it. One pointing to an account that is gone is taken over.
// An entry whose account now has another name (a rename cut short) stays theirs: taking it over could give two accounts
// one name, and a gift sent to @name could reach the wrong person.
async function claimUsername(name, id) {
  try {
    await putJSON(usernamePath(name), { id });
    return true;
  } catch {
    const ref = await getJSON(usernamePath(name));
    if (ref?.id === id) return true;
    if (ref && (await loadUser(ref.id))) return false;
    await putJSON(usernamePath(name), { id }, { overwrite: true });
    return true;
  }
}

// Every account has a username. Accounts from before usernames (2026-12-04) get one the first time they're seen:
// their email's local part (budi.santoso@… → budisantoso), plus 2-4 random digits when that is taken.
export async function ensureUsername(user) {
  if (user.username) return user;
  const base = String(user.email).split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16).padEnd(3, '0');
  for (let i = 0; i < 9; i++) {
    const digits = 2 + Math.floor(i / 3);
    const name = i ? base + String(crypto.randomInt(10 ** digits)).padStart(digits, '0') : base;
    if (await claimUsername(name, user.id)) {
      const fresh = (await loadUser(user.id)) || user; // lists added to user.json since this request began are kept
      fresh.username = name;
      await saveUser(fresh);
      return fresh;
    }
  }
  throw new HttpError(503, 'Please try again.');
}

// The account with this username, or null. A leftover entry (a rename cut short) finds no one.
export async function userByUsername(name) {
  const ref = USERNAME_RE.test(name) && (await getJSON(usernamePath(name)));
  const user = ref && (await loadUser(ref.id));
  return user?.username === name ? user : null;
}

// The account with this email, or null. It may not have logged in since usernames came: it gets one now.
// The same mailbox written another way (canonEmail) finds them too, once they logged in since 2026-12-05.
export async function userByEmail(email) {
  const typed = String(email).toLowerCase();
  const ref = await getJSON(emailPath(typed));
  let user = ref && (await loadUser(ref.id));
  if (!user) {
    const alias = await getJSON(canonPath(typed));
    const found = alias && (await loadUser(alias.id));
    if (found && canonEmail(found.email) === canonEmail(typed)) user = found;
  }
  return user ? ensureUsername(user) : null;
}

// At login: this account is the one its mailbox's canonical form points to (one read; a write only the first time).
async function noteCanon(user) {
  const path = canonPath(user.email);
  if ((await getJSON(path))?.id !== user.id) await putJSON(path, { id: user.id }, { overwrite: true });
}

export async function updateProfile(current, input = {}) {
  // the newest copy, so lists added to user.json since this request began are kept
  const user = (await getJSON(userPath(current.id))) || current;
  if (input.name !== undefined) {
    const name = cleanText(input.name, 40);
    if (!name) throw new HttpError(400, 'Please enter your name.');
    user.name = name;
  }
  if (input.bio !== undefined) {
    user.bio = cleanText(input.bio, 120);
  }
  if (input.prefs && typeof input.prefs === 'object') {
    user.prefs = {
      asrLang: ['id-ID', 'en-US'].includes(input.prefs.asrLang) ? input.prefs.asrLang : (user.prefs?.asrLang || 'id-ID'),
      autoHighlight: input.prefs.autoHighlight !== undefined ? Boolean(input.prefs.autoHighlight) : (user.prefs?.autoHighlight !== false),
      shareCorpus: input.prefs.shareCorpus !== undefined ? Boolean(input.prefs.shareCorpus) : (user.prefs?.shareCorpus !== false)
    };
  }
  let freed = null;
  if (input.username !== undefined) {
    const name = normUsername(input.username);
    if (!USERNAME_RE.test(name)) throw new HttpError(400, 'Usernames are 3-20 letters, numbers or _.');
    if (name !== user.username) {
      if (!(await claimUsername(name, user.id))) throw new HttpError(409, 'That username is taken.');
      freed = user.username;
      user.username = name;
    }
  }
  await saveUser(user);
  // the old name is freed only after the account stopped saying it's theirs: cut short, it stays reserved, never lost
  if (freed) await deleteObject(usernamePath(freed));
  return user;
}

// A Google account ({ sub, email, name }, already checked): logs in the account with that email, or makes one.
// An account from the email + password days joins it (Google proved the email is theirs); its password is dropped.
export async function googleSignIn(profile) {
  const now = new Date().toISOString();
  const email = String(profile.email).toLowerCase();
  const ref = await getJSON(emailPath(email));
  const user = ref && (await getJSON(userPath(ref.id)));
  if (user) {
    if (user.googleSub && user.googleSub !== profile.sub) throw new HttpError(409, 'This email belongs to another Google account.');
    for (const old of ['passwordHash', 'failedLogins', 'lockedUntil', 'verified', 'verifiedAt', 'emailedAt', 'passwordChangedAt']) delete user[old];
    user.priorLogins ??= priorLogins(user);
    Object.assign(user, { googleSub: profile.sub, lastLoginAt: now, picture: profile.picture || '' });
    await saveUser(user);
    await noteCanon(user).catch((e) => console.error(e));
    return ensureUsername(user);
  }
  const name = cleanText(profile.name, 40) || email.split('@')[0].slice(0, 40);
  const fresh = { id: rid(8), name, email, priorLogins: [], googleSub: profile.sub, picture: profile.picture || '', createdAt: now, lastLoginAt: now };
  await putJSON(userPath(fresh.id), fresh);
  // Not overwritten (unless a stale reference points nowhere), so two first logins at the same moment can't both get it.
  await putJSON(emailPath(email), { id: fresh.id }, { overwrite: Boolean(ref) }).catch(async (e) => {
    await deleteObject(userPath(fresh.id));
    throw e;
  });
  await noteCanon(fresh).catch((e) => console.error(e));
  return ensureUsername(fresh);
}

// ---------- sessions: a random token in an HttpOnly cookie; storage keeps only its hash ----------
function readToken(req) {
  return COOKIE_RE.exec(req.headers.cookie || '')?.[1] || null;
}

// Secure on Vercel (always https), not on the local dev server (plain http).
function setCookie(res, value, maxAge) {
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${process.env.VERCEL ? '; Secure' : ''}`);
}

export async function startSession(req, res, user) {
  const old = readToken(req);
  if (old) await deleteObject(sessionPath(old)); // someone else was logged in on this browser
  const token = crypto.randomBytes(32).toString('base64url');
  await putJSON(sessionPath(token), { userId: user.id, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5).toISOString() });
  setCookie(res, token, SESSION_DAYS * 86400);
  await recordActivity(`users/${user.id}`, 'login', user);
}

export async function endSession(req, res) {
  const token = readToken(req);
  if (token) await deleteObject(sessionPath(token));
  setCookie(res, '', 0);
}

// The logged-in account, or null. Sessions from the email + password days don't count: those accounts log in with
// Google once (then they have a googleSub). Logged in since before usernames: it gets one here, so every page has it.
export async function currentUser(req) {
  const token = readToken(req);
  if (!token) return null;
  const session = await getJSON(sessionPath(token));
  if (!session) return null;
  if (Date.parse(session.expiresAt) <= Date.now()) {
    await deleteObject(sessionPath(token)).catch(() => {}); // run out: it is of no use to anyone, so it does not stay in storage
    return null;
  }
  const user = await loadUser(session.userId);
  return user?.googleSub ? ensureUsername(user) : null;
}

export async function requireUser(req, message = 'Please log in first.') {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, message);
  return user;
}

// ---------- thank-you notes: the recipient thanks everyone, each friend finds it on their home page ----------
// A new note pops up once on the home page; after that it waits in the Dashboard and is deleted 7 days after
// it was first opened. (The recipient's voice itself stays with the gift as training data; only the note goes.)
export const THANKS_KEEP_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const expiresAt = (n) => (n.read ? Date.parse(n.readAt || n.at) + THANKS_KEEP_DAYS * DAY_MS : null);

const thanksPath = (userId, slug) => `users/${userId}/thanks/${slug}.json`;

export async function addThanks(userId, note) {
  await putJSON(thanksPath(userId, note.slug), { ...note, read: false }, { overwrite: true });
  await editIndex(userId, 'thanks', (slugs) => [...new Set([...slugs, note.slug])]);
}

// The account's notes, newest first, each with `expiresAt` once opened. Expired ones are deleted here.
// Asked on every home page visit, so the slugs come from user.json (one read) instead of listing a folder.
export async function listThanks(userId) {
  const slugs = await readIndex(userId, 'thanks');
  const notes = (await Promise.all(slugs.map(async (slug) => {
    const path = thanksPath(userId, slug);
    const n = await getJSON(path);
    return n ? { ...n, path } : null;
  }))).filter(Boolean);
  const now = Date.now();
  const live = [];
  const gone = slugs.filter((s) => !notes.some((n) => n.slug === s));
  for (const n of notes.filter((x) => x.at)) {
    const exp = expiresAt(n);
    if (exp && exp <= now) {
      await deleteObject(n.path).catch(() => {});
      gone.push(n.slug);
    } else live.push({ ...n, expiresAt: exp ? new Date(exp).toISOString() : null });
  }
  if (gone.length) await editIndex(userId, 'thanks', (list) => list.filter((s) => !gone.includes(s)));
  return live.sort((a, b) => b.at.localeCompare(a.at));
}

export async function findThanksNote(userId, slug) {
  return (await listThanks(userId)).find((n) => n.slug === slug) || null;
}

// Marks one note (or every unread note) as opened: its 7 days start now.
export async function markThanksRead(userId, slug) {
  const unread = (await listThanks(userId)).filter((n) => !n.read && (!slug || n.slug === slug));
  const readAt = new Date().toISOString();
  await Promise.all(unread.map(({ path, expiresAt: _, ...note }) => putJSON(path, { ...note, read: true, readAt }, { overwrite: true })));
}

// ---------- the gifts an account made ----------
// Kept as a list of slugs in user.json (`gifts`). Accounts from before keep one file per gift
// (users/<id>/gifts/<slug>.json); those are listed once and moved into user.json.
export async function addGift(userId, slug) {
  await addGifts(userId, [slug]);
}

export async function addGifts(userId, slugs) {
  if (slugs.length) await editIndex(userId, 'gifts', (list) => [...new Set([...list, ...slugs])]);
}

export async function forgetGift(userId, slug) {
  await editIndex(userId, 'gifts', (list) => list.filter((s) => s !== slug));
  await deleteObject(giftPath(userId, slug)).catch(() => {});
}

export async function giftSlugs(userId) {
  return readIndex(userId, 'gifts');
}

// ---------- per-account lists in user.json (Blob lists are costly; one small read is not) ----------
// `field` is "gifts" or "thanks": the slugs of the account's gifts / thank-you notes. Older accounts have no list
// yet: it is built once from their folder and saved.
async function legacyIndex(userId, field) {
  return (await listPaths(`users/${userId}/${field}/`)).map((p) => p.slice(p.lastIndexOf('/') + 1, -'.json'.length));
}

async function readIndex(userId, field) {
  const user = await getJSON(userPath(userId));
  if (!user) return [];
  if (Array.isArray(user[field])) return user[field];
  user[field] = await legacyIndex(userId, field);
  await saveUser(user);
  return user[field];
}

async function editIndex(userId, field, change) {
  const user = await getJSON(userPath(userId));
  if (!user) return;
  const before = Array.isArray(user[field]) ? user[field] : await legacyIndex(userId, field);
  user[field] = change(before);
  await saveUser(user);
}

// Every account, newest first, for the team (GET /api/users).
export async function listUsers() {
  const paths = await listPaths('users/');
  const gifts = {};
  for (const [, id, kind] of paths.map((p) => p.split('/'))) if (kind === 'gifts') gifts[id] = (gifts[id] || 0) + 1;
  const users = await Promise.all(paths.filter((p) => p.endsWith('/user.json')).map((p) => getJSON(p)));
  return users.filter(Boolean)
    .map((u) => ({ id: u.id, name: u.name, email: u.email, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt || null, gifts: Array.isArray(u.gifts) ? u.gifts.length : (gifts[u.id] || 0) }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
