// Test data (2026-12-16): accounts, gifts and voices marked as test, to see the app and its counters full.
// Everything it writes has `test: true` and `seed: <run>`, and a run file (seed/runs/<run>.json) lists all of it,
// so --clean takes every piece away again. /admin/analytics says how much of what it counts is test data.
//
//   node scripts/seed.mjs                  local storage (.data/), what `npm run dev` reads
//   node scripts/seed.mjs --gift <slug>    the voices go into that gift instead of three new ones
//   node scripts/seed.mjs --voices <dir>   real human recordings instead of the TTS ones (see folderVoices; one
//                                          open set: node scripts/fetch-voices.mjs, Google FLEURS, CC BY 4.0)
//   node scripts/seed.mjs --clean          removes every run
// On myvoicegift.com: the same with --prod and the production storage keys, e.g.
//   vercel env pull .env.production.local --environment=production
//   node --env-file=.env.production.local scripts/seed.mjs --prod        (and --prod --clean)
//
// Per voice: one account (no email: no mail; no Google id: nobody can log in as it; no username: nobody finds it),
// one recording with its words as the caption (the 30 TTS ones of demo/, or --voices), and one visit (Direct) in our
// own counter.
// Never: TWM (asrProvider "test", no task id, so /admin/asr can't send it), push, email, friends, the ASR export
// (api/export.js and api/asr.js skip test: true; consent is false: no person agreed to anything, these are TTS).
// Vercel's own Analytics counts real browsers only: it sees none of this.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { storageKind, putJSON, putObject, getJSON, listPaths, deleteObject, addView } from '../lib/store.js';
import { createGift, saveGift, loadGift, analyzeWav, deleteGift, familyOf, rid } from '../lib/gifts.js';
import { addGift, forgetGift } from '../lib/accounts.js';
import { evenWords } from '../lib/asr.js';
import { ENVELOPE_TYPES, KRATHONG_TYPES, BULB_SHAPES, FIREWORK_TYPES, WISH_TYPES } from '../public/assets/item-options.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
const PROD = args.includes('--prod');
const stop = (text) => { console.error(text); process.exit(1); };

// Never by accident: --prod only with remote storage, and without --prod only the local folder of this project.
if (PROD && storageKind !== 'upstash-redis') stop('No production storage keys. Run: node --env-file=.env.production.local scripts/seed.mjs --prod');
if (!PROD && storageKind !== 'local') stop(`This would write to ${storageKind}. Add --prod if that is what you mean.`);
if (!PROD && process.cwd() !== ROOT) stop(`Run it from the project folder (${ROOT}): local storage is ./.data`);

const ORIGIN = PROD ? 'https://myvoicegift.com' : 'http://localhost:3000';
const dayOf = (t) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date(t)); // as api/analytics.js

// ---------- seed ----------
const GIFTS = [
  { occasion: 'birthday', recipient: 'Dimas', family: 'cake' },
  { occasion: 'graduation', recipient: 'Nadia', family: 'bouquet' },
  { occasion: 'wedding', recipient: 'Rina & Bayu', family: 'lanterns' }
];
const RECORDINGS = { birthday: 'birthday', graduation: 'graduation', wedding: 'wedding', tumpeng: 'birthday' }; // else birthday
const MOODS = ['normal', 'dangdut', 'sad', 'helium', 'videoke'];
const COLORS = ['gold', 'pink', 'mint', 'blue', 'lilac'];
const CANDLES = [
  { body: 'stripe', flame: 'classic', shape: 'drop' }, { body: 'gold', flame: 'rainbow', shape: 'sparkler' },
  { body: 'dots', flame: 'blue', shape: 'round' }, { body: 'swirl', flame: 'pink', shape: 'heart' },
  { body: 'plain', flame: 'green', shape: 'tall' }, { body: 'tall', flame: 'purple', shape: 'star' },
  { body: 'chunky', flame: 'classic', shape: 'twin' }, { body: 'stripe', flame: 'ice', shape: 'drop' },
  { body: 'gold', flame: 'classic', shape: 'heart' }, { body: 'dots', flame: 'rainbow', shape: 'star' }
];
const pick = (list, i) => list[i % list.length];
const voices = (n = 0) => `${n} voice${n === 1 ? '' : 's'}`;

