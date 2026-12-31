// The same voices through Groq and TWM, side by side, with the share of words each got wrong (WER, lower is better).
//   node --env-file=.env scripts/asr-compare.mjs             the 5 sample voices + 10 birthday ones of demo/ (TTS)
//   node --env-file=.env scripts/asr-compare.mjs <folder>    your own: voices.json = [{ file, text }], 16 kHz mono WAV
// Needs GROQ_API_KEY and TWM_ASR_USER + TWM_ASR_PASSWORD. The voices are sent to both services. Nothing is stored here.
import fs from 'node:fs/promises';
import path from 'node:path';
if (!process.env.GROQ_API_KEY) { console.log('GROQ_API_KEY is not in .env yet.'); process.exit(1); }
process.env.ASR_PROVIDER = 'groq';
const { transcribe } = await import('../lib/asr.js');
const { twmConfigured, twmTranscribe } = await import('../lib/twm-asr.js');
const dir = process.argv[2] || 'demo';
const json = JSON.parse(await fs.readFile(path.join(dir, 'voices.json'), 'utf8'));
const list = Array.isArray(json) ? json : ['sample', 'birthday'].flatMap((k) => json[k].map((v, i) => ({
  file: `${k}-${String(i + 1).padStart(2, '0')}.wav`, text: v.text || v.lines.map((l) => l[2]).join(' ') })));
const words = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
function wrong(ref, got) { // word edit distance
  let row = got.map((_, j) => j + 1); row.unshift(0);
  ref.forEach((w, i) => { const next = [i + 1]; got.forEach((g, j) => next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (w === g ? 0 : 1)))); row = next; });
  return row.at(-1);
}
const total = { groq: [0, 0, 0], twm: [0, 0, 0] }; // wrong words, words, ms
async function one(name, ref, run) {
  const t = Date.now();
  try {
    const text = await run(), ms = Date.now() - t, n = wrong(words(ref), words(text));
    total[name][0] += n; total[name][1] += words(ref).length; total[name][2] += ms;
    return `${text || '(no words)'}   [${n} wrong, ${(ms / 1000).toFixed(1)} s]`;
  } catch (e) { return `failed: ${e.message}`; }
}
for (const v of list) { // one at a time: TWM refuses several streams at once
  const wav = await fs.readFile(path.join(dir, v.file));
  const [g, t] = await Promise.all([
    one('groq', v.text, async () => (await transcribe({ wav, durationSec: (wav.length - 44) / 32000, lang: 'id' })).text),
    twmConfigured() ? one('twm', v.text, async () => (await twmTranscribe(wav, 'compare', 'id')).text) : 'not set up'
  ]);
  console.log(`\n${v.file}\n  said  ${v.text}\n  Groq  ${g}\n  TWM   ${t}`);
}
console.log();
for (const [k, [n, all, ms]] of Object.entries(total)) if (all) console.log(`${k.padEnd(5)} ${(100 * n / all).toFixed(1)}% of words wrong (${n} of ${all}), ${(ms / 1000).toFixed(1)} s in all`);
process.exit();
