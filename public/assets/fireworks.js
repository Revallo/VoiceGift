// Fireworks (2026-12-04, for New Year): a night sky over the ground (a city, a harbour, hills, a beach); every voice is
// a firework the friend picks (burst shape + colour, message.item = { type, color }). The opening launches them one by
// one: a spark rises from the ground and bursts in their colour. The finale "Light up the sky": every firework bursts
// again, bigger, gold glitter rains down, and they fade into sparks one by one.
// Drawn in a fixed 390×340 stage, same API as the other scenes. The sky is the gift's own picture (like the river's
// night), rounded, with no backdrop of its own. The name is written low over the ground (in the ring's middle for "Ring").
import { ITEM_COLORS, FIREWORK_TYPES } from './item-options.js';
import { drapeSvg } from './local.js';
import { div, seeded, createStage, createDrawing, createStickers, createTopper, itemStates, nameText } from './stage.js';

// The sky (gift.cake.flavor): top and bottom of the night, and the glow over the horizon.
export const FLAVORS = {
  midnight: { label: 'Midnight', top: '#060A20', bottom: '#1A2556', haze: '#3B4C9E', ground: '#05070F' },
  indigo: { label: 'Indigo', top: '#0E0A2A', bottom: '#33246E', haze: '#6B4FC0', ground: '#080616' },
  plum: { label: 'Plum', top: '#14081C', bottom: '#4A1A4C', haze: '#A0407A', ground: '#0C0510' },
  teal: { label: 'Deep sea', top: '#031418', bottom: '#0D4250', haze: '#2A8C96', ground: '#020A0C' },
  dusk: { label: 'Dusk', top: '#130F33', bottom: '#6E2F56', haze: '#F07A4A', ground: '#0D0816' }
};
export const SWATCH = (f) => ({ background: `linear-gradient(180deg, ${f.top}, ${f.bottom} 70%, ${f.haze})` });

// The show (gift.cake.shape): where the fireworks burst.
export const SHAPES = {
  classic: { label: 'Sky show' },
  heart: { label: 'Heart' },
  arch: { label: 'Arch' },
  ring: { label: 'Ring' }
};
// The ground (gift.cake.accent), what twinkles in the sky (gift.cake.pattern), and what hangs in it (gift.cake.topper).
export const ACCENTS = {
  city: { label: 'City' },
  harbor: { label: 'Harbour' },
  hills: { label: 'Hills' },
  beach: { label: 'Beach' }
};
export const PATTERNS = {
  stars: { label: 'Stars' },
  glitter: { label: 'Glitter' },
  clouds: { label: 'Clouds' },
  plain: { label: 'Plain' }
};
export const TOPPERS = {
  moon: { label: 'Moon', emoji: '🌙' },
  none: { label: 'Nothing' },
  comet: { label: 'Comet', emoji: '☄️' },
  star: { label: 'Star', emoji: '🌟' },
  heart: { label: 'Heart', emoji: '💖' }
};

const W = 390, H = 340, CX = 195, HORIZON = 274;
const MAX = 40;
const TYPE_KEYS = Object.keys(FIREWORK_TYPES), COLOR_KEYS = Object.keys(ITEM_COLORS);
const f1 = (v) => (Math.round(v * 10) / 10).toString();

export const fireworkKey = (item, i = 0) => ({
  type: Object.hasOwn(FIREWORK_TYPES, item?.type) ? item.type : TYPE_KEYS[i % TYPE_KEYS.length],
  color: Object.hasOwn(ITEM_COLORS, item?.color) ? item.color : COLOR_KEYS[(i * 3) % COLOR_KEYS.length]
});

