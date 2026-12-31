// Demo voices: made once with TTS (demo/voices.json + demo/<occasion>-NN.wav, bundled with the functions via
// `includeFiles` in vercel.json). They are never written to storage: a gift only keeps `demo: { at, hidden }` in its
// gift.json, and the messages are built here on every read. That keeps "+ Add demo voices" at one storage write
// instead of two per voice.
// Demo messages are marked demo: true, so they are never training data (export and stats skip them) and get no thank-you.

import fs from 'node:fs/promises';
import path from 'node:path';
import { evenWords } from './asr.js';
import { CONSENT_VERSION, familyOf } from './gifts.js';
import { ENVELOPE_TYPES, KRATHONG_TYPES, BULB_SHAPES, FIREWORK_TYPES, WISH_TYPES } from '../public/assets/item-options.js';

const DEMO_DIR = path.join(process.cwd(), 'demo');
// The organizer adds 5 or 15 demo voices (2026-12-04; was 5 only). There are 10 recordings per occasion, so voices
// 11-15 reuse recordings 1-5 under other names and moods. gift.demo.count keeps the choice (older gifts: 5).
export const DEMO_COUNTS = [5, 15];
export const DEMO_COUNT = 5; // the default
export const demoCount = (gift) => (DEMO_COUNTS.includes(gift?.demo?.count) ? gift.demo.count : DEMO_COUNT);
// Only the five a friend can pick (voicefx.js PICK_MOODS), one per voice in order: the first is plain, then the funny ones.
const MOODS = ['normal', 'dangdut', 'helium', 'sad', 'videoke'];
const EXTRA_NAMES = ['Rani', 'Bagus', 'Wulan', 'Teguh', 'Sinta'];
const CANDLES = [
  { body: 'gold', flame: 'classic', shape: 'drop' }, { body: 'stripe', flame: 'rainbow', shape: 'sparkler' },
  { body: 'dots', flame: 'blue', shape: 'star' }, { body: 'swirl', flame: 'pink', shape: 'heart' },
  { body: 'gold', flame: 'purple', shape: 'twin' }, { body: 'tall', flame: 'purple', shape: 'star' },
  { body: 'chunky', flame: 'classic', shape: 'twin' }, { body: 'stripe', flame: 'ice', shape: 'drop' },
  { body: 'gold', flame: 'classic', shape: 'heart' }, { body: 'dots', flame: 'rainbow', shape: 'star' }
];

export const isDemoId = (id) => /^demo\d{2}$/.test(String(id));

let scripts;
const durations = new Map();

// Recordings exist for birthday, graduation and wedding (and the older occasions that read as them). The other
// occasions get none: a birthday wish on a Lebaran gift would be wrong (decided 2026-11-27).
const SAME_AS = { tumpeng: 'birthday' };
async function samples(occasion) {
  scripts ||= JSON.parse(await fs.readFile(path.join(DEMO_DIR, 'voices.json'), 'utf8'));
  const key = SAME_AS[occasion] || occasion;
  return Array.isArray(scripts[key]) ? { key, list: scripts[key] } : null;
}
export const hasDemo = async (occasion) => Boolean(await samples(occasion));

async function durationOf(file) {
  if (!durations.has(file)) {
    // only the header is needed for the length
    const fh = await fs.open(file);
    try {
      const { size } = await fh.stat();
      const head = Buffer.alloc(44);
      await fh.read(head, 0, 44, 0);
      const perSec = head.toString('ascii', 8, 12) === 'WAVE' ? head.readUInt32LE(28) : 0; // byte rate
      durations.set(file, perSec ? +((size - 44) / perSec).toFixed(2) : 3);
    } finally {
      await fh.close();
    }
  }
  return durations.get(file);
}

// The words with their times. A sample voice has `lines` ([start, end, text] in seconds, read off its pauses), so a shout
// lights up when it is shouted; the others are spread evenly.
const wordsOf = (v, sec) => (v.lines ? v.lines.flatMap(([from, to, text]) => evenWords(text, sec, new Set(), from, to)) : evenWords(v.text, sec));

