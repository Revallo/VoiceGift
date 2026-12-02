// What's yours, drawn into a list: the gifts you made (with Delete) and the thank-you notes you got.
// Home shows both as sections of its one page; the profile reads the counts.
import { h, api, icon, toast } from './common.js';
import { giftItem } from './auth.js';
import { noteCard } from './thanksnote.js';

// The gifts you made, one row each (or "No gifts yet"). Returns the API answer, so a page can show the counts.
export async function renderGifts(listEl) {
  listEl.replaceChildren(h('div', { class: 'item small muted' }, 'Loading…'));
  try {
    const res = await api('/api/account?gifts=1');
    const gifts = res.gifts || [];
    listEl.replaceChildren(...(gifts.length
      ? gifts.map((g) => giftItem(g, () => { toast('Gift deleted'); renderGifts(listEl); }))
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
