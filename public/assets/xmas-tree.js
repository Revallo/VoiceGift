// Christmas tree (2026-12-03, docs/superpowers/specs/2026-12-03-christmas-tree-design.md): a tree in a pot with a
// string of lights wound round it, and every voice is one bulb on the string (message.item = { type: shape, color }).
// The opening lights the bulbs one by one from the bottom of the string up; the finale "Light the star" lights the
// star, sends a twinkle chasing up the string and lets it snow (finaleStart), then reveal.js adds the confetti.
// Drawn in a fixed 390×340 stage, same API as the other scenes. The text on the pot is gift.cake.name.
import { BULB_SHAPES, ITEM_COLORS } from './item-options.js';
import { motifPattern } from './local.js';
import { div, seeded, createStage, createStickers, createTopper, itemStates, nameText } from './stage.js';

// The tree's colour (gift.cake.flavor): its green, a lighter side; `snow` puts snow on the branches.
export const FLAVORS = {
  pine: { label: 'Pine', tree: '#3FA35B', light: '#6CC77F', dark: '#2C7C44' },
  forest: { label: 'Forest', tree: '#2E7D4F', light: '#4FA36D', dark: '#1F5E3A' },
  frosted: { label: 'Snowy', tree: '#3E9A73', light: '#74C29F', dark: '#2B7656', snow: true },
  spruce: { label: 'Blue spruce', tree: '#4C8E9A', light: '#7CB8C2', dark: '#356F7A' },
  pink: { label: 'Pink', tree: '#F29BBE', light: '#FFC6DC', dark: '#D9789F' },
  white: { label: 'White', tree: '#EEF3F1', light: '#FFFFFF', dark: '#C9D6D2' },
  gold: { label: 'Gold', tree: '#E9B949', light: '#F7D87C', dark: '#C9952A' }
};
export const SWATCH = (f) => ({ background: f.tree, boxShadow: `inset 0 -10px 0 ${f.dark}` });

// The tree (gift.cake.shape): half its width at the bottom, its tiers of branches, the scallops per tier.
export const SHAPES = {
  slim: { label: 'Slim', hw: 100, tiers: 4, bumps: 4 }, // the first one shown (GIFT_STYLE in themes.js)
  classic: { label: 'Classic', hw: 128, tiers: 3, bumps: 5 },
  plump: { label: 'Plump', hw: 150, tiers: 3, bumps: 6 },
  cone: { label: 'Cone', hw: 120, tiers: 1, bumps: 9 }
};
// The tree skirt round the pot (gift.cake.accent), the unlit decorations (gift.cake.pattern), the top (gift.cake.topper).
export const ACCENTS = {
  red: { label: 'Red', color: '#C8323B', trim: '#FFFFFF' },
  gold: { label: 'Gold', color: '#E3A92E', trim: '#FFF1B0' },
  plaid: { label: 'Plaid', color: '#B8303A', trim: '#2F6B3A', plaid: true },
  snow: { label: 'Snow', color: '#F4F7FA', trim: '#DCE6EE' },
  none: { label: 'None', color: '' }
};
export const PATTERNS = {
  plain: { label: 'None' },
  baubles: { label: 'Baubles' },
  candy: { label: 'Candy canes' },
  bows: { label: 'Bows' }
};
export const TOPPERS = {
  star: { label: 'Star' }, // drawn; it is what lights up in the finale
  bow: { label: 'Bow', emoji: '🎀' },
  heart: { label: 'Heart', emoji: '💖' },
  none: { label: 'Nothing' },
  age: { label: 'Age', age: true }
};

