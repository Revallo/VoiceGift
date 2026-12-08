// GET  /api/manage?slug=…&key=…             → organizer dashboard: who has recorded (not what they said) + the recipient's key
// POST /api/manage { slug, key, action }    → action "update-delivery": change the PIN
//                                            action "delete" + id: removes that message and its audio from storage
//                                            action "delete-gift": removes the whole gift from storage
//                                            action "add-demo" + count (5 or 15): demo items from the bundled TTS recordings
//                                            action "remove-demo": takes the demo voices out again
//                                            action "mark-sent": the organizer copied / shared the recipient's link (once)
//                                            action "invite" + to: [who, …] (logged in): friends find it on their home; a Gmail
//                                              with no account waits for its first login (and gets one email, when mail is set up)
//                                              → { ok, invited: [{ name, username, recorded }], waiting: [email], emailed: [email], failed: [{ who, error }] }
//                                              (recorded: their voice is on the gift already, so no invite went;
//                                              failed also holds yourself "That’s you." and the gift's recipient)
//                                            action "send-to" + to: who (logged in): the recipient finds the gift (key + PIN)
//                                              on their home → { ok, sentTo: { name, username } | { pending: true, email }, pinChanged, emailed }
//                                              (emailed: a Gmail with no account was told by email, lib/mail.js)
//                                              (pinChanged: it had gone to another account before, so the gift has a new PIN)
//                                            action "remind" + to: username (logged in): the invite again, once a day
//                                              (404 not invited, 409 already recorded, 429 reminded in the last 24 hours)
// GET also returns status {sentAt, openedAt, thankedAt, sentTo}, mine (the logged-in account has its own voice here),
// invited [{ name, username, recorded, remindedAt }] and invitedPending [email]. A typed Gmail (invitedPending,
// status.sentTo.email) is whole only for the gift's owner; anyone else with the link gets "bu•••@gmail.com".
import crypto from 'node:crypto';
import { route, send, query, jsonBody, HttpError } from '../lib/http.js';
import { loadGift, saveGift, publicGift, loadMessages, findMessage, deleteMessage, deleteGift } from '../lib/gifts.js';
import { DEMO_COUNTS, demoCount, isDemoId, hasDemo } from '../lib/demo.js';
import { forgetGift, currentUser, requireUser, loadUser, publicPerson, userByUsername, normUsername, canonEmail } from '../lib/accounts.js';
import { reach, befriend, deliver, holdFor, unhold, dismissInbox, inboxItem, refresh, isBlockedBy } from '../lib/social.js';
import { notify } from '../lib/push.js';
import { mailReady, sendMail, siteOrigin, inviteMail, giftMail } from '../lib/mail.js';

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

// Invites people to record: each becomes the organizer's friend and finds the invite on their home (gift.invited).
// A Gmail with no account yet waits for them (gift.invitedPending). Someone invited already is left as is: Remind
// sends it again. A name that finds no one lands in `failed`; the others still go. So do yourself and the person the
// gift was sent to (it is theirs to open, not to record for). Someone whose voice is on the gift already is ticked as
// invited, but gets no invite on their home.
// A Gmail new on this gift gets one email (lib/mail.js, when set up); typed again, it does not.
async function invite(gift, me, to, origin) {
  if (!Array.isArray(to) || !to.length || to.length > 20) throw new HttpError(400, 'Invite 1 to 20 people at a time.');
  const invited = [], waiting = [], failed = [], seen = new Set([me.id]); // yourself is skipped
  const mails = []; // Gmails new on this gift: one email each, once the gift is saved
  const landed = []; // who gets a notification: sent after the gift is saved, so a slow push service holds nothing up
  let changed = false;
  gift.invited ||= [];
  gift.invitedPending ||= [];
  const msgs = await loadMessages(gift.slug);
  const sentToEmail = gift.sentTo?.pending ? canonEmail(gift.sentTo.email) : null; // the Gmail the gift waits for
  try {
    for (const who of to) { // one at a time: each one writes the organizer's own friends list
      try {
        const { user: other, email, hold } = await reach(me, who, { known: gift.invitedPending });
        if (other?.id === me.id) throw new HttpError(400, 'That’s you.');
        if (seen.has(other?.id || email)) continue;
        seen.add(other?.id || email);
        if ((other && other.id === gift.sentToId) || canonEmail(other?.email || email) === sentToEmail) throw new HttpError(400, 'This gift is for them.');
        if (email) {
          // held again on a repeat (it replaces the same item): what waited may be gone from a full file
          if (hold) await holdFor(email, inboxItem('invite', gift, me));
          const isNew = !gift.invitedPending.some((e) => canonEmail(e) === canonEmail(email));
          if (isNew && hold) mails.push(email); // hold: false = an account that blocked me: no email either
          if (!gift.invitedPending.includes(email)) { gift.invitedPending.push(email); changed = true; }
          waiting.push(email);
          continue;
        }
        // their address was typed here before they could be found (no account yet, or a block since lifted): it waits no more
        const theirs = canonEmail(other.email);
        if (gift.invitedPending.some((e) => canonEmail(e) === theirs)) {
          gift.invitedPending = gift.invitedPending.filter((e) => canonEmail(e) !== theirs);
          changed = true;
        }
        await befriend(me, other);
        const recorded = msgs.some((m) => m.userId === other.id && m.finalText);
        if (!gift.invited.some((i) => i.id === other.id)) {
          if (!recorded && (await deliver(other.id, inboxItem('invite', gift, me)))) landed.push(other.id);
          gift.invited.push({ id: other.id, at: new Date().toISOString() });
          changed = true;
        }
        invited.push({ ...publicPerson(other), recorded });
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        failed.push({ who: String(who ?? ''), error: e.message });
      }
    }
  } finally {
    if (changed) await saveGift(gift); // also when a later one failed: who has the invite already keeps their tick
  }
  const mail = inviteMail({ from: me.name, recipient: gift.recipient, url: `${origin}/g/${gift.slug}` });
  const [, sent] = await Promise.all([
    Promise.all(landed.map((id) => notify(id, { title: `${me.name} asks for your voice`, body: `A few words for ${gift.recipient}`, url: '/' }))),
    mailReady() ? Promise.all(mails.map((email) => sendMail(email, mail))) : []
  ]);
  return { ok: true, invited, waiting, emailed: mails.filter((_, i) => sent[i]), failed };
}

