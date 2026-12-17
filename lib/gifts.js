// Gift + message model on top of the object store.
//
// gifts/<slug>/gift.json                 one per gift
// gifts/<slug>/msg/<id>.json             one per message (overwritten when the caption is edited; older gifts: <ts>-<id>.json)
// gifts/<slug>/audio/<id>.wav            the recording (16 kHz mono WAV)
// Demo voices are not stored: see lib/demo.js.

import crypto from 'node:crypto';
import { getJSON, putJSON, listPaths, getObject, putObject, deleteObject } from './store.js';
import { HttpError } from './http.js';
import { demoMessages, demoAudio, isDemoId } from './demo.js';
import { ITEM_COLORS, FLOWER_TYPES, DISH_TYPES, SNACK_TYPES, ENVELOPE_TYPES, KRATHONG_TYPES, BULB_SHAPES, FIREWORK_TYPES } from '../public/assets/item-options.js';
import { PICK_MOODS } from '../public/assets/voicefx.js';

// Any gift goes with any occasion (2026-11-27). 'tumpeng' and 'other': older gifts only (read as birthday + tumpeng, just because).
// christmas, business and custom ("Other", with gift.customTitle) added 2026-11-28; teacher, valentine, newyear 2026-12-01.
export const OCCASIONS = ['birthday', 'graduation', 'wedding', 'anniversary', 'lebaran', 'imlek', 'thanks', 'justbecause', 'christmas', 'teacher', 'valentine', 'newyear', 'business', 'custom', 'tumpeng', 'other'];
export const GIFT_FAMILIES = ['cake', 'tumpeng', 'bouquet', 'lanterns', 'angpao', 'river', 'giftbox', 'tree', 'fireworks'];
// The gift of a gift. Older gifts have no cake.family: their occasion picked it, and some "kinds" drew another scene
// (same rule as normalize() in public/assets/themes.js).
const LEGACY_KINDS = { tumpeng: 'tumpeng', angpao: 'angpao', imlek: 'angpao', river: 'river' };
export function familyOf(gift) {
  const fam = gift?.cake?.family, shape = gift?.cake?.shape, occ = gift?.occasion;
  if (GIFT_FAMILIES.includes(fam)) return fam;
  if (occ === 'tumpeng') return 'tumpeng';
  return LEGACY_KINDS[shape] || (occ === 'graduation' ? 'bouquet' : occ === 'wedding' ? 'lanterns' : 'cake');
}
// asr-2026-12 (2026-12-08): any language, so the box says "to improve speech recognition" (was "Indonesian speech recognition")
export const CONSENT_VERSION = 'asr-2026-12';
// the language a voice is in (the speaker picks it; TWM has no automatic detection)
export { cleanLang } from '../public/assets/langs.js';
// The longest recording, in seconds (same as public/assets/recorder.js). 90 s ≈ 2.9 MB of WAV.
export const MAX_RECORDING_SEC = 90;
const ORPHAN_TTL_MS = 30 * 60 * 1000; // 30 minutes for abandoned unsent recordings

// What a friend may add after recording. The mood is only a playback effect (public/assets/voicefx.js):
// the stored WAV is never changed, it stays clean ASR training data. Same keys as voicefx.js PICK_MOODS / cake.js CANDLES, FLAMES, FLAME_SHAPES.
export const MOOD_KEYS = PICK_MOODS;
export const CANDLE_KEYS = ['stripe', 'plain', 'dots', 'swirl', 'gold', 'tall', 'chunky'];
export const FLAME_KEYS = ['classic', 'blue', 'pink', 'green', 'purple', 'ice', 'rainbow'];
export const FLAME_SHAPE_KEYS = ['drop', 'tall', 'round', 'heart', 'star', 'twin', 'sparkler'];
export const cleanMood = (m) => (MOOD_KEYS.includes(m) ? m : 'normal');
export function cleanFlower(value) {
  if (!value || typeof value !== 'object') return null;
  const flower = { type: Object.hasOwn(FLOWER_TYPES, value.type) ? value.type : 'round', color: Object.hasOwn(ITEM_COLORS, value.color) ? value.color : 'pink' };
  if (Object.hasOwn(SNACK_TYPES, value.snack)) flower.snack = value.snack; // a snack bouquet: the friend's snack
  return flower;
}
export function cleanLantern(value) {
  if (!value || typeof value !== 'object') return null;
  return { color: Object.hasOwn(ITEM_COLORS, value.color) ? value.color : 'gold' };
}
export function cleanDish(value) {
  if (!value || typeof value !== 'object') return null;
  return { type: Object.hasOwn(DISH_TYPES, value.type) ? value.type : 'satay' };
}
// The friend's own item on the wedding angpao tree (an envelope design), on the river (the flowers on their floating light)
// or on the Christmas tree (a bulb: its shape and colour).
export function cleanItem(value) {
  if (!value || typeof value !== 'object') return null;
  if (Object.hasOwn(BULB_SHAPES, value.type) || Object.hasOwn(FIREWORK_TYPES, value.type)) return { type: value.type, color: Object.hasOwn(ITEM_COLORS, value.color) ? value.color : 'gold' };
  return Object.hasOwn(ENVELOPE_TYPES, value.type) || Object.hasOwn(KRATHONG_TYPES, value.type) ? { type: value.type } : null;
}
export function cleanCandle(c) {
  if (!c || typeof c !== 'object') return null;
  const body = CANDLE_KEYS.includes(c.body) ? c.body : 'stripe';
  const flame = FLAME_KEYS.includes(c.flame) ? c.flame : 'classic';
  const shape = FLAME_SHAPE_KEYS.includes(c.shape) ? c.shape : 'drop';
  return { body, flame, shape };
}

