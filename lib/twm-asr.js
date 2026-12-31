// Taiwan Mobile's overseas ASR (BRONCI "Conversational ASR Streaming API" v3.22 + the subtitle-json edit API).
// Used by lib/asr.js when TWM_ASR_USER + TWM_ASR_PASSWORD are set. No library: Node 22 has fetch and WebSocket.
//
// 1. Recognise: POST /api/v1/login → token; GET /api/v1/streaming/transcript/access-info → { url, ticket } (ticket lives ~30 s);
//    WebSocket url?ticket&type=file&saveResult=1&audioFilename → wait for code 180 → send the WAV (frames < 384 KB) → "EOS"
//    → collect every result with final=1 until end=1 / code 204. Code 100 carries the taskId.
// 1b. Live (2026-12-04): the same stream with type=raw, opened by the page itself with a URL + ticket from twmLiveUrl();
//    the stored transcript is read back with twmTaskText(taskId) when the recording is uploaded.
// 2. Write back the speaker's correction: PUT /api/v1/subtitle/tasks/:taskId/subtitle-json {category:"dia", type:"edited", …}.
//    The ASR side keeps the original AND the latest edited version, so we need no versioning of our own.
// 3. Read-only, for the admin page (/admin/asr): GET /api/v1/health, GET /api/v1/subtitle/tasks/streaming-record.
//
// Env: TWM_ASR_URL (default https://asrapi.bronci.ai/gateway, the overseas production gateway), TWM_ASR_USER,
//      TWM_ASR_PASSWORD, TWM_ASR_MODEL (optional modelName, ask the TWM project PM).
//      TWM_ASR_LANG (optional, default "id"): sent as lang + targetLang on the stream (not in the v3.22 doc; from TWM).
//
// Safety: the password and token only ever go to TWM_ASR_URL, over HTTPS (http only for a local fake server on localhost);
// the WebSocket must be wss:// (it carries the ticket, never the token); every call has a timeout; a failed login waits
// a minute before trying again (5 wrong logins can lock the account, code 42213); nothing from TWM is trusted for size.

const BASE = (process.env.TWM_ASR_URL || 'https://asrapi.bronci.ai/gateway').replace(/\/+$/, '');
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(BASE + '/'); // the test's fake server
const FRAME = 256 * 1024; // the server refuses frames of 384 KB or more
const WS_TIMEOUT_MS = 50000; // a recording is at most 90 s (sent as a file, faster than real time); Vercel stops functions at 60 s (vercel.json)
const HTTP_TIMEOUT_MS = 10000;
const LIST_TIMEOUT_MS = 25000; // the streaming-record list (admin page only) is slow on TWM's side; 10 s timed out (2026-11-28)
const LOGIN_COOLDOWN_MS = 60000;
const MAX_TEXT = 2000; // 90 s of speech ≈ 1,500 characters

// With Groq picked (ASR_PROVIDER=groq + its key) TWM is off altogether, its login set or not (2026-12-31, asked by Revallo):
// no recordings, no live words, no corrections of older voices, no health calls from /admin/asr.
export const groqPicked = () => Boolean(process.env.ASR_PROVIDER?.trim().toLowerCase() === 'groq' && process.env.GROQ_API_KEY);
export const twmConfigured = () => Boolean(!groqPicked() && process.env.TWM_ASR_USER && process.env.TWM_ASR_PASSWORD);
export const twmBase = () => BASE;

function checkBase() {
  if (!BASE.startsWith('https://') && !LOCAL) throw new Error('TWM_ASR_URL must start with https://');
}

// The ASR server itself, without the gateway (2026-12-04): the friend's browser streams to its own socket. Chrome refuses
// the gateway's WebSocket handshake for a real ticket ("Invalid status line"), and the server's socket only takes its own
// tickets, so live tickets come from here (same account; tested from a real Chromium against TWM).
const LIVE_BASE = (process.env.TWM_ASR_LIVE_URL || BASE.replace(/\/gateway$/, '')).replace(/\/+$/, '');

