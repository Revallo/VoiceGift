// Wish jar (2026-12-26, asked by Revallo for New Year, fine for any occasion): a glass jar full of folded paper wishes.
// Every voice is one wish the friend picks (message.item = { type: fold, color }). The opening lights them one by one from
// the bottom of the jar up. For the recipient the jar opens first (openUp, 2026-12-26, asked by Revallo): the cork pops, the
// jar steps back and each friend's wish flies out as it lights, into a heart over the jar (freeSpots), one to tap per friend.
// The finale "Close the jar": they fly back in (finaleOut) and the cork goes on again (closeUp).
// Drawn in a fixed 390×340 stage, same API as the other scenes. The text on the paper tag is gift.cake.name.
import { WISH_TYPES, ITEM_COLORS } from './item-options.js';
import { div, seeded, createStage, createStickers, createTopper, itemStates, nameText } from './stage.js';

// The glass (gift.cake.flavor): its tint and the darker edge.
export const FLAVORS = {
  clear: { label: 'Clear', glass: '#DCEFF4', edge: '#8FB6C2' },
  sky: { label: 'Sky', glass: '#8CC8F2', edge: '#4F8FC4' },
  rose: { label: 'Rose', glass: '#F7A8C4', edge: '#C96A8E' },
  amber: { label: 'Amber', glass: '#F6BE6A', edge: '#C08330' },
  mint: { label: 'Mint', glass: '#8FE0C4', edge: '#4FA88A' },
  lilac: { label: 'Lilac', glass: '#C3AEF5', edge: '#8A70CC' },
  smoke: { label: 'Midnight', glass: '#7C86C8', edge: '#474F92' }
};
export const SWATCH = (f) => ({ background: f.glass, boxShadow: `inset 0 -10px 0 ${f.edge}` });

// The jar (gift.cake.shape): its outline from the floor up, [half width, height] in world units (1 unit = K px).
export const SHAPES = {
  classic: { label: 'Classic', pts: [[0.8, 0], [0.95, 0.08], [1, 0.28], [1, 1.35], [0.93, 1.62], [0.72, 1.84], [0.63, 1.95], [0.63, 2.1]] },
  round: { label: 'Round', pts: [[0.56, 0], [0.86, 0.14], [1.1, 0.5], [1.15, 0.92], [1.03, 1.36], [0.78, 1.68], [0.58, 1.84], [0.56, 2]] },
  tall: { label: 'Tall', pts: [[0.64, 0], [0.79, 0.08], [0.84, 0.28], [0.84, 1.6], [0.77, 1.82], [0.58, 2], [0.52, 2.09], [0.52, 2.2]] },
  pear: { label: 'Pear', pts: [[0.76, 0], [1.06, 0.13], [1.17, 0.42], [1.07, 0.86], [0.86, 1.32], [0.66, 1.7], [0.57, 1.9], [0.57, 2.06]] }
};
// The ribbon round the neck (gift.cake.accent), what is on the glass (gift.cake.pattern), what stands on the cork (gift.cake.topper).
export const ACCENTS = {
  red: { label: 'Red', color: '#E23B45' },
  gold: { label: 'Gold', color: '#F2B632' },
  white: { label: 'White', color: '#FFFDF8' },
  green: { label: 'Green', color: '#3E9A6A' },
  blue: { label: 'Blue', color: '#5D8FF0' },
  twine: { label: 'Twine', color: '#C9A06A' }
};
export const PATTERNS = {
  lights: { label: 'Fairy lights' }, // a wire of tiny warm lights inside
  plain: { label: 'None' },
  stars: { label: 'Stars' },
  dots: { label: 'Dots' },
  hearts: { label: 'Hearts' }
};
export const TOPPERS = {
  star: { label: 'Star' }, // drawn
  none: { label: 'Just the cork' },
  heart: { label: 'Heart', emoji: '💖' },
  bow: { label: 'Bow', emoji: '🎀' },
  age: { label: 'Age', age: true }
};

