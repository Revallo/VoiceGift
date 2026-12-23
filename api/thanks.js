// The recipient's thank-you voices (one for everyone, or one per friend).
// POST   /api/thanks?slug=…&k=…&pin=…&consent=1   body: WAV → stores it, runs ASR → { id, token, asrText, asrTypos, durationSec }
//        (&liveTask=…&liveText=…: the words came live from TWM while recording, like a friend's voice; they are read back, not recognised again)
// POST   /api/thanks?slug=…&k=…&pin=…&consent=1&live=1 → { url } a one-time TWM stream for live words (null when TWM is not set up)
// PATCH  /api/thanks  { slug, k, pin, id, token, text } → the caption the recipient corrected
// DELETE /api/thanks  { slug, k, pin, id, token }       → "record again"
// GET    /api/thanks?slug=…&id=…                         → the WAV, only to a friend whose thank-you note holds this voice
//                                                          (or to the recipient who recorded it), and only until the note expires
// Sending them is POST /api/reveal (with `voices`).
import { route, send, query, rawBody, jsonBody, cleanText, HttpError } from '../lib/http.js';
import { loadGift, openWith, tookBack, analyzeWav, CONSENT_VERSION, createThanksVoice, findThanksVoice, deleteThanksVoice, MAX_RECORDING_SEC, thanksTo, cleanLang } from '../lib/gifts.js';
import { requireUser, findThanksNote } from '../lib/accounts.js';
import { getObject, putJSON } from '../lib/store.js';
import { transcribe, asrProvider, evenWords, computeCorrections, syncCorrection } from '../lib/asr.js';
import { countRecording, countLive } from '../lib/limits.js';
import { twmConfigured, twmLiveUrl, twmTaskText, pickLiveWords } from '../lib/twm-asr.js';

// TWM can be slow or half down (2026-12-07: its gateway answered "degraded" and 502s, the ASR server ran ~10 s behind),
// and a thank-you of five words sat on "Writing it down" for over a minute, then failed (the upload waited for the live
// words, then for TWM to recognise the WAV again, past Vercel's 60 s). So every TWM call here has a short budget and a
// way on without it: the recipient checks the words anyway, and a correction TWM didn't take is retried from /admin/asr.
const LIVE_READ_MS = 4000, RECOGNISE_MS = 15000, SYNC_MS = 5000;
const within = (p, ms, fallback) => Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))]);

// The words of a live stream (2026-12-05: the thank-you records like a friend's voice, assets/live-asr.js). The page names
// the task, so TWM's words for it are only taken when they are the ones the page heard (pickLiveWords); the page's copy if
// TWM has not written it yet or is slow. A stream TWM had not finished when the page stopped waiting (livePart=1) keeps
// its task and the words so far: recognising the WAV again would ask the same busy TWM.
// A copy of api/message.js liveWords, kept apart on purpose: the friends' recording is not touched by the thank-you.
async function liveWords(q, durationSec, speechStartSec, speechEndSec) {
  if (asrProvider !== 'twm' || !/^[0-9]{1,20}$/.test(String(q.liveTask || ''))) return null;
  const heard = cleanText(q.liveText, 2000), partial = q.livePart === '1' || undefined;
  if (!heard && !partial) return null;
  // a stream TWM had not finished is not read back: TWM is busy, and what it stored so far is what the page has
  const live = partial ? { text: heard } : pickLiveWords(await within(twmTaskText(q.liveTask).catch((e) => { console.error(e); return ''; }), LIVE_READ_MS, ''), heard);
  return live && { text: live.text, words: evenWords(live.text, durationSec, new Set(), speechStartSec, speechEndSec), typos: [], taskId: String(q.liveTask), live: true, own: live.own, partial };
}

// Only the recipient (key + PIN, logged in, not the organizer); friends still without a thank-you are checked when it is sent.
async function recipientOf(req, { slug, k, pin }) {
  const user = await requireUser(req, 'Please log in first.');
  const gift = await loadGift(slug);
  if ((gift.ownerId && gift.ownerId === user.id) || tookBack(gift, user) || !(await openWith(gift, user, k, pin))) throw new HttpError(403, 'Only the person who received this gift can do this.');
  if (!thanksTo(gift)) throw new HttpError(409, 'You already sent your thank-you.'); // sent to everyone at once (before 2026-12-07)
  return { user, gift };
}

async function ownVoice(req, body) {
  const { user, gift } = await recipientOf(req, body);
  const found = await findThanksVoice(gift.slug, String(body.id || ''));
  if (!body.token || body.token !== found.voice.token || found.voice.userId !== user.id) throw new HttpError(403, 'Not allowed');
  return found;
}