// One login per server (gateway, ASR server) per warm function instance, renewed a minute before it expires.
// A failed login waits (TWM locks accounts after wrong logins): a minute on the gateway, 10 minutes on the live server.
const sessions = new Map(); // base → { token, until, blockedUntil }
async function token(force = false, base = BASE) {
  const s = sessions.get(base) || { token: null, until: 0, blockedUntil: 0 };
  sessions.set(base, s);
  if (!force && s.token && Date.now() < s.until) return s.token;
  if (Date.now() < s.blockedUntil) throw new Error('TWM ASR login failed recently; waiting before trying again');
  if (!base.startsWith('https://') && !LOCAL) throw new Error('TWM_ASR_URL must start with https://');
  const cooldown = base === BASE ? LOGIN_COOLDOWN_MS : 10 * LOGIN_COOLDOWN_MS;
  let res, json;
  try {
    res = await fetch(`${base}/api/v1/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: process.env.TWM_ASR_USER, password: process.env.TWM_ASR_PASSWORD, rememberMe: 1 }),
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS)
    });
    json = await res.json().catch(() => ({}));
  } catch (e) {
    s.blockedUntil = Date.now() + cooldown;
    throw new Error(`TWM ASR login unreachable: ${e.name === 'TimeoutError' ? 'timeout' : e.message}`);
  }
  if (json.code !== 200 || typeof json.token !== 'string' || !json.token) {
    s.blockedUntil = Date.now() + cooldown;
    s.token = null; s.until = 0;
    throw new Error(`TWM ASR login failed: code ${Number(json.code) || res.status}`); // never echo the request
  }
  const sec = Math.min(Number(json.expiration) || 3600, 7 * 24 * 3600);
  s.token = json.token;
  s.until = Date.now() + Math.max(30, sec - 60) * 1000;
  return s.token;
}

// Authenticated JSON call; logs in again once if the token was rejected.
async function api(method, path, body, timeoutMs = HTTP_TIMEOUT_MS, base = BASE) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${await token(attempt > 0, base)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (res.status === 401 && attempt === 0) { const s = sessions.get(base); if (s) { s.token = null; s.until = 0; } continue; }
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (Number(json.code) >= 400)) {
      throw new Error(`TWM ASR ${method} ${path.split('?')[0]}: ${Number(json.code) || res.status} ${String(json.error || '').slice(0, 120)}`);
    }
    return json;
  }
}

const cleanTaskId = (id) => (/^[0-9]{1,20}$/.test(String(id)) ? String(id) : null);

// The stream URL with a fresh one-time ticket (~30 s). type "file" = our whole WAV (the upload); "raw" = live 16 kHz PCM
// from the browser while recording (twmLiveUrl). Both save the audio + transcript (saveResult=1), so a task exists to write
// the correction to. The ticket opens one stream and nothing else: the account's token never leaves the server.
async function streamUrl(name, type, base = BASE, speech = '') {
  const info = await api('GET', '/api/v1/streaming/transcript/access-info', undefined, HTTP_TIMEOUT_MS, base);
  const target = info.data?.[0];
  if (!target?.url || !target?.ticket) throw new Error(`TWM ASR has no free stream (code ${Number(info.code)})`);
  const url = new URL(target.url);
  // the ticket travels only over an encrypted socket (plain ws:// only to the local fake server)
  if (url.protocol !== 'wss:' && !(LOCAL && url.protocol === 'ws:')) throw new Error('TWM ASR gave a non-wss:// stream URL');
  url.searchParams.set('type', type);
  url.searchParams.set('rate', '16000'); // required; ignored for type=file (its WAV says it)
  url.searchParams.set('saveResult', '1');
  const safe = String(name).replace(/[^A-Za-z0-9._-]/g, '').slice(0, 44) || 'voice';
  url.searchParams.set('audioFilename', `${safe}-${Date.now().toString(36)}.wav`); // unique, ≤ 64 chars
  // the title says how it was sent (TWM's task list returns it; connParams has no documented format): "voicegift-live" = streamed
  // from a page while recording, "voicegift" = an uploaded WAV. The list's title filter is "contains", so both match "voicegift".
  url.searchParams.set('title', type === 'raw' ? 'voicegift-live' : 'voicegift');
  if (type === 'raw') {
    url.searchParams.set('enableTransient', '1'); // words while still speaking (final=0), not only finished sentences
    url.searchParams.set('noSpeechTimeout', '30'); // someone may think a while before the first word
    // a sentence is done after 0.3 s of quiet: its words come while the friend goes on speaking (tested 2026-12-04: with the
    // default, every sentence came only after EOS; TWM sends no partial words for our account, only finished sentences)
    url.searchParams.set('minSilenceDurMs', '300');
  }
  if (process.env.TWM_ASR_MODEL) url.searchParams.set('modelName', process.env.TWM_ASR_MODEL);
  // The spoken language in and out (Kenneth Chou, TWM, 2026-11-30): without these the server recognises Chinese.
  // lang = the spoken language, targetLang = the output language (a different one translates, which he says works badly).
  // Since 2026-12-08 the speaker picks it (Whisper's codes, public/assets/langs.js; checked by the caller); TWM_ASR_LANG,
  // else Indonesian, when none is given. TWM has no automatic detection ("auto" answers 503).
  const lang = /^[a-z]{2,3}$/.test(speech) ? speech : /^[a-z]{2,3}$/.test(process.env.TWM_ASR_LANG || '') ? process.env.TWM_ASR_LANG : 'id';
  url.searchParams.set('lang', lang);
  url.searchParams.set('targetLang', lang);
  url.search += `&ticket=${encodeURIComponent(target.ticket)}`; // the doc asks for a URL-encoded ticket
  return url;
}

// Live words while recording (2026-12-04): the page streams to this URL itself (assets/live-asr.js), a ticket of the ASR
// server itself (LIVE_BASE, not the gateway: see above).
export const twmLiveUrl = async (name, lang = '') => String(await streamUrl(name, 'raw', LIVE_BASE, lang));

// The words TWM stored for a task. The task's number may come from a page (a live stream's), so what this answers is only
// for pickLiveWords() and the check in twmSaveCorrection(): it never goes back to a page as it is.
export async function twmTaskText(taskId) {
  const id = cleanTaskId(taskId);
  if (!id) return '';
  return linesText(subtitleLines(await api('GET', `/api/v1/subtitle/tasks/${id}/subtitle-json`)));
}
const linesText = (lines) => lines.slice(0, 500).map((l) => (typeof l?.text === 'string' ? l.text : '')).join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);

// ---------- whose live stream is it? (2026-12-23) ----------
// Only the page sees a live stream's task number, and every voice is a task of our one TWM account. So a page could name
// someone else's number: until 2026-12-23 it got that voice's words back, and its "correction" was written over theirs.
// TWM can't tell us whose stream it was, but the page that made it has heard its words: they must be the words TWM keeps.
const letters = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

// The share of three-letter runs two texts have in common, 0 to 1. Case, punctuation, spaces and line breaks don't count,
// so it holds in any language and however TWM cuts its lines.
function alike(a, b) {
  const runs = (s) => { const m = new Map(); for (let i = 0; i < Math.max(1, s.length - 2); i++) m.set(s.slice(i, i + 3), (m.get(s.slice(i, i + 3)) || 0) + 1); return m; };
  const A = runs(a), B = runs(b);
  let both = 0, all = 0;
  for (const [k, n] of A) { both += Math.min(n, B.get(k) || 0); all += n; }
  for (const n of B.values()) all += n;
  return (2 * both) / all;
}

// part: the page stopped waiting before TWM had finished, so what it heard is only the start (and must be long enough to tell).
export function sameWords(stored, heard, part = false) {
  const h = letters(heard), s = letters(stored).slice(0, part ? h.length : undefined);
  return h.length >= (part ? 12 : 1) && s.length > 0 && alike(s, h) >= 0.85;
}

// The words to keep for a live stream → { text, own } or null (not this recording, or nothing to tell by: the WAV is
// recognised as usual). TWM's text is used only when it is letter for letter what the page heard already; a small
// difference keeps the page's copy, so nothing the page did not know leaves the server.
// own: TWM's words were seen to be this recording's. Not written by TWM yet = false: twmSaveCorrection() looks again.
export function pickLiveWords(stored, heard) {
  if (!heard) return null;
  if (!stored) return { text: heard, own: false };
  if (!sameWords(stored, heard)) return null;
  return { text: letters(stored) === letters(heard) ? stored : heard, own: true };
}

// → { text, taskId }. `name` becomes the stored file name on the ASR side (letters, digits, - _ . only, ≤ 64).
export async function twmTranscribe(wav, name = 'voice', lang = '') {
  const url = await streamUrl(name, 'file', BASE, lang); // our WAV is raw PCM 16 kHz mono 16-bit

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const segments = new Map(); // segment number → final transcript
    const seen = []; // what came back, for the admin page when no words did (code: keys)
    let taskId = null;
    let sent = false;
    let done = false;
    const finish = (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { ws.close(); } catch {}
      if (err) return reject(err);
      const text = [...segments.keys()].sort((a, b) => a - b).map((k) => segments.get(k)).join(' ').replace(/\s+/g, ' ').trim();
      resolve({ text: text.slice(0, MAX_TEXT), taskId, note: text ? '' : `no words; got ${seen.join(', ') || 'nothing'}`.slice(0, 200) });
    };
    const timer = setTimeout(() => finish(segments.size ? null : new Error('TWM ASR timed out')), WS_TIMEOUT_MS);

    ws.onerror = () => finish(new Error('TWM ASR WebSocket error'));
    ws.onclose = () => finish(sent ? null : new Error('TWM ASR closed before the audio was sent'));
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string' || ev.data.length > 64 * 1024) return; // results are small JSON text frames
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.taskId != null && cleanTaskId(m.taskId)) taskId = cleanTaskId(m.taskId);
      const code = Number(m.code);
      if (seen.length < 8) seen.push(`${code}${m.result?.[0] ? `[${Object.keys(m.result[0]).join('/')}]` : ''}${m.message ? ` ${String(m.message).slice(0, 40)}` : ''}`);
      if (code === 180 && !sent) {
        // server ready: send the whole file, then tell it we are done
        sent = true;
        const buf = Buffer.from(wav);
        for (let i = 0; i < buf.length; i += FRAME) ws.send(buf.subarray(i, i + FRAME));
        ws.send('EOS');
      } else if (code === 200) {
        for (const r of Array.isArray(m.result) ? m.result : []) {
          // with lang/targetLang (2026-11-30) the words may come in another field: take the first one that has text
          const words = [r?.transcript, r?.translation, r?.targetTranscript, r?.text].find((x) => typeof x === 'string' && x.trim());
          if (Number(r?.final) === 1 && segments.size < 200) segments.set(Number(r.segment) || 0, String(words ?? '').slice(0, MAX_TEXT).trim());
        }
        if (Number(m.end) === 1) finish();
      } else if (code === 202 || code === 204) {
        finish(); // 202 = no words found, 204 = everything processed
      } else if (code >= 400) {
        finish(new Error(`TWM ASR ${code}: ${String(m.message || '').slice(0, 120)}`));
      }
    };
  });
}

// The lines of a task's subtitle-json. TWM answers { data: [ { id, speaker, startTime, endTime, text }, … ], extra: [speakers] }
// (seen 2026-12-04); the mail's shape { data: { subtitle: [ … ] } } is read too.
function subtitleLines(json) {
  const d = json?.data;
  if (Array.isArray(d) && d.every((l) => l && typeof l === 'object' && 'text' in l)) return d;
  const inner = Array.isArray(d) ? d[0] : d || json;
  return Array.isArray(inner?.subtitle) ? inner.subtitle : [];
}

// "00:00:01.070"
function stamp(sec) {
  const ms = Math.max(0, Math.round(Number(sec || 0) * 1000));
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
}
const isStamp = (s) => typeof s === 'string' && /^\d{2}:\d{2}:\d{2}\.\d{3}$/.test(s);

// Saves the speaker's corrected caption as the task's "edited" transcript (the original stays on the ASR side).
// Our recordings are ≤ 90 s and the speaker fixes the caption as one text, so it is saved as one subtitle line over the speech; speaker + times are taken from
// the original transcript when it can be read.
// heard (+ part): given for a live stream nobody has checked yet (see sameWords): nothing is written unless the words TWM
// keeps for the task are the ones the page heard.
export async function twmSaveCorrection(taskId, text, { startSec = 0, endSec = null, type = 'edited', heard = null, part = false } = {}) {
  if (!['edited', 'cached'].includes(type)) throw new Error('Invalid subtitle type');
  const id = cleanTaskId(taskId);
  if (!id) throw new Error('Bad TWM task id');
  const base = `/api/v1/subtitle/tasks/${id}/subtitle-json`;
  let speaker = 'speaker_1';
  let speakers = [{ id: 0, speaker, color: '#3f8cbf' }];
  let start = stamp(startSec);
  let end = stamp(endSec ?? startSec + 1);
  let mine = heard === null, unread = null;
  try {
    const orig = await api('GET', base);
    const lines = subtitleLines(orig);
    // …or the correction is there already (a save that answered too late): writing it again changes nothing
    mine ||= sameWords(linesText(lines), heard, part) || letters(linesText(lines)) === letters(text);
    if (lines.length) {
      if (typeof lines[0].speaker === 'string' && lines[0].speaker.length <= 40) speaker = lines[0].speaker;
      if (isStamp(lines[0].startTime)) start = lines[0].startTime;
      if (isStamp(lines[lines.length - 1].endTime)) end = lines[lines.length - 1].endTime;
    }
    const sp = Array.isArray(orig.extra) ? orig.extra : orig.data?.speakers;
    if (Array.isArray(sp) && sp.length && sp.length <= 10) speakers = sp;
  } catch (e) { unread = e; /* fall back to our own speech times */ }
  if (!mine) throw unread || new Error('Not written: TWM’s words for this task are not the ones this recording’s page heard');
  const saved = await api('PUT', base, {
    category: 'dia',
    type,
    subtitle: [{ id: 0, speaker, startTime: start, endTime: end, text: String(text).slice(0, MAX_TEXT) }],
    speakers
  });
  if (Number(saved.code) !== 200 || (saved.type && saved.type !== type) || (saved.category && saved.category !== 'dia'))
    throw new Error('TWM did not confirm the subtitle save');
  return saved;
}

// Service status, no login needed: { status, statusDesc, totalWorkers, availableWorkers, taskTotal, … }.
export async function twmHealth() {
  checkBase();
  const res = await fetch(`${BASE}/api/v1/health`, { signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
  const json = await res.json().catch(() => ({}));
  const d = json.data?.[0] || {};
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  return {
    ok: res.ok && Number(json.code) === 200 && Number(d.status) === 1 && Number(d.totalWorkers) > 0,
    status: n(d.status), statusDesc: String(d.statusDesc ?? '').slice(0, 120),
    totalWorkers: n(d.totalWorkers), availableWorkers: n(d.availableWorkers),
    taskTotal: n(d.taskTotal), taskSuccess: n(d.taskSuccess), taskFailed: n(d.taskFailed), taskCanceled: n(d.taskCanceled)
  };
}

// Our latest recognitions on the ASR side (only the fields the admin page shows).
export async function twmRecentTasks(size = 15) {
  const pageSize = String(Math.min(50, Math.max(1, size)));
  const list = (params) => api('GET', `/api/v1/subtitle/tasks/streaming-record?${new URLSearchParams(params)}`, undefined, LIST_TIMEOUT_MS);
  // TWM answered 502 "could not query bronci" with and without filters (2026-11-28), maybe a query over every record
  // is too slow on their side: ask only for the last 7 days (start/end are UTC+0; the doc gives no format, so
  // "YYYY-MM-DD HH:MM:SS"), then once more without filters; the error says which call failed.
  const utc = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
  const now = new Date();
  let json;
  // end = tomorrow: if TWM reads these times as Taiwan time (UTC+8) and not UTC, an end of "now" hid the last 8 hours (2026-12-04)
  try { json = await list({ pageIndex: '0', pageSize, title: 'voicegift', sort: 'desc', start: utc(new Date(now - 7 * 864e5)), end: utc(new Date(+now + 864e5)) }); }
  catch (e) {
    try { json = await list({ pageIndex: '0', pageSize }); }
    catch (e2) { throw new Error(`last 7 days: ${e.message} · without filters: ${e2.message.replace(/^TWM ASR GET \S+: /, '')}`); }
  }
  return (Array.isArray(json.data) ? json.data : []).slice(0, 50).map((t) => {
    const params = String(t.connParams || '');
    const title = String(t.title || '');
    // how the stream was opened: raw = live from a page (2026-12-04), file = an uploaded WAV. Our title says it; else connParams
    const type = title === 'voicegift-live' ? 'raw' : title === 'voicegift' ? 'file'
      : (/\btype\W{0,4}(raw|file|mulaw)\b/i.exec(params) || [])[1]?.toLowerCase() || '';
    return {
    id: cleanTaskId(t.id),
    status: String(t.statusDisp ?? t.status ?? '').slice(0, 40),
    healthy: Number(t.healthy) === 1,
    audioLength: Number(t.audioLength) || 0,
    wordCount: Number(t.wordCount) || 0,
    type,
    // partial words asked for: every live stream of ours asks (streamUrl); connParams confirms it when it shows it
    transient: /enableTransient\W{0,4}1/i.test(params) || title === 'voicegift-live',
    model: String(t.modelDisplayName || t.modelName || '').slice(0, 60),
    createTime: String(t.createTime || '').slice(0, 40),
    error: String(t.resultComment || '').slice(0, 120)
    };
  });
}

// The editor GET falls back to the published version when there is no cached draft.
export async function twmSubtitle(taskId, operation) {
  const id = cleanTaskId(taskId);
  if (!id) throw new Error('Bad TWM task id');
  const task = `/api/v1/subtitle/tasks/${id}`;
  const base = task + '/subtitle-json';
  if (operation === 'read' || operation === 'editor') {
    const json = await api('GET', base + (operation === 'editor' ? '?editor=1&category=dia' : ''));
    const lines = subtitleLines(json);
    const text = lines.map(line => line?.text).join(' ').trim();
    if (!text || text.length > MAX_TEXT) throw new Error('Missing or oversized transcript');
    return { text };
  }
  if (operation === 'status') {
    const json = await api('GET', task);
    const data = (Array.isArray(json.data) ? json.data[0] : json.data) || json;
    return { subtitleStatus: String(data.subtitleStatus ?? '').slice(0, 50),
      lastEditTime: String(data.lastEditTime ?? '').slice(0, 64) };
  }
  if (operation === 'dia') {
    const json = await api('GET', task + '/subtitle-link?type=DIA');
    const data = (Array.isArray(json.data) ? json.data[0] : json.data) || json;
    const link = typeof data === 'string' ? data : data.url || data.link || data.subtitleLink;
    if (typeof link !== 'string' || !link || link.length > 8192) throw new Error('Missing DIA link');
    const url = new URL(link, BASE + '/');
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid DIA link');
    return { url: url.href };
  }
  if (operation === 'discard' || operation === 'reset') {
    const result = await api('DELETE', base + (operation === 'reset' ? '?type=edited' : ''));
    if (Number(result.code) !== 200) throw new Error('TWM did not confirm deletion');
    return { ok: true };
  }
  throw new Error('Unknown subtitle operation');
}