const W = 390, H = 340, CX = 195, TOP = 50, BASE = 258, POT = 266, FLOOR = 320;
const MAX = 40, MIN_SOCKETS = 12;
// The string is never half empty (2026-12-23, asked by Revallo): with fewer voices than sockets, the bulbs after the
// voices repeat them in turn (`.echo`): one voice fills the whole tree and a new pick changes it all; the second friend
// gets every other bulb. An echo lights with its voice and plays it. No voice yet: empty sockets.
export const bulbOwner = (i, n) => (n > 0 ? i % n : i);
const OL = '#5B3A29'; // the brown sticker outline (gifts.css --ol)
const f1 = (v) => v.toFixed(1);
const SHAPE_KEYS = Object.keys(BULB_SHAPES), COLOR_KEYS = Object.keys(ITEM_COLORS);
const halfAt = (shape, y) => (shape.hw * (y - TOP)) / (BASE - TOP);

// ----- the string: drooping swags across the front of the tree, from the bottom up, each the other way -----
// A swag is a quadratic curve between the tree's edges, its middle hanging lower than its ends.
function swags(shape, count) {
  const yLow = BASE - 16, yHigh = TOP + 56, out = [];
  for (let k = 0; k < count; k++) {
    const y = count === 1 ? (yLow + yHigh) / 2 : yLow - ((yLow - yHigh) * k) / (count - 1);
    const w = halfAt(shape, y - 8) + 4, sag = 6 + w * 0.08;
    const [x0, x1] = k % 2 ? [CX + w, CX - w] : [CX - w, CX + w];
    out.push({ x0, y0: y - 8, cx: CX, cy: y + sag, x1, y1: y - 8 });
  }
  return out;
}
const at = (s, t) => ({ x: (1 - t) ** 2 * s.x0 + 2 * (1 - t) * t * s.cx + t * t * s.x1, y: (1 - t) ** 2 * s.y0 + 2 * (1 - t) * t * s.cy + t * t * s.y1 });
const swagPath = (s) => `M${f1(s.x0)} ${f1(s.y0)}Q${f1(s.cx)} ${f1(s.cy)} ${f1(s.x1)} ${f1(s.y1)}`;
// points along the swags, with how far along the visible string each one is
function sample(list) {
  const pts = [];
  let len = 0;
  list.forEach((s, k) => {
    let prev = null;
    for (let j = 0; j <= 48; j++) {
      const p = at(s, j / 48);
      if (prev) len += Math.hypot(p.x - prev.x, p.y - prev.y);
      pts.push({ ...p, len, k });
      prev = p;
    }
  });
  return { pts, len };
}
const sizeFor = (n) => (n <= 3 ? 40 : n <= 8 ? 34 : n <= 14 ? 30 : n <= 24 ? 26 : 22);
// how many swags: enough string for every bulb to keep its distance
function swagCount(shape, n) {
  const size = sizeFor(n);
  for (let c = 3; c <= 8; c++) if (sample(swags(shape, c)).len / Math.max(1, n) >= size * 1.05) return c;
  return 8;
}

// Where the bulbs hang: evenly along the string, index 0 at the bottom (so the opening climbs the tree).
export function bulbSpots(n, shapeKey = 'classic') {
  n = Math.max(0, Math.min(MAX, Math.floor(Number(n) || 0)));
  if (!n) return [];
  const shape = SHAPES[shapeKey] || SHAPES.classic;
  const { pts, len } = sample(swags(shape, swagCount(shape, n)));
  const size = sizeFor(n);
  const spots = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const want = ((i + 0.5) / n) * len;
    while (j < pts.length - 1 && pts[j].len < want) j++;
    spots.push({ x: pts[j].x, y: pts[j].y, size, i });
  }
  return spots;
}

