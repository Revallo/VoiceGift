// GET  /api/account               → { user: { name, email } | null, googleClientId, devLogin }: who is logged in on this browser
//                                    (logged in: + pushKey, the Web Push public key or null)
// GET  /api/account?gifts=1       → also the gifts they made, each with its dashboard key + ASR stats
// GET  /api/account?thanks=1      → also the thank-you notes this account received
// GET  /api/account?friends=1     → also their friends and the people they blocked: friends, blocked [{ name, username }]
// GET  /api/account?inbox=1       → also their inbox (lib/social.js): invites to record, gifts sent to them (with k + pin),
//                                    and who added them as a friend: { kind: 'friend', from: { name, username }, at } (no slug)
// PATCH /api/account { name?, bio?, prefs?, username? }           → edit the profile (a taken username: 409)
// POST /api/account { action: "google", credential }             → "Continue with Google" (an ID token): logged in for 30 days
//                                                                   (HttpOnly cookie), the account made if new
//                   { action: "dev-login", email, name }         → the same without Google: only locally with DEV_LOGIN=1 (tests)
//                   { action: "logout" }
//                   { action: "claim", gifts: [{ slug, key }] }  → gifts this browser made before accounts join the account
//                   { action: "thanks-read", slug? }             → a thank-you note was opened (its 7 days start)
//                   { action: "friend-add", who }                → { friend: { name, username } }: who = @username, username or email.
//                                                                   A Gmail with no account yet: { waiting: true }, friends at their
//                                                                   first login. 404 unknown username, 409 a full friends list
//                   { action: "friend-remove", username }
//                   { action: "block", username }                → no longer friends, their items leave my home, and to them
//                                                                   I look like no one (lib/social.js)
//                   { action: "unblock", username }                (these three answer ok for a name that finds no one: no way
//                                                                   to test which usernames exist)
//                   { action: "push-on", sub } / { action: "push-off", endpoint } → notifications on / off for a browser
//                   { action: "inbox-dismiss", kind, slug }      → takes an invite or a gift off their home
//                   { action: "inbox-dismiss", kind: "friend", username } → takes "<name> added you" off their home
// A login also moves what waited for that email (invites, a gift) onto its home (claimWaiting).
import { route, send, query, jsonBody, HttpError } from '../lib/http.js';
import { loadGift, saveGift, loadMessages } from '../lib/gifts.js';
import { startSession, endSession, currentUser, requireUser, publicUser, updateProfile, addGifts, forgetGift, giftSlugs, listThanks, markThanksRead, googleSignIn } from '../lib/accounts.js';
import { googleClientId, verifyGoogleToken, devLogin, devProfile } from '../lib/google.js';
import { addFriend, removeFriend, listFriends, listBlocked, block, unblock, listInbox, dismissInbox, claimWaiting } from '../lib/social.js';
import { pushPublicKey, savePushSub, dropPushSub } from '../lib/push.js';

// The account's gifts, newest first. Gifts deleted since are skipped (and forgotten).
async function giftsAndStatsOf(user) {
  let totalRecordings = 0;
  let captionsImproved = 0;
  let wordsCorrected = 0;
  let totalAudioSec = 0;

  const gifts = await Promise.all((await giftSlugs(user.id)).map(async (slug) => {
    let g;
    try {
      g = await loadGift(slug);
    } catch (e) {
      if (e.status !== 404) throw e;
      await forgetGift(user.id, slug);
      return null;
    }
    if (g.ownerId !== user.id) return null;
    const msgs = await loadMessages(slug, g).catch(() => []);
    const sent = msgs.filter((m) => m.finalText);
    const real = sent.filter((m) => !m.demo);
    const edited = real.filter((m) => m.edited);
    for (const m of real) {
      totalRecordings++;
      totalAudioSec += Number(m.durationSec) || 0;
      if (m.edited) {
        captionsImproved++;
        wordsCorrected += Array.isArray(m.corrections) && m.corrections.length ? m.corrections.length : 1;
      }
    }
    return {
      slug,
      key: g.manageKey,
      recipient: g.recipient,
      occasion: g.occasion,
      createdAt: g.createdAt,
      updatedAt: g.updatedAt || g.createdAt,
      making: Boolean(g.making), // still being made on /new (2026-12-16): its row opens /new again
      count: sent.length,
      editedCount: edited.length,
      cake: g.cake || null,
      customTitle: g.customTitle || '',
      sent: Boolean(g.sentAt),
      opened: Boolean(g.openedAt),
      thanked: Boolean(g.thanks),
      // when each happened, for the row's one line of news on home ("Opened 2 h ago")
      sentAt: g.sentAt || null,
      openedAt: g.openedAt || null,
      thankedAt: g.thanks?.at || null
    };
  }));
  const sorted = gifts.filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    gifts: sorted,
    stats: {
      totalGifts: sorted.length,
      totalRecordings,
      captionsImproved,
      wordsCorrected,
      totalAudioSec: +totalAudioSec.toFixed(1),
      joinedAt: user.createdAt
    }
  };
}

