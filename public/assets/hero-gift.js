// The home hero's 3D gift (2026-12-03): a black box with an orange ribbon, built from CSS 3D faces (look.css "Hero gift").
// It floats and sways; every few seconds (and on a tap, Enter or Space) the lid jumps up and voices come out:
// a V of light, sound-wave rings, sparks and voice bubbles. Visual only, no sound. Drag to turn it.
// heroGift3d(host) → { open, hold, mouth, stop }: hold() opens it and keeps it open and still (the sample's cake comes out of it),
// mouth() = where its opening is on screen. The loop pauses while the tab is hidden or the hero is off screen.

const BOW = (tails) => `<svg viewBox="0 0 100 64" aria-hidden="true"><g fill="currentColor" stroke="rgba(0,0,0,.2)" stroke-width="2" stroke-linejoin="round">
<path d="M50 52C34 18 2 16 6 38c3 17 30 18 44 14z"/><path d="M50 52C66 18 98 16 94 38c-3 17-30 18-44 14z"/>
${tails ? '<path d="M47 52l-11 12 8-1 6-7zM53 52l11 12-8-1-6-7z"/>' : ''}<ellipse cx="50" cy="51" rx="8" ry="7"/></g></svg>`;

// decorative letters and colours for the bubbles (no real names)
const PEOPLE = [['R', '#FF5A1F'], ['B', '#FFB020'], ['M', '#F4EFE8'], ['D', '#FF8A5C'], ['S', '#FFD27A'], ['A', '#FF6D33']];

const el = (cls, parent) => {
  const e = document.createElement('div');
  e.className = cls;
  parent?.append(e);
  return e;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);

