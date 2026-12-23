// The team's ASR page (/admin/asr), header X-Admin-Key = ADMIN_KEY.
// GET  /api/asr                                → which ASR runs, TWM's health + our latest tasks there, and how many corrected
//                                                captions reached TWM (+ the ones that did not, to retry). Never message audio.
//                                                + region: where this function runs.
// POST /api/asr { action: "retry", slug, id, kind: "message"|"thanks" } → sends that caption to TWM again
// POST /api/asr { action: "live-ticket" } → { url }: a TWM stream for the page's "Test live words" (2026-12-04)
// POST /api/asr { action: "timing" } → { timing }: how long one round trip to storage, to TWM's health and for a stream
//                                                ticket takes from here, measured now (2026-12-08; the page's "Measure")
import { route, cleanText, send, jsonBody, requireAdmin, HttpError } from '../lib/http.js';
import { asrProvider, syncCorrection } from '../lib/asr.js';
import { twmConfigured, twmBase, twmHealth, twmRecentTasks, twmLiveUrl, twmSubtitle, twmSaveCorrection } from '../lib/twm-asr.js';
import { listAllGiftSlugs, loadMessages, loadThanksVoices, findMessage, findThanksVoice, updateMessage, isSlug } from '../lib/gifts.js';
import { putJSON, getJSON } from '../lib/store.js';

const settle = (p) => p.then((value) => ({ value }), (e) => ({ error: String(e.message || e).slice(0, 200) }));

// How long one call takes from where this function runs: { ms } or { failed: true }. Only the time leaves this file,
// never what the call answered (the ticket and its URL are dropped here) and never why it failed.
async function timed(call) {
  const t0 = performance.now();
  try { await call(); return { ms: Math.round(performance.now() - t0) }; }
  catch (e) { console.error(e); return { failed: true }; }
}
// Why a voice's words take as long as they do (2026-12-08): the functions run in one Vercel region (iad1, US East, unless
// vercel.json says otherwise) and TWM's server is in Taiwan, so every call to it crosses the Pacific. One after the
// other, so they do not slow each other down. The ticket is the call every live stream starts with (its first one after
// a cold start also logs in); a ticket that is never used simply runs out (~30 s).
// Only when asked (the page's "Measure"), never with the page's own load: there it ran before everything else, took a
// TWM ticket on every load and Refresh, and with TWM hanging its waits (up to 30 s) came on top of the page's own, so
// the page could run out of its 60 s exactly when it is needed.
const region = () => process.env.VERCEL_REGION || 'local';
async function timing(twm) {
  return {
    region: region(),
    storage: await timed(() => getJSON('timing/ping.json')), // one read of a key that does not exist
    twmHealth: twm ? await timed(() => twmHealth()) : null,
    twmTicket: twm ? await timed(() => twmLiveUrl('vg-admin-timing')) : null
  };
}