// ----- one bulb, in a 40×40 box: a socket at the top, the glass hanging under it (static markup) -----
const GLASS = {
  round: '<circle class="b-glass" cx="20" cy="24" r="12.5"/>',
  drop: '<path class="b-glass" d="M20 38C10 27 9 16 13 10H27C31 16 30 27 20 38Z"/>',
  star: '<path class="b-glass" d="M20 9.5l4 8.2 9 1.3-6.5 6.4 1.5 9-8-4.3-8 4.3 1.5-9-6.5-6.4 9-1.3z"/>',
  heart: '<path class="b-glass" d="M20 37C10 30 7 25 7 20a6.6 6.6 0 0 1 13-2 6.6 6.6 0 0 1 13 2c0 5-3 10-13 17z"/>'
};
const bulbSvg = (type) => `<svg class="b-art" viewBox="0 0 40 40" aria-hidden="true">${GLASS[type]}<ellipse class="b-shine" cx="15.5" cy="20" rx="2.6" ry="4" transform="rotate(25 15.5 20)"/><rect class="b-cap" x="15" y="2" width="10" height="9" rx="2"/></svg>`;
export const bulbKey = (item, i = 0) => ({
  type: Object.hasOwn(BULB_SHAPES, item?.type) ? item.type : SHAPE_KEYS[i % SHAPE_KEYS.length],
  color: Object.hasOwn(ITEM_COLORS, item?.color) ? item.color : COLOR_KEYS[i % COLOR_KEYS.length]
});

// A bulb on its own, lit (the friend's pick rows).
export function miniBulb(item, size = 40) {
  const k = bulbKey(item);
  const holder = div('mini-bulb', { position: 'relative', width: `${size}px`, height: `${size}px` });
  holder.style.setProperty('--c', ITEM_COLORS[k.color].hex);
  holder.innerHTML = bulbSvg(k.type); // static markup
  holder.setAttribute('aria-hidden', 'true');
  return holder;
}

// a few unlit decorations on the branches (gift.cake.pattern), at fixed places inside the tree
function decorations(kind, shape) {
  if (!PATTERNS[kind] || kind === 'plain') return '';
  const rnd = seeded(41);
  let s = '';
  for (let k = 0; k < 9; k++) {
    const y = TOP + 40 + rnd() * (BASE - TOP - 56), w = Math.max(0, halfAt(shape, y) - 12), x = CX + (rnd() * 2 - 1) * w;
    const c = ['#E23B45', '#F2C14E', '#5D8FF0', '#F48AB5'][k % 4];
    if (kind === 'baubles') s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="5" fill="${c}" stroke="${OL}" stroke-width="1.4"/><circle cx="${f1(x - 1.6)}" cy="${f1(y - 1.8)}" r="1.3" fill="#FFF" opacity=".7"/>`;
    else if (kind === 'candy') s += `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${k % 2 ? 14 : -14})"><path d="M2 8V-3a3 3 0 0 0-6 0" fill="none" stroke="${OL}" stroke-width="4.4" stroke-linecap="round"/><path d="M2 8V-3a3 3 0 0 0-6 0" fill="none" stroke="#FFF" stroke-width="2.6" stroke-linecap="round"/><path d="M2 8V-3a3 3 0 0 0-6 0" fill="none" stroke="#E23B45" stroke-width="2.6" stroke-dasharray="2 2"/></g>`;
    else s += `<g transform="translate(${f1(x)} ${f1(y)})" fill="#E23B45" stroke="${OL}" stroke-width="1.2" stroke-linejoin="round"><path d="M0 0L-7-4V4ZM0 0L7-4V4Z"/><path d="M-1 1L-4 8M1 1L4 8" fill="none"/><circle r="1.8"/></g>`;
  }
  return s;
}

