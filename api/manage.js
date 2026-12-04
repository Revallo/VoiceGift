// GET  /api/manage?slug=…&key=…             → organizer dashboard: who has recorded (not what they said) + the recipient's key
// POST /api/manage { slug, key, action }    → action "update-delivery": change the PIN
//                                            action "delete" + id: removes that message and its audio from storage
//                                            action "delete-gift": removes the whole gift from storage
//                                            action "add-demo" + count (5 or 15): demo items from the bundled TTS recordings
//                                            action "remove-demo": takes the demo voices out again
//                                            action "mark-sent": the organizer copied / shared the recipient's link (once)
// GET also returns status {sentAt, openedAt, thankedAt} and mine (the logged-in account has its own voice here)
import { route, send, query, jsonBody, HttpError } from '../lib/http.js';
import { loadGift, saveGift, publicGift, loadMessages, findMessage, deleteMessage, deleteGift } from '../lib/gifts.js';
import { DEMO_COUNTS, demoCount, isDemoId, hasDemo } from '../lib/demo.js';
import { forgetGift, currentUser } from '../lib/accounts.js';

// Demo voices (lib/demo.js) are not stored: adding them is one gift.json write. Adding again brings back the ones
// taken out one by one. Demo messages stored by older versions are cleared first, so nothing is doubled.
// count: 5 or 15; never fewer than the gift already has.
async function addDemo(gift, count) {
  const want = Math.max(DEMO_COUNTS.includes(Number(count)) ? Number(count) : DEMO_COUNTS[0], gift.demo ? demoCount(gift) : 0);
  const shown = gift.demo ? demoCount(gift) - (gift.demo.hidden || []).length : 0;
  if (shown >= want) throw new HttpError(400, 'The demo voices are already in this gift.');
  if (!(await hasDemo(gift.occasion))) throw new HttpError(400, 'There are no demo voices for this occasion yet.');
  await removeStoredDemos(gift);
  gift.demo = { at: gift.demo?.at || new Date().toISOString(), hidden: [], count: want };
  await saveGift(gift);
  return want - shown;
}

async function removeStoredDemos(gift) {
  const stored = (await loadMessages(gift.slug)).filter((m) => m.demo);
  await Promise.all(stored.map((m) => deleteMessage(m._path, m)));
  return stored.length;
}

async function authed(slug, key) {
  const gift = await loadGift(slug);
  if (!key || key !== gift.manageKey) throw new HttpError(403, 'This dashboard link is not valid.');
  return gift;
}

export default route({
  async GET(req, res) {
    const q = query(req);
    const gift = await authed(q.slug, q.key);
    const all = await loadMessages(gift.slug, gift);
    const user = await currentUser(req).catch(() => null);
    const messages = all.map((m) => ({
      id: m.id,
      sender: m.sender,
      createdAt: m.createdAt,
      sent: Boolean(m.finalText),
      edited: Boolean(m.edited),
      fixes: Array.isArray(m.corrections) && m.corrections.length ? m.corrections.length : (m.edited ? 1 : 0),
      demo: Boolean(m.demo),
      candle: m.candle || null, // how their candle looks (not what they said)
      durationSec: m.durationSec
    }));
    send(res, 200, {
      gift: {
        ...publicGift(gift),
        verifyPin: gift.verifyPin || '1234'
      },
      openKey: gift.openKey,
      demoCount: demoCount(gift),
      demoCounts: DEMO_COUNTS,
      demoAvailable: await hasDemo(gift.occasion), // no recordings yet for the newer occasions
      messages,
      mine: Boolean(user && all.some((m) => !m.demo && m.finalText && m.userId === user.id)),
      status: { sentAt: gift.sentAt || null, openedAt: gift.openedAt || null, thankedAt: gift.thanks?.at || null }
    });
  },

  async POST(req, res) {
    const b = await jsonBody(req);
    const gift = await authed(b.slug, b.key);
    if (b.action === 'update-delivery') {
      const rawPin = String(b.verifyPin || b.verifyAnswer || '1234').replace(/\D/g, '').slice(0, 4);
      gift.verifyPin = rawPin.length === 4 ? rawPin : '1234';
      gift.updatedAt = new Date().toISOString();
      await saveGift(gift);
    } else if (b.action === 'mark-sent') {
      if (!gift.sentAt) { gift.sentAt = new Date().toISOString(); await saveGift(gift); }
    } else if (b.action === 'delete') {
      const { msg, path } = await findMessage(gift.slug, String(b.id || ''), gift);
      if (path) await deleteMessage(path, msg);
      else if (isDemoId(msg.id)) {
        gift.demo.hidden = [...new Set([...(gift.demo.hidden || []), msg.id])];
        await saveGift(gift);
      }
    } else if (b.action === 'delete-gift') {
      await deleteGift(gift.slug);
      if (gift.ownerId) await forgetGift(gift.ownerId, gift.slug); // off the organizer's account page too
    } else if (b.action === 'add-demo') {
      return send(res, 200, { ok: true, added: await addDemo(gift, b.count) });
    } else if (b.action === 'remove-demo') {
      const shown = gift.demo ? demoCount(gift) - (gift.demo.hidden || []).length : 0;
      const stored = await removeStoredDemos(gift);
      if (gift.demo) {
        delete gift.demo;
        await saveGift(gift);
      }
      return send(res, 200, { ok: true, removed: shown + stored });
    } else throw new HttpError(400, 'Unknown action');
    send(res, 200, { ok: true });
  }
});