export default route({
  async POST(req, res) {
    const q = query(req);
    const { user, gift } = await recipientOf(req, q);
    if (q.consent !== '1') throw new HttpError(400, 'Please allow saving your voice first.');
    if (q.live === '1') { // only the stream's URL with its ticket goes to the page, never TWM's login or token
      if (asrProvider !== 'twm' || !twmConfigured()) return send(res, 200, { url: null });
      await countLive(user.id);
      try { return send(res, 200, { url: await twmLiveUrl(`vg-${gift.slug}-thanks-live`, cleanLang(q.lang)) }); }
      catch (e) { console.error(e); return send(res, 200, { url: null, error: 'Live words are not available right now.' }); }
    }
    const wav = await rawBody(req);
    const info = analyzeWav(wav);
    if (!info) throw new HttpError(400, 'The recording could not be read. Please record again.');
    const { durationSec, peak, waveform, speechStartSec, speechEndSec } = info;
    if (durationSec < 0.8) throw new HttpError(400, 'That was too short. Please record again.');
    if (durationSec > MAX_RECORDING_SEC + 2) throw new HttpError(400, `Recordings can be up to ${MAX_RECORDING_SEC} seconds.`); // +2: the recorder stops a little after the limit
    if (peak < 0.005) throw new HttpError(400, 'No voice detected. Speak a little louder.');
    await countRecording(user.id);
    let asr = await liveWords(q, durationSec, speechStartSec, speechEndSec);
    if (!asr) {
      const none = { text: '', words: [], typos: [] };
      const job = transcribe({ wav, durationSec, recipient: gift.recipient, occasion: gift.occasion, speechStartSec, speechEndSec, clientHint: cleanText(q.hint, 300), name: `vg-${gift.slug}-thanks`, lang: cleanLang(q.lang) })
        .catch((e) => { console.error(e); return none; });
      asr = await within(job, RECOGNISE_MS, { ...none, error: `no words from the ASR within ${RECOGNISE_MS / 1000} s` });
    }
    const voice = await createThanksVoice(gift.slug, {
      userId: user.id,
      sender: gift.recipient,
      durationSec: +durationSec.toFixed(2),
      speechStartSec,
      speechEndSec,
      waveform,
      asrProvider,
      lang: cleanLang(q.lang), // the language they picked
      asrText: asr.text,
      asrWords: asr.words,
      asrTypos: asr.typos || [],
      asrTaskId: asr.taskId ?? null, // the task on the ASR side (TWM), where the correction is written back
      asrLive: asr.live || undefined, // recognised live while recording (the page streamed to TWM)
      asrTaskOwn: asr.own || undefined, // TWM's words for that task were seen to be this voice's (else looked at again on save)
      asrLivePartial: asr.partial, // TWM had not finished the stream when the page stopped waiting: asrText may miss the end
      asrError: asr.error || undefined,
      asrLiveNote: cleanText(q.liveNote, 300) || undefined, // how the live stream went, for /admin/asr
      finalText: null,
      edited: false,
      corrections: [],
      consent: true,
      consentVersion: CONSENT_VERSION,
      userAgent: cleanText(req.headers['user-agent'], 300)
    }, wav);
    send(res, 201, { id: voice.id, token: voice.token, asrText: voice.asrText, asrTypos: voice.asrTypos, durationSec: voice.durationSec });
  },

  async PATCH(req, res) {
    const body = await jsonBody(req);
    const { voice, path } = await ownVoice(req, body);
    const text = cleanText(body.text, 2000);
    if (!text) throw new HttpError(400, 'The caption is empty.');
    if (!voice.finalText) voice.firstSavedAt = new Date().toISOString();
    voice.finalText = text;
    voice.edited = text !== (voice.asrText || '').trim();
    voice.corrections = computeCorrections(voice.asrText, text, voice.asrTypos);
    voice.finalWords = voice.edited ? evenWords(text, voice.durationSec, new Set(), voice.speechStartSec || 0, voice.speechEndSec || null) : voice.asrWords;
    // Save never waits long on TWM: not written in time = listed on /admin/asr to send again
    voice.asrSync = await within(syncCorrection(voice, text), SYNC_MS, { ok: false, at: new Date().toISOString(), error: `TWM did not answer within ${SYNC_MS / 1000} s` });
    await putJSON(path, voice, { overwrite: true });
    send(res, 200, { ok: true, edited: voice.edited });
  },

  async DELETE(req, res) {
    const body = await jsonBody(req);
    const { voice, path } = await ownVoice(req, body);
    await deleteThanksVoice(path, voice);
    send(res, 200, { ok: true });
  },

  async GET(req, res) {
    const user = await requireUser(req);
    const q = query(req);
    const gift = await loadGift(q.slug);
    const { voice } = await findThanksVoice(gift.slug, String(q.id || ''));
    if (voice.userId !== user.id) {
      const note = await findThanksNote(user.id, gift.slug); // null once it expired
      if (!note || note.voiceId !== voice.id) throw new HttpError(403, 'Not allowed');
    }
    const buf = await getObject(voice.audioPath);
    if (!buf) throw new HttpError(404, 'Recording not found');
    send(res, 200, buf, { 'Content-Type': 'audio/wav', 'Content-Length': String(buf.length), 'Cache-Control': 'private, max-age=600' });
  }
});