// ---------- one burst, drawn in a -50..50 box: its sparks in --c, a white-hot heart ----------
const ray = (a, r0, r1) => `M${f1(Math.cos(a) * r0)} ${f1(Math.sin(a) * r0)}L${f1(Math.cos(a) * r1)} ${f1(Math.sin(a) * r1)}`;
const dot = (x, y, r, cls = 'fw-d') => `<circle class="${cls}" cx="${f1(x)}" cy="${f1(y)}" r="${r}"/>`;
const BURSTS = {
  peony: () => {
    let s = '<path class="fw-ray" d="';
    for (let k = 0; k < 16; k++) s += ray((k / 16) * Math.PI * 2, 9, 37);
    s += '"/>';
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; s += dot(Math.cos(a) * 42, Math.sin(a) * 42, 3.4); }
    for (let k = 0; k < 8; k++) { const a = ((k + 0.5) / 8) * Math.PI * 2; s += dot(Math.cos(a) * 22, Math.sin(a) * 22, 2.2, 'fw-w'); }
    return s;
  },
  willow: () => {
    // long gold-tipped strands that droop under their own weight
    let s = '<path class="fw-ray fw-soft" d="';
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
      s += `M${f1(x * 6)} ${f1(y * 6)}Q${f1(x * 30)} ${f1(y * 30 - 8)} ${f1(x * 38)} ${f1(y * 30 + 16)}`;
    }
    s += '"/>';
    for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; s += dot(Math.cos(a) * 38, Math.sin(a) * 30 + 16, 2.4, 'fw-g'); }
    return s;
  },
  ring: () => {
    let s = '';
    for (let k = 0; k < 20; k++) { const a = (k / 20) * Math.PI * 2; s += dot(Math.cos(a) * 38, Math.sin(a) * 38, 3.2); }
    for (let k = 0; k < 10; k++) { const a = ((k + 0.5) / 10) * Math.PI * 2; s += dot(Math.cos(a) * 18, Math.sin(a) * 18, 2.2, 'fw-w'); }
    return `<circle class="fw-halo" r="38"/>${s}`;
  },
  palm: () => {
    // a few thick fronds that curl down, like a palm tree of light
    let s = '<path class="fw-ray fw-thick" d="';
    for (let k = 0; k < 7; k++) {
      const a = -Math.PI / 2 + ((k - 3) / 3) * 1.9, x = Math.cos(a), y = Math.sin(a);
      s += `M0 0Q${f1(x * 30)} ${f1(y * 30 - 10)} ${f1(x * 42)} ${f1(y * 30 + 12)}`;
    }
    s += '"/>';
    for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + ((k - 3) / 3) * 1.9; s += dot(Math.cos(a) * 42, Math.sin(a) * 30 + 12, 3.6); }
    return s;
  },
  glitter: () => {
    // a crackling cloud of tiny sparks, white and coloured
    const rnd = seeded(9);
    let s = '';
    for (let k = 0; k < 46; k++) { const a = rnd() * Math.PI * 2, r = 8 + Math.sqrt(rnd()) * 34; s += dot(Math.cos(a) * r, Math.sin(a) * r, k % 3 ? 1.8 : 2.6, k % 2 ? 'fw-d' : 'fw-w'); }
    return s;
  },
  love: () => {
    // sparks along a heart
    let s = '';
    for (let k = 0; k < 22; k++) {
      const t = (k / 22) * Math.PI * 2;
      const x = 16 * Math.sin(t) ** 3, y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      s += dot(x * 2.3, y * 2.3 - 4, 3);
    }
    return s;
  }
};
const burstSvg = (type) => `<svg class="fw-art" viewBox="-50 -50 100 100" aria-hidden="true"><g class="fw-sparks">${(BURSTS[type] || BURSTS.peony)()}</g><circle class="fw-core" r="5"/></svg>`;

// A firework on its own, burst (the friend's pick rows).
export function miniFirework(item, size = 44) {
  const k = fireworkKey(item);
  const holder = div('mini-fw', { position: 'relative', width: `${size}px`, height: `${size}px` });
  holder.style.setProperty('--c', ITEM_COLORS[k.color].hex);
  holder.innerHTML = burstSvg(k.type); // static markup
  holder.setAttribute('aria-hidden', 'true');
  return holder;
}

