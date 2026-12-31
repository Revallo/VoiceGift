// The sample, heard on the home itself (2026-12-31, asked by Revallo: people stay in the lobby and hear it there). A tap
// on the hero's box or on "Hear a sample": the box opens, the sample gift's cake rises out of it, small, and grows to its
// full size where the box was (rise()), then its five voices play one after the other, the words where the hero's sentence
// was. The page itself doesn't move, no other page. A candle plays its own voice; "Stop" stops. The same gift with its whole opening is /r/sample. Demo voices only (lib/demo.js).
// heroSample({ box }) → { toggle, stop }. Browsers allow sound only after a tap, so it never starts by itself.
import { $, h, api, colorFor, tone } from './common.js';

const GAP = 450; // ms between two voices
const HEARD = 'vg-heard-sample'; // this browser heard it once: no more "Click here" on the box

export function heroSample({ box }) {
  const sec = $('#heroSec'), link = $('#heroSample'), who = $('#heroWho'), says = $('#heroSays');
  const label = link.querySelector('span');
  let ac, data, scene, dress, placing, fx, run = 0, now = null; // run: the playing that is on; an older one sees it changed and ends
  const audio = [];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // "Click here" on the box until it was tapped once in this browser (2026-12-31, asked by Revallo)
  let nudge = null;
  try {
    if (!localStorage.getItem(HEARD)) {
      nudge = h('div', { class: 'hero-nudge', 'aria-hidden': 'true' }, h('i'), h('b', {}, matchMedia('(pointer: coarse)').matches ? 'Tap here' : 'Click here'));
      $('.hero-art').append(nudge);
    }
  } catch { /* private mode */ }

  const load = () => (data ||= Promise.all([api('/api/reveal?slug=sample'), import('./themes.js'), import('./voicefx.js')])
    .catch((e) => { data = null; throw e; }));
  const voice = (m, i) => (audio[i] ||= fetch(`/api/audio?slug=sample&id=${m.id}`)
    .then((r) => { if (!r.ok) throw new Error('audio ' + r.status); return r.arrayBuffer(); })
    .then((ab) => new Promise((ok, no) => ac.decodeAudioData(ab, ok, no)))
    .catch((e) => { audio[i] = null; throw e; }));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function show(on) {
    if (on) says.style.minHeight = `${($('#heroLead').offsetHeight || says.offsetHeight)}px`; // the buttons stay where they are
    sec.classList.toggle('playing', on);
    label.textContent = on ? 'Stop' : scene ? 'Hear it again' : 'Hear a sample';
  }
  function quiet() {
    if (!now) return;
    cancelAnimationFrame(now.raf);
    now.src.stop();
    now.endShow();
    scene.setActive(now.i, false);
    now.done();
    now = null;
  }
  function stop() {
    if (!sec.classList.contains('playing')) return;
    run++;
    quiet();
    show(false);
  }

  // The cake comes out of the open box: small and only what is over the rim to be seen, then up and to its full size
  // while the box sinks away. Same place and size at the end as without it.
  async function rise(host) {
    const old = $('#heroGift');
    if (still) { sec.classList.add('has-cake'); host.style.opacity = ''; return; }
    const m = box.mouth(), c = host.getBoundingClientRect();
    const small = Math.min(0.42, (m.width * 0.78) / c.width);
    const x = m.left + m.width / 2 - (c.left + c.width / 2), rim = m.top + m.height * 0.72 - c.bottom;
    const at = (y, s) => `translate(${x}px, ${y}px) scale(${s})`;
    host.style.opacity = '';
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(ac, f, 0.15 + i * 0.2, 0.9, 0.05));
    await host.animate([
      { transform: at(rim + c.height * small, small), clipPath: 'inset(-20% -20% 100% -20%)', easing: 'cubic-bezier(0.3, 0.1, 0.3, 1)' },
      { transform: at(rim, small), clipPath: 'inset(-20% -20% 0% -20%)' }
    ], { duration: 1000, fill: 'both' }).finished;
    old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(46px) scale(0.8)' }], { duration: 520, easing: 'ease-in', fill: 'forwards' });
    host.getAnimations().forEach((a) => a.cancel());
    await host.animate([
      { transform: at(rim, small), easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
      { transform: `translate(${x * 0.3}px, ${Math.min(0, rim * 0.45)}px) scale(${small + (1 - small) * 0.6})`, offset: 0.55, easing: 'cubic-bezier(0.3, 0, 0.3, 1)' },
      { transform: 'translate(0, 0) scale(1.05)', offset: 0.85, easing: 'ease-in-out' },
      { transform: 'none' }
    ], { duration: 950 }).finished;
    sec.classList.add('has-cake'); // the box has given its place (home.css)
  }

  async function putCake(gift, messages, createScene) {
    if (scene) return;
    const art = $('.hero-art'), size = art.getBoundingClientRect();
    const host = h('div', { class: 'hero-cake', style: { width: `${Math.round(Math.min(size.width, Math.max(230, size.height * 1.2)))}px`, opacity: '0' } });
    art.append(host);
    scene = createScene(host, gift);
    dress = () => scene.setCandles(messages.length, { colors: messages.map((_, i) => colorFor(i)), styles: messages.map((m) => m.candle), names: messages.map((m) => m.sender), onTap: (i) => play(i) }); // unlit again
    dress();
    // its 3D drawing first, so it doesn't change on the way up (2D when there is no WebGL, or it takes too long)
    for (const end = performance.now() + 2500; performance.now() < end && !scene.wrap.classList.contains('gl-on');) await wait(60);
    await rise(host);
    box.stop();
  }

  // One voice: resolves when it was heard (or stopped).
  function say(m, i, buf, { playVoice, moodShow }) {
    return new Promise((done) => {
      quiet();
      // one sentence at a time: the hero's two lines are enough for it
      const parts = [[]];
      m.words.forEach((w) => { parts.at(-1).push(w); if (/[.!?…]$/.test(w.w)) parts.push([]); });
      const lines = parts.filter((p) => p.length).map((p) => ({ at: p[0].start, words: p, els: p.map((w) => h('span', {}, w.w + ' ')) }));
      who.textContent = m.sender;
      scene.setActive(i, true);
      const t0 = ac.currentTime;
      const src = playVoice(ac, buf, m.mood, { onended: () => { if (now === me) quiet(); } });
      const me = { i, src, raf: 0, done, endShow: moodShow(scene.wrap, m.mood, src) };
      now = me;
      let shown = null;
      const paint = () => {
        const at = (ac.currentTime - t0 - src.lead) * src.rate;
        const line = lines.findLast((l) => l.at <= at) || lines[0];
        if (line !== shown) { shown = line; says.replaceChildren(...line.els); }
        line.els.forEach((el, k) => el.classList.toggle('said', line.words[k].start <= at));
        if (now === me) me.raf = requestAnimationFrame(paint);
      };
      paint();
    });
  }

  async function play(from = 0) {
    // inside the tap: an iPhone only lets a page make sound from there
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state !== 'running') ac.resume().catch(() => {});
    const me = ++run, first = !scene;
    quiet();
    who.textContent = 'Sample gift';
    says.replaceChildren('A cake for Dimas, from 5 people.');
    show(true);
    nudge?.remove();
    try { localStorage.setItem(HEARD, '1'); } catch { /* private mode */ }
    try {
      if (first) box.hold();
      const [[{ gift, messages }, themes, fxs]] = await Promise.all([load(), wait(first ? 650 : 0)]);
      fx = fxs;
      if (me !== run) return;
      await (placing ||= putCake(gift, messages, themes.createScene));
      if (me !== run) return;
      if (!from) { if (!first) dress(); await wait(first ? 250 : 200); if (me !== run) return; }
      for (let i = from; i < messages.length; i++) {
        const next = voice(messages[i], i);
        if (messages[i + 1]) voice(messages[i + 1], i + 1).catch(() => {}); // ready when its turn comes
        const buf = await next;
        if (me !== run) return;
        scene.light(i);
        await say(messages[i], i, buf, fx);
        if (me !== run) return;
        await wait(GAP);
        if (me !== run) return;
      }
      show(false);
    } catch (e) {
      console.error(e);
      if (me === run) { run++; show(false); location.href = '/r/sample'; } // its own page can still play it
    }
  }
  const toggle = () => (sec.classList.contains('playing') ? stop() : play());

  link.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); toggle(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  new IntersectionObserver(([en]) => { if (!en.isIntersecting) stop(); }).observe(sec); // scrolled on to the next part
  return { toggle, stop };
}