export function rid(bytes = 8) {
  return crypto.randomBytes(bytes).toString('base64url').replace(/[-_]/g, '').slice(0, Math.ceil(bytes * 1.3)).toLowerCase();
}

function slugify(name) {
  const base = String(name).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20);
  return `${base || 'gift'}-${rid(3).slice(0, 4)}`;
}

// A gift saved by itself on /new before its name was typed (2026-12-16) has a link like "gift-x7k2". At "Continue"
// nobody has that link yet (no voice, no invite), so it takes the name: a new slug when the name part differs, else null.
export function slugForName(slug, recipient) {
  const part = (s) => s.replace(/-[^-]*$/, '');
  const next = slugify(recipient);
  return part(next) === part(slug) ? null : next;
}

export function isSlug(s) {
  return typeof s === 'string' && /^[a-z0-9-]{3,40}$/.test(s);
}

const giftPath = (slug) => `gifts/${slug}/gift.json`;

export async function createGift(input) {
  const slug = slugify(input.recipient);
  const rawPin = String(input.verifyPin || input.verifyAnswer || '1234').replace(/\D/g, '').slice(0, 4);
  const gift = {
    slug,
    recipient: input.recipient,
    occasion: input.occasion,
    customTitle: input.customTitle || '',
    organizer: input.organizer,
    cake: input.cake,
    verifyPin: rawPin.length === 4 ? rawPin : '1234',
    ownerId: input.ownerId, // the organizer's account (lib/accounts.js)
    manageKey: rid(12), // the organizer's dashboard link
    openKey: rid(10), // the recipient's link: whoever has it can listen
    createdAt: new Date().toISOString(),
    // still being made on /new (2026-12-16): saved by itself from the first change, names maybe empty, until "Continue"
    ...(input.making ? { making: true } : {})
  };
  await putJSON(giftPath(slug), gift);
  return gift;
}

export async function loadGift(slug) {
  if (!isSlug(slug)) throw new HttpError(404, 'Gift not found');
  const gift = await getJSON(giftPath(slug));
  if (!gift) throw new HttpError(404, 'Gift not found');
  return gift;
}

export async function saveGift(gift) {
  await putJSON(giftPath(gift.slug), gift, { overwrite: true });
}

export function checkVerifyPin(gift, pin) {
  const got = String(pin ?? '').trim();
  if (!got) return false;
  const expected = String(gift.verifyPin || '1234').trim();
  return got === expected;
}
export const checkVerifyAnswer = checkVerifyPin;

// May this request listen to the gift? Only the recipient: their link's key AND the 4-digit PIN.
// Friends know the slug, so neither the slug nor an account is ever enough. (Gifts from before the PIN: the key alone;
// gifts from before the key: their unlockAt.)
export function canOpen(gift, key, { pin = '' } = {}) {
  if (gift.openKey) {
    if (!key || key !== gift.openKey) return false;
    return gift.verifyPin ? checkVerifyPin(gift, pin) : true;
  }
  return Boolean(gift.unlockAt) && Date.now() >= Date.parse(gift.unlockAt);
}

// Sent in the app to this account first, then to someone else (api/manage.js sendTo): it is no longer theirs to open,
// whatever key and PIN they hold. Checked before the PIN wherever a recipient is let in (reveal, audio, thanks), so a
// right or wrong PIN answers the same to them.
export const tookBack = (gift, user) => Boolean(user) && (gift.unsent || []).includes(user.id);

