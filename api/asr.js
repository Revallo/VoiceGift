// The team's ASR page (/admin/asr), header X-Admin-Key = ADMIN_KEY.
// GET  /api/asr                                → which ASR runs, TWM's health + our latest tasks there, and how many corrected
//                                                captions reached TWM (+ the ones that did not, to retry). Never message audio.
// POST /api/asr { action: "retry", slug, id, kind: "message"|"thanks" } → sends that caption to TWM again
// POST /api/asr { action: "live-ticket" } → { url }: a TWM stream for the page's "Test live words" (2026-12-04)
import { route, send, jsonBody, requireAdmin, HttpError } from '../lib/http.js';
import { asrProvider, syncCorrection } from '../lib/asr.js';
import { twmConfigured, twmBase, twmHealth, twmRecentTasks, twmLiveUrl } from '../lib/twm-asr.js';
import { listAllGiftSlugs, loadMessages, loadThanksVoices, findMessage, findThanksVoice, updateMessage, isSlug } from '../lib/gifts.js';
import { putJSON } from '../lib/store.js';

const settle = (p) => p.then((value) => ({ value }), (e) => ({ error: String(e.message || e).slice(0, 200) }));

export default route({
  async GET(req, res) {
    requireAdmin(req, 'The ASR page');
    const twm = twmConfigured();
    const [health, tasks] = await Promise.all([
      twm ? settle(twmHealth()) : null,
      twm ? settle(twmRecentTasks(15)) : null
    ]);

    // our side: every real (non-demo) caption, and whether its correction reached TWM
    const stats = { voices: 0, captioned: 0, edited: 0, twm: 0, synced: 0, failed: 0, waiting: 0, live: 0 };
    const liveNotes = []; // how the live words went on the latest recordings
    const recent = []; // every real recording, newest first: which ASR read it, its TWM task, live or not (2026-12-04)
    const failed = [];
    const empty = []; // voices the ASR gave no words for, newest first
    for (const slug of await listAllGiftSlugs()) {
      const thanks = await loadThanksVoices(slug).catch(() => []);
      for (const m of [...await loadMessages(slug), ...thanks]) {
        if (m.demo) continue;
        stats.voices++;
        if (m.asrLive) stats.live++;
        recent.push({ at: m.createdAt, kind: m.kind || 'message', provider: m.asrProvider || '', taskId: m.asrTaskId || null, live: Boolean(m.asrLive),
          words: (m.asrText || '').split(/\s+/).filter(Boolean).length, error: m.asrText ? '' : String(m.asrError || '').slice(0, 160), note: String(m.asrLiveNote || '').slice(0, 160) });
        if (m.asrLiveNote) liveNotes.push({ at: m.createdAt, live: Boolean(m.asrLive), note: m.asrLiveNote });
        if (!m.asrText && m.asrError) empty.push({ slug, id: m.id, kind: m.kind || 'message', at: m.createdAt, provider: m.asrProvider, error: m.asrError });
        if (!m.finalText) continue;
        stats.captioned++;
        if (m.edited) stats.edited++;
        if (m.asrProvider !== 'twm' || !m.asrTaskId) continue;
        stats.twm++;
        if (m.asrSync?.ok) stats.synced++;
        else if (m.asrSync) {
          stats.failed++;
          if (failed.length < 50) failed.push({ slug, id: m.id, kind: m.kind || 'message', taskId: m.asrTaskId, at: m.asrSync.at, error: m.asrSync.error || '' });
        } else stats.waiting++;
      }
    }

    send(res, 200, {
      provider: asrProvider,
      twm: twm ? { host: new URL(twmBase()).host, model: process.env.TWM_ASR_MODEL || '', health, tasks } : null,
      stats,
      failed,
      recent: recent.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 10),
      liveNotes: liveNotes.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 10),
      empty: empty.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 10)
    });
  },

  async POST(req, res) {
    requireAdmin(req, 'The ASR page');
    const body = await jsonBody(req);
    if (body.action === 'live-ticket') {
      if (!twmConfigured()) throw new HttpError(400, 'TWM is not set up (TWM_ASR_USER + TWM_ASR_PASSWORD).');
      return send(res, 200, { url: await twmLiveUrl('vg-admin-livetest') });
    }
    if (body.action !== 'retry') throw new HttpError(400, 'Unknown action');
    if (!isSlug(body.slug)) throw new HttpError(404, 'Gift not found');
    const id = String(body.id || '');
    const thanks = body.kind === 'thanks';
    const found = thanks ? await findThanksVoice(body.slug, id) : await findMessage(body.slug, id);
    const item = thanks ? found.voice : found.msg;
    if (!item.finalText) throw new HttpError(400, 'This voice has no caption yet.');
    item.asrSync = await syncCorrection({ ...item, asrSync: null }, item.finalText);
    if (thanks) await putJSON(found.path, item, { overwrite: true });
    else await updateMessage(found.path, item);
    send(res, 200, { asrSync: item.asrSync });
  }
});
