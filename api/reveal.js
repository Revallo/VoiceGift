// GET  /api/reveal?slug=…&k=…&pin=…  → the messages, only for a logged-in account with the recipient's key
// (the link the organizer sends) and the gift's 4-digit PIN.
// The organizer can't open it: the voices are for the recipient only.
// POST /api/reveal { slug, k, pin, text?, voices?, notes?, to? } → the recipient's thank-you, each friend once (2026-12-07: in as many
//      rounds as they like; a friend who has one is skipped, and asking only for those answers 409); each friend who recorded finds it on
//      their home page. voices = { all: voiceId } (one voice for everyone) or { each: { friendKey: voiceId } } (one per friend,
//      or one voice for a few: the same id under several keys), recorded first with /api/thanks. notes = { friendKey: text }
//      (2026-12-05: a written note for some). to = [friendKey]: only these friends (picked on the page); without it, all of them.
//      A friend gets their own voice, else the one for everyone, else their own note, else the text.
import { route, send, query, jsonBody, cleanText, HttpError } from '../lib/http.js';
import { loadGift, saveGift, publicGift, openWith, tookBack, loadMessages, loadThanksVoices, deleteThanksVoice, friendsOf, thanksTo } from '../lib/gifts.js';
import { requireUser, addThanks, loadUser } from '../lib/accounts.js';
import { evenWords } from '../lib/asr.js';
import { notify } from '../lib/push.js';
import { mailReady, sendMail, siteOrigin, thanksMail } from '../lib/mail.js';
import { connect } from '../lib/social.js';
import { SAMPLE_SLUG, sampleGift, sampleMessages } from '../lib/demo.js';

const isOrganizer = (gift, user) => Boolean(gift.ownerId && user.id === gift.ownerId);

// One message as the recipient's page gets it.
function forPage(m) {
  const text = m.finalText || m.asrText;
  return {
    id: m.id,
    sender: m.sender,
    text,
    words: (m.finalWords && m.finalWords.length ? m.finalWords : null) || evenWords(text, m.durationSec),
    durationSec: m.durationSec,
    mood: m.mood || 'normal',
    candle: m.candle || null,
    flower: m.flower || null,
    lantern: m.lantern || null,
    dish: m.dish || null,
    item: m.item || null
  };
}