// The browser's own "Your gifts" list from before accounts: the manage key proves a gift is this person's,
// so a gift without an owner joins the account. Returns the slugs the browser no longer needs to keep.
async function claim(user, list) {
  const joined = [];
  const done = await Promise.all((Array.isArray(list) ? list.slice(0, 50) : []).map(async (item) => {
    const { slug, key } = item || {};
    let gift;
    try {
      gift = await loadGift(slug);
    } catch (e) {
      if (e.status === 404) return slug; // gone: nothing to keep
      throw e;
    }
    if (!key || key !== gift.manageKey) return null;
    if (!gift.ownerId) {
      gift.ownerId = user.id;
      await saveGift(gift);
      joined.push(gift.slug);
    }
    return gift.ownerId === user.id ? gift.slug : null;
  }));
  await addGifts(user.id, joined); // one write to user.json, not one per gift
  return done.filter(Boolean);
}

export default route({
  async GET(req, res) {
    const user = await currentUser(req);
    if (!user) return send(res, 200, { user: null, googleClientId, devLogin });
    const q = query(req);
    // (?export=1 is gone, 2026-12-05: it gave an organizer the words of every voice on their own gifts, which only the
    // recipient may read. No page used it. The team's export is /api/export, behind ADMIN_KEY.)
    const out = { user: publicUser(user), googleClientId, devLogin, pushKey: pushPublicKey() };
    if (q.gifts) Object.assign(out, await giftsAndStatsOf(user));
    if (q.thanks) out.thanks = (await listThanks(user.id)).map(({ path, ...note }) => note);
    if (q.friends) Object.assign(out, { friends: await listFriends(user), blocked: await listBlocked(user) });
    if (q.inbox) out.inbox = await listInbox(user);
    send(res, 200, out);
  },

  async PATCH(req, res) {
    const user = await currentUser(req);
    if (!user) throw new HttpError(401, 'Please log in first.');
    const b = await jsonBody(req);
    const updated = await updateProfile(user, b);
    send(res, 200, { user: publicUser(updated) });
  },

  async POST(req, res) {
    const b = await jsonBody(req);
    if (b.action === 'google' || b.action === 'dev-login') {
      const profile = b.action === 'google' ? await verifyGoogleToken(b.credential) : devProfile(b);
      const user = await googleSignIn(profile);
      // what waited for this email lands on their home; a failure never stops the login (the next one tries again)
      await claimWaiting(user).catch((e) => console.error(e));
      await startSession(req, res, user);
      return send(res, 200, { user: publicUser(user) });
    }
    if (b.action === 'logout') {
      await endSession(req, res);
      return send(res, 200, { ok: true });
    }
    if (b.action === 'claim') {
      const user = await requireUser(req);
      return send(res, 200, { claimed: await claim(user, b.gifts) });
    }
    if (b.action === 'thanks-read') {
      const user = await currentUser(req);
      if (!user) throw new HttpError(401, 'Please log in first.');
      await markThanksRead(user.id, typeof b.slug === 'string' ? b.slug : undefined);
      return send(res, 200, { ok: true });
    }
    if (b.action === 'friend-add') {
      return send(res, 200, await addFriend(await requireUser(req), b.who)); // { friend } or { waiting: true }
    }
    if (b.action === 'friend-remove') {
      await removeFriend(await requireUser(req), b.username);
      return send(res, 200, { ok: true });
    }
    if (b.action === 'push-on') {
      await savePushSub((await requireUser(req)).id, b.sub);
      return send(res, 200, { ok: true });
    }
    if (b.action === 'push-off') {
      await dropPushSub((await requireUser(req)).id, b.endpoint);
      return send(res, 200, { ok: true });
    }
    if (b.action === 'block' || b.action === 'unblock') {
      await (b.action === 'block' ? block : unblock)(await requireUser(req), b.username);
      return send(res, 200, { ok: true });
    }
    if (b.action === 'inbox-dismiss') {
      await dismissInbox((await requireUser(req)).id, b.kind, b.kind === 'friend' ? b.username : b.slug);
      return send(res, 200, { ok: true });
    }
    throw new HttpError(400, 'Unknown action');
  }
});