// Demo messages, shaped like stored messages. Since 2026-12-10 (asked by Revallo, before the public launch) only the
// sample gift has them: a real gift holds real voices only. A gift that got demo voices before keeps `gift.demo` in
// its file, but they are no longer built, so they are gone from its pages, its counts and the recipient's opening.
export async function demoMessages(gift) {
  if (!gift?.demo || gift.slug !== SAMPLE_SLUG) return [];
  const set = await samples('sample'); // its own five voices (2026-12-31), not the birthday ones
  if (!set) return [];
  const { key, list } = set;
  const hidden = new Set(gift.demo.hidden || []);
  const start = Date.parse(gift.demo.at) || Date.now();
  const out = [];
  for (let i = 0; i < demoCount(gift); i++) {
    const id = `demo${String(i).padStart(2, '0')}`;
    if (hidden.has(id)) continue;
    const source = i % list.length;
    const sample = list[source];
    const file = path.join(DEMO_DIR, `${key}-${String(source + 1).padStart(2, '0')}.wav`);
    const durationSec = await durationOf(file);
    const words = wordsOf(sample, durationSec);
    const text = sample.text || sample.lines.map((l) => l[2]).join(' ');
    out.push({
      id, sender: i < list.length ? sample.name : EXTRA_NAMES[(i - list.length) % EXTRA_NAMES.length], durationSec,
      asrProvider: 'demo', asrText: text, asrWords: words, finalText: text, finalWords: words,
      edited: false, corrections: [],
      mood: sample.mood || MOODS[i % MOODS.length], candle: CANDLES[i % CANDLES.length],
      flower: { type: ['round', 'tulip', 'rose', 'daisy'][i % 4], color: ['pink', 'gold', 'mint', 'blue', 'lilac'][i % 5] },
      lantern: { color: ['gold', 'pink', 'mint', 'blue', 'lilac'][i % 5] },
      dish: { type: ['satay', 'ketupat', 'chicken', 'egg', 'lontong', 'tempeh', 'perkedel', 'krupuk'][i % 8] },
      item: familyOf(gift) === 'tree' ? { type: Object.keys(BULB_SHAPES)[i % 4], color: ['gold', 'pink', 'mint', 'blue', 'lilac'][i % 5] }
        : familyOf(gift) === 'jar' ? { type: Object.keys(WISH_TYPES)[i % 4], color: ['gold', 'pink', 'mint', 'blue', 'lilac', 'coral'][i % 6] }
        : familyOf(gift) === 'fireworks' ? { type: Object.keys(FIREWORK_TYPES)[i % 6], color: ['gold', 'pink', 'mint', 'blue', 'lilac', 'coral'][i % 6] }
        : { type: (k => k[i % k.length])(Object.keys(familyOf(gift) === 'river' ? KRATHONG_TYPES : ENVELOPE_TYPES)) },
      consent: true, consentVersion: CONSENT_VERSION, demo: true, demoFile: file,
      createdAt: new Date(start + i).toISOString(), sentAt: gift.demo.at
    });
  }
  return out;
}

export const demoAudio = (msg) => fs.readFile(msg.demoFile);

// ---------- the sample gift (2026-12-05): home's "Hear a sample" ----------
// A gift anyone can open at /r/sample with no account, key or PIN, so a guest hears what the product is. It is not in
// storage and has no real voice in it: its only messages are the demo recordings above (TTS). The rule for people's
// voices (account + key + PIN) is untouched; api/reveal.js and api/audio.js answer for this one slug only.
export const SAMPLE_SLUG = 'sample'; // a made slug always ends in "-xxxx", so no gift can have this one
const SAMPLE_GIFT = {
  slug: SAMPLE_SLUG, recipient: 'Dimas', organizer: 'Sari', occasion: 'birthday', customTitle: '',
  // three red velvet tiers with butter cream, gold stars and a crown (2026-12-31, asked by Revallo: a better-looking sample)
  cake: { family: 'cake', flavor: 'redvelvet', shape: 'tower', accent: 'butter', pattern: 'stars', topper: 'crown', font: 'script', name: 'Dimas', stickers: [] }, // no music: the voices start by themselves once the candles are lit (reveal.js)
  demo: { at: '2026-12-05T00:00:00.000Z', count: 5, hidden: [] }, createdAt: '2026-12-05T00:00:00.000Z'
};
export const sampleGift = () => { const { demo, ...pub } = SAMPLE_GIFT; return { ...pub, pinLength: 4, hasVerification: false, sample: true }; };
export const sampleMessages = () => demoMessages(SAMPLE_GIFT);
