// POST  /api/gifts  {recipient, organizer, occasion, customTitle?, cake, draft?}       → create a gift (logged in) → { slug, manageKey, openKey }
//                   draft: true (2026-12-16) = /new saving by itself at the first change: the names may still be empty
//                   and the gift is `making` (home's Draft row opens /new again) until "Continue" (PATCH done: true).
// PATCH /api/gifts  {slug, key, recipient, organizer, occasion, cake, done?}   → saves a change → { ok, slug }
//                   (/new while the gift is made, "Continue" with done: true, "Edit design" on the gift's page).
//                   At "Continue" a gift saved before its name was typed moves to a slug with the name (slug changes).
//                   An edit never changes the PIN: a verifyPin in its body is ignored.
import { route, send, jsonBody, cleanText, HttpError } from '../lib/http.js';
import { createGift, loadGift, saveGift, saveUnderName, deleteGift, loadMessages, OCCASIONS, GIFT_FAMILIES, familyOf } from '../lib/gifts.js';
import { LOCAL_KEYS } from '../public/assets/item-options.js';
import { requireUser, addGift, forgetGift } from '../lib/accounts.js';
import { countGift } from '../lib/limits.js';

// cake = the gift and its decoration: { family, flavor, shape (its style), name, dots: [[x, y, colour]], stickers: [[emoji, x, y]] }
function cleanCake(cake) {
  if (!cake || typeof cake !== 'object') cake = {};
  // keys of the scene's lists; '' or unknown = the default. Strings only: an array like ["rose"] passes a regex as "rose"
  // …and never a name every object has ("constructor"): the pages look these up in their lists
  const key = (v) => (typeof v === 'string' && /^[a-z]{2,16}$/.test(v) && !(v in {}) ? v : '');
  const flavor = key(cake.flavor) || 'strawberry'; // the page falls back if unknown
  const name = cleanText(cake.name, 30); // cake 14, bouquet 18, lantern words 30
  const inStage = ([, x, y]) => x >= 0 && x <= 390 && y >= 0 && y <= 400;
  const dots = Array.isArray(cake.dots)
    ? cake.dots.slice(0, 2500).filter((d) => Array.isArray(d) && d.length === 3)
        .map(([x, y, c]) => [Math.round(+x) || 0, Math.round(+y) || 0, Math.max(0, Math.min(5, Math.round(+c) || 0))])
        .filter(([x, y]) => inStage([0, x, y]))
    : [];
  const stickers = Array.isArray(cake.stickers)
    ? cake.stickers.slice(0, 30).filter((s) => Array.isArray(s) && s.length === 3)
        .map(([e, x, y]) => [cleanText(e, 8), Math.round(+x) || 0, Math.round(+y) || 0])
        .filter((s) => s[0] && inStage(s))
    : [];
  const shape = key(cake.shape); // a key of the scene's SHAPES; '' = the classic one
  const font = key(cake.font); // a key of NAME_FONTS (stage.js); '' = the default
  const age = Math.max(0, Math.min(120, Math.round(+cake.age) || 0));
  const family = GIFT_FAMILIES.includes(cake.family) ? cake.family : ''; // '' = older pages: the occasion decides
  return { family, flavor, shape, font, name, dots, stickers, accent: key(cake.accent), pattern: key(cake.pattern), topper: key(cake.topper), greens: key(cake.greens), backdrop: key(cake.backdrop), music: key(cake.music), local: LOCAL_KEYS.includes(cake.local) ? cake.local : '', age };
}

// draft: a gift still being made (2026-12-16): the names and the "Other" title may be empty until "Continue"
function readGift(b, keepTitle = '', draft = false) {
  const recipient = cleanText(b.recipient, 40);
  const organizer = cleanText(b.organizer, 40);
  if (!recipient && !draft) throw new HttpError(400, 'Please enter who the gift is for.');
  if (!organizer && !draft) throw new HttpError(400, 'Please enter your name.');
  const occasion = OCCASIONS.includes(b.occasion) ? b.occasion : 'birthday';
  // "Other": the occasion in the organizer's own words (shown as the gift's title)
  const customTitle = occasion === 'custom' ? cleanText(b.customTitle, 60) || keepTitle : ''; // an edit without it keeps the title
  if (occasion === 'custom' && !customTitle && !draft) throw new HttpError(400, 'Please type what the gift is for.');
  // none, or not four digits: createGift makes a random one (never "1234", the first PIN anybody would try)
  const rawPin = String(b.verifyPin || b.verifyAnswer || '').replace(/\D/g, '').slice(0, 4);
  const verifyPin = rawPin.length === 4 ? rawPin : '';
  return { recipient, organizer, occasion, customTitle, verifyPin, cake: cleanCake(b.cake) };
}

export default route({
  async POST(req, res) {
    // Only with an account: we know who made it, and the account page lists it on any phone.
    const { id: userId } = await requireUser(req, 'Please log in to create a gift.');
    const b = await jsonBody(req);
    const draft = b.draft === true; // /new saving by itself (2026-12-16): listed under Draft at once, names maybe empty
    const input = readGift(b, '', draft);
    await countGift(userId);
    const gift = await createGift({ ...input, ownerId: userId, making: draft });
    await addGift(userId, gift.slug);
    send(res, 201, { slug: gift.slug, manageKey: gift.manageKey, openKey: gift.openKey });
  },

  async PATCH(req, res) {
    const b = await jsonBody(req);
    const gift = await loadGift(b.slug);
    if (!b.key || b.key !== gift.manageKey) throw new HttpError(403, 'Not allowed');
    const done = b.done === true; // "Continue" on /new: the gift is made
    // the PIN only changes under Send on /m/ (update-delivery), which also takes it to the recipient's home
    const { verifyPin, ...updates } = readGift(b, gift.customTitle, Boolean(gift.making) && !done);
    // Once friends recorded, the gift stays what it is: their candles, dishes or envelopes belong to it.
    if (familyOf({ ...gift, ...updates }) !== familyOf(gift)) {
      const real = (await loadMessages(gift.slug, gift)).filter((m) => !m.demo);
      if (real.length) throw new HttpError(409, 'Friends already recorded on this gift, so it can’t become another gift.');
    }
    Object.assign(gift, updates, { updatedAt: new Date().toISOString() });
    const was = gift.slug;
    let moved = null;
    if (done && gift.making) {
      delete gift.making;
      // its link takes the name (nobody has it yet): created under a slug nothing has, never over another gift
      moved = await saveUnderName(gift);
      if (moved) gift.slug = moved;
    }
    if (!moved) await saveGift(gift);
    else { // moved: the new one is saved first, so the gift is never missing
      if (gift.ownerId) { await addGift(gift.ownerId, gift.slug); await forgetGift(gift.ownerId, was); }
      await deleteGift(was);
    }
    send(res, 200, { ok: true, slug: gift.slug });
  }
});