export function createXmasTree(host, opts = {}) {
  const { wrap, stage, glow, body, layer, toStage, size, setBackdrop } = createStage(host, W, H, 'xmastree');
  glow.style.top = '20px';
  const art = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  art.setAttribute('viewBox', `0 0 ${W} ${H}`);
  art.setAttribute('aria-hidden', 'true');
  Object.assign(art.style, { position: 'absolute', left: '0', top: '0', width: `${W}px`, height: `${H}px`, overflow: 'visible' });
  body.append(art);
  // snow for the finale (shown with .starlit)
  const snow = div('xt-snowfall');
  const rs = seeded(5);
  for (let k = 0; k < 30; k++) {
    const flake = document.createElement('i');
    flake.style.cssText = `left:${(rs() * 100).toFixed(1)}%;width:${(3 + rs() * 4).toFixed(1)}px;animation-duration:${(4 + rs() * 4).toFixed(2)}s;animation-delay:${(-rs() * 8).toFixed(2)}s`;
    snow.append(flake);
  }
  body.append(snow);
  const words = div('xt-name', { position: 'absolute', textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', lineHeight: '1.2' });
  const wordsFont = nameText(words, true);
  body.append(words);
  const placeTopper = createTopper(body, { x: CX, base: TOP + 10, size: 34 });

  let flavor = FLAVORS.pine, shapeKey = 'classic', skirt = ACCENTS.red, pattern = 'plain', topper = 'star', age = 0, local = opts.local;
  let wire = '';
  const id = `xt${Math.random().toString(36).slice(2, 7)}`;
  const shape = () => SHAPES[shapeKey];

  function tierPath(yt, yb, w, bumps) {
    let d = `M${CX} ${f1(yt)}L${f1(CX - w)} ${f1(yb)}`;
    const step = (2 * w) / bumps;
    for (let k = 0; k < bumps; k++) d += `Q${f1(CX - w + step * (k + 0.5))} ${f1(yb + 9)} ${f1(CX - w + step * (k + 1))} ${f1(yb)}`;
    return `${d}Z`;
  }
  function draw() {
    const sh = shape(), T = sh.tiers;
    let tiers = '';
    // the bottom tier first, so each upper tier's skirt lies over the one below
    for (let k = T - 1; k >= 0; k--) {
      const yt = k === 0 ? TOP : TOP + ((BASE - TOP) * k) / T - 34;
      const yb = TOP + ((BASE - TOP) * (k + 1)) / T;
      const w = halfAt(sh, yb) + (T > 1 ? 6 : 0);
      tiers += `<path d="${tierPath(yt, yb, w, sh.bumps)}" fill="${flavor.tree}" stroke="${OL}" stroke-width="3.5" stroke-linejoin="round"/>`;
      tiers += `<path d="M${CX} ${f1(yt + 6)}L${f1(CX - w + 10)} ${f1(yb - 3)}L${f1(CX - w * 0.3)} ${f1(yb - 3)}Z" fill="${flavor.light}" opacity=".45"/>`;
      if (flavor.snow) { const step = (2 * (w - 3)) / sh.bumps; let d = `M${f1(CX - w + 3)} ${f1(yb - 3)}`; for (let j = 0; j < sh.bumps; j++) d += `Q${f1(CX - w + 3 + step * (j + 0.5))} ${f1(yb + 6)} ${f1(CX - w + 3 + step * (j + 1))} ${f1(yb - 3)}`; tiers += `<path d="${d}" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>`; }
    }
    const motif = motifPattern(local, `${id}m`);
    const potW = 70, potB = 56;
    const potPath = `M${CX - potW + 6} ${POT + 12}L${CX - potB} ${FLOOR}H${CX + potB}L${CX + potW - 6} ${POT + 12}Z`;
    let skirtSvg = '';
    if (skirt.color) {
      const fill = skirt.plaid ? `url(#${id}k)` : skirt.color;
      skirtSvg = `<ellipse cx="${CX}" cy="${FLOOR - 2}" rx="${potB + 58}" ry="17" fill="${fill}" stroke="${OL}" stroke-width="3"/><ellipse cx="${CX}" cy="${FLOOR - 2}" rx="${potB + 52}" ry="13" fill="none" stroke="${skirt.trim}" stroke-width="3" stroke-dasharray="1 7" stroke-linecap="round"/>`;
    }
    const star = topper === 'star'
      ? `<g class="xt-star"><path d="M${CX} ${TOP - 30}l7.6 15.4 17 2.5-12.3 12 2.9 16.9L${CX} ${TOP + 8.8}l-15.2 8 2.9-16.9-12.3-12 17-2.5z" fill="#FFD34D" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/><path d="M${CX - 6} ${TOP - 12}l4-6" stroke="#FFF6C8" stroke-width="3" stroke-linecap="round"/></g>`
      : '';
    art.innerHTML = `<defs>${motif}<clipPath id="${id}p"><path d="${potPath}"/></clipPath>
      <pattern id="${id}k" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="${skirt.color || '#B8303A'}"/><rect width="16" height="5" y="5" fill="${skirt.trim}" opacity=".55"/><rect width="5" height="16" x="5" fill="${skirt.trim}" opacity=".55"/></pattern>
      <radialGradient id="${id}g"><stop offset="0" stop-color="#FFF1B0" stop-opacity=".95"/><stop offset="1" stop-color="#FFF1B0" stop-opacity="0"/></radialGradient></defs>
      <ellipse cx="${CX}" cy="${FLOOR + 4}" rx="${potB + 46}" ry="9" fill="rgba(0,0,0,.18)"/>
      ${skirtSvg}
      <circle class="xt-halo" cx="${CX}" cy="${TOP - 10}" r="58" fill="url(#${id}g)"/>
      <rect x="${CX - 13}" y="${BASE - 4}" width="26" height="${POT - BASE + 14}" fill="#8A5A33" stroke="${OL}" stroke-width="3"/>
      ${tiers}${decorations(pattern, sh)}<g class="xt-wire">${wire}</g>
      <g clip-path="url(#${id}p)"><path d="${potPath}" fill="#D2453D"/>${motif ? `<rect x="${CX - potW}" y="${POT}" width="${potW * 2}" height="${FLOOR - POT}" fill="url(#${id}m)"/>` : ''}<rect x="${CX + potB - 20}" y="${POT}" width="30" height="${FLOOR - POT}" fill="#000" opacity=".1"/></g>
      <path d="${potPath}" fill="none" stroke="${OL}" stroke-width="3.5" stroke-linejoin="round"/>
      <rect x="${CX - potW}" y="${POT}" width="${potW * 2}" height="15" rx="5" fill="#E8574E" stroke="${OL}" stroke-width="3.5"/>
      ${star}`;
    Object.assign(words.style, { left: `${CX - potB - 4}px`, width: `${(potB + 4) * 2}px`, top: `${POT + 22}px`, color: '#FFFFFF', textShadow: '0 2px 0 #A8302A' });
    const t = TOPPERS[topper];
    placeTopper(t?.emoji ? t : null, t?.age && age ? String(age) : '');
  }

  const bulbs = [];
  const st = itemStates(bulbs, glow);
  const stickers = createStickers(stage);
  let lastLayout = null;
  // a voice's bulb and its echoes
  const sameVoice = (i) => bulbs.filter((_, k) => k === i || (lastLayout?.n > 0 && k >= lastLayout.n && bulbOwner(k, lastLayout.n) === i));

  const api = {
    wrap, stage, candles: bulbs, toStage, size, stickers, ...st, setBackdrop,
    drawArea: null, // no drawing on the tree
    setDots() {}, getDots() { return []; }, addDot() {},
    setFlavor(f) { flavor = FLAVORS[f] || FLAVORS.pine; draw(); },
    // a new tree moves the string, so the bulbs are hung again (and stay lit)
    setShape(k) {
      shapeKey = SHAPES[k] ? k : 'classic';
      stage.dataset.shape = shapeKey;
      if (!lastLayout) return draw();
      const lit = bulbs.map((el) => el?.classList.contains('lit'));
      api.setCandles(lastLayout.n, lastLayout.o);
      lit.forEach((on, i) => on && st.light(i));
    },
    setAccent(k) { skirt = ACCENTS[k] || ACCENTS.red; draw(); },
    setPattern(k) { pattern = PATTERNS[k] ? k : 'plain'; draw(); },
    setLocal(k) { local = k; draw(); },
    setTopper(k, a) { topper = TOPPERS[k] ? k : 'star'; age = a || 0; draw(); },
    setName(text) { words.textContent = text || ''; wordsFont.setSize((text || '').length > 14 ? 16 : 20); },
    setFont: wordsFont.setFont,
    setNames() {},
    light(i, on = true) { sameVoice(i).forEach((el) => st.light(bulbs.indexOf(el), on)); },
    setItemStyle(i, item) {
      if (!bulbs[i] || bulbs[i].classList.contains('spot')) return;
      const k = bulbKey(item, i);
      for (const el of sameVoice(i)) {
        el.innerHTML = bulbSvg(k.type); // static markup
        el.style.setProperty('--c', ITEM_COLORS[k.color].hex);
      }
      if (lastLayout) (lastLayout.o.items ||= [])[i] = k;
    },
    // Hang `n` bulbs (+ their echoes, or empty sockets while there is no voice) on the string. Returns the bulb elements in message order.
    setCandles(n, o = {}) {
      const { spots = n, items, names, onTap } = o;
      lastLayout = { n, o: { ...o, items: items ? [...items] : undefined } };
      layer.textContent = '';
      bulbs.length = 0;
      // at least 12 sockets, so a tree with a few voices still has its whole string
      const total = Math.min(Math.max(n, spots, MIN_SOCKETS), MAX);
      const sh = shape();
      wire = total ? swags(sh, swagCount(sh, total)).map((s) => `<path d="${swagPath(s)}" fill="none" stroke="#24301F" stroke-width="2.2" stroke-linecap="round"/>`).join('') : '';
      draw();
      const els = [];
      for (const p of bulbSpots(total, shapeKey)) {
        const isSpot = n < 1, echo = !isSpot && p.i >= n, voice = bulbOwner(p.i, n);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bulb' + (isSpot ? ' spot' : echo ? ' echo' : '');
        btn.tabIndex = isSpot || echo || !onTap ? -1 : 0;
        if (echo) btn.setAttribute('aria-hidden', 'true'); // the same voice again: said once
        else if (!isSpot) btn.setAttribute('aria-label', names?.[p.i] ? `Play ${names[p.i]}'s message` : `Light ${p.i + 1}`);
        // the socket sits on the string; the glass hangs under it, tilted a little one way or the other
        Object.assign(btn.style, { left: `${f1(p.x - p.size / 2)}px`, top: `${f1(p.y - p.size * 0.12)}px`, width: `${p.size}px`, height: `${p.size}px` });
        btn.style.setProperty('--tilt', `${(p.i % 2 ? 1 : -1) * (10 + (p.i * 7) % 14)}deg`);
        btn.style.setProperty('--i', p.i);
        if (isSpot) btn.innerHTML = '<i class="b-socket"></i>';
        if (onTap && !isSpot) btn.addEventListener('click', () => onTap(voice));
        layer.append(btn);
        els[p.i] = btn;
      }
      bulbs.push(...els);
      for (let i = 0; i < n && i < MAX; i++) api.setItemStyle(i, items?.[i]);
      st.updateGlow();
      return els;
    },
    // Finale: the star lights, a twinkle chases up the string, and it snows.
    finaleStart() { stage.classList.add('starlit'); },
    finaleOrder(n) { return Array.from({ length: Math.min(n, MAX) }, (_, i) => i); },
    finaleOut(i) { sameVoice(i).forEach((el) => st.out(bulbs.indexOf(el), true)); },
    setBend() {},
    setDim(level) { body.style.filter = stickers.layer.style.filter = level ? `saturate(${1 - 0.4 * level}) brightness(${1 - 0.4 * level})` : 'none'; },
    reset() { stage.classList.remove('starlit'); bulbs.forEach((c) => c.classList.remove('out')); api.lightAll(); }
  };

  flavor = FLAVORS[opts.flavor] || FLAVORS.pine;
  shapeKey = SHAPES[opts.shape] ? opts.shape : 'classic';
  stage.dataset.shape = shapeKey;
  skirt = ACCENTS[opts.accent] || ACCENTS.red;
  pattern = PATTERNS[opts.pattern] ? opts.pattern : 'plain';
  topper = TOPPERS[opts.topper] ? opts.topper : 'star';
  age = opts.age || 0;
  draw();
  api.setFont(opts.font);
  api.setName(opts.name);
  setBackdrop(opts.backdrop);
  stickers.set(opts.stickers);
  return api;
}