// The look a friend would pick after recording, as on the sample gift (lib/demo.js).
function looks(family, i) {
  const item = family === 'tree' ? { type: pick(Object.keys(BULB_SHAPES), i), color: pick(COLORS, i) }
    : family === 'jar' ? { type: pick(Object.keys(WISH_TYPES), i), color: pick(COLORS, i) }
    : family === 'fireworks' ? { type: pick(Object.keys(FIREWORK_TYPES), i), color: pick(COLORS, i) }
    : { type: pick(Object.keys(family === 'river' ? KRATHONG_TYPES : ENVELOPE_TYPES), i) };
  return {
    mood: pick(MOODS, i), candle: pick(CANDLES, i), item,
    flower: { type: pick(['round', 'tulip', 'rose', 'daisy'], i), color: pick(COLORS, i) },
    lantern: { color: pick(COLORS, i) },
    dish: { type: pick(['satay', 'ketupat', 'chicken', 'egg', 'lontong', 'tempeh', 'perkedel', 'krupuk'], i) }
  };
}

// The voices: { name, text, wav, source? }. By default the 30 TTS recordings of demo/, by occasion.
async function demoVoices(occasion) {
  const key = RECORDINGS[occasion] || 'birthday';
  const scripts = JSON.parse(await fs.readFile(path.join(ROOT, 'demo', 'voices.json'), 'utf8'));
  return Promise.all(scripts[key].map(async (s, i) => ({
    name: s.name, text: s.text, wav: await fs.readFile(path.join(ROOT, 'demo', `${key}-${String(i + 1).padStart(2, '0')}.wav`))
  })));
}

