// Limits that protect storage, the ASR quota and the training data from floods (one friend recording 50 times).
// Signing up and emails have no daily cap (decided 2026-11-12); emails only wait a minute between two of a kind
// (lib/accounts.js). Brevo's free tier still stops at 300 emails a day in all. Counters live in storage, so they hold across serverless instances.
// Two requests at the same moment can both pass (storage is last-write-wins): fine for limits this loose.
//
// limits/<name>/<sha256(who)>-<period>.json   { n }

import crypto from 'node:crypto';
import { getJSON, putJSON, countUp } from './store.js';
import { HttpError } from './http.js';

export const LIMITS = {
  recordingsPerGift: 3, // one account's voices in one gift (drafts count, "record again" frees one)
  recordingsPerDay: 20, // one account, every gift: each one is an ASR call
  giftsPerDay: 10, // gifts one account creates
  liveStreamsPerDay: 40, // live-words streams (one per recording try; each opens a TWM stream)
  friendAddsPerDay: 40, // new friends + lookups that found no one: also slows down guessing which emails have an account
  waitingPerDay: 100, // invites, gifts and friend adds for a Gmail with no account yet (a class is 40): their own count, so they don't use up the friend adds
  pinTriesPerHour: 8, // wrong PINs of one account on one gift
  pinTriesPerGiftDay: 40 // wrong PINs on one gift from every account that never opened it (a new Google account is cheap)
};

const day = () => new Date().toISOString().slice(0, 10);
const path = (name, who, period) => `limits/${name}/${crypto.createHash('sha256').update(String(who)).digest('hex').slice(0, 32)}-${period}.json`;

// Counts one more use; throws 429 with `message` when `max` were already used in this period.
async function bump(name, who, period, max, message) {
  const p = path(name, who, period);
  const n = (await getJSON(p))?.n || 0;
  if (n >= max) throw new HttpError(429, message);
  await putJSON(p, { n: n + 1 }, { overwrite: true });
}

export const countRecording = (userId) =>
  bump('recordings', userId, day(), LIMITS.recordingsPerDay, 'You’ve recorded a lot today. Please try again tomorrow.');

export const countLive = (userId) =>
  bump('live', userId, day(), LIMITS.liveStreamsPerDay, 'Live words are off for today.');

export const countGift = (userId) =>
  bump('gifts', userId, day(), LIMITS.giftsPerDay, 'You’ve made a lot of gifts today. Please try again tomorrow.');

// One text for both counters: a spent limit must not say whether the address typed has an account (friends) or not (waiting).
const TOO_MANY_PEOPLE = 'You’ve added or invited a lot of people today. Please try again tomorrow.';

export const countFriendAdd = (userId) =>
  bump('friends', userId, day(), LIMITS.friendAddsPerDay, TOO_MANY_PEOPLE);

export const countWaiting = (userId) =>
  bump('waiting', userId, day(), LIMITS.waitingPerDay, TOO_MANY_PEOPLE);

// ---------- the gift's PIN (2026-12-22) ----------
// Four digits are only 10,000 tries, and whoever holds the recipient's link can try them (the link is sent apart from
// the PIN, it may sit in a group chat, and someone a gift was taken back from still has it). So every try is counted
// before the PIN is looked at, in one step (countUp), and a right PIN gives its count back: a burst of requests at the
// same moment can't get past the limit, and opening the gift again and again never uses it up. While a limit is spent
// a right PIN is refused too, else guessing would simply go on.
// known = the account the gift was sent to in the app, or one that opened it before: only its own count applies, so
// someone guessing from many accounts can't lock the recipient out.
const hour = () => new Date().toISOString().slice(0, 13);

export async function pinTry(slug, userId, { known = false, organizer = '' } = {}) {
  const mine = path('pin', `${slug}:${userId}`, hour()), all = path('pin-gift', slug, day());
  if ((await countUp(mine, 1, 2 * 3600)) > LIMITS.pinTriesPerHour) {
    throw new HttpError(429, 'Too many wrong PINs. Please wait an hour, then try again.');
  }
  if (!known && (await countUp(all, 1, 2 * 86400)) > LIMITS.pinTriesPerGiftDay) {
    throw new HttpError(429, `Too many wrong PINs on this gift today. Try again tomorrow${organizer ? `, or ask ${organizer} to send it to your Voice Gift account` : ''}.`);
  }
  // the PIN was right: this try is not counted after all
  return async () => {
    await countUp(mine, -1, 2 * 3600);
    if (!known) await countUp(all, -1, 2 * 86400);
  };
}