// Length in seconds of a 44-byte-header PCM WAV (what the browser recorder writes), or null.
export function wavDuration(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;
  const byteRate = buf.readUInt32LE(28);
  if (!byteRate) return null;
  return (buf.length - 44) / byteRate;
}

// Extracts VAD speech boundaries (start/end seconds), RMS energy, and a 32-bar waveform envelope from 16-bit PCM WAV.
export function analyzeWav(buf, barsCount = 32) {
  const durationSec = wavDuration(buf);
  if (durationSec === null) return null;
  const totalSamples = Math.floor((buf.length - 44) / 2);
  if (totalSamples <= 0) return { durationSec, rms: 0, peak: 0, speechStartSec: 0, speechEndSec: durationSec, waveform: Array(barsCount).fill(20) };

  const blockSize = Math.max(1, Math.floor(totalSamples / barsCount));
  const blockRms = [];
  let sumSqAll = 0;
  let peakAll = 0;

  for (let b = 0; b < barsCount; b++) {
    const start = b * blockSize;
    const end = b === barsCount - 1 ? totalSamples : Math.min(totalSamples, (b + 1) * blockSize);
    let sumSq = 0;
    const count = Math.max(1, end - start);
    const stride = Math.max(1, Math.floor(count / 200));
    let sampled = 0;
    for (let i = start; i < end; i += stride) {
      const v = buf.readInt16LE(44 + i * 2) / 32768;
      const abs = Math.abs(v);
      if (abs > peakAll) peakAll = abs;
      sumSq += v * v;
      sampled++;
    }
    const r = Math.sqrt(sumSq / Math.max(1, sampled));
    blockRms.push(r);
    sumSqAll += r * r;
  }

  const rms = Math.sqrt(sumSqAll / barsCount);
  const maxBlock = Math.max(0.01, ...blockRms);
  const waveform = blockRms.map((r) => Math.max(14, Math.min(100, Math.round((r / maxBlock) * 92 + 8))));

  // Voice Activity Detection (VAD) window for accurate word-level karaoke timing
  const vadThreshold = Math.max(0.008, maxBlock * 0.18);
  let firstActive = blockRms.findIndex((r) => r >= vadThreshold);
  let lastActive = -1;
  for (let b = blockRms.length - 1; b >= 0; b--) {
    if (blockRms[b] >= vadThreshold) { lastActive = b; break; }
  }
  if (firstActive === -1) { firstActive = 0; lastActive = barsCount - 1; }
  const speechStartSec = +((firstActive / barsCount) * durationSec).toFixed(2);
  const speechEndSec = +(((lastActive + 1) / barsCount) * durationSec).toFixed(2);

  return { durationSec, rms, peak: peakAll, speechStartSec, speechEndSec, waveform };
}

// Public view of a gift (no secret keys, no raw verification PIN, nobody it was sent to or who was invited).
export function publicGift(gift) {
  const { manageKey, openKey, unlockAt, ownerId, verifyPin, verifyQuestion, verifyAnswer, thanks, demo, priorShareAt, sentAt, openedAt, openedBy, sentTo, sentToId, unsent, invited, invitedPending, ...rest } = gift;
  return {
    ...rest,
    pinLength: String(verifyPin || '1234').length,
    hasVerification: true
  };
}

async function messagePaths(slug) {
  return listPaths(`gifts/${slug}/msg/`);
}
// New messages are stored by id alone, so one can be read without listing the folder (a list is a costly Blob
// operation). Older ones are named <ts>-<id>.json and still found by listing.
const messagePath = (slug, id) => `gifts/${slug}/msg/${id}.json`;

export async function countMessages(gift) {
  const msgs = await loadMessages(gift.slug, gift);
  return msgs.filter((m) => m.finalText || m.demo).length; // saved voices only: a friend's unsent draft is not a voice yet
}