const W = 390, H = 340, CX = 195, FLOOR = 306, K = 100;
const MAX = 40, MIN_WISHES = 14;
const OL = '#5B3A29'; // the brown sticker outline (gifts.css --ol)
const f1 = (v) => v.toFixed(1);
const TYPE_KEYS = Object.keys(WISH_TYPES), COLOR_KEYS = Object.keys(ITEM_COLORS);
// The jar is never half empty, like the Christmas tree's string: with fewer voices than wishes, the ones after the
// voices repeat them in turn (`.echo`). An echo lights with its voice and plays it. No voice yet: faint empty places.
export const wishOwner = (i, n) => (n > 0 ? i % n : i);

// ----- the outline, smoothed: [radius, y] from the floor up -----
const profiles = {};
export function profile(key) {
  const k = SHAPES[key] ? key : 'classic';
  if (profiles[k]) return profiles[k];
  const p = SHAPES[k].pts, out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let j = 0; j < 8; j++) {
      const t = j / 8, q = (n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
      out.push([q(0), q(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return (profiles[k] = out);
}
export const jarHeight = (key) => (SHAPES[key] || SHAPES.classic).pts.at(-1)[1];
function radiusAt(pts, y) {
  for (let i = 1; i < pts.length; i++) if (pts[i][1] >= y) { const [r0, y0] = pts[i - 1], [r1, y1] = pts[i]; return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0 || 1); }
  return pts.at(-1)[0];
}

// ----- where the wishes lie: dropped into the jar and settled, the same way every time -----
// Kept near the front glass, so each can be seen and tapped. Sorted from the bottom up (the opening fills the jar with
// light). { x, y, z, s (half its width), a (its turn), i } in world units.
const packs = new Map();
export function wishSpots(n, key = 'classic') {
  n = Math.max(0, Math.min(MAX, Math.floor(Number(n) || 0)));
  if (!n) return [];
  const id = `${key}/${n}`;
  if (packs.has(id)) return packs.get(id);
  const pts = profile(key), top = jarHeight(key) * 0.76;
  let area = 0;
  for (let y = 0; y < top; y += 0.05) area += 2 * radiusAt(pts, y) * 0.05;
  const s = Math.min(0.3, Math.sqrt((0.72 * area) / (n * Math.PI)));
  const rnd = seeded(97 + n), list = [];
  const per = Math.max(2, Math.floor(1.6 / (2 * s)));
  for (let i = 0; i < n; i++) list.push({ x: ((i % per) - (per - 1) / 2) * 2 * s + (rnd() - 0.5) * s, y: 0.3 + Math.floor(i / per) * 1.9 * s, z: rnd() * 0.3, s, a: (rnd() - 0.5) * 1.3 });
  const keep = (p) => {
    p.y = Math.max(0.05 + s * 0.92, Math.min(top + s, p.y));
    const r = Math.max(0.05, radiusAt(pts, p.y) - 0.05 - s * 0.95);
    p.x = Math.max(-r, Math.min(r, p.x));
    p.z = Math.max(0, Math.min(Math.min(0.34, Math.sqrt(Math.max(0, r * r - p.x * p.x)) + 0.02), p.z));
  };
  for (let step = 0; step < 420; step++) {
    if (step < 330) for (const p of list) p.y -= 0.006;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const p = list[a], q = list[b], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 0.001, want = 1.84 * s;
      if (d < want) { const m = ((want - d) / d) * 0.5; p.x -= dx * m; p.y -= dy * m; q.x += dx * m; q.y += dy * m; }
    }
    list.forEach(keep);
  }
  const out = list.sort((a, b) => a.y - b.y).map((p, i) => ({ ...p, i }));
  packs.set(id, out);
  return out;
}

// ----- where the wishes hang once they are out: a heart over the small jar; up to five: a row -----
// { x, y, s } in the same units as the jar (y from the floor), s = half the wish's width.
export const OPEN_SCALE = 0.5; // the jar while it is open
export function freeSpots(n) {
  if (n < 6) {
    const s = [0, 0.48, 0.38, 0.36, 0.31, 0.27][n], gap = s * 2.25, mid = (n - 1) / 2;
    return Array.from({ length: n }, (_, i) => ({ x: (i - mid) * gap, y: 2.02 - 0.09 * (i - mid) ** 2, s }));
  }
  const line = [];
  for (let i = 0; i <= 400; i++) {
    const t = (i / 400) * Math.PI * 2; // from the dip at the top, round and back
    line.push([(16 * Math.sin(t) ** 3 * 1.34) / 16, 2.1 + ((13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 0.76) / 16]);
  }
  // as far from the one before as from the one after (straight across, so none crowd at the dip and the tip)
  const at = (u) => { const k = ((u % 400) + 400) % 400, a = Math.floor(k), q = k - a; return [line[a][0] + (line[a + 1][0] - line[a][0]) * q, line[a][1] + (line[a + 1][1] - line[a][1]) * q]; };
  const u = Array.from({ length: n }, (_, i) => (i / n) * 400), gap = (a, b) => Math.hypot(at(a)[0] - at(b)[0], at(a)[1] - at(b)[1]);
  for (let r = 0; r < 600; r++) for (let i = 1; i < n; i++) u[i] += (gap(u[i], u[i + 1] ?? 400) - gap(u[i], u[i - 1])) * 12;
  let near = 9;
  for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) near = Math.min(near, gap(u[a], u[b]));
  return u.map((k) => { const [x, y] = at(k); return { x, y, s: Math.min(0.27, near * 0.56) }; });
}

// ----- one folded wish in a 40×40 box (static markup). Its colour is --c -----
const FOLDS = {
  luckystar: '<path class="w-base" d="M20 3.5Q22.5 3.5 24 8L26 13 32 13.5Q37 14 36.5 16.5 36 18.5 33 20.5L28.5 24 30.5 30Q32 35 30 36.2 28 37 24.5 34.5L20 31.5 15.5 34.5Q12 37 10 36.2 8 35 9.5 30L11.5 24 7 20.5Q4 18.5 3.5 16.5 3 14 8 13.5L14 13 16 8Q17.5 3.5 20 3.5Z"/><path class="w-light" d="M20 21L20 4.5Q22 5 23.5 9L25.5 13.5ZM20 21L4.5 17Q5 14.5 9 14.5L14.5 14ZM20 21L10.5 35Q9.5 33.5 10.5 30L12.5 24.5Z"/><path class="w-dark" d="M20 21L25.5 13.5 32 14.5Q35.5 15 35.5 17ZM20 21L27.5 24.5 29.5 30.5Q30.5 34 29.5 35ZM20 21L20 31 15.5 33.5Q12.5 35.5 11 35Z"/>',
  foldheart: '<path class="w-base" d="M20 36C10 29 4 23 4 14.5A8 8 0 0 1 20 10 8 8 0 0 1 36 14.5C36 23 30 29 20 36Z"/><path class="w-light" d="M20 11V22L6 17Q4.5 9 12 7.5 17.5 7 20 11Z"/><path class="w-dark" d="M20 22L34 17Q33 26 20 34.5Z"/>',
  crane: '<path class="w-base" d="M3 12L15 22 17 4 24 20 33 10 38 13 33.5 14.5 27 28 20 34 12 28Z"/><path class="w-light" d="M17 4L15 22 24 20Z"/><path class="w-dark" d="M12 28L24 20 27 28 20 34ZM33 10L38 13 33.5 14.5Z"/>',
  scroll: '<g transform="rotate(-24 20 20)"><rect class="w-base" x="4" y="13" width="32" height="14" rx="5"/><path class="w-light" d="M8 15.5H31V18.5H8Z"/><ellipse class="w-dark" cx="34" cy="20" rx="3" ry="7"/><rect class="w-band" x="16.5" y="12.5" width="6" height="15" rx="1"/></g>'
};
const wishSvg = (type) => `<svg class="w-art" viewBox="0 0 40 40" aria-hidden="true">${FOLDS[type]}</svg>`;
export const wishKey = (item, i = 0) => ({
  type: Object.hasOwn(WISH_TYPES, item?.type) ? item.type : TYPE_KEYS[[0, 0, 1, 0, 2, 0, 3][i % 7]], // mostly stars
  color: Object.hasOwn(ITEM_COLORS, item?.color) ? item.color : COLOR_KEYS[i % COLOR_KEYS.length]
});
// A wish on its own, lit (the friend's pick rows).
export function miniWish(item, size = 40) {
  const k = wishKey(item);
  const holder = div('mini-wish', { position: 'relative', width: `${size}px`, height: `${size}px` });
  holder.style.setProperty('--c', ITEM_COLORS[k.color].hex);
  holder.innerHTML = wishSvg(k.type); // static markup
  holder.setAttribute('aria-hidden', 'true');
  return holder;
}

export function createWishJar(host, opts = {}) {
  const { wrap, stage, glow, body, layer, toStage, size, setBackdrop } = createStage(host, W, H, 'wishjar');
  glow.style.top = '40px';
  const svg = (cls, parent) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', `0 0 ${W} ${H}`);
    s.setAttribute('aria-hidden', 'true');
    s.classList.add(cls);
    Object.assign(s.style, { position: 'absolute', left: '0', top: '0', width: `${W}px`, height: `${H}px`, overflow: 'visible', pointerEvents: 'none' });
    parent.append(s);
    return s;
  };
  const back = svg('wj-back', body);
  const words = div('wj-name', { position: 'absolute', textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', lineHeight: '1.2', color: '#5B3A29' });
  const wordsFont = nameText(words, true);
  const front = svg('wj-front', stage); // the shine, the neck, the cork and the tag, over the wishes
  const placeTopper = createTopper(body, { x: CX, base: 40, size: 30 });
  stage.append(words);

  let flavor = FLAVORS.clear, shapeKey = 'classic', ribbon = ACCENTS.red, pattern = 'lights', topper = 'star', age = 0, title = '';
  function draw() {
    const pts = profile(shapeKey), h = jarHeight(shapeKey), neck = pts.at(-1)[0] * K, topY = FLOOR - h * K;
    const side = (dir) => pts.map(([r, y]) => `${f1(CX + dir * r * K)} ${f1(FLOOR - y * K)}`);
    const outline = `M${side(-1).join('L')}L${side(1).reverse().join('L')}Z`;
    let print = '';
    const rnd = seeded(23);
    if (pattern !== 'plain') for (let k = 0; k < 16; k++) {
      const y = 0.25 + rnd() * (h - 0.75), x = CX + (rnd() * 2 - 1) * (radiusAt(pts, y) - 0.14) * K, Y = FLOOR - y * K;
      print += pattern === 'lights' ? `<circle class="wj-bulb" cx="${f1(x)}" cy="${f1(Y)}" r="2.6"/>`
        : pattern === 'dots' ? `<circle cx="${f1(x)}" cy="${f1(Y)}" r="4" fill="#FFF" opacity=".5"/>`
          : `<path transform="translate(${f1(x - 6)} ${f1(Y - 6)}) scale(.5)" d="${pattern === 'stars' ? 'M12 1l3 7.5 8 .6-6 5.2 2 7.7-7-4.3L5 22l2-7.7-6-5.2 8-.6z' : 'M12 21C5 16 2 12 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 4-3 8-10 13z'}" fill="#FFF" opacity=".55"/>`;
    }
    back.innerHTML = `<ellipse cx="${CX}" cy="${FLOOR + 6}" rx="132" ry="12" fill="rgba(0,0,0,.22)"/>
      <path d="M${CX - 122} ${FLOOR}v7q122 20 244 0v-7z" fill="#A9713F" stroke="${OL}" stroke-width="3"/><ellipse cx="${CX}" cy="${FLOOR}" rx="122" ry="11" fill="#D39A62" stroke="${OL}" stroke-width="3"/>
      <path d="${outline}" fill="${flavor.glass}" opacity=".26"/><g class="wj-print">${print}</g>`;
    const rib = topY + 22;
    front.innerHTML = `<path d="${outline}" fill="none" stroke="${flavor.edge}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M${f1(CX - radiusAt(pts, 1.4) * K + 17)} ${FLOOR - 142}V${FLOOR - 52}" stroke="#FFF" stroke-width="7" stroke-linecap="round" opacity=".5"/>
      <g class="wj-cork"><path d="M${CX - neck + 5} ${topY + 6}L${CX - neck + 1} ${topY - 25}H${CX + neck - 1}L${CX + neck - 5} ${topY + 6}Z" fill="#D9A468" stroke="${OL}" stroke-width="3.5" stroke-linejoin="round"/><path d="M${CX - neck + 16} ${topY - 14}h7m16 6h6m18-7h7" stroke="#A9713F" stroke-width="3" stroke-linecap="round"/>
        ${topper === 'star' ? `<path d="M${CX} ${topY - 66}l6.5 13.2 14.6 2.1-10.6 10.3 2.5 14.5L${CX} ${topY - 32.7}l-13 6.8 2.5-14.5-10.6-10.3 14.6-2.1z" fill="#FFD34D" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/>` : ''}</g>
      <rect x="${CX - neck - 5}" y="${topY - 2}" width="${neck * 2 + 10}" height="11" rx="5.5" fill="${flavor.glass}" stroke="${flavor.edge}" stroke-width="3"/>
      <rect x="${CX - neck - 4}" y="${rib - 6}" width="${neck * 2 + 8}" height="12" rx="4" fill="${ribbon.color}" stroke="${OL}" stroke-width="2.5"/>
      ${title ? `<g transform="rotate(-3 ${CX} ${rib + 24})"><rect x="${CX - 66}" y="${rib + 9}" width="132" height="33" rx="7" fill="#FFF6E2" stroke="${OL}" stroke-width="2.5"/><circle cx="${CX}" cy="${rib + 14}" r="2.5" fill="${OL}"/></g>` : ''}
      <g fill="${ribbon.color}" stroke="${OL}" stroke-width="2.5" stroke-linejoin="round"><path d="M${CX} ${rib}l-24-12q-7 12 0 23zM${CX} ${rib}l24-12q7 12 0 23z"/><ellipse cx="${CX}" cy="${rib}" rx="7" ry="6.5"/></g>`;
    Object.assign(words.style, { left: `${CX - 60}px`, width: '120px', top: `${rib + 14}px`, transform: 'rotate(-3deg)' });
    const t = TOPPERS[topper];
    placeTopper(t?.emoji ? t : null, t?.age && age ? String(age) : '');
    body.querySelector('.topper').style.top = `${topY - 60}px`;
  }

  const wishes = [];
  const st = itemStates(wishes, glow);
  const stickers = createStickers(stage);
  let last = null;
  // out of the jar: every friend's own wish; the echoes stay inside
  let closing = 0;
  const isOpen = () => stage.classList.contains('opened');
  const free = (i) => { if (isOpen() && last && i < last.n) wishes[i]?.classList.add('free'); };
  // a voice's wish and its echoes
  const sameVoice = (i) => wishes.filter((_, k) => k === i || (last?.n > 0 && k >= last.n && wishOwner(k, last.n) === i));

  const api = {
    wrap, stage, candles: wishes, toStage, size, stickers, ...st, setBackdrop,
    drawArea: null,
    setDots() {}, getDots() { return []; }, addDot() {},
    setFlavor(f) { flavor = FLAVORS[f] || FLAVORS.clear; draw(); },
    // another jar holds them another way: they settle again, and stay lit
    setShape(k) {
      shapeKey = SHAPES[k] ? k : 'classic';
      stage.dataset.shape = shapeKey;
      draw();
      if (!last) return;
      const lit = wishes.map((el) => el.classList.contains('lit'));
      api.setCandles(last.n, last.o);
      lit.forEach((on, i) => on && st.light(i));
    },
    setAccent(k) { ribbon = ACCENTS[k] || ACCENTS.red; draw(); },
    setPattern(k) { pattern = PATTERNS[k] ? k : 'lights'; draw(); },
    setLocal() {},
    setTopper(k, a) { topper = TOPPERS[k] ? k : 'star'; age = a || 0; draw(); },
    setName(text) { title = text || ''; words.textContent = title; draw(); wordsFont.setSize(title.length > 14 ? 16 : 20); },
    setFont: wordsFont.setFont,
    setNames() {},
    light(i, on = true) { sameVoice(i).forEach((el) => st.light(wishes.indexOf(el), on)); if (on) free(i); },
    lightAll(on = true) { st.lightAll(on); if (on) wishes.forEach((_, i) => free(i)); },
    setItemStyle(i, item) {
      if (!wishes[i] || wishes[i].classList.contains('spot')) return;
      const k = wishKey(item, i);
      for (const el of sameVoice(i)) {
        el.innerHTML = wishSvg(k.type); // static markup
        el.style.setProperty('--c', ITEM_COLORS[k.color].hex);
      }
      if (last) (last.o.items ||= [])[i] = k;
    },
    // Put `n` wishes (+ their echoes, or empty places while there is no voice) in the jar. Returns the elements in message order.
    setCandles(n, o = {}) {
      const { spots = n, items, names, onTap } = o;
      last = { n, o: { ...o, items: items ? [...items] : undefined } };
      layer.textContent = '';
      wishes.length = 0;
      const els = [], out = freeSpots(Math.min(n, MAX));
      for (const p of wishSpots(Math.min(Math.max(n, spots, MIN_WISHES), MAX), shapeKey)) {
        const isSpot = n < 1, echo = !isSpot && p.i >= n, voice = wishOwner(p.i, n), px = p.s * 2.16 * K;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wish' + (isSpot ? ' spot' : echo ? ' echo' : '');
        btn.tabIndex = isSpot || echo || !onTap ? -1 : 0;
        if (echo) btn.setAttribute('aria-hidden', 'true'); // the same voice again: said once
        else if (!isSpot) btn.setAttribute('aria-label', names?.[p.i] ? `Play ${names[p.i]}'s message` : `Wish ${p.i + 1}`);
        Object.assign(btn.style, { left: `${f1(CX + p.x * K - px / 2)}px`, top: `${f1(FLOOR - p.y * K - px / 2)}px`, width: `${f1(px)}px`, height: `${f1(px)}px` });
        btn.style.setProperty('--tilt', `${Math.round(p.a * 40)}deg`);
        btn.style.setProperty('--i', p.i);
        // its place in the small open jar, and out of it (gifts.css)
        btn.style.setProperty('--jx', `${f1(p.x * K * (OPEN_SCALE - 1))}px`);
        btn.style.setProperty('--jy', `${f1(p.y * K * (1 - OPEN_SCALE))}px`);
        const f = out[p.i];
        if (f) {
          btn.style.setProperty('--fx', `${f1((f.x - p.x) * K)}px`);
          btn.style.setProperty('--fy', `${f1((p.y - f.y) * K)}px`);
          btn.style.setProperty('--fs', (f.s / p.s).toFixed(2));
        }
        if (onTap && !isSpot) btn.addEventListener('click', () => onTap(voice));
        layer.append(btn);
        els[p.i] = btn;
      }
      wishes.push(...els);
      for (let i = 0; i < n && i < MAX; i++) api.setItemStyle(i, items?.[i]);
      st.updateGlow();
      return els;
    },
    // The recipient's jar: the cork off, then every wish that is lit (or lights later) flies out.
    openUp() { clearTimeout(closing); stage.classList.add('opened'); wishes.forEach((el, i) => el.classList.contains('lit') && free(i)); },
    closeUp() { stage.classList.remove('opened'); wishes.forEach((el) => el.classList.remove('free')); },
    // Finale: the wishes fly back in, the last ones first; when all are home the cork goes on.
    finaleOrder(n) { return Array.from({ length: Math.min(n, MAX) }, (_, i) => i).reverse(); },
    finaleOut(i) { sameVoice(i).forEach((el) => st.out(wishes.indexOf(el), true)); if (isOpen() && wishes.every((el) => !el.classList.contains('free') || el.classList.contains('out'))) { clearTimeout(closing); closing = setTimeout(() => api.closeUp(), 1000); } },
    setBend() {},
    setDim(level) { for (const el of [body, front, words, stickers.layer]) el.style.filter = level ? `saturate(${1 - 0.4 * level}) brightness(${1 - 0.4 * level})` : 'none'; },
    reset() { clearTimeout(closing); wishes.forEach((c) => c.classList.remove('out')); api.lightAll(); }
  };

  flavor = FLAVORS[opts.flavor] || FLAVORS.clear;
  shapeKey = SHAPES[opts.shape] ? opts.shape : 'classic';
  stage.dataset.shape = shapeKey;
  ribbon = ACCENTS[opts.accent] || ACCENTS.red;
  pattern = PATTERNS[opts.pattern] ? opts.pattern : 'lights';
  topper = TOPPERS[opts.topper] ? opts.topper : 'star';
  age = opts.age || 0;
  api.setName(opts.name);
  api.setFont(opts.font);
  setBackdrop(opts.backdrop);
  stickers.set(opts.stickers);
  return api;
}
