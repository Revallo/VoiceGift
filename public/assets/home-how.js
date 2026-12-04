// How it works (guests, 2026-12-05): one live cake that plays the three steps instead of three cards of text.
// 1 the gift alone · 2 friends' names pop in and each leaves a candle · 3 every candle lights and the sample can be heard.
// It plays only while the part is on screen; a tap on a step jumps there and the loop goes on from it.
import { $, $$, h } from './common.js';
import { createScene } from './themes.js';

const FRIENDS = ['Mama', 'Papa', 'Sari', 'Budi', 'Nenek'];
const HOLD = [2800, 4600, 5200];
const NOTES = ['A cake for Dimas', '5 voices, in secret', '00:00 · Dimas hears everyone'];

export function howItWorks() {
  const root = $('#howLive');
  if (!root) return;
  const steps = $$('.how-step', root);
  const voices = $('#howVoices');
  const note = $('#howNote');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let scene, step = -1, timers = [], seen = false;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const chips = FRIENDS.map((name, i) => h('span', { class: 'how-voice', style: { '--i': i } }, h('i', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), name));
  voices.append(...chips);

  function show(n, loop = true) {
    timers.forEach(clearTimeout);
    timers = [];
    step = n;
    root.dataset.step = n;
    steps.forEach((s, i) => { s.classList.toggle('on', i === n); s.classList.toggle('done', i < n); });
    note.textContent = NOTES[n];
    if (n === 0) { chips.forEach((c) => c.classList.remove('in')); scene.setCandles(0); }
    if (n === 1) {
      chips.forEach((c) => c.classList.remove('in'));
      scene.setCandles(0);
      FRIENDS.forEach((_, i) => later(() => { chips[i].classList.add('in'); scene.setCandles(i + 1); }, 350 + i * 700));
    }
    if (n === 2) {
      chips.forEach((c) => c.classList.add('in'));
      scene.setCandles(FRIENDS.length);
      FRIENDS.forEach((_, i) => later(() => scene.light(i), 300 + i * 260));
    }
    if (loop && !still) later(() => show((n + 1) % 3), HOLD[n]);
  }

  steps.forEach((s, i) => s.querySelector('.how-go').addEventListener('click', () => scene && show(i)));
  new IntersectionObserver(([en]) => {
    seen = en.isIntersecting;
    if (!seen) { timers.forEach(clearTimeout); timers = []; return; }
    scene ||= createScene($('#howGift'), { occasion: 'birthday', recipient: 'Dimas', cake: { family: 'cake', name: 'Dimas' } });
    show(still ? 2 : Math.max(step, 0));
  }, { threshold: 0.35 }).observe(root);
}
