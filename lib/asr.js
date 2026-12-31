// Speech recognition seam. This is the ONLY place to change when the company ASR API is ready.
//
// ASR_PROVIDER=groq (+ GROQ_API_KEY) picks Groq even while TWM's login is set (2026-12-31, asked by Revallo); take it away
// and TWM is back. Voices TWM recognised before keep sending their corrections to TWM. Without it, first one configured wins:
//   TWM_ASR_USER + TWM_ASR_PASSWORD  Taiwan Mobile's overseas ASR (lib/twm-asr.js): streams the WAV over its WebSocket,
//     and when the speaker corrects the caption, writes it back to the same task as the "edited" transcript.
//   ASR_URL (+ ASR_API_KEY)  the company API. The request body is the WAV file (16 kHz, mono, 16-bit) with
//     Content-Type audio/wav and ?lang=id; "Authorization: Bearer <ASR_API_KEY>".
//     Expected response: { "text": "...", "words": [{ "w": "...", "start": 0.1, "end": 0.4, "conf": 0.92 }] }  (words optional)
//     If the real API has a different shape, adapt `fromProvider()` below.
//   GROQ_API_KEY             Groq's hosted Whisper large-v3 (free tier), used until the company API is ready.
//   neither                  the mock.

import { createHash } from 'node:crypto';
import { twmConfigured, twmTranscribe, twmSaveCorrection } from './twm-asr.js';
import { computeWordDiffs } from '../public/assets/word-diff.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const GROQ_MODEL = process.env.GROQ_MODEL || 'whisper-large-v3';
const GROQ_SPARE = 'whisper-large-v3-turbo'; // each model has its own limits: when the first one's are used up (429), this one
const GROQ_MS = 20_000; // then the speaker types the words; the recording is kept

const useGroq = process.env.ASR_PROVIDER?.trim().toLowerCase() === 'groq' && process.env.GROQ_API_KEY;
export const asrProvider = useGroq ? `groq:${GROQ_MODEL}` : twmConfigured() ? 'twm' : process.env.ASR_URL ? 'http' : process.env.GROQ_API_KEY ? `groq:${GROQ_MODEL}` : 'mock';

export function evenWords(text, durationSec, lowConfSet = new Set(), speechStartSec = 0, speechEndSec = null) {
  const parts = String(text).split(/\s+/).filter(Boolean);
  const d = Math.max(0.5, Number(durationSec) || 1);
  const startBase = Math.max(0, Math.min(d - 0.3, Number(speechStartSec) || 0));
  const endBase = speechEndSec != null ? Math.max(startBase + 0.3, Math.min(d, Number(speechEndSec))) : d;
  const activeSpan = Math.max(0.3, endBase - startBase);
  const step = activeSpan / Math.max(1, parts.length);
  return parts.map((w, i) => {
    const clean = w.replace(/[.,!?…]+$/g, '').toLowerCase();
    const isLow = lowConfSet.has(clean);
    return {
      w,
      start: +(startBase + i * step).toFixed(2),
      end: +(startBase + (i + 1) * step).toFixed(2),
      conf: isLow ? 0.58 : 0.94
    };
  });
}

function fromProvider(json, durationSec, speechStartSec = 0, speechEndSec = null) {
  const text = String(json.text ?? json.transcript ?? '').trim();
  const words = Array.isArray(json.words) && json.words.length
    ? json.words.map((x) => ({
        w: String(x.w ?? x.word ?? ''),
        start: Number(x.start) || 0,
        end: Number(x.end) || 0,
        conf: Number(x.conf ?? x.confidence ?? 0.9)
      }))
    : evenWords(text, durationSec, new Set(), speechStartSec, speechEndSec);
  // Whisper times its words without their commas and full stops: when both have as many words, show the text's own
  const parts = text.split(/\s+/).filter(Boolean);
  if (parts.length === words.length) words.forEach((x, i) => { x.w = parts[i]; });
  const typos = Array.isArray(json.typos) ? json.typos : [];
  return { text, words, typos };
}

