// What's yours, drawn into a list: the gifts you made (with Delete) and the thank-you notes you got.
// Home shows both as sections of its one page; the profile reads the counts.
import { h, api, icon, fmtAgo, initials } from './common.js';
import { createScene, firstName } from './themes.js';
import { noteCard } from './thanksnote.js';
import { listDrafts, removeDraft, daysLeft } from './drafts.js';

// The gifts you made (home, 2026-12-04): a card each with the gift itself (drawn when it comes near the screen),
// "For <name>", a bar of the voices so far and where it stands (four dots + the word). Compact rows since 2026-12-05.
// Deleting a gift is on its own page. Returns the API answer, so a page can show the counts.
let drawer;
function thumb(mini, g) {
  const sc = createScene(mini, { occasion: g.occasion, recipient: g.recipient, customTitle: g.customTitle, cake: g.cake || {} });
  sc.setCandles(Math.min(g.count || 0, 10));
  sc.lightAll();
}
// Where a gift stands (2026-12-11, asked by Revallo: the four dots are gone). Two groups, each under its own title:
// Draft = still yours to do (not created yet, or created and not sent), Sent = done. A row has no status label: one
// line under the name says the latest thing that happened ("3 voices", "Opened 2 h ago", "Thanked you").
function news(g) {
  const n = g.count || 0;
  if (g.thanked) return ['Thanked you', 'good'];
  if (g.opened) return [g.openedAt ? `Opened ${fmtAgo(g.openedAt)}` : 'Opened', ''];
  if (g.sent) return ['Waiting to be opened', ''];
  return [n ? `${n} ${n === 1 ? 'voice' : 'voices'}` : 'No voices yet', ''];
}
function giftCard(g) {
  const mini = h('div', { class: 'mini', inert: true });
  const [line, tone] = news(g);
  const card = h('a', { class: 'mine-card row', href: `/m/${g.slug}?k=${g.key}`, 'aria-label': `Open the gift for ${g.recipient}: ${line}` },
    h('span', { class: 'mine-thumb' }, mini),
    h('div', { class: 'mine-text' }, h('b', {}, `For ${g.recipient}`),
      h('span', { class: 'mine-meter' }, h('small', { class: tone }, line))),
    h('span', { class: 'mine-go', 'aria-hidden': 'true', html: icon.chevronRight(14) }));
  card._gift = g;
  return card;
}
// A draft not created yet (2026-12-10, drafts.js): kept in this browser only. The row opens it on /new again; it says
// when it will be deleted only in its last week; the × deletes it.
function draftCard(d, redraw) {
  const g = d.data, left = daysLeft(d), who = (g.recipient || '').trim();
  const mini = h('div', { class: 'mini', inert: true });
  const soon = left <= 7;
  const line = soon ? `Not created yet · deleted in ${left} ${left === 1 ? 'day' : 'days'}` : 'Not created yet';
  const card = h('a', { class: 'mine-card row', href: `/new?draft=${d.id}`, 'aria-label': `Continue the draft${who ? ` for ${who}` : ''}: ${line}` },
    h('span', { class: 'mine-thumb' }, mini),
    h('div', { class: 'mine-text' }, h('b', {}, who ? `For ${who}` : 'Untitled gift'),
      h('span', { class: 'mine-meter' }, h('small', { class: soon ? 'draft-soon' : '' }, line))));
  card._gift = { occasion: g.occasion, recipient: who, customTitle: g.customTitle, cake: g.cake || {}, count: 0 };
  return h('div', { class: 'draft-item' }, card,
    h('button', { type: 'button', class: 'for-you-x', 'aria-label': `Delete the draft${who ? ` for ${who}` : ''}`, html: icon.x(10),
      onclick: () => { if (confirm('Delete this draft?')) { removeDraft(d.id); redraw(); } } }));
}
const groupHead = (label, n) => h('p', { class: 'mine-group' }, label, h('span', {}, String(n)));
// `owner`: the account's username, for its drafts in this browser
export async function renderGifts(listEl, owner = '') {
  listEl.replaceChildren(h('div', { class: 'item small muted' }, 'Loading…'));
  try {
    const res = await api('/api/account?gifts=1');
    const gifts = res.gifts || [];
    drawer?.disconnect();
    drawer = new IntersectionObserver((seen) => seen.forEach((en) => {
      if (!en.isIntersecting) return;
      drawer.unobserve(en.target);
      thumb(en.target.querySelector('.mini'), en.target._gift);
    }), { rootMargin: '200px' });
    const drafts = owner ? listDrafts(owner) : [];
    const draftRows = drafts.map((d) => { const row = draftCard(d, () => renderGifts(listEl, owner)); drawer.observe(row.firstChild); return row; });
    const card = (g) => { const c = giftCard(g); drawer.observe(c); return c; };
    const open = gifts.filter((g) => !g.sent && !g.opened && !g.thanked), done = gifts.filter((g) => !open.includes(g));
    // the newest news first among the ones sent
    const when = (g) => g.thankedAt || g.openedAt || g.sentAt || g.createdAt || '';
    done.sort((a, b) => when(b).localeCompare(when(a)));
    const nDraft = drafts.length + open.length;
    listEl.replaceChildren(...(nDraft || done.length ? [
      ...(nDraft ? [groupHead('Draft', nDraft), ...open.map(card), ...draftRows] : []),
      ...(done.length ? [groupHead('Sent', done.length), ...done.map(card)] : [])]
      : [h('div', { class: 'gifts-empty' },
          h('span', { class: 'gifts-empty-ico', html: icon.gift(40) }),
          h('b', null, 'No gifts yet'),
          h('p', null, 'Make one, then invite friends to record.'),
          h('a', { class: 'btn', href: '/new' }, 'Make a gift'))]));
    return { gifts, stats: res.stats || {} };
  } catch (e) {
    listEl.replaceChildren(h('div', { class: 'item small muted' }, e.message));
    return { gifts: [], stats: {} };
  }
}

