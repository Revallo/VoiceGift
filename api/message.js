// POST   /api/message?slug=…&name=…&consent=1&dur=…   body: WAV (application/octet-stream)
//        → stores the recording, runs ASR, returns the caption + suspected ASR typos for the friend to check
// PATCH  /api/message   { slug, id, token, text, mood?, candle? }  → saves the caption the friend corrected + word-level diffs,
//        plus the playback mood and their candle (the WAV itself is never changed)
// DELETE /api/message   { slug, id, token }        → "record again"
import { route, send, query, rawBody, jsonBody, cleanText, HttpError } from '../lib/http.js';
import { loadGift, loadMessages, createMessage, findMessage, updateMessage, deleteMessage, analyzeWav, CONSENT_VERSION, isSlug, cleanMood, cleanCandle, MAX_RECORDING_SEC } from '../lib/gifts.js';
import { transcribe, asrProvider, evenWords, computeCorrections, syncCorrection } from '../lib/asr.js';
import { requireUser } from '../lib/accounts.js';
import { dismissInbox, connect } from '../lib/social.js';
import { notify } from '../lib/push.js';
import { LIMITS, countRecording, countLive } from '../lib/limits.js';
import { twmConfigured, twmLiveUrl, twmTaskText, pickLiveWords } from '../lib/twm-asr.js';
import { cleanFlower, cleanLantern, cleanDish, cleanItem, cleanLang } from '../lib/gifts.js';

async function authorized(body) {
  if (!isSlug(body.slug)) throw new HttpError(404, 'Gift not found');
  const found = await findMessage(body.slug, String(body.id || ''));
  if (!body.token || body.token !== found.msg.token) throw new HttpError(403, 'Not allowed');
  return found;
}

// The words of a live stream (the page streamed to TWM while recording, assets/live-asr.js). The page names the task, so
// TWM's words for it are only taken when they are the ones the page heard (pickLiveWords: someone else's number gives
// nothing away); the page's copy while TWM has not written it yet. No words, or another voice's: null (the WAV is
// recognised as usual).
async function liveWords(q, durationSec, speechStartSec, speechEndSec) {
  if (asrProvider !== 'twm' || !/^[0-9]{1,20}$/.test(String(q.liveTask || ''))) return null;
  const heard = cleanText(q.liveText, 2000);
  if (!heard) return null;
  const live = pickLiveWords(await twmTaskText(q.liveTask).catch((e) => { console.error(e); return ''; }), heard);
  return live && { text: live.text, words: evenWords(live.text, durationSec, new Set(), speechStartSec, speechEndSec), typos: [], taskId: String(q.liveTask), live: true, own: live.own };
}