// Simulates how an ~70%-accurate Indonesian ASR model splits or phoneticizes proper names
function phoneticSplitName(recipient) {
  const clean = String(recipient || 'Dimas').trim();
  if (!clean) return { wrong: 'di mas', right: 'Dimas' };
  if (clean.includes('&') || /\bdan\b/i.test(clean)) {
    const parts = clean.split(/\s*(?:&|\bdan\b)\s*/i).filter(Boolean);
    if (parts.length >= 2) {
      const p1 = parts[0].toLowerCase();
      const p2 = parts[1];
      const p2split = p2.length >= 4 ? `${p2.slice(0, 2).toLowerCase()} ${p2.slice(2).toLowerCase()}` : p2.toLowerCase();
      return { wrong: `${p1} dan ${p2split}`, right: `${parts[0]} & ${parts[1]}` };
    }
  }
  const first = clean.split(/\s+/)[0].replace(/[^a-zA-Z]/g, '');
  if (!first || first.length < 4) return { wrong: first.toLowerCase() || 'di mas', right: first || 'Dimas' };
  // Find a natural syllable split (after first vowel or 2 chars)
  const m = first.match(/^([^aiueoAIUEO]*[aiueoAIUEO])(.{2,})$/);
  const a = (m ? m[1] : first.slice(0, 2)).toLowerCase();
  const b = (m ? m[2] : first.slice(2)).toLowerCase();
  return { wrong: `${a} ${b}`, right: first };
}

function buildMockAsr(occasion, recipient, durationSec, speechStartSec = 0, speechEndSec = null) {
  const namePair = phoneticSplitName(recipient);
  const templates = {
    birthday: {
      text: `Selamat ulang taun, ${namePair.wrong}! Inget nggak waktu kita di hukum lari keliling lapangan? Sukses trus ya, bro.`,
      typos: [
        { wrong: namePair.wrong, right: namePair.right, reason: 'Proper name split by ASR', conf: 0.54 },
        { wrong: 'taun', right: 'tahun', reason: 'Colloquial spelling', conf: 0.62 },
        { wrong: 'di hukum', right: 'dihukum', reason: 'Passive prefix di-', conf: 0.59 },
        { wrong: 'trus', right: 'terus', reason: 'Informal vowel drop', conf: 0.65 }
      ]
    },
    graduation: {
      text: `Selamat wis udah, ${namePair.wrong}! Begadang ngerjain sekripsi akhirnya terbayar juga. Sukses trus di dunia kerja ya!`,
      typos: [
        { wrong: 'wis udah', right: 'wisuda', reason: 'Homophone phrase split', conf: 0.51 },
        { wrong: namePair.wrong, right: namePair.right, reason: 'Proper name split by ASR', conf: 0.55 },
        { wrong: 'sekripsi', right: 'skripsi', reason: 'Spoken vowel insertion', conf: 0.63 },
        { wrong: 'trus', right: 'terus', reason: 'Informal vowel drop', conf: 0.66 }
      ]
    },
    wedding: {
      text: `Selamat menempuh hidup baru, ${namePair.wrong}! Semoga jadi keluarga yang sakinah mawadah warohmah dan bahagia selamanya.`,
      typos: [
        { wrong: namePair.wrong, right: namePair.right, reason: 'Couple names & capitalization', conf: 0.53 },
        { wrong: 'mawadah', right: 'mawaddah', reason: 'Loanword spelling', conf: 0.61 },
        { wrong: 'warohmah', right: 'warahmah', reason: 'Phonetic vowel variant', conf: 0.60 }
      ]
    }
  };
  templates.anniversary = {
    text: `Happy anniversary, ${namePair.wrong}! Semoga langgeng trus sampe kakek nenek ya.`,
    typos: [
      { wrong: namePair.wrong, right: namePair.right, reason: 'Proper name split by ASR', conf: 0.54 },
      { wrong: 'trus', right: 'terus', reason: 'Informal vowel drop', conf: 0.64 },
      { wrong: 'sampe', right: 'sampai', reason: 'Colloquial spelling', conf: 0.6 }
    ]
  };
  templates.lebaran = {
    text: `Selamat hari raya idul fitri, ${namePair.wrong}. Mohon maaf lahir dan batin ya, minal aidin wal faidzin.`,
    typos: [
      { wrong: namePair.wrong, right: namePair.right, reason: 'Proper name split by ASR', conf: 0.55 },
      { wrong: 'idul fitri', right: 'Idulfitri', reason: 'Compound written as one word', conf: 0.58 },
      { wrong: 'faidzin', right: 'faizin', reason: 'Loanword spelling', conf: 0.57 }
    ]
  };
  templates.imlek = {
    text: `Gong xi fa chai, ${namePair.wrong}! Semoga tahun ini rejekinya lancar dan sehat selalu.`,
    typos: [
      { wrong: namePair.wrong, right: namePair.right, reason: 'Proper name split by ASR', conf: 0.55 },
      { wrong: 'chai', right: 'cai', reason: 'Loanword spelling', conf: 0.56 },
      { wrong: 'rejekinya', right: 'rezekinya', reason: 'Colloquial spelling', conf: 0.61 }
    ]
  };
  templates.thanks = {
    text: `Makasih banyak ya, ${namePair.wrong}. Tanpa kamu aku ga bakal bisa sampe sini.`,
    typos: [
      { wrong: namePair.wrong, right: namePair.right, reason: 'Proper name split by ASR', conf: 0.55 },
      { wrong: 'ga', right: 'nggak', reason: 'Informal negation', conf: 0.6 },
      { wrong: 'sampe', right: 'sampai', reason: 'Colloquial spelling', conf: 0.62 }
    ]
  };
  templates.justbecause = {
    text: `Hai ${namePair.wrong}, cuma mau bilang kamu tuh berarti banget buat aku. Jaga kesehatan trus ya.`,
    typos: [
      { wrong: namePair.wrong, right: namePair.right, reason: 'Proper name split by ASR', conf: 0.55 },
      { wrong: 'trus', right: 'terus', reason: 'Informal vowel drop', conf: 0.64 }
    ]
  };
  const chosen = templates[occasion] || templates.birthday;
  const lowTokens = new Set();
  for (const t of chosen.typos) {
    for (const part of t.wrong.toLowerCase().split(/\s+/)) lowTokens.add(part);
  }
  return {
    text: chosen.text,
    words: evenWords(chosen.text, durationSec, lowTokens, speechStartSec, speechEndSec),
    typos: chosen.typos
  };
}