// "For you" (2026-12-04): what other accounts sent this one in the app. A finished gift opens the recipient's page
// (its PIN rides along in this tab, so they don't type it); an invite goes to the friends' page to record.
// Returns the items, so home can say what is new.
function inboxCard(n, onGone) {
  const isGift = n.kind === 'gift';
  const mini = h('div', { class: 'mini', inert: true });
  const card = h('a', { class: 'mine-card', href: isGift ? `/r/${n.slug}?k=${encodeURIComponent(n.k)}` : `/g/${n.slug}`,
    'aria-label': isGift ? `Open your gift from ${n.from.name}` : `Record your voice for ${n.recipient}` },
    h('span', { class: 'mine-thumb' }, mini),
    h('div', { class: 'mine-text' }, h('b', {}, isGift ? 'A gift for you' : `For ${n.recipient}`),
      h('small', {}, isGift ? `From ${n.from.name}` : `${n.from.name} asks for your voice`)),
    h('span', { class: 'mine-chip go' }, isGift ? 'Open' : 'Record'));
  card._gift = { occasion: n.occasion, recipient: n.recipient, customTitle: n.customTitle, cake: n.cake, count: 0 };
  if (isGift) card.addEventListener('click', () => { try { sessionStorage.setItem(`vg-pin:${n.slug}`, n.pin); } catch { /* private mode: they type it */ } });
  const wrap = h('div', { class: 'for-you-item' }, card);
  if (!isGift) wrap.append(h('button', { type: 'button', class: 'for-you-x', 'aria-label': `Dismiss the invite for ${n.recipient}`, html: icon.x(10),
    onclick: async () => {
      wrap.remove();
      onGone();
      await api('/api/account', { method: 'POST', json: { action: 'inbox-dismiss', kind: n.kind, slug: n.slug } }).catch(() => {});
    } }));
  return wrap;
}
// "<name> added you" (2026-12-05): no gift to draw, so a face, the words and one thing to do: make a gift.
// The first name only (the row is narrow on a phone; the @username says who). The × takes it off home; Remove / Block
// are on Profile.
function friendCard(n, onGone) {
  const card = h('a', { class: 'mine-card friend-card', href: '/new', 'aria-label': `${n.from.name} added you. Make a gift` },
    h('span', { class: 'mine-face', 'aria-hidden': 'true' }, initials(n.from.name || n.from.username)),
    h('div', { class: 'mine-text' }, h('b', {}, `${firstName(n.from.name) || n.from.username} added you`), h('small', {}, `@${n.from.username} · friends now`)),
    h('span', { class: 'mine-chip go' }, 'Make a gift'));
  const wrap = h('div', { class: 'for-you-item' }, card);
  wrap.append(h('button', { type: 'button', class: 'for-you-x', 'aria-label': `Dismiss: ${n.from.name} added you`, html: icon.x(10),
    onclick: async () => {
      wrap.remove();
      onGone();
      await api('/api/account', { method: 'POST', json: { action: 'inbox-dismiss', kind: 'friend', username: n.from.username } }).catch(() => {});
    } }));
  return wrap;
}
export async function renderInbox(listEl, sectionEl) {
  const { inbox = [] } = await api('/api/account?inbox=1').catch(() => ({}));
  const items = inbox.filter((n) => n?.from && (n.kind === 'friend' ? n.from.username : n.slug && (n.kind === 'invite' || (n.kind === 'gift' && n.k))));
  const hideIfEmpty = () => { sectionEl.hidden = !listEl.children.length; };
  // drawn when it comes near the screen, like Your gifts (its own watcher: renderGifts restarts the other one)
  const near = new IntersectionObserver((seen) => seen.forEach((en) => {
    if (!en.isIntersecting) return;
    near.unobserve(en.target);
    thumb(en.target.querySelector('.mini'), en.target.firstChild._gift);
  }), { rootMargin: '200px' });
  listEl.replaceChildren(...items.map((n) => {
    if (n.kind === 'friend') return friendCard(n, hideIfEmpty);
    const w = inboxCard(n, hideIfEmpty);
    near.observe(w);
    return w;
  }));
  hideIfEmpty();
  return items;
}

// Thank-yous received, each gone 7 days after it was opened. No notes: the section hides.
// Returns the notes, so home's pop-up (the unread ones) needs no second request.
export async function renderThanks(listEl, sectionEl, { hideUnread = false } = {}) {
  const { thanks = [] } = await api('/api/account?thanks=1').catch(() => ({}));
  const shown = hideUnread ? thanks.filter((n) => n.read) : thanks;
  listEl.replaceChildren(...shown.map((n) => noteCard(n)));
  sectionEl.hidden = !shown.length;
  return thanks;
}
