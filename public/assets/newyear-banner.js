// The New Year banner over a guest's home (2026-12-26, "Langit malam", picked by Revallo): the words, a countdown of flip
// tiles to 1 January in the visitor's own time, and a night city in three.js behind them (newyear-sky.js, loaded after the
// page). Without WebGL the plain night colours stay. From 1 January it says Happy New Year. The whole banner is one link.
import { h } from './common.js';

const UNITS = ['days', 'hrs', 'min', 'sec'];

// the year the banner is about, and the moment it starts
export function newYear(now = new Date()) {
  const year = now.getMonth() < 6 ? now.getFullYear() : now.getFullYear() + 1;
  return { year, at: new Date(year, 0, 1) };
}

export function newYearBanner({ href, onOpen, now = () => new Date() }) {
  const { year, at } = newYear(now());
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const title = h('strong', {}), line = h('span', {});
  const tiles = UNITS.map((u) => h('div', { class: 'ny-tile' }));
  const count = h('div', { class: 'ny-count', 'aria-hidden': 'true' }, UNITS.map((u, i) => h('div', { class: `ny-${u}` }, tiles[i], h('small', {}, u))));
  const el = h('a', { class: 'ny-banner', href, onclick: (e) => { e.preventDefault(); onOpen(href); } }, canvas, h('i', { class: 'ny-shade' }), h('div', { class: 'ny-words' }, title, line), count);

  const half = (cls, text) => h('i', { class: cls }, h('b', {}, text));
  // the old number's top falls, the new number's bottom lands
  const flip = (tile, v) => {
    const old = tile.dataset.v;
    if (old === v) return;
    tile.dataset.v = v;
    tile.replaceChildren(half('u', v), half('l', old ?? v), ...(old == null ? [] : [half('u ny-fall', old), half('l ny-land', v)]));
  };
  let timer = 0;
  const tick = () => {
    const left = Math.max(0, Math.ceil((at - now()) / 1000)), started = left === 0;
    title.textContent = started ? `Happy New Year ${year}` : 'New Year · 1 January';
    line.textContent = started ? 'Send them a jar full of wishes' : `Start ${year} with the voices they love`;
    el.classList.toggle('started', started);
    [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60].forEach((n, i) => flip(tiles[i], String(n).padStart(2, '0')));
    if (started) clearInterval(timer);
  };
  tick();
  timer = setInterval(() => { if (!document.hidden) tick(); }, 1000);

  let sky = null, gone = false;
  const load = () => import('./newyear-sky.js').then((m) => m.nightSky(canvas, { year, words: el.querySelector('.ny-words'), count }))
    .then((s) => { if (gone) return s.stop(); sky = s; el.classList.add('ready'); }).catch(() => {}); // the plain night stays
  // the page first, then the sky
  const later = () => setTimeout(load, 300);
  if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
  return { el, remove() { gone = true; clearInterval(timer); sky?.stop(); el.remove(); } };
}