// Hands the gift to its recipient in the app: its key + PIN land on their home, what the organizer would otherwise send
// by WhatsApp. A Gmail with no account yet: it waits for them (sentTo { pending, email }). The organizer can never open
// their own gift, so neither they nor the gift's owner can be sent it. Sent to someone else later, it leaves the first
// person's home (a waiting copy is dropped when they log in: claimWaiting checks sentTo). That first person saw the
// key + PIN, so the gift gets a new PIN and their account can no longer open it (gift.unsent, checked in api/reveal.js).
// The recipient is not asked for a voice: an invite of theirs to this gift goes.
async function sendTo(gift, me, who, origin) {
  const was = gift.sentTo?.pending ? gift.sentTo.email : null; // a Gmail it waits for now
  const { user: other, email, hold } = await reach(me, who, { known: was ? [was] : [] });
  if (other?.id === me.id) throw new HttpError(400, 'You can’t send your own gift to yourself.');
  if (other && other.id === gift.ownerId) throw new HttpError(400, 'The person who made this gift can’t open it.');
  if (other) await befriend(me, other);
  const before = gift.sentToId && gift.sentToId !== other?.id ? gift.sentToId : null; // who had it in the app until now
  if (before) {
    await dismissInbox(before, 'gift', gift.slug);
    const old = gift.verifyPin;
    while (gift.verifyPin === old) gift.verifyPin = String(crypto.randomInt(10000)).padStart(4, '0');
    gift.unsent = [...new Set([...(gift.unsent || []), before])];
  }
  delete gift.sentToId;
  if (other) {
    if (gift.unsent) gift.unsent = gift.unsent.filter((id) => id !== other.id); // sent back to them: theirs again
    gift.invited = (gift.invited || []).filter((i) => i.id !== other.id);
    await dismissInbox(other.id, 'invite', gift.slug);
  } else if ((gift.invitedPending || []).some((e) => canonEmail(e) === canonEmail(email))) {
    gift.invitedPending = gift.invitedPending.filter((e) => canonEmail(e) !== canonEmail(email));
    await unhold(email, 'invite', gift.slug);
  }
  const sentTo = other ? publicPerson(other) : { pending: true, email };
  Object.assign(gift, { sentAt: gift.sentAt || new Date().toISOString(), sentTo }, other && { sentToId: other.id });
  await saveGift(gift);
  if (was && was !== email) await unhold(was, 'gift', gift.slug); // it no longer waits for the first address
  const item = inboxItem('gift', gift, me);
  if (other) await deliver(other.id, item, { title: 'A gift for you', body: `From ${me.name}`, url: '/' });
  else if (hold) await holdFor(email, item);
  // a Gmail with no account: one email, unless the gift already waited for that address (sent again = no second email)
  const emailed = Boolean(!other && hold && mailReady() && !(was && canonEmail(was) === canonEmail(email))
    && (await sendMail(email, giftMail({ from: me.name, url: `${origin}/login` }))));
  return { ok: true, sentTo, pinChanged: Boolean(before), emailed, ...(before && { pin: gift.verifyPin }) }; // the organizer's page shows the new PIN at once
}

