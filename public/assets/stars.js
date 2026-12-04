// A gift is "full" after a number of items (2026-12-04: ITEM_CAP in themes.js, e.g. 12 candles, 20 flowers): every
// voice after that is a little star twinkling round the gift instead. A star is a real item: it lights in the opening,
// is tapped to play its voice, speaks with the voice level, and goes out in the finale. No voice is ever dropped.
//
// withStars(scene, cap) wraps a scene (2D, or 2D + 3D from gl.js) once: the scene itself only ever gets `cap` items,
// and scene.candles becomes [...its items, ...the stars], so every page keeps using one index per message.
import { div } from './stage.js';

// Stars on an oval round the gift, never in the bottom middle (the plate, the name). Many: a second, inner oval.
// `band` (lanterns, which fill the whole width): a twinkling row under the lanterns instead.
function starSpots(m, W, H, band) {
  const out = [];
  if (band) {
    for (let j = 0; j < m; j++) {
      const perRow = Math.min(m, 14), row = Math.floor(j / perRow), k = j % perRow, inRow = Math.min(perRow, m - row * perRow);
      out.push({ x: W * (0.08 + 0.84 * ((k + 0.5) / inRow)), y: H * (band + row * 0.07) + (k % 2 ? 6 : -6), d: (j * 0.37) % 2.4 });
    }
    return out;
  }
  const rings = m > 18 ? 2 : 1;
  for (let j = 0; j < m; j++) {
    const ring = rings === 2 && j % 2 ? 1 : 0;
    const inRing = rings === 2 ? Math.ceil((m - ring) / 2) : m, k = rings === 2 ? Math.floor(j / 2) : j;
    // from the lower left, over the top, to the lower right
    const a = Math.PI * (0.85 + 1.3 * ((k + 0.5) / inRing)) + (ring ? 0.07 : 0);
    const rx = W * (ring ? 0.4 : 0.46), ry = H * (ring ? 0.4 : 0.46);
    out.push({ x: W / 2 + Math.cos(a) * rx, y: H * 0.5 + Math.sin(a) * ry, d: (j * 0.37) % 2.4 });
  }
  return out;
}

const PER_INDEX = ['setCandleStyle', 'setItemStyle', 'setFlowerStyle', 'setLanternStyle', 'setDishStyle'];

export function withStars(scene, cap, { band = 0 } = {}) {
  if (!cap || scene._stars) return scene;
  const W = scene.size?.w || 390, H = scene.size?.h || 340;
  const layer = div('star-layer');
  scene.stage.append(layer);
  const own = scene.candles; // the scene's own array (filled in place by its setCandles)
  const stars = [];
  scene._stars = stars;
  Object.defineProperty(scene, 'candles', { configurable: true, get: () => [...own.slice(0, cap), ...stars] });

  const wrap = (name, fn) => { const orig = scene[name]?.bind(scene); if (orig) scene[name] = (...a) => fn(orig, ...a); };
  const star = (i) => stars[i - cap];

  wrap('setCandles', (orig, n, o = {}) => {
    const keep = (x) => (Array.isArray(x) ? x.slice(0, cap) : x);
    const opts = { ...o };
    for (const k of ['colors', 'styles', 'flowers', 'lanterns', 'dishes', 'items', 'names']) opts[k] = keep(o[k]);
    if (o.spots != null) opts.spots = Math.min(o.spots, cap);
    const r = orig(Math.min(n, cap), opts);
    layer.textContent = '';
    stars.length = 0;
    const extra = Math.max(0, n - cap);
    starSpots(extra, W, H, band).forEach((p, j) => {
      const i = cap + j, name = o.names?.[i];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'voice-star';
      Object.assign(b.style, { left: `${p.x.toFixed(0)}px`, top: `${p.y.toFixed(0)}px`, '--d': `${p.d.toFixed(2)}s` });
      b.setAttribute('aria-label', name ? `Play ${name}'s message` : `Star ${j + 1}`);
      b.tabIndex = o.onTap ? 0 : -1;
      if (o.onTap) b.addEventListener('click', () => o.onTap(i));
      layer.append(b);
      stars.push(b);
    });
    return r;
  });
  wrap('light', (orig, i, on = true) => { if (i < cap) return orig(i, on); const s = star(i); if (s) { s.classList.toggle('lit', on); if (on) s.classList.remove('out'); } });
  wrap('lightAll', (orig, on = true) => { const r = orig(on); stars.forEach((s) => { s.classList.toggle('lit', on); if (on) s.classList.remove('out'); }); return r; });
  wrap('setActive', (orig, i, speaking = false) => {
    const r = orig(i < cap ? i : -1, speaking);
    stars.forEach((s, j) => { s.classList.toggle('active', cap + j === i); s.classList.toggle('speaking', cap + j === i && speaking); });
    return r;
  });
  wrap('mark', (orig, i) => (i < cap ? orig(i) : star(i)?.classList.add('mine')));
  wrap('finaleOrder', (orig, n) => [...orig(Math.min(n, cap)), ...stars.map((s, j) => cap + j).filter((i) => i < n)]);
  wrap('finaleOut', (orig, i, ...rest) => { if (i < cap) return orig(i, ...rest); const s = star(i); if (s) { s.classList.remove('active', 'speaking'); s.classList.add('out'); } });
  wrap('reset', (orig, ...a) => { stars.forEach((s) => s.classList.remove('out', 'active', 'speaking')); return orig(...a); });
  for (const name of PER_INDEX) wrap(name, (orig, i, ...a) => (i < cap ? orig(i, ...a) : undefined));
  return scene;
}
