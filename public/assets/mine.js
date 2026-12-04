// What's yours, drawn into a list: the gifts you made (with Delete) and the thank-you notes you got.
// Home shows both as sections of its one page; the profile reads the counts.
import { h, api, icon, fmtAgo } from './common.js';
import { createScene } from './themes.js';
import { noteCard } from './thanksnote.js';

// The gifts you made (home, 2026-12-04): a card each with the gift itself (drawn when it comes near the screen),
// "For <name>", the voices and a chip: Collecting, or Thanked once the recipient sent their thank-you.
// Deleting a gift is on its own page. Returns the API answer, so a page can show the counts.
let drawer;
function thumb(mini, g) {
  const sc = createScene(mini, { occasion: g.occasion, recipient: g.recipient, customTitle: g.customTitle, cake: g.cake || {} });
  sc.setCandles(Math.min(g.count || 0, 10));
  sc.lightAll();
}
function giftCard(g) {
  const mini = h('div', { class: 'mini', inert: true });
  const voices = `${g.count || 0} ${g.count === 1 ? 'voice' : 'voices'}`;
  const card = h('a', { class: 'mine-card', href: `/m/${g.slug}?k=${g.key}`, 'aria-label': `Open the gift for ${g.recipient}` },
    h('span', { class: 'mine-thumb' }, mini),
    h('div', { class: 'mine-text' }, h('b', {}, `For ${g.recipient}`), h('small', {}, [voices, g.createdAt ? fmtAgo(g.createdAt) : ''].filter(Boolean).join(' · '))),
    h('span', { class: 'mine-chip' + (g.thanked ? ' thanked' : '') }, g.thanked ? 'Thanked' : 'Collecting'));
  card._gift = g;
  return card;
}
export async function renderGifts(listEl) {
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
    listEl.replaceChildren(...(gifts.length
      ? gifts.map((g) => { const c = giftCard(g); drawer.observe(c); return c; })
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

// Thank-yous received, each gone 7 days after it was opened. No notes: the section hides.
// Returns the notes, so home's pop-up (the unread ones) needs no second request.
export async function renderThanks(listEl, sectionEl, { hideUnread = false } = {}) {
  const { thanks = [] } = await api('/api/account?thanks=1').catch(() => ({}));
  const shown = hideUnread ? thanks.filter((n) => n.read) : thanks;
  listEl.replaceChildren(...shown.map((n) => noteCard(n)));
  sectionEl.hidden = !shown.length;
  return thanks;
}
