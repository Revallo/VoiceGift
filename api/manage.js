// GET  /api/manage?slug=…&key=…             → organizer dashboard: who has recorded (not what they said) + the recipient's key
// POST /api/manage { slug, key, action }    → action "update-delivery": change the PIN
//                                            action "delete" + id: removes that message and its audio from storage
//                                            action "delete-gift": removes the whole gift from storage
//                                            action "add-demo" + count (5 or 15): demo items from the bundled TTS recordings
//                                            action "remove-demo": takes the demo voices out again
//                                            action "mark-sent": the organizer copied / shared the recipient's link (once)
//                                            action "invite" + to: [who, …] (logged in): friends find it on their home
//                                              → { ok, invited: [{ name, username }], failed: [{ who, error }] }
//                                            action "send-to" + to: who (logged in): the recipient finds the gift (key + PIN)
//                                              on their home → { ok, sentTo: { name, username } }
// GET also returns status {sentAt, openedAt, thankedAt, sentTo} and mine (the logged-in account has its own voice here)
import { route, send, query, jsonBody, HttpError } from '../lib/http.js';
import { loadGift, saveGift, publicGift, loadMessages, findMessage, deleteMessage, deleteGift } from '../lib/gifts.js';
import { DEMO_COUNTS, demoCount, isDemoId, hasDemo } from '../lib/demo.js';
import { forgetGift, currentUser, requireUser, loadUser, publicPerson } from '../lib/accounts.js';
import { lookUp, befriend, deliver, dismissInbox, inboxItem } from '../lib/social.js';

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

// Invites people to record: each becomes the organizer's friend and finds the invite on their home. A name that finds
// no one lands in `failed`; the others still go.
async function invite(gift, me, to) {
  if (!Array.isArray(to) || !to.length || to.length > 20) throw new HttpError(400, 'Invite 1 to 20 people at a time.');
  const invited = [], failed = [], seen = new Set([me.id]); // yourself is skipped
  for (const who of to) { // one at a time: each one writes the organizer's own friends list
    try {
      const other = await lookUp(me, who);
      if (seen.has(other.id)) continue;
      seen.add(other.id);
      await befriend(me, other);
      await deliver(other.id, inboxItem('invite', gift, me));
      invited.push(publicPerson(other));
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      failed.push({ who: String(who ?? ''), error: e.message });
    }
  }
  return { ok: true, invited, failed };
}

// Hands the gift to its recipient in the app: its key + PIN land on their home, what the organizer would otherwise send
// by WhatsApp. The organizer can never open their own gift, so neither they nor the gift's owner can be sent it.
// Sent to someone else later, it leaves the first person's home.
async function sendTo(gift, me, who) {
  const other = await lookUp(me, who);
  if (other.id === me.id) throw new HttpError(400, 'You can’t send your own gift to yourself.');
  if (other.id === gift.ownerId) throw new HttpError(400, 'The person who made this gift can’t open it.');
  await befriend(me, other);
  if (gift.sentToId && gift.sentToId !== other.id) await dismissInbox(gift.sentToId, 'gift', gift.slug);
  const sentTo = publicPerson(other);
  Object.assign(gift, { sentAt: gift.sentAt || new Date().toISOString(), sentToId: other.id, sentTo });
  await saveGift(gift);
  await deliver(other.id, inboxItem('gift', gift, me));
  return { ok: true, sentTo };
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
      status: { sentAt: gift.sentAt || null, openedAt: gift.openedAt || null, thankedAt: gift.thanks?.at || null, sentTo: gift.sentTo || null }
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
      if (gift.sentToId) { // sent in the app: the item on the recipient's home carries the PIN, so it goes again
        const from = (await currentUser(req)) || (gift.ownerId && (await loadUser(gift.ownerId)));
        if (from) await deliver(gift.sentToId, inboxItem('gift', gift, from));
      }
    } else if (b.action === 'invite') {
      return send(res, 200, await invite(gift, await requireUser(req), b.to));
    } else if (b.action === 'send-to') {
      return send(res, 200, await sendTo(gift, await requireUser(req), b.to));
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
