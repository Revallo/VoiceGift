// Quick start on home (2026-12-04): a card per template. The front is the gift alone (drawn live, its name: "Bouquet");
// now and then a card turns to show an occasion on its back ("For Valentine's"): gift and occasion are two free choices.
// Every card is the same box (home.css), and a card rests between turns, so nothing jumps.
// A tap opens /new with that gift and the occasion the card shows (the front: the template's own).
// No arrow and no icon on a card (2026-12-05): the whole card is the button. Front = the gift and its name; back = words
// only on orange: the gift's name small at the top, "For" and the occasion big at the bottom.
import { h } from './common.js';
import { season } from './season.js';
import { theme, createScene, TEMPLATES, OCCASIONS, OCCASION_KEYS, GIFT_INFO } from './themes.js';

const CARDS = TEMPLATES.filter((t) => !t.season || t.season === season());

// the occasions a card can turn to: the live ones, not "Other"
export const FLIP_TO = OCCASION_KEYS.filter((k) => !OCCASIONS[k].retired && k !== 'custom');
const wide = () => innerWidth >= 900;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function scene(host, tp, name) {
  const d = theme(tp.occasion, tp.style, tp.gift).decorate;
  const look = tp.look || {};
  const s = createScene(host, { occasion: tp.occasion, recipient: name, cake: { family: tp.gift, shape: tp.style, name: d.name(name), flavor: look.flavor || d.flavor,
    accent: look.accent || d.accent, pattern: look.pattern || d.pattern, topper: look.topper || d.topper, age: look.age, greens: look.greens, backdrop: d.backdrop } });
  s.setCandles(tp.gift === 'cake' ? 6 : 10);
  s.lightAll();
  return s;
}

// A name as big as fits its card on one line ("Anniversary" gets smaller than "Imlek").
function fitName(el, text, max = wide() ? 34 : 40, room = el.parentElement.clientWidth - 2 * 24) {
  el.textContent = text;
  let size = max;
  el.style.fontSize = size + 'px';
  while (size > 12 && room > 0 && el.scrollWidth > room) el.style.fontSize = (size -= 1) + 'px';
}
const SHORT = { angpao: 'Angpao' }; // a card has room for one short word
const giftName = (tp) => SHORT[tp.gift] || GIFT_INFO[tp.gift].label;
let refit = null; // the row on screen now fits its names again when the window changes
addEventListener('resize', () => refit?.());

const label = (card) => {
  const tp = CARDS[card.dataset.i];
  return card.classList.contains('flipped')
    ? `Make a ${giftName(tp).toLowerCase()} for ${OCCASIONS[card.dataset.back].label}`
    : `Make a ${giftName(tp).toLowerCase()}`;
};

export function setBack(card, occ) {
  const o = OCCASIONS[occ];
  card.dataset.back = occ;
  const back = card.querySelector('.flip-back');
  fitName(back.querySelector('.occ-name'), o.label);
}

// the link a card opens now: its own occasion on the front, the back's while it is turned
export function hrefFor(card) {
  const tp = CARDS[card.dataset.i];
  const occ = card.classList.contains('flipped') ? card.dataset.back : tp.occasion;
  return `/new?${new URLSearchParams({ occasion: occ, gift: tp.gift, ...(tp.style ? { style: tp.style } : {}), tpl: tp.id })}`;
}

export function drawCards(row, dots, { name, onOpen }) {
  row.replaceChildren(...CARDS.map((tp, i) => {
    const mini = h('div', { class: 'mini', inert: true });
    const front = h('span', { class: 'flip-face flip-front' },
      h('span', { class: 'flip-art' }, mini),
      h('b', { class: 'flip-label' }, giftName(tp)));
    const back = h('span', { class: 'flip-face flip-back', 'aria-hidden': 'true' },
      h('span', { class: 'flip-of' }, giftName(tp)), h('span', { class: 'flip-for' }, 'For'), h('b', { class: 'occ-name' }));
    const card = h('a', { class: 'flip-card' + (i === 0 ? ' on' : ''), href: '', 'data-i': i, 'data-tpl': tp.id }, h('span', { class: 'flip-inner' }, front, back));
    card.href = hrefFor(card);
    card.setAttribute('aria-label', label(card));
    card.addEventListener('click', (e) => { e.preventDefault(); onOpen(hrefFor(card), card, e); });
    scene(mini, tp, name);
    return card;
  }));
  const fit = () => {
    // one size for every gift's name in the row: the biggest that fits the longest of them
    const names = [...row.children].map((card) => card.querySelector('.flip-label'));
    for (const el of names) fitName(el, el.textContent, 22, el.clientWidth);
    const size = Math.min(...names.map((el) => parseFloat(el.style.fontSize)));
    for (const el of names) el.style.fontSize = size + 'px';
    for (const card of row.children) setBack(card, card.dataset.back || FLIP_TO.find((k) => k !== CARDS[card.dataset.i].occasion));
  };
  fit();
  document.fonts?.ready.then(fit); // the wide display font measures wider than the fallback
  refit = fit;
  row.style.setProperty('--n', CARDS.length);
  dots.replaceChildren(...CARDS.map((tp, i) => h('button', { type: 'button', class: i === 0 ? 'on' : '', 'aria-label': tp.label, onclick: () => {
    const c = row.children[i];
    row.scrollTo({ left: c.offsetLeft - (row.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' });
  } })));
  // the card nearest the middle is the one in focus (a phone's snapping row)
  row.onscroll = () => requestAnimationFrame(() => {
    const mid = row.scrollLeft + row.clientWidth / 2;
    const items = [...row.children];
    const near = items.reduce((a, b) => (Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid) < Math.abs(a.offsetLeft + a.offsetWidth / 2 - mid) ? b : a));
    items.forEach((el, i) => { el.classList.toggle('on', el === near); dots.children[i]?.classList.toggle('on', el === near); });
  });
}

// Now and then one card turns to show a random occasion, stays 2.6 s, turns back. Returns stop().
const TURN_MS = 700;  // home.css .flip-inner
const REST_MS = 1200; // the front shows at least this long before the same card turns again
export function startFlips(row) {
  if (still()) return () => {};
  let timer = 0, alive = true;
  const turn = () => {
    // a card that is turning, or has only just turned back, is left alone: changing it mid-turn made it jump
    const pool = [...row.children].filter((c) => !c._busy && !c.matches(':hover') && (wide() || c.classList.contains('on')));
    const card = pool[Math.floor(Math.random() * pool.length)];
    if (card && !document.hidden) {
      const choices = FLIP_TO.filter((k) => k !== card.dataset.back);
      setBack(card, choices[Math.floor(Math.random() * choices.length)]);
      card._busy = true;
      card.classList.add('flipped');
      card.setAttribute('aria-label', label(card));
      setTimeout(() => { card.classList.remove('flipped'); card.setAttribute('aria-label', label(card)); }, 2600);
      setTimeout(() => { card._busy = false; }, 2600 + TURN_MS + REST_MS);
    }
  };
  const next = () => { timer = setTimeout(() => { if (!alive) return; turn(); next(); }, wide() ? 1900 + Math.random() * 1200 : 3200 + Math.random() * 1400); };
  timer = setTimeout(next, 1600); // the fronts first
  return () => { alive = false; clearTimeout(timer); };
}