// onTap: a tap (or Enter) on the box, beside its opening: the home plays the sample (hero-sample.js).
export function heroGift3d(host, { onTap } = {}) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stage = el('hero-gift');
  stage.tabIndex = 0;
  stage.setAttribute('role', 'button');
  stage.setAttribute('aria-label', onTap ? 'Hear a sample gift' : 'Open the gift');
  const floor = el('hg-floor', stage);
  const rig = el('hg-rig', stage);
  const gift = el('hg-gift', rig);
  const box = el('hg-box', gift);
  for (const side of ['back', 'left', 'right', 'bottom']) el(`hg-f hg-${side}`, box);
  const mouth = el('hg-mouth', box);
  el('hg-f hg-front', box);
  const lid = el('hg-lid', gift);
  el('hg-f hg-under', lid);
  for (const side of ['back', 'left', 'right', 'front']) el(`hg-f hg-side hg-l-${side}`, lid);
  el('hg-f hg-top', lid);
  el('hg-bow', lid).innerHTML = BOW(true); // static markup
  el('hg-bow hg-b2', lid).innerHTML = BOW(false);
  const fx = el('hg-fx', stage);
  el('hg-hint', stage).textContent = onTap ? 'Tap to hear a sample' : 'Tap the gift · drag to turn it';
  host.replaceChildren(stage);

  const tap = () => { if (onTap) onTap(); else open(); };

  // ---- sway + drag ----
  let dragX = 0, dragY = 0, drag = null, moved = 0, raf = 0, running = false;
  const t0 = performance.now();
  const frame = (now) => {
    const t = (now - t0) / 1000;
    if (!drag) { dragX *= 0.92; dragY *= 0.92; }
    const ry = -24 + (still ? 0 : Math.sin(t * 0.55) * 18) + dragX;
    const rx = -23 + (still ? 0 : Math.sin(t * 0.9) * 2) + dragY;
    const fy = still ? 0 : Math.sin(t * 1.3) * 7;
    rig.style.transform = `translateY(${fy}px) rotateX(${rx}deg) rotateY(${ry}deg)`;
    floor.style.transform = `scale(${1 - fy / 60})`;
    floor.style.opacity = String(0.75 + fy / 40);
    raf = requestAnimationFrame(frame);
  };

  stage.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, dx: dragX, dy: dragY };
    moved = 0;
    stage.setPointerCapture?.(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    moved = Math.max(moved, Math.hypot(dx, dy));
    dragX = Math.max(-70, Math.min(70, drag.dx + dx * 0.45));
    dragY = Math.max(-14, Math.min(22, drag.dy - dy * 0.15));
  });
  stage.addEventListener('pointerup', () => { if (drag && moved < 8) tap(); drag = null; });
  stage.addEventListener('pointercancel', () => { drag = null; });
  stage.addEventListener('lostpointercapture', () => { drag = null; });
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); }
  });

  // ---- the opening ----
  let busy = false, idleTimer = 0, held = false;
  const scheduleIdle = () => {
    clearTimeout(idleTimer);
    if (running && !still) idleTimer = setTimeout(open, rand(5200, 7600));
  };
  async function open() {
    stage.classList.add('hg-done');
    if (held) return;
    if (busy) { emit(2, false); return; }
    busy = true;
    clearTimeout(idleTimer);
    gift.classList.add('hg-squash');
    await wait(170);
    gift.classList.remove('hg-squash');
    rig.classList.add('hg-open');
    floor.style.setProperty('--warm', '1');
    await wait(220);
    emit(held ? 0 : 4, true);
    await wait(2700);
    if (held) return;
    rig.classList.remove('hg-open');
    floor.style.setProperty('--warm', '0');
    await wait(480);
    busy = false;
    scheduleIdle();
  }

  function hold() {
    if (held) return;
    if (!busy) open();
    held = true;
    clearTimeout(idleTimer);
    rig.classList.add('hg-open');
    floor.style.setProperty('--warm', '1');
    drag = null;
    cancelAnimationFrame(raf);
  }

  // where the box's mouth is on screen right now, in stage coordinates
  const mouthPoint = () => {
    const r = mouth.getBoundingClientRect(), s = stage.getBoundingClientRect();
    const z = s.width / parseFloat(getComputedStyle(stage).width) || 1; // a short phone shows the box zoomed out (home.css)
    return { x: (r.left + r.width / 2 - s.left) / z, y: (r.top + r.height / 2 - s.top) / z };
  };
  let who = 0;
  function emit(n, big) {
    const m = mouthPoint();
    const add = (cls, x, y) => { const e = el(cls, fx); e.style.left = x + 'px'; e.style.top = y + 'px'; return e; };
    if (big) {
      const beam = add('hg-beam', m.x, m.y - 200);
      beam.animate([
        { opacity: 0, transform: 'scaleY(.3)', transformOrigin: '50% 100%' },
        { opacity: 1, transform: 'scaleY(1)', offset: 0.2 },
        { opacity: 0.8, offset: 0.75 },
        { opacity: 0, transform: 'scaleY(1.05)' },
      ], { duration: 3000, easing: 'ease-out' }).onfinish = () => beam.remove();
      for (let i = 0; i < 3; i++) {
        const ring = add('hg-ring', m.x, m.y - 6);
        ring.animate([
          { opacity: 0.9, transform: 'translateY(0) scale(.25, .12)' },
          { opacity: 0, transform: 'translateY(-70px) scale(1.9, .9)' },
        ], { duration: 1500, delay: 120 + i * 340, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' }).onfinish = () => ring.remove();
      }
      for (let i = 0; i < 12; i++) {
        const sp = add('hg-spark', m.x, m.y);
        const a = rand(-Math.PI * 0.95, -Math.PI * 0.05), d = rand(70, 150);
        sp.style.background = PEOPLE[i % PEOPLE.length][1];
        sp.animate([
          { opacity: 1, transform: 'translate(0,0) scale(1)' },
          { opacity: 0, transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(.3)` },
        ], { duration: rand(700, 1100), delay: rand(0, 200), easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'both' }).onfinish = () => sp.remove();
      }
    }
    for (let i = 0; i < n; i++) {
      const [letter, c] = PEOPLE[who++ % PEOPLE.length];
      const vb = el('hg-vb', fx);
      vb.style.setProperty('--c', c);
      const ic = document.createElement('i');
      ic.textContent = letter;
      const bars = document.createElement('b');
      for (let j = 0; j < 6; j++) bars.append(document.createElement('s'));
      vb.append(ic, bars);
      const w = vb.offsetWidth, hh = vb.offsetHeight;
      const x0 = m.x - w / 2, y0 = m.y - hh / 2;
      const side = (i % 2 ? 1 : -1) * rand(40, 105), up = rand(125, 185), tilt = rand(-8, 8);
      vb.animate([
        { opacity: 0, transform: `translate(${x0}px, ${y0 + 10}px) scale(.3) rotate(0deg)` },
        { opacity: 1, transform: `translate(${x0 + side * 0.35}px, ${y0 - up * 0.3}px) scale(1.05) rotate(${tilt / 2}deg)`, offset: 0.25 },
        { opacity: 1, transform: `translate(${x0 + side * 0.8}px, ${y0 - up * 0.8}px) scale(1) rotate(${tilt}deg)`, offset: 0.75 },
        { opacity: 0, transform: `translate(${x0 + side}px, ${y0 - up}px) scale(.9) rotate(${tilt}deg)` },
      ], { duration: rand(2100, 2600), delay: i * 230 + (big ? 150 : 0), easing: 'cubic-bezier(.25,.8,.4,1)', fill: 'both' }).onfinish = () => vb.remove();
    }
  }

  // ---- run only while it can be seen ----
  const start = () => {
    if (running || held) return;
    running = true;
    raf = requestAnimationFrame(frame);
    scheduleIdle();
  };
  const pause = () => {
    running = false;
    cancelAnimationFrame(raf);
    clearTimeout(idleTimer);
  };
  let onScreen = true;
  const sync = () => (onScreen && !document.hidden ? start() : pause());
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver(([en]) => { onScreen = en.isIntersecting; sync(); })
    : null;
  io?.observe(stage);
  document.addEventListener('visibilitychange', sync);
  sync();
  if (!still) { clearTimeout(idleTimer); idleTimer = setTimeout(open, 1400); } // the first opening comes soon after load

  const stop = () => {
    pause();
    io?.disconnect();
    document.removeEventListener('visibilitychange', sync);
  };
  return { open, hold, mouth: () => mouth.getBoundingClientRect(), stop };
}