// If browser Web Speech API captured actual words from the speaker, enrich with ASR typo detection
function buildClientHintAsr(clientHint, occasion, recipient, durationSec, speechStartSec = 0, speechEndSec = null) {
  let text = String(clientHint || '').trim();
  const namePair = phoneticSplitName(recipient);
  const typos = [];
  // If speaker said recipient name, simulate phonetic split if not already split, or flag it
  if (namePair.right && new RegExp(`\\b${namePair.right}\\b`, 'i').test(text)) {
    text = text.replace(new RegExp(`\\b${namePair.right}\\b`, 'i'), namePair.wrong);
    typos.push({ wrong: namePair.wrong, right: namePair.right, reason: 'Proper name split by ASR', conf: 0.56 });
  }
  const commonSubs = [
    { re: /\btahun\b/i, wrong: 'taun', right: 'tahun', reason: 'Colloquial spelling', conf: 0.62 },
    { re: /\bterus\b/i, wrong: 'trus', right: 'terus', reason: 'Informal vowel drop', conf: 0.65 },
    { re: /\bwisuda\b/i, wrong: 'wis udah', right: 'wisuda', reason: 'Homophone phrase split', conf: 0.52 },
    { re: /\bskripsi\b/i, wrong: 'sekripsi', right: 'skripsi', reason: 'Spoken vowel insertion', conf: 0.63 }
  ];
  for (const s of commonSubs) {
    if (s.re.test(text)) {
      text = text.replace(s.re, s.wrong);
      typos.push({ wrong: s.wrong, right: s.right, reason: s.reason, conf: s.conf });
    } else if (new RegExp(`\\b${s.wrong}\\b`, 'i').test(text)) {
      typos.push({ wrong: s.wrong, right: s.right, reason: s.reason, conf: s.conf });
    }
  }
  const lowTokens = new Set();
  for (const t of typos) {
    for (const part of t.wrong.toLowerCase().split(/\s+/)) lowTokens.add(part);
  }
  return {
    text,
    words: evenWords(text, durationSec, lowTokens, speechStartSec, speechEndSec),
    typos
  };
}

// Computes word/phrase-level corrections between raw ASR output and speaker-verified text
export function computeCorrections(asrText, finalText, knownTypos = []) {
  const diffs = computeWordDiffs(asrText, finalText);
  if (!diffs.length) return [];

  const typoByWrong = new Map();
  for (const t of knownTypos || []) {
    if (t?.wrong) typoByWrong.set(String(t.wrong).trim().toLowerCase(), t);
  }

  return diffs.map((d) => {
    const match = d.from ? typoByWrong.get(d.from.toLowerCase()) : null;
    return match?.reason ? { ...d, reason: match.reason } : d;
  });
}