export default route({
  async GET(req, res) {
    requireAdmin(req, 'The ASR page');
    const twm = twmConfigured();
    const [health, tasks] = await Promise.all([
      twm ? settle(twmHealth()) : null,
      twm ? settle(twmRecentTasks(15)) : null
    ]);

    // our side: every real caption (not demo, not test data from scripts/seed.mjs), and whether its correction reached TWM
    const stats = { voices: 0, captioned: 0, edited: 0, twm: 0, synced: 0, overrides: 0, failed: 0, waiting: 0, live: 0 };
    const liveNotes = []; // how the live words went on the latest recordings
    const recent = []; // every real recording, newest first: which ASR read it, its TWM task, live or not (2026-12-04)
    const failed = [];
    const empty = []; // voices the ASR gave no words for, newest first
    for (const slug of await listAllGiftSlugs()) {
      const thanks = await loadThanksVoices(slug).catch(() => []);
      for (const m of [...await loadMessages(slug), ...thanks]) {
        if (m.demo || m.test) continue;
        stats.voices++;
        if (m.asrLive) stats.live++;
        recent.push({ override: Boolean(m.asrSync?.override), slug, id: m.id, captioned: Boolean(m.finalText), at: m.createdAt, kind: m.kind || 'message', provider: m.asrProvider || '', taskId: m.asrTaskId || null, live: Boolean(m.asrLive),
          words: (m.asrText || '').split(/\s+/).filter(Boolean).length, error: m.asrText ? '' : String(m.asrError || '').slice(0, 160), note: String(m.asrLiveNote || '').slice(0, 160) });
        if (m.asrLiveNote) liveNotes.push({ at: m.createdAt, live: Boolean(m.asrLive), note: m.asrLiveNote });
        if (!m.asrText && m.asrError) empty.push({ slug, id: m.id, kind: m.kind || 'message', at: m.createdAt, provider: m.asrProvider, error: m.asrError });
        if (!m.finalText) continue;
        stats.captioned++;
        if (m.edited) stats.edited++;
        if (m.asrProvider !== 'twm' || !m.asrTaskId) continue;
        stats.twm++;
        if (m.asrSync?.ok) stats.synced++;
        else if (m.asrSync?.override) stats.overrides++;
        else if (m.asrSync) {
          stats.failed++;
          if (failed.length < 50) failed.push({ slug, id: m.id, kind: m.kind || 'message', taskId: m.asrTaskId, at: m.asrSync.at, error: m.asrSync.error || '' });
        } else stats.waiting++;
      }
    }

    recent.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    send(res, 200, {
      transcripts: twm ? recent.filter(x => x.captioned && x.provider === 'twm' && x.taskId)
        .map(({slug,id,kind,taskId,at,override}) => ({slug,id,kind,taskId,at,override})) : [],
      provider: asrProvider,
      twm: twm ? { host: new URL(twmBase()).host, model: process.env.TWM_ASR_MODEL || '', health, tasks } : null,
      region: region(),
      stats,
      failed,
      recent: recent.slice(0, 10),
      liveNotes: liveNotes.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 10),
      empty: empty.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 10)
    });
  },

  async POST(req, res) {
    requireAdmin(req, 'The ASR page', { editor: true });
    const body = await jsonBody(req);
    if (body.action === 'live-ticket') {
      if (!twmConfigured()) throw new HttpError(400, 'TWM is not set up (TWM_ASR_USER + TWM_ASR_PASSWORD).');
      return send(res, 200, { url: await twmLiveUrl('vg-admin-livetest') });
    }
    if (body.action === 'timing') return send(res, 200, { timing: await timing(twmConfigured()) });
    if (!['retry', 'subtitle'].includes(body.action)) throw new HttpError(400, 'Unknown action');
    if (!isSlug(body.slug)) throw new HttpError(404, 'Gift not found');
    const id = String(body.id || '');
    const thanks = body.kind === 'thanks';
    const found = thanks ? await findThanksVoice(body.slug, id) : await findMessage(body.slug, id);
    const item = thanks ? found.voice : found.msg;
    if (!item.finalText) throw new HttpError(400, 'This voice has no caption yet.');
    if (body.action === 'subtitle') {
      if (!req.headers['x-admin-key']) throw new HttpError(403, 'Admin header required.');
      return send(res, 200, await editSubtitle(body, item, found.path));
    }
    item.asrSync = await syncCorrection({ ...item, asrSync: null }, item.finalText);
    if (thanks) await putJSON(found.path, item, { overwrite: true });
    else await updateMessage(found.path, item);
    send(res, 200, { asrSync: item.asrSync });
  }
});

// Only use the task attached to a saved Voice Gift recording. Admin edits affect
// the ASR training transcript, never the speaker's caption or playback timing.
async function editSubtitle(body, item, path) {
  const { operation } = body;
  if (!twmConfigured() || item.demo || item.asrProvider !== 'twm' || !/^\d{1,20}$/.test(String(item.asrTaskId)))
    throw new HttpError(400, 'No TWM transcript for this recording.');
  const task = String(item.asrTaskId);
  if (String(body.taskId) !== task) throw new HttpError(409, 'Task changed. Refresh the page.');
  if (!['read', 'editor', 'status', 'dia', 'draft', 'publish', 'discard', 'reset'].includes(operation))
    throw new HttpError(400, 'Unknown subtitle operation.');
  if (['publish', 'discard', 'reset'].includes(operation) && body.confirm !== true)
    throw new HttpError(400, 'Confirmation required.');
  const text = typeof body.text === 'string' ? cleanText(body.text, 2001) : '';
  if (['draft', 'publish'].includes(operation) && (!text || text.length > 2000))
    throw new HttpError(400, 'Enter 1–2,000 characters.');
  try {
    if (operation === 'publish' && text === item.finalText) {
      // asrTaskOwn: the team picked this task and confirmed, so TWM's words for it (maybe the team's own edit) are not compared
      item.asrSync = await syncCorrection({ ...item, asrSync: null, asrTaskOwn: true }, text);
      if (!item.asrSync?.ok) throw new Error('Save failed');
    } else if (operation === 'draft' || operation === 'publish') {
      await twmSaveCorrection(task, text, {
        type: operation === 'draft' ? 'cached' : 'edited',
        startSec: item.speechStartSec, endSec: item.speechEndSec ?? item.durationSec
      });
    } else {
      const result = await twmSubtitle(task, operation);
      if (operation !== 'reset') return result;
    }
  } catch {
    throw new HttpError(502, 'TWM could not confirm this request. Check the current version before retrying.');
  }
  if (operation === 'draft') return { ok: true };
  // Re-read after network I/O so a concurrent caption change isn't overwritten.
  const latest = await getJSON(path);
  if (!latest || latest.finalText !== item.finalText || latest.asrTaskId !== item.asrTaskId)
    throw new HttpError(409, 'TWM updated, but the recording changed. Refresh before continuing.');
  latest.asrSync = operation === 'publish' && text === item.finalText ? item.asrSync : {
    ok: false, at: new Date().toISOString(), override: true,
    error: operation === 'reset' ? 'Team restored original on TWM' : 'Team edited transcript on TWM'
  };
  await putJSON(path, latest, { overwrite: true });
  return { ok: true };
}
