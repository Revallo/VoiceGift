// Real human voices for scripts/seed.mjs --voices (2026-12-16): Google FLEURS, Indonesian (id_id), CC BY 4.0: native
// speakers reading news and Wikipedia-style sentences (https://huggingface.co/datasets/google/fleurs). Not wishes or
// thanks: no open set has those. Each clip comes on its own through Hugging Face's dataset API, so 30 clips are ~10 MB
// instead of a 150-450 MB archive.
//   node scripts/fetch-voices.mjs [count] [folder]       default: 30 clips into seed-voices/fleurs-id (git-ignored)
//   node scripts/seed.mjs --voices seed-voices/fleurs-id
// The folder gets NN.wav, voices.json ([{ file, text, name, source }]) and README.md (the attribution CC BY asks for).
// Downloads are data only: a new, empty folder, and nothing in it is ever run.
import fs from 'node:fs/promises';
import path from 'node:path';

const API = 'https://datasets-server.huggingface.co/rows?dataset=google/fleurs&config=id_id&split=validation';
const SOURCE = 'Google FLEURS (id_id, validation), CC BY 4.0, https://huggingface.co/datasets/google/fleurs';
const count = Math.max(1, Math.min(Number(process.argv[2]) || 30, 90));
const dir = path.resolve(process.argv[3] || 'seed-voices/fleurs-id');
const NAMES = {
  0: ['Budi', 'Andi', 'Rizky', 'Agus', 'Fajar', 'Hendra', 'Yoga', 'Bayu', 'Rudi', 'Dodi', 'Arif', 'Joko', 'Teguh', 'Bagus', 'Eko'],
  1: ['Ayu', 'Sari', 'Dewi', 'Putri', 'Indah', 'Rina', 'Maya', 'Fitri', 'Wulan', 'Nadia', 'Citra', 'Lestari', 'Tika', 'Yuni', 'Ratna']
};

const existing = await fs.readdir(dir).catch(() => []);
if (existing.length) throw new Error(`${dir} is not empty: pick a new folder`);
await fs.mkdir(dir, { recursive: true });

// Every row of the split: { id (the sentence: FLEURS has each one read by several people), num_samples, gender (0 male,
// 1 female), raw_transcription, audio: [{ src }] }.
const rows = [];
for (let offset = 0; ; offset += 100) {
  const page = await (await fetch(`${API}&offset=${offset}&length=100`)).json();
  if (page.error) throw new Error(`Hugging Face: ${page.error}`);
  rows.push(...page.rows.map((r) => r.row));
  if (page.rows.length < 100) break;
}

// 3-15 s, each sentence once, women and men in turn, spread over the whole split (it is in speaker order).
const seen = new Set();
const usable = { 0: [], 1: [] };
for (const r of rows) {
  const sec = r.num_samples / 16000;
  if (seen.has(r.id) || sec < 3 || sec > 15 || !r.audio?.[0]?.src || !(r.gender in usable)) continue;
  seen.add(r.id);
  usable[r.gender].push(r);
}
const spread = (list, n) => Array.from({ length: Math.min(n, list.length) }, (_, i) => list[Math.floor((i * list.length) / Math.min(n, list.length))]);
const women = spread(usable[1], Math.ceil(count / 2));
const men = spread(usable[0], count - women.length);
const chosen = [];
for (let i = 0; chosen.length < count && (women[i] || men[i]); i++) chosen.push(...[women[i], men[i]].filter(Boolean));

const voices = [];
for (const [i, r] of chosen.slice(0, count).entries()) {
  const res = await fetch(r.audio[0].src);
  if (!res.ok) throw new Error(`clip ${r.id}: ${res.status}`);
  const file = `${String(i + 1).padStart(2, '0')}.wav`;
  await fs.writeFile(path.join(dir, file), Buffer.from(await res.arrayBuffer()));
  const names = NAMES[r.gender];
  voices.push({ file, text: r.raw_transcription.trim(), name: names[Math.floor(i / 2) % names.length], source: SOURCE });
}
await fs.writeFile(path.join(dir, 'voices.json'), JSON.stringify(voices, null, 2) + '\n');
await fs.writeFile(path.join(dir, 'README.md'), [
  '# Test voices (not training data)',
  '',
  `${voices.length} clips from Google FLEURS, Indonesian (id_id), validation split: native speakers reading sentences.`,
  'Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: https://huggingface.co/datasets/google/fleurs',
  'Conneau et al., "FLEURS: Few-shot Learning Evaluation of Universal Representations of Speech", 2022.',
  'The names in voices.json are made up; the speakers are anonymous. Used by scripts/seed.mjs --voices, as test data only.',
  ''
].join('\n'));
const bytes = (await Promise.all(voices.map((v) => fs.stat(path.join(dir, v.file))))).reduce((a, s) => a + s.size, 0);
console.log(`${voices.length} clips (${(bytes / 1e6).toFixed(1)} MB) in ${dir}\nNext: node scripts/seed.mjs --voices ${path.relative(process.cwd(), dir)}`);