export default route({
  async GET(req, res) {
    const { slug, k, pin } = query(req);
    // the sample gift (home's "Hear a sample"): demo recordings only, open to anyone, nothing to thank
    if (slug === SAMPLE_SLUG) return send(res, 200, { gift: sampleGift(), messages: (await sampleMessages()).map(forPage), friends: [], thanked: false, sample: true });
    const user = await requireUser(req, 'Please log in to open this gift.');
    const gift = await loadGift(slug);
    // before the PIN: a right and a wrong PIN must answer the same to the account it was taken back from
    if (tookBack(gift, user)) throw new HttpError(403, `This gift went to someone else. Ask ${gift.organizer} about it.`);
    // the tries at the PIN are counted (429 while the limit is spent, lib/limits.js)
    if (!(await openWith(gift, user, k, pin))) {
      if (k && k === gift.openKey && pin) throw new HttpError(403, 'That PIN isn’t right. Please try again.');
      throw new HttpError(403, `This link isn’t complete. Ask ${gift.organizer} for the link or PIN to the gift.`);
    }
    if (isOrganizer(gift, user)) throw new HttpError(403, `This gift is for ${gift.recipient}. Only they can open it.`);
    // the organizer's dashboard shows "Opened" (2026-12-04): stamped once, on the first open
    // …and the one who opened it and the one who made it are friends from now on (2026-12-09, once per account; never
    // across a block): the next gift for that person, or an invite to record, is a tap on their chip
    const firstOpen = !gift.openedAt, newOpener = !(gift.openedBy || []).includes(user.id);
    // …and this account opened it with the PIN as it is now: from here its PIN is no longer counted (openWith)
    const newPinOk = Boolean(gift.verifyPin) && !(gift.pinOk || []).includes(user.id);
    if (newPinOk) gift.pinOk = [...(gift.pinOk || []), user.id].slice(-20);
    if (firstOpen) gift.openedAt = new Date().toISOString();
    if (newOpener) {
      if (gift.ownerId) await connect(gift.ownerId, user.id).catch((e) => console.error(e));
      gift.openedBy = [...(gift.openedBy || []), user.id].slice(-20);
    }
    if (firstOpen || newOpener || newPinOk) await saveGift(gift).catch(() => {});
    const all = await loadMessages(gift.slug, gift);
    const messages = all
      .filter((m) => m.finalText || m.asrText) // skip recordings abandoned before the caption step
      .map(forPage);
    const to = thanksTo(gift);
    const friends = friendsOf(all, user.id).map(({ key, name }) => ({ key, name, sent: to ? to[key]?.kind || null : 'voice' })); // who a thank-you can go to, and who has one
    send(res, 200, {
      gift: publicGift(gift),
      messages,
      friends,
      thanked: Boolean(gift.thanks) && friends.every((f) => f.sent) // everyone has one: nothing left to send
    });
  },

  async POST(req, res) {
    const user = await requireUser(req);
    const b = await jsonBody(req);
    const gift = await loadGift(b.slug);
    if (isOrganizer(gift, user) || tookBack(gift, user) || !(await openWith(gift, user, b.k, b.pin))) throw new HttpError(403, 'Only the person who received this gift can send the thank-you.');
    const sentTo = thanksTo(gift);
    if (!sentTo) throw new HttpError(409, 'You already sent your thank-you.');
    const text = cleanText(b.text, 200);
    const voices = (await loadThanksVoices(gift.slug)).filter((v) => v.userId === user.id);
    const ready = new Map(voices.filter((v) => v.finalText).map((v) => [v.id, v]));
    const pick = (id) => (typeof id === 'string' && ready.get(id)) || null;
    const forAll = pick(b.voices?.all);
    const each = b.voices?.each && typeof b.voices.each === 'object' ? b.voices.each : {};
    const notesFor = b.notes && typeof b.notes === 'object' ? b.notes : {};
    const only = Array.isArray(b.to) ? new Set(b.to.filter((x) => typeof x === 'string').slice(0, 500)) : null;
    const friends = friendsOf(await loadMessages(gift.slug), user.id);
    if (gift.thanks && !friends.length) throw new HttpError(409, 'You already sent your thank-you.'); // a note kept on the gift: once
    const at = new Date().toISOString();
    const notes = friends.map((f) => {
      if ((only && !only.has(f.key)) || sentTo[f.key]) return null; // each friend once
      const v = pick(each[f.key]) || forAll;
      const words = (typeof notesFor[f.key] === 'string' && cleanText(notesFor[f.key], 200)) || text;
      if (!v && !words) return null;
      return [f.userId, v
        ? { slug: gift.slug, from: gift.recipient, occasion: gift.occasion, text: v.finalText, voiceId: v.id, words: v.finalWords || [], durationSec: v.durationSec, at }
        : { slug: gift.slug, from: gift.recipient, occasion: gift.occasion, text: words, at }, f.key];
    }).filter(Boolean);
    if (!notes.length && friends.some((f) => sentTo[f.key] && (!only || only.has(f.key)))) throw new HttpError(409, 'They already have your thank-you.');
    if (!notes.length && (only || (!text && !ready.size))) throw new HttpError(400, 'Please record or write a short thank-you.');
    const to = { ...sentTo };
    for (const [, note, key] of notes) to[key] = { at, kind: note.voiceId ? 'voice' : 'note' };
    const prev = gift.thanks || {};
    gift.thanks = {
      text: prev.text || text || forAll?.finalText || Object.values(notesFor).find((x) => typeof x === 'string' && x.trim()) || '',
      at: prev.at || at, // the first one: "Thanked" on the organizer's page
      lastAt: at,
      byUserId: user.id,
      voices: [...new Set([...(prev.voices || []), ...ready.keys()])],
      to
    };
    await saveGift(gift);
    const mailUrl = `${siteOrigin(req)}/`;
    await Promise.all(notes.map(async ([id, note]) => {
      await addThanks(id, note);
      await Promise.all([
        notify(id, { title: `${gift.recipient} thanked you`, body: 'It’s on your Voice Gift home.', url: '/' }),
        // and an email (2026-12-09): a friend who doesn't open Voice Gift again would never know. Never the words themselves.
        mailReady() ? loadUser(id).then((u) => u?.email && sendMail(u.email, thanksMail({ from: gift.recipient, voice: Boolean(note.voiceId), url: mailUrl }))).catch(() => false) : null
      ]);
    }));
    // recordings never finished (no caption) are removed; finished ones stay as training data
    await Promise.all(voices.filter((v) => !v.finalText).map((v) => deleteThanksVoice(v._path, v)));
    send(res, 200, { sent: notes.length, to: Object.fromEntries(Object.entries(to).map(([k, v]) => [k, v.kind])), thanked: friends.every((f) => to[f.key]) });
  }
});