// Any audio ffmpeg reads, as the app records it: 16 kHz mono 16-bit WAV, 90 s at most.
async function toWav(file) {
  const pcm = await new Promise((resolve, reject) => execFile('ffmpeg', ['-v', 'error', '-i', file, '-t', '90', '-ac', '1', '-ar', '16000', '-f', 's16le', 'pipe:1'],
    { encoding: 'buffer', maxBuffer: 16e6 }, (e, out) => (e ? reject(e) : resolve(out))));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVE', 8); head.write('fmt ', 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(16000, 24);
  head.writeUInt32LE(32000, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

// --voices <folder>: real recordings. <folder>/voices.json = [{ file, text, name?, source? }]: text = what is said (the
// caption), source = where it is from and its licence (kept on the message). Too short or silent ones are left out,
// as the app would refuse them.
const NAMES = ['Ayu', 'Budi', 'Sari', 'Andi', 'Dewi', 'Rizky', 'Putri', 'Agus', 'Indah', 'Fajar'];
async function folderVoices(dir) {
  const list = JSON.parse(await fs.readFile(path.join(dir, 'voices.json'), 'utf8'));
  const out = [];
  for (const [i, v] of list.entries()) {
    const file = path.resolve(dir, String(v.file || ''));
    if (path.dirname(file) !== path.resolve(dir)) stop(`${v.file}: only files inside ${dir}`);
    if (!String(v.text || '').trim()) stop(`${v.file}: no text (the caption)`);
    const wav = await toWav(file);
    const info = analyzeWav(wav);
    if (!info || info.durationSec < 0.8 || info.peak < 0.005) { console.warn(`${v.file}: too short or silent, left out`); continue; }
    out.push({ name: v.name || pick(NAMES, i), text: String(v.text).trim(), source: v.source ? String(v.source) : undefined, wav });
  }
  if (!out.length) stop(`No usable voices in ${dir}`);
  return out;
}

async function seed() {
  const run = rid(4);
  const mark = { test: true, seed: run };
  const real = option('voices') ? await folderVoices(path.resolve(option('voices'))) : null;
  const accounts = [];
  const made = []; // gifts this run made (deleted whole by --clean)
  const messages = []; // every voice this run put in a gift
  const links = [];

  async function account(name) {
    const at = new Date().toISOString();
    const user = { id: rid(8), name, email: '', googleSub: '', picture: '', createdAt: at, lastLoginAt: null, ...mark };
    await putJSON(`users/${user.id}/user.json`, user);
    accounts.push(user.id);
    return user;
  }

  const count = {}; // voices per gift, for the summary
  async function voice(gift, sample, i) {
    const speaker = await account(sample.name);
    const { wav } = sample;
    const { durationSec, speechStartSec, speechEndSec, waveform } = analyzeWav(wav);
    const words = evenWords(sample.text, durationSec, new Set(), speechStartSec, speechEndSec);
    const id = rid(8);
    const at = new Date().toISOString();
    const audioPath = `gifts/${gift.slug}/audio/${id}.wav`;
    await putObject(audioPath, wav, 'audio/wav');
    const msgPath = `gifts/${gift.slug}/msg/${id}.json`;
    await putJSON(msgPath, {
      id, sender: sample.name, userId: speaker.id, durationSec: +durationSec.toFixed(2), speechStartSec, speechEndSec, waveform,
      asrProvider: 'test', lang: 'id', asrText: sample.text, asrWords: words, asrTypos: [], asrTaskId: null,
      finalText: sample.text, finalWords: words, edited: false, corrections: [],
      ...looks(familyOf(gift), i),
      consent: false, userAgent: 'scripts/seed.mjs', source: sample.source,
      audioPath, token: rid(10), createdAt: at, firstSavedAt: at, sentAt: at, ...mark
    });
    messages.push(msgPath);
    count[gift.slug] = (count[gift.slug] || 0) + 1;
  }

  const target = option('gift');
  if (target) {
    const gift = await loadGift(target);
    for (const [i, v] of (real || await demoVoices(gift.occasion)).entries()) await voice(gift, v, i);
    links.push(`${gift.recipient}: +${voices(count[gift.slug])} → ${ORIGIN}/g/${gift.slug} (dashboard: your own link)`);
  } else {
    const organizer = await account('Tim Tes');
    const gifts = [];
    for (const g of GIFTS) {
      const name = g.recipient.split(/\s*&\s*/)[0];
      const gift = await createGift({
        recipient: g.recipient, occasion: g.occasion, organizer: organizer.name, verifyPin: '1234', ownerId: organizer.id,
        cake: { family: g.family, shape: 'classic', font: 'script', name: g.family === 'lanterns' ? g.recipient : name, stickers: [] }
      });
      Object.assign(gift, mark);
      await saveGift(gift);
      await addGift(organizer.id, gift.slug);
      made.push(gift.slug);
      gifts.push(gift);
    }
    // real voices are shared out over the three gifts; the TTS ones go to the gift of their occasion
    if (real) for (const [i, v] of real.entries()) await voice(gifts[i % gifts.length], v, Math.floor(i / gifts.length));
    else for (const gift of gifts) for (const [i, v] of (await demoVoices(gift.occasion)).entries()) await voice(gift, v, i);
    for (const gift of gifts) {
      links.push(`${gift.recipient} (${gift.occasion}, ${voices(count[gift.slug])})\n  recipient: ${ORIGIN}/r/${gift.slug}?k=${gift.openKey}  PIN 1234\n  dashboard: ${ORIGIN}/m/${gift.slug}?k=${gift.manageKey}`);
    }
  }

  // one visit per account in our own counter, the way api/analytics.js counts a browser
  const day = dayOf(Date.now());
  const visitors = [];
  for (let i = 0; i < accounts.length; i++) {
    const visitor = createHash('sha256').update(day + randomBytes(16).toString('hex')).digest('hex');
    await addView(day, 'Direct', visitor);
    visitors.push(visitor);
  }

  await putJSON(`seed/runs/${run}.json`, { run, at: new Date().toISOString(), accounts, gifts: made, messages, visits: { day, source: 'Direct', visitors } });
  console.log(`Run ${run} on ${PROD ? 'myvoicegift.com' : 'local storage'}: ${accounts.length} test accounts, ${made.length} gifts, ${messages.length} voices, ${visitors.length} visits.`);
  for (const line of links) console.log('\n' + line);
  console.log(`\nRemove it all: node ${PROD ? '--env-file=.env.production.local ' : ''}scripts/seed.mjs ${PROD ? '--prod ' : ''}--clean`);
}

// ---------- clean ----------
async function redis(commands) {
  const base = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
  const res = await fetch(`${base}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands)
  });
  const data = await res.json().catch(() => null);
  const failed = Array.isArray(data) ? data.find((r) => r.error) : { error: `HTTP ${res.status}` };
  if (!res.ok || failed) throw new Error(`Upstash: ${failed?.error || res.status}`);
}

// Local only: the folders a run made, once their files are gone (Redis has no folders).
const prune = (rel) => storageKind === 'local' ? fs.rm(path.join(ROOT, '.data', rel), { recursive: true, force: true }) : null;

// Takes the run's visits out of the counter again (lib/store.js addView: one view + one visitor each).
async function dropVisits({ day, source, visitors }) {
  if (!visitors?.length) return;
  if (storageKind === 'upstash-redis') {
    await redis([
      ['HINCRBY', 'vg:{traffic}:daily', `${day}/views`, -visitors.length],
      ['HINCRBY', 'vg:{traffic}:daily', `${day}/${source}`, -visitors.length],
      ['SREM', `vg:{traffic}:seen:${day}`, ...visitors]
    ]);
    return;
  }
  const mine = new Set(visitors.map((v) => `/${source}/${v}.json`));
  for (const p of await listPaths(`traffic/${day}/`)) {
    if (![...mine].some((end) => p.endsWith(end))) continue;
    await deleteObject(p);
    await prune(path.dirname(path.dirname(p))); // traffic/<day>/<time>-<uuid>: one folder per visit
  }
}

async function clean() {
  const runs = (await listPaths('seed/runs/')).filter((p) => p.endsWith('.json'));
  if (!runs.length) return console.log('No test data to remove.');
  for (const runPath of runs) {
    const run = await getJSON(runPath);
    if (run) {
      const ids = new Set(run.accounts);
      // gifts the run made, whole (their voices, thank-yous, everything), as "Delete gift" on /m/ does
      for (const slug of run.gifts) {
        const gift = await getJSON(`gifts/${slug}/gift.json`);
        await deleteGift(slug);
        await prune(`gifts/${slug}`);
        if (gift?.ownerId && !ids.has(gift.ownerId)) await forgetGift(gift.ownerId, slug);
      }
      // voices put into a gift that stays (--gift)
      for (const p of run.messages) {
        const msg = await getJSON(p);
        if (msg?.seed !== run.run) continue;
        await deleteObject(p);
        await deleteObject(msg.audioPath).catch(() => {});
      }
      // the accounts, and their place in real people's friends (opening a gift befriends its organizer)
      for (const id of ids) {
        const social = await getJSON(`users/${id}/social.json`);
        for (const other of social?.friends || []) {
          if (ids.has(other)) continue;
          const theirs = await getJSON(`users/${other}/social.json`);
          if (theirs?.friends?.includes(id)) await putJSON(`users/${other}/social.json`, { ...theirs, friends: theirs.friends.filter((f) => f !== id) }, { overwrite: true });
        }
        for (const p of await listPaths(`users/${id}/`)) await deleteObject(p);
        await prune(`users/${id}`);
      }
      await dropVisits(run.visits || {});
      console.log(`Run ${run.run}: removed ${run.accounts.length} accounts, ${run.gifts.length} gifts, ${run.messages.length} voices, ${run.visits?.visitors?.length || 0} visits.`);
    }
    await deleteObject(runPath);
  }
  if (!(await listPaths('seed/')).length) await prune('seed');
}

await (args.includes('--clean') ? clean() : seed());