export default route({
  // GET /api/message?slug=…&mine=1 → { mine }: how many saved voices this account has on the gift (never whose, never words)
  async GET(req, res) {
    const user = await requireUser(req, 'Please log in.');
    const gift = await loadGift(query(req).slug);
    const mine = (await loadMessages(gift.slug)).filter((m) => m.userId === user.id && m.finalText).length;
    send(res, 200, { mine }, { 'Cache-Control': 'private, no-store' });
  },
  async POST(req, res) {
    const user = await requireUser(req, 'Please log in to record your message.');
    const q = query(req);
    const gift = await loadGift(q.slug);
    if (q.live === '1') {
      // Live words: only the stream's URL with its ticket goes to the page, never TWM's login or token.
      if (q.consent !== '1') throw new HttpError(400, 'Please allow saving your voice first.');
      if (asrProvider !== 'twm' || !twmConfigured()) return send(res, 200, { url: null });
      await countLive(user.id);
      try { return send(res, 200, { url: await twmLiveUrl(`vg-${gift.slug}-live`, cleanLang(q.lang)) }); }
      catch (e) { console.error(e); return send(res, 200, { url: null, error: 'Live words are not available right now.' }); }
    }
    const name = cleanText(q.name, 40);
    if (!name) throw new HttpError(400, 'Please enter your name.');
    if (q.consent !== '1') throw new HttpError(400, 'Please allow saving your voice first.');
    const wav = await rawBody(req);
    const info = analyzeWav(wav);
    if (!info) throw new HttpError(400, 'The recording could not be read. Please record again.');
    const { durationSec, peak, waveform, speechStartSec, speechEndSec } = info;
    if (durationSec < 0.8) throw new HttpError(400, 'That was too short. Please record again.');
    if (durationSec > MAX_RECORDING_SEC + 2) throw new HttpError(400, `Recordings can be up to ${MAX_RECORDING_SEC} seconds.`); // +2: the recorder stops a little after the limit
    if (peak < 0.005) throw new HttpError(400, 'No voice detected. Speak a little louder.');
    // Limits: a few voices per friend per gift, and a daily cap per account (each recording is an ASR call).
    const mine = (await loadMessages(gift.slug)).filter((m) => m.userId === user.id).length;
    if (mine >= LIMITS.recordingsPerGift) throw new HttpError(429, `You’ve already sent ${mine} messages to this gift. That’s the most one person can send.`);
    await countRecording(user.id);

    let asr = await liveWords(q, durationSec, speechStartSec, speechEndSec);
    if (!asr) try {
      asr = await transcribe({
        wav,
        durationSec,
        recipient: gift.recipient,
        occasion: gift.occasion,
        speechStartSec,
        speechEndSec,
        clientHint: cleanText(q.hint, 300),
        name: `vg-${gift.slug}-msg`,
        lang: cleanLang(q.lang)
      });
    } catch (e) {
      console.error(e);
      asr = { text: '', words: [], typos: [], error: String(e.message || e).slice(0, 200) }; // never lose the recording because ASR failed
    }

    const msg = await createMessage(gift.slug, {
      sender: name,
      userId: user.id,
      durationSec: +durationSec.toFixed(2),
      speechStartSec,
      speechEndSec,
      waveform,
      asrProvider,
      lang: cleanLang(q.lang), // the language they picked (sent to the ASR as theirs)
      asrText: asr.text,
      asrWords: asr.words,
      asrTypos: asr.typos || [],
      asrTaskId: asr.taskId ?? null, // the task on the ASR side (TWM), where the correction is written back
      asrLive: asr.live || undefined, // recognised live while recording (the page streamed to TWM)
      asrTaskOwn: asr.own || undefined, // TWM's words for that task were seen to be this voice's (else looked at again on save)
      asrLiveNote: cleanText(q.liveNote, 300) || undefined, // how the live stream went ("codes 100 180 · 12 partial · 3 final…"), for /admin/asr
      asrError: asr.text ? undefined : asr.error || 'no words', // why the speaker got an empty box (shown on /admin/asr)
      finalText: null,
      edited: false,
      corrections: [],
      consent: true,
      consentVersion: CONSENT_VERSION,
      userAgent: cleanText(req.headers['user-agent'], 300)
    }, wav);

    send(res, 201, {
      id: msg.id,
      token: msg.token,
      asrText: msg.asrText,
      asrWords: msg.asrWords,
      asrTypos: msg.asrTypos,
      waveform: msg.waveform,
      asrProvider,
      durationSec: msg.durationSec
    });
  },

  async PATCH(req, res) {
    const body = await jsonBody(req);
    const { msg, path } = await authorized(body);
    const text = cleanText(body.text, 2000);
    if (!text) throw new HttpError(400, 'The caption is empty.');
    const first = !msg.finalText; // the voice joins the gift now (later saves only fix the words)
    if (!msg.finalText) msg.firstSavedAt = new Date().toISOString();
    msg.finalText = text;
    msg.edited = text !== (msg.asrText || '').trim();
    msg.corrections = computeCorrections(msg.asrText, text, msg.asrTypos);
    msg.finalWords = msg.edited
      ? evenWords(text, msg.durationSec, new Set(), msg.speechStartSec || 0, msg.speechEndSec || null)
      : msg.asrWords;
    msg.mood = cleanMood(body.mood);
    msg.candle = cleanCandle(body.candle);
    msg.flower = cleanFlower(body.flower);
    msg.lantern = cleanLantern(body.lantern);
    msg.dish = cleanDish(body.dish);
    msg.item = cleanItem(body.item);
    msg.sentAt = new Date().toISOString();
    msg.asrSync = await syncCorrection(msg, text);
    await updateMessage(path, msg);
    // their voice is in: the invite to record leaves their home (never at the cost of the save)
    if (msg.userId) await dismissInbox(msg.userId, 'invite', body.slug).catch(() => {});
    // the organizer hears of a new voice (not of their own), and the two are friends from now on: they made a gift
    // together, also when the invite was a WhatsApp link. Like the line above, never at the cost of the save.
    if (first) {
      await loadGift(body.slug).then(async (gift) => {
        if (!gift.ownerId || gift.ownerId === msg.userId) return;
        if (msg.userId) await connect(gift.ownerId, msg.userId).catch((e) => console.error(e));
        await notify(gift.ownerId, { title: `A new voice for ${gift.recipient}`, body: `${msg.sender} added their voice.`, url: '/#gifts' });
      }).catch((e) => console.error(e));
    }
    send(res, 200, { ok: true, edited: msg.edited, corrections: msg.corrections });
  },

  async DELETE(req, res) {
    const body = await jsonBody(req);
    const { msg, path } = await authorized(body);
    await deleteMessage(path, msg);
    send(res, 200, { ok: true });
  }
});