// Every message of a gift, oldest first. Pass the gift to include its demo voices (lib/demo.js).
export async function loadMessages(slug, gift = null) {
  const paths = await messagePaths(slug);
  const now = Date.now();
  const items = await Promise.all(paths.map(async (p) => {
    const m = await getJSON(p);
    if (!m) return null;
    // Auto-prune abandoned unsent recordings older than 30 minutes
    if (!m.finalText && !m.demo && now - Date.parse(m.createdAt) > ORPHAN_TTL_MS) {
      await deleteMessage(p, m).catch(() => {});
      return null;
    }
    return { ...m, _path: p };
  }));
  const demos = await demoMessages(gift);
  return [...items.filter(Boolean), ...demos].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// One message by id. A demo voice is found only when the gift is passed (it has no path: it isn't stored).
export async function findMessage(slug, id, gift = null) {
  if (!/^[a-z0-9]{6,20}$/.test(String(id))) throw new HttpError(404, 'Message not found');
  if (gift && isDemoId(id)) {
    const msg = (await demoMessages(gift)).find((m) => m.id === id);
    if (!msg) throw new HttpError(404, 'Message not found');
    return { msg, path: null };
  }
  let p = messagePath(slug, id);
  let msg = await getJSON(p);
  if (!msg) {
    p = (await messagePaths(slug)).find((x) => x.endsWith(`-${id}.json`));
    msg = p && (await getJSON(p));
  }
  if (!msg) throw new HttpError(404, 'Message not found');
  return { msg, path: p };
}

export async function createMessage(slug, msg, wav) {
  const id = rid(8);
  const audioPath = `gifts/${slug}/audio/${id}.wav`;
  await putObject(audioPath, wav, 'audio/wav');
  const full = { id, ...msg, audioPath, token: rid(10), createdAt: new Date().toISOString() };
  await putJSON(messagePath(slug, id), full);
  return full;
}

export async function updateMessage(path, msg) {
  await putJSON(path, msg, { overwrite: true });
}

export async function deleteMessage(path, msg) {
  await deleteObject(path);
  if (msg.audioPath) await deleteObject(msg.audioPath);
}

// Deletes the whole gift: gift.json, every message and every recording.
export async function deleteGift(slug) {
  for (const p of await listPaths(`gifts/${slug}/`)) await deleteObject(p);
}

export async function loadAudio(msg) {
  return msg.demoFile ? demoAudio(msg) : getObject(msg.audioPath);
}

export async function listAllGiftSlugs() {
  const paths = await listPaths('gifts/');
  return [...new Set(paths.filter((p) => p.endsWith('/gift.json')).map((p) => p.split('/')[1]))];
}

// ---------- the recipient's thank-you voices ----------
// gifts/<slug>/thanks/<id>.json + gifts/<slug>/thanks-audio/<id>.wav
// One voice for everyone, or one per friend. Recorded with consent, run through ASR and corrected like
// any message, so they are training data too (exported with kind "thanks"). Friends hear only theirs.
export async function createThanksVoice(slug, rec, wav) {
  const id = rid(8);
  const audioPath = `gifts/${slug}/thanks-audio/${id}.wav`;
  await putObject(audioPath, wav, 'audio/wav');
  const full = { id, kind: 'thanks', ...rec, audioPath, token: rid(10), createdAt: new Date().toISOString() };
  await putJSON(`gifts/${slug}/thanks/${id}.json`, full);
  return full;
}

export async function loadThanksVoices(slug) {
  const paths = await listPaths(`gifts/${slug}/thanks/`);
  const items = await Promise.all(paths.map(async (p) => { const v = await getJSON(p); return v ? { ...v, _path: p } : null; }));
  return items.filter(Boolean).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function findThanksVoice(slug, id) {
  if (!/^[a-z0-9]{6,20}$/.test(String(id))) throw new HttpError(404, 'Voice not found');
  const p = `gifts/${slug}/thanks/${id}.json`;
  const voice = await getJSON(p);
  if (!voice) throw new HttpError(404, 'Voice not found');
  return { voice, path: p };
}

export async function deleteThanksVoice(path, voice) {
  await deleteObject(path);
  if (voice.audioPath) await deleteObject(voice.audioPath);
}

// Who has the recipient's thank-you (2026-12-07, asked by Revallo: send to some now, the others later; a friend who has
// one can't be picked again): gift.thanks.to = { friendKey: { at, kind: "voice" | "note" } }. A thank-you sent before
// (gift.thanks without `to`) went to everyone at once: null = all of them. No thank-you yet: {}.
export function thanksTo(gift) {
  if (!gift.thanks) return {};
  return gift.thanks.to && typeof gift.thanks.to === 'object' ? gift.thanks.to : null;
}

// The friends a thank-you can go to: one per account that recorded (the recipient left out), keyed by
// their first message's id, so a page never sees account ids.
export function friendsOf(messages, recipientUserId) {
  const byUser = new Map();
  for (const m of messages) {
    if (!m.finalText || m.demo || !m.userId || m.userId === recipientUserId || byUser.has(m.userId)) continue;
    byUser.set(m.userId, { key: m.id, name: m.sender, userId: m.userId });
  }
  return [...byUser.values()];
}