// → { text, words, typos, taskId? }. `name` labels the recording on the ASR side (TWM only).
export async function transcribe({ wav, durationSec, recipient, occasion, speechStartSec = 0, speechEndSec = null, clientHint = '', name = '', lang = 'id' }) {
  if (asrProvider === 'twm') {
    const { text, taskId, note } = await twmTranscribe(wav, name, lang);
    return { text, words: evenWords(text, durationSec, new Set(), speechStartSec, speechEndSec), typos: [], taskId, error: note || '' };
  }
  if (asrProvider === 'http') {
    const url = new URL(process.env.ASR_URL);
    url.searchParams.set('lang', lang);
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'audio/wav',
        ...(process.env.ASR_API_KEY ? { Authorization: `Bearer ${process.env.ASR_API_KEY}` } : {})
      },
      body: wav
    });
    if (!res.ok) throw new Error(`ASR failed: ${res.status} ${await res.text().catch(() => '')}`.slice(0, 300));
    return fromProvider(await res.json(), durationSec, speechStartSec, speechEndSec);
  }
  if (asrProvider.startsWith('groq')) {
    // OpenAI-style multipart upload; verbose_json + word granularity gives { text, words: [{word, start, end}] }.
    const form = new FormData();
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'voice.wav');
    form.append('model', GROQ_MODEL);
    if (/^[a-z]{2}$/.test(lang) && lang !== 'jw') form.append('language', lang); // Groq takes ISO 639-1; else it guesses
    form.append('response_format', 'verbose_json');
    form.append('timestamp_granularities[]', 'word');
    form.append('temperature', '0');
    const signal = AbortSignal.timeout(GROQ_MS); // for both tries together
    const ask = () => fetch(GROQ_URL, { method: 'POST', headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY.trim()}` }, body: form, signal });
    let res = await ask();
    if (res.status === 429 && GROQ_MODEL !== GROQ_SPARE) {
      form.set('model', GROQ_SPARE);
      res = await ask();
    }
    if (!res.ok) throw new Error(`Groq ASR failed: ${res.status} ${await res.text().catch(() => '')}`.slice(0, 300));
    return fromProvider(await res.json(), durationSec, speechStartSec, speechEndSec);
  }
  if (clientHint && String(clientHint).trim().length >= 4) {
    return buildClientHintAsr(clientHint, occasion, recipient, durationSec, speechStartSec, speechEndSec);
  }
  // Mock: a plausible first guess with realistic Indonesian ASR typos that the friend corrects.
  return buildMockAsr(occasion, recipient, durationSec, speechStartSec, speechEndSec);
}

// After the speaker checked their words: send the final caption back to the ASR service, so it keeps
// original + corrected side by side (TWM only; the other providers have nothing to write to).
// Never throws: a failed write-back must not lose the speaker's caption. → what to store on the item as `asrSync`
// ({ ok, at, hash, error? }; the admin page /admin/asr lists failures and can retry). The same text is sent only once.
// A live stream's task number came from the page, so until TWM's words for it were seen to be this recording's
// (item.asrTaskOwn, set at the upload or here) or a correction was written, they are compared first (twm-asr.js sameWords).
// Seen once is enough: after a correction TWM answers with that text, which is no longer what the page heard.
export async function syncCorrection(item, text) {
  if (!item.asrTaskId || item.asrProvider !== 'twm' || !twmConfigured()) return item.asrSync || null;
  const hash = createHash('sha256').update(String(text)).digest('hex').slice(0, 16);
  if (item.asrSync?.ok && item.asrSync.hash === hash) return item.asrSync;
  const unsure = item.asrLive && !item.asrTaskOwn && !item.asrSync?.ok;
  try {
    await twmSaveCorrection(item.asrTaskId, text, { startSec: item.speechStartSec || 0, endSec: item.speechEndSec ?? item.durationSec,
      ...(unsure && { heard: item.asrText || '', part: Boolean(item.asrLivePartial) }) });
    if (item.asrLive) item.asrTaskOwn = true;
    return { ok: true, at: new Date().toISOString(), hash };
  } catch (e) {
    console.error(e);
    return { ok: false, at: new Date().toISOString(), hash, error: String(e.message || e).slice(0, 200) };
  }
}