// A deleted gift waits for no one: its entries leave the files of the Gmails it waited for.
async function unholdAll(gift) {
  const waits = (gift.invitedPending || []).map((email) => [email, 'invite']);
  if (gift.sentTo?.pending) waits.push([gift.sentTo.email, 'gift']);
  await Promise.all(waits.map(([email, kind]) => unhold(email, kind, gift.slug).catch((e) => console.error(e))));
}

// A typed Gmail goes back in full only to the gift's owner. Anyone else holding the dashboard link (a co-organizer)
// sees its first letters: another person's address is not theirs to read.
const maskEmail = (email) => String(email).replace(/^([^@]{1,2})[^@]*/, '$1•••');

// Who was invited in the app, for the Invite sheet: { name, username, recorded, remindedAt }. Accounts gone are left out,
// and so is someone who blocked the gift's owner or whoever is looking: a block hides them (their name may be new).
// gift.invited keeps them, so an unblock brings them back.
async function invitedPeople(gift, messages, viewer) {
  const viewers = [...new Set([gift.ownerId, viewer?.id].filter(Boolean))];
  const people = await Promise.all((gift.invited || []).map(async ({ id, remindedAt }) => {
    const user = await loadUser(id);
    if (user && (await Promise.all(viewers.map((v) => isBlockedBy(id, v)))).some(Boolean)) return null;
    return user && { ...publicPerson(user), recorded: messages.some((m) => m.userId === id && m.finalText), remindedAt: remindedAt || null };
  }));
  return people.filter(Boolean);
}

// Someone invited who has not recorded yet finds the invite on their home again (a new pop-up there), once a day at most.
async function remind(gift, me, username) {
  const other = await userByUsername(normUsername(username));
  const entry = other && (gift.invited || []).find((i) => i.id === other.id);
  // someone who blocked me is not in the list I see: the same answer as for anyone not invited
  if (!entry || (await isBlockedBy(other.id, me.id))) throw new HttpError(404, 'They weren’t invited to this gift.');
  if ((await loadMessages(gift.slug)).some((m) => m.userId === other.id && m.finalText)) throw new HttpError(409, 'They already recorded.');
  if (entry.remindedAt && Date.now() - Date.parse(entry.remindedAt) < 864e5) throw new HttpError(429, 'You reminded them today already.');
  // the invite first, then the day's mark: a reminder that never arrived must not use up the day
  const landed = await deliver(other.id, inboxItem('invite', gift, me));
  entry.remindedAt = new Date().toISOString();
  await saveGift(gift);
  if (landed) await notify(other.id, { title: `${me.name} still asks for your voice`, body: `A few words for ${gift.recipient}`, url: '/' });
  return { ok: true, remindedAt: entry.remindedAt };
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
    const owner = Boolean(user && gift.ownerId && user.id === gift.ownerId);
    const typed = (email) => (owner ? email : maskEmail(email));
    const messages = all.map((m) => ({
      id: m.id,
      sender: m.sender,
      createdAt: m.createdAt,
      sent: Boolean(m.finalText),
      edited: Boolean(m.edited),
      fixes: Array.isArray(m.corrections) && m.corrections.length ? m.corrections.length : (m.edited ? 1 : 0),
      demo: Boolean(m.demo),
      // how their item looks on the gift (not what they said): the candle, flower, lantern, dish, envelope / bulb…
      candle: m.candle || null,
      flower: m.flower || null,
      lantern: m.lantern || null,
      dish: m.dish || null,
      item: m.item || null,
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
      status: { sentAt: gift.sentAt || null, openedAt: gift.openedAt || null, thankedAt: gift.thanks?.at || null,
        sentTo: gift.sentTo?.pending ? { pending: true, email: typed(gift.sentTo.email) } : gift.sentTo || null },
      invited: await invitedPeople(gift, all, user),
      invitedPending: (gift.invitedPending || []).map(typed) // the Gmails typed here, waiting for a first login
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
      if (gift.sentToId) { // sent in the app: the item on the recipient's home carries the PIN; it gets the new one quietly
        const from = (await currentUser(req)) || (gift.ownerId && (await loadUser(gift.ownerId)));
        if (from) await refresh(gift.sentToId, inboxItem('gift', gift, from));
      }
    } else if (b.action === 'invite') {
      return send(res, 200, await invite(gift, await requireUser(req), b.to, siteOrigin(req)));
    } else if (b.action === 'send-to') {
      return send(res, 200, await sendTo(gift, await requireUser(req), b.to, siteOrigin(req)));
    } else if (b.action === 'remind') {
      return send(res, 200, await remind(gift, await requireUser(req), b.to));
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
      await unholdAll(gift);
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
