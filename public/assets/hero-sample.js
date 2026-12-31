// The sample, heard on the home itself (2026-12-31, asked by Revallo: people stay in the lobby and hear it there). A tap
// on the hero's box or on "Hear a sample": the box opens, the sample gift's cake stands in its place and its five voices
// play one after the other, the words where the hero's sentence was. Nothing moves, no other page. A candle plays its own
// voice; "Stop" stops. The same gift with its whole opening is /r/sample. Demo voices only (lib/demo.js).
// heroSample({ box }) → { toggle, stop }. Browsers allow sound only after a tap, so it never starts by itself.
import { $, h, api, colorFor } from './common.js';

const GAP = 450; // ms between two voices

export function heroSample({ box }) {
  const sec = $('#heroSec'), link = $('#heroSample'), who = $('#heroWho'), says = $('#heroSays');
  const label = link.querySelector('span');
  let ac, data, scene, dress, fx, run = 0, now = null; // run: the playing that is on; an older one sees it changed and ends
  const audio = [];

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

  function putCake(gift, messages, createScene) {
    if (scene) return;
    const art = $('.hero-art'), size = art.getBoundingClientRect();
    const host = h('div', { class: 'hero-cake', style: { width: `${Math.round(Math.min(size.width, Math.max(230, size.height * 1.2)))}px` } });
    art.append(host);
    scene = createScene(host, gift);
    dress = () => scene.setCandles(messages.length, { colors: messages.map((_, i) => colorFor(i)), styles: messages.map((m) => m.candle), names: messages.map((m) => m.sender), onTap: (i) => play(i) }); // unlit again
    dress();
    sec.classList.add('has-cake'); // the box gives its place (home.css)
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
    try {
      if (first) box.open();
      const [[{ gift, messages }, themes, fxs]] = await Promise.all([load(), wait(first ? 1100 : 0)]);
      fx = fxs;
      if (me !== run) return;
      putCake(gift, messages, themes.createScene);
      if (!from) { if (!first) dress(); await wait(first ? 500 : 200); if (me !== run) return; }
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