// The show's curve at u (0..1): the heart, the arch and the ring. The bursts sit on it, and a faint trail of tiny
// sparks draws it, so the shape reads even with a few fireworks.
function curve(shape, u) {
  if (shape === 'heart') {
    const t = u * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3, y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    return { x: CX + x * 9, y: 108 + y * 6.6 };
  }
  if (shape === 'arch') { const a = Math.PI * (1.06 + 0.88 * u); return { x: CX + Math.cos(a) * 142, y: 236 + Math.sin(a) * 180 }; }
  const a = -Math.PI / 2 + u * Math.PI * 2;
  return { x: CX + Math.cos(a) * 130, y: 128 + Math.sin(a) * 94 };
}
function guideSvg(shape) {
  if (!SHAPES[shape] || shape === 'classic') return '';
  let s = '';
  for (let k = 0; k < 90; k++) { const p = curve(shape, k / 90); s += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${k % 3 ? 0.9 : 1.4}"/>`; }
  return `<g class="fw-guide" fill="#FFE6B0" opacity=".38">${s}</g>`;
}

// Where the fireworks burst: n spots for the show `shape`, biggest when few. { x, y, size, i }
export function burstSpots(n, shape = 'classic') {
  n = Math.max(0, Math.min(MAX, Math.floor(Number(n) || 0)));
  if (!n) return [];
  const out = [];
  const fit = (len) => Math.max(30, Math.min(84, (len / n) * 1.05)); // along a line: about the gap between two
  if (shape === 'heart') {
    for (let k = 0; k < n; k++) out.push({ ...curve('heart', n === 1 ? 0 : k / n + 0.5 / n), size: n < 4 ? 84 : fit(640) }); // one: the heart's top
  } else if (shape === 'arch') {
    for (let k = 0; k < n; k++) out.push({ ...curve('arch', n === 1 ? 0.5 : k / (n - 1)), size: n < 4 ? 86 : fit(520) });
  } else if (shape === 'ring') {
    for (let k = 0; k < n; k++) out.push({ ...curve('ring', k / n), size: n < 4 ? 84 : fit(700) }); // one: at the top, the name stays clear
  } else {
    // the sky show: a sunflower spiral over an oval of sky, so any number fills it evenly
    const size = n <= 3 ? 100 : n <= 6 ? 84 : n <= 10 ? 70 : n <= 16 ? 58 : n <= 24 ? 48 : 40;
    for (let k = 0; k < n; k++) {
      const r = Math.sqrt((k + 0.5) / n), a = k * 2.39996 + 0.6;
      out.push({ x: CX + Math.cos(a) * r * 150, y: 126 + Math.sin(a) * r * 92, size });
    }
  }
  return out.map((s, i) => ({ ...s, i }));
}

// ---------- the ground: a dark silhouette with warm windows ----------
function groundSvg(kind, sky, id) {
  const rnd = seeded(kind.length * 7 + 3);
  const dark = sky.ground;
  const windows = (x, top, w, h) => {
    let s = '';
    for (let y = top + 6; y < Math.min(H, top + h) - 4; y += 9) for (let wx = x + 4; wx < x + w - 5; wx += 8) if (rnd() > 0.55) s += `<rect x="${f1(wx)}" y="${f1(y)}" width="3.2" height="4.2" fill="#FFD98A" opacity="${(0.45 + rnd() * 0.5).toFixed(2)}"/>`;
    return s;
  };
  const skyline = (base, hi, lo, step = 1) => {
    let s = '', lit = '';
    for (let x = -6; x < W + 6;) {
      const w = 18 + Math.round(rnd() * 26), h = lo + Math.round(rnd() * (hi - lo)) * step;
      s += `<rect x="${x}" y="${base - h}" width="${w}" height="${h + 80}" rx="1.5"/>`;
      if (rnd() > 0.7) s += `<rect x="${x + w / 2 - 1}" y="${base - h - 12}" width="2" height="12"/>`; // an antenna
      lit += windows(x, base - h, w, h);
      x += w - 1; // touching: no sky shows between two buildings
    }
    return `<g fill="${dark}">${s}</g>${lit}`;
  };
  if (kind === 'harbor') {
    return `${skyline(282, 54, 16)}
      <rect x="0" y="282" width="${W}" height="${H - 282}" fill="url(#${id}w)"/>
      <g stroke="#FFD98A" stroke-linecap="round" opacity=".35">${Array.from({ length: 9 }, (_, k) => `<path d="M${f1(20 + k * 42 + rnd() * 10)} ${f1(292 + (k % 3) * 14)}h${f1(10 + rnd() * 18)}" stroke-width="2"/>`).join('')}</g>`;
  }
  if (kind === 'hills') {
    let houses = '';
    for (const [x, y] of [[62, 276], [92, 282], [286, 274], [316, 280], [342, 286]]) {
      houses += `<path d="M${x - 11} ${y}V${y - 13}L${x} ${y - 23}L${x + 11} ${y - 13}V${y}Z" fill="${dark}"/><rect x="${x - 3}" y="${y - 12}" width="6" height="6" fill="#FFD98A" opacity=".85"/>`;
    }
    return `<path d="M0 286Q70 248 150 276T300 262T${W} 270V${H}H0Z" fill="${dark}" opacity=".7"/>${houses}
      <path d="M0 304Q90 274 190 298T${W} 290V${H}H0Z" fill="${dark}"/>`;
  }
  if (kind === 'beach') {
    const palm = (x, y, s) => `<g fill="none" stroke="${dark}" stroke-linecap="round"><path d="M${x} ${y}Q${x + 6 * s} ${y - 30 * s} ${x + 2 * s} ${y - 58 * s}" stroke-width="${5 * s}"/>
      ${[[-30, -8], [-22, 8], [26, -6], [30, 10], [4, -16]].map(([dx, dy]) => `<path d="M${x + 2 * s} ${y - 58 * s}q${dx * s * 0.6} ${(dy - 10) * s} ${dx * s} ${dy * s + 6 * s}" stroke-width="${3.4 * s}"/>`).join('')}</g>`;
    return `<rect x="0" y="278" width="${W}" height="30" fill="url(#${id}w)"/>
      <path d="M0 300Q110 290 210 300T${W} 296V${H}H0Z" fill="${dark}"/>${palm(40, 304, 1)}${palm(352, 302, 0.85)}`;
  }
  return skyline(HORIZON + 26, 62, 18);
}

function skySvg(sky, pattern, id, shape) {
  const rnd = seeded(31);
  let marks = '';
  if (pattern === 'stars' || pattern === 'glitter') {
    const n = pattern === 'glitter' ? 70 : 42;
    for (let k = 0; k < n; k++) {
      const c = pattern === 'glitter' ? ['#FFFFFF', '#FFD98A', '#FFB0D0', '#A8D8FF'][k % 4] : '#FFFFFF';
      marks += `<circle class="${k % 5 ? '' : 'fw-twinkle'}" cx="${f1(rnd() * W)}" cy="${f1(rnd() * 240)}" r="${f1(0.6 + rnd() * (pattern === 'glitter' ? 1.6 : 1.1))}" fill="${c}" opacity="${(0.35 + rnd() * 0.6).toFixed(2)}" style="--tw:${(rnd() * 3).toFixed(2)}s"/>`;
    }
  } else if (pattern === 'clouds') {
    for (const [x, y, s] of [[70, 70, 1.1], [300, 50, 0.9], [210, 170, 1.3], [40, 200, 0.8]]) marks += `<ellipse cx="${x}" cy="${y}" rx="${54 * s}" ry="${12 * s}" fill="#FFFFFF" opacity=".06"/><ellipse cx="${x + 20 * s}" cy="${y - 7 * s}" rx="${30 * s}" ry="${10 * s}" fill="#FFFFFF" opacity=".05"/>`;
  }
  return `<defs>
      <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky.top}"/><stop offset=".72" stop-color="${sky.bottom}"/><stop offset="1" stop-color="${sky.haze}"/></linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#${id}s)"/>${marks}${guideSvg(shape)}`;
}

let uid = 0;
export function createFireworks(host, opts = {}) {
  const { wrap, stage, glow, body, layer, toStage, size, setBackdrop } = createStage(host, W, H, 'fireworks');
  glow.style.top = '-40px';
  const id = `fw${++uid}`;
  const art = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  art.setAttribute('viewBox', `0 0 ${W} ${H}`);
  art.setAttribute('aria-hidden', 'true');
  art.classList.add('fw-sky');
  Object.assign(art.style, { position: 'absolute', left: '0', top: '0', width: `${W}px`, height: `${H}px` });
  body.append(art);
  // the country (gift.cake.local): what hangs across the top of a celebration there
  const drape = div('local-drape');
  body.append(drape);
  const paintDrape = (k) => { drape.innerHTML = drapeSvg(k, W); }; // static markup
  const ground = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ground.setAttribute('viewBox', `0 0 ${W} ${H}`);
  ground.setAttribute('aria-hidden', 'true');
  ground.classList.add('fw-ground');
  Object.assign(ground.style, { position: 'absolute', left: '0', top: '0', width: `${W}px`, height: `${H}px`, zIndex: '2', pointerEvents: 'none' });
  stage.append(ground); // over the items, so the sparks rise from behind the city
  const drawing = createDrawing(body, W, H);
  const words = div('fw-name', { position: 'absolute', left: '24px', width: `${W - 48}px`, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', lineHeight: '1.25', zIndex: '3' });
  const wordsFont = nameText(words, true);
  stage.append(words);
  const placeTopper = createTopper(body, { x: 336, base: 22, size: 30 });
  // the finale's gold rain
  const shower = div('fw-shower');
  const rnd = seeded(5);
  for (let k = 0; k < 40; k++) {
    const s = document.createElement('i');
    Object.assign(s.style, { left: `${(rnd() * 100).toFixed(1)}%`, width: `${(2 + rnd() * 2.5).toFixed(1)}px`, animationDuration: `${(2.2 + rnd() * 2).toFixed(2)}s`, animationDelay: `${(-rnd() * 3).toFixed(2)}s` });
    shower.append(s);
  }
  stage.append(shower);

  let sky = FLAVORS.midnight, shapeKey = 'classic', groundKey = 'city', pattern = 'stars', topper = 'moon', local = opts.local;
  function draw() {
    art.innerHTML = skySvg(sky, pattern, id, shapeKey); // static markup
    ground.innerHTML = `<defs><linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky.bottom}"/><stop offset="1" stop-color="${sky.ground}"/></linearGradient></defs>${groundSvg(groundKey, sky, id)}`;
    paintDrape(local);
    // the name: in the ring's middle, else low over the ground
    words.style.top = shapeKey === 'ring' ? '116px' : '296px';
    words.classList.toggle('in-ring', shapeKey === 'ring');
    const t = TOPPERS[topper];
    placeTopper(t?.emoji ? t : null, '');
  }

  const bursts = [];
  const st = itemStates(bursts, glow);
  const stickers = createStickers(stage);
  let lastLayout = null;

  const api = {
    wrap, stage, candles: bursts, toStage, size, stickers, ...st, setBackdrop: () => setBackdrop(''), // the sky is the backdrop
    drawArea: { left: 20, top: 20, width: 350, height: 240 },
    setDots: drawing.setDots, getDots: drawing.getDots, addDot: drawing.addDot,
    setFlavor(f) { sky = FLAVORS[f] || FLAVORS.midnight; draw(); },
    setShape(k) {
      shapeKey = SHAPES[k] ? k : 'classic';
      stage.dataset.shape = shapeKey;
      draw();
      // the fireworks move to the new show, as they were (lit, picked…)
      if (lastLayout) {
        const was = bursts.map((b) => ['lit', 'mine', 'out', 'active'].filter((c) => b.classList.contains(c)));
        api.setCandles(lastLayout.n, lastLayout.o);
        was.forEach((cls, i) => { if (cls.length) bursts[i]?.classList.add(...cls); });
        st.updateGlow();
      }
    },
    setAccent(k) { groundKey = ACCENTS[k] ? k : 'city'; draw(); },
    setPattern(k) { pattern = PATTERNS[k] ? k : 'stars'; draw(); },
    setLocal(k) { local = k; draw(); },
    setTopper(k) { topper = TOPPERS[k] ? k : 'none'; draw(); },
    setName(text) { words.textContent = text || ''; wordsFont.setSize((text || '').length > 16 ? 22 : 28); },
    setFont: wordsFont.setFont,
    setNames() {},
    setItemStyle(i, item) {
      const el = bursts[i];
      if (!el || el.classList.contains('spot')) return;
      const k = fireworkKey(item, i);
      el.querySelector('.fw-art')?.remove();
      el.insertAdjacentHTML('beforeend', burstSvg(k.type)); // static markup
      el.style.setProperty('--c', ITEM_COLORS[k.color].hex);
      if (lastLayout) (lastLayout.o.items ||= [])[i] = k;
    },
    // Lay out `n` fireworks (+ empty places up to `spots`). Returns the firework elements in message order.
    setCandles(n, o = {}) {
      const { spots = n, items, names, onTap } = o;
      lastLayout = { n, o: { ...o, items: items ? [...items] : undefined } };
      layer.textContent = '';
      bursts.length = 0;
      const total = Math.min(Math.max(n, spots), MAX);
      const els = [];
      for (const p of burstSpots(total, shapeKey)) {
        const isSpot = p.i >= n;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fw' + (isSpot ? ' spot' : '');
        btn.tabIndex = isSpot || !onTap ? -1 : 0;
        if (!isSpot) btn.setAttribute('aria-label', names?.[p.i] ? `Play ${names[p.i]}'s message` : `Firework ${p.i + 1}`);
        Object.assign(btn.style, { left: `${f1(p.x - p.size / 2)}px`, top: `${f1(p.y - p.size / 2)}px`, width: `${f1(p.size)}px`, height: `${f1(p.size)}px` });
        btn.style.setProperty('--rise', `${f1(Math.max(40, HORIZON + 20 - p.y))}px`); // from the ground up to the burst
        btn.style.setProperty('--i', p.i);
        if (!isSpot) btn.innerHTML = '<i class="fw-trail"></i>';
        if (onTap && !isSpot) btn.addEventListener('click', () => onTap(p.i));
        layer.append(btn);
        els[p.i] = btn;
      }
      bursts.push(...els);
      for (let i = 0; i < n && i < MAX; i++) api.setItemStyle(i, items?.[i]);
      st.updateGlow();
      return els;
    },
    // Finale: every firework bursts again, bigger, and gold rains down; then they fade into sparks, left to right.
    finaleStart() { stage.classList.add('grand'); },
    finaleOrder(n) { return burstSpots(Math.min(n, MAX), shapeKey).sort((a, b) => a.x - b.x).map((s) => s.i); },
    finaleOut(i) { st.out(i, true); },
    setBend() {},
    setDim(level) { body.style.filter = stickers.layer.style.filter = level ? `saturate(${1 - 0.4 * level}) brightness(${1 - 0.4 * level})` : 'none'; },
    reset() { stage.classList.remove('grand'); bursts.forEach((c) => c.classList.remove('out')); api.lightAll(); }
  };

  sky = FLAVORS[opts.flavor] || FLAVORS.midnight;
  shapeKey = SHAPES[opts.shape] ? opts.shape : 'classic';
  stage.dataset.shape = shapeKey;
  groundKey = ACCENTS[opts.accent] ? opts.accent : 'city';
  pattern = PATTERNS[opts.pattern] ? opts.pattern : 'stars';
  topper = TOPPERS[opts.topper] ? opts.topper : 'moon';
  draw();
  api.setFont(opts.font);
  api.setName(opts.name);
  drawing.setDots(opts.dots);
  stickers.set(opts.stickers);
  return api;
}
