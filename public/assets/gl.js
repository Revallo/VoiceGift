// Real 3D gifts (2026-12-03, docs/superpowers/specs/2026-12-03-gifts-3d-design.md).
//
// A 3D gift is drawn ON TOP OF the existing 2D scene's logic: the 2D scene (cake.js, bouquet.js…) still owns the item
// buttons, their states (lit, active, speaking, out, mine, spot), stickers, the drawing layer, names and every API the
// pages call. attach3d() hides the 2D drawing once the first 3D frame is ready, draws the gift with three.js into a
// canvas under the items, mirrors each item's state into 3D, and moves each (now invisible) item button over its 3D
// item so taps still land. No WebGL, or three.js fails to load → nothing changes, the 2D scene stays.
//
// One WebGL renderer is shared by every gift on the page (the create carousel shows eight): each gift renders into it
// and copies the frame into its own 2D canvas. A gift renders only when something changed, or while its model says it
// is animating (flames, swaying), and only while it is on screen.
//
// A gift's model (cake-3d.js etc., loaded only when needed: attach3d(api, opts, () => import(...).then((x) => x.model)))
// is a function model(ctx) → {
//   view: { fov, position: [x, y, z], target: [x, y, z] },      // the camera, fixed (the stage is 390×340)
//   set(name, args)        // a 2D setter ran: 'setFlavor', 'setShape', 'setAccent', 'setPattern', 'setTopper', 'setLocal',
//                          // 'setName', 'setFont', 'setGreens', 'setNames', 'setItemStyle', 'setCandleStyle',
//                          // 'setFlowerStyle', 'setLanternStyle', 'setDishStyle', 'setBackdrop'
//   items(n, options)      // setCandles ran: build the 3D items; return an array of THREE.Object3D anchors (index i =
//                          // item i, the button is centred on it), length = the number of item buttons
//   sync(states)           // states[i] = { lit, active, speaking, out, mine, spot, hidden, lvl } (lvl 0..1 voice level)
//   event(name, args)      // 'finaleStart', 'finaleCut', 'setBend', 'reset', 'constellation'…
//   tick(t, dt) → boolean  // animate; return true while something moves (keeps rendering)
// }
// ctx = { THREE, root (a Group in the scene), scene, opts, tex (texture helpers below), lights, redraw() (ask for a new frame,
// e.g. when a font has loaded) }

const SETTERS = ['setFlavor', 'setShape', 'setAccent', 'setPattern', 'setTopper', 'setLocal', 'setName', 'setFont', 'setGreens', 'setNames',
  'setItemStyle', 'setCandleStyle', 'setFlowerStyle', 'setLanternStyle', 'setDishStyle', 'setBackdrop'];
const EVENTS = ['openUp', 'closeUp', 'finaleStart', 'finaleCut', 'setBend', 'reset', 'constellation'];

let threeP = null;
export const loadThree = () => (threeP ||= import('/assets/vendor/three.module.min.js'));

// 3D can be turned off with ?gl=0 (or when the device has no WebGL)
export function glWanted() {
  try {
    if (new URLSearchParams(location.search).get('gl') === '0') return false;
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

let shared = null;
async function engine() {
  if (shared) return shared;
  const THREE = await loadThree();
  if (shared) return shared;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // shadows are redrawn only when the gift itself changes, not for every flicker
  // a soft studio for reflections: a dim warm room with three softboxes
  const pm = new THREE.PMREMGenerator(renderer);
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12), new THREE.MeshBasicMaterial({ color: 0x241d19, side: THREE.BackSide })));
  const box = (w, h, x, y, z, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  box(5, 2.5, 0, 5.5, 2.5, '#ffffff', 5);
  box(2.5, 4, -5.5, 1.5, 1.5, '#ffd2a8', 3);
  box(2.5, 4, 5.5, 2, -1.5, '#ffffff', 1.6);
  const env = pm.fromScene(room, 0.04).texture;
  pm.dispose();
  shared = { THREE, renderer, env, tex: textures(THREE) };
  return shared;
}

// ---------- texture helpers for models (drawn once on a canvas) ----------
function textures(THREE) {
  const cache = new Map();
  const canvas = (w, h, paint, { repeat, srgb = true } = {}) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
    t.anisotropy = 4;
    return t;
  };
  const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  return {
    canvas,
    once,
    // wait for a web font once (cached): calling document.fonts.load again and again keeps the page "loading"
    fontReady: (font) => { if (!cache.has(`font${font}`)) cache.set(`font${font}`, document.fonts?.load ? document.fonts.load(font).catch(() => {}) : Promise.resolve()); return cache.get(`font${font}`); },
    // a soft radial glow (flames, lights)
    glow: (inner = 'rgba(255,170,80,.6)', outer = 'rgba(255,120,40,0)') => once(`glow${inner}${outer}`, () => canvas(128, 128, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, inner); r.addColorStop(1, outer); g.fillStyle = r; g.fillRect(0, 0, w, h); })),
    // a candle-like flame
    flame: () => once('flame', () => canvas(64, 128, (g, w, h) => { const r = g.createRadialGradient(w / 2, h * 0.68, 2, w / 2, h * 0.6, h * 0.55); r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(0.25, 'rgba(255,220,120,.95)'); r.addColorStop(0.55, 'rgba(255,140,40,.55)'); r.addColorStop(1, 'rgba(255,90,20,0)'); g.fillStyle = r; g.beginPath(); g.ellipse(w / 2, h * 0.62, w * 0.42, h * 0.48, 0, 0, 7); g.fill(); })),
    // fine horizontal marks, for buttercream and paper (a bump map, not colour)
    streaks: () => once('streaks', () => { let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647; return canvas(512, 256, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 2) { const v = 110 + rnd() * 40 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, w, 1 + (rnd() * 2 | 0)); } }, { srgb: false }); }),
    // text (a name, an emoji topper) on a transparent canvas; returns { texture, aspect }
    text: (str, { font = '700 120px "Dancing Script", cursive', color = '#7A2E3B', shadow = 'rgba(0,0,0,.18)', w = 1024, h = 256 } = {}) => {
      const t = canvas(w, h, (g) => { g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; if (shadow) { g.lineWidth = 10; g.strokeStyle = shadow; g.strokeText(str, w / 2, h / 2 + 6); } g.fillStyle = color; g.fillText(str, w / 2, h / 2); });
      return { texture: t, aspect: w / h };
    }
  };
}

// ---------- the ticker: one loop for every 3D gift on the page ----------
const gifts = new Set();
let ticking = false, last = 0;
function wake() {
  if (ticking || document.hidden) return;
  ticking = true;
  last = performance.now();
  requestAnimationFrame(loop);
}
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  let again = false;
  for (const g of gifts) if (g.frame(now / 1000, dt)) again = true;
  if (again && !document.hidden) requestAnimationFrame(loop);
  else ticking = false;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { for (const g of gifts) g.dirty = true; wake(); } });

// ---------- attach a 3D model to a 2D scene ----------
export function attach3d(api, opts, loadModel) {
  if (!glWanted()) return api;
  const { stage, wrap } = api;
  const W = api.size?.w || 390, H = api.size?.h || 340; // the scene's own stage (lanterns: 390×330)
  const layer = api.candles?.[0]?.parentElement || stage.querySelector('.items');
  const pending = []; // setter calls before the model exists
  let m = null, onScreen = true, anchors = [], three = null, camera = null, scene = null, root = null;
  const out = document.createElement('canvas');
  out.className = 'gl-canvas';
  out.setAttribute('aria-hidden', 'true');
  Object.assign(out.style, { width: `${W}px`, height: `${H}px` });
  const body = stage.querySelector('.scenebody');
  stage.insertBefore(out, body);
  wrap.classList.add('gl-pending');
  const g2 = out.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let lastDraw = 0, shapeChanged = true;
  const gift = {
    dirty: true,
    frame(t, dt) {
      if (!m || !onScreen || !wrap.isConnected) return false;
      const moving = still ? false : Boolean(m.tick?.(t, dt));
      if (!moving && !gift.dirty) return false;
      // an animation alone (flames, sway) draws at most ~24 frames a second: light on phones
      if (!gift.dirty && t - lastDraw < 0.04) return true;
      lastDraw = t;
      gift.dirty = false;
      const states = readStates();
      m.sync?.(states);
      if (states.some((s) => s.speaking)) gift.dirty = true; // follow the voice level
      render();
      return moving || gift.dirty;
    }
  };

  function readStates() {
    return (api.candles || []).map((el) => {
      if (!el) return { hidden: true };
      const c = el.classList;
      return { lit: c.contains('lit'), active: c.contains('active'), speaking: c.contains('speaking'), out: c.contains('out'), mine: c.contains('mine'), spot: c.contains('spot'),
        hidden: el.hidden || el.style.display === 'none' || c.contains('off-page'), lvl: Number(el.style.getPropertyValue('--lvl')) || 0, el };
    });
  }

  const v = (x) => new three.THREE.Vector3(...x);
  function render() {
    const { renderer } = three;
    const k = Math.max(0.3, wrap.clientWidth / W);
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const pw = Math.max(2, Math.round(W * k * dpr)), ph = Math.max(2, Math.round(H * k * dpr));
    if (out.width !== pw || out.height !== ph) { out.width = pw; out.height = ph; }
    renderer.setSize(pw, ph, false);
    if (shapeChanged) { renderer.shadowMap.needsUpdate = true; shapeChanged = false; }
    renderer.render(scene, camera);
    g2.clearRect(0, 0, pw, ph);
    g2.drawImage(renderer.domElement, 0, 0, pw, ph);
    // move each item button over its 3D item (stage coordinates)
    const p = new three.THREE.Vector3();
    anchors.forEach((a, i) => {
      const el = api.candles?.[i];
      if (!a || !el) return;
      a.getWorldPosition(p).project(camera);
      // write only real moves: writing the style is itself watched (MutationObserver), so same-value writes would loop
      const left = `${(((p.x + 1) / 2) * W - el.offsetWidth / 2).toFixed(0)}px`, top = `${(((1 - p.y) / 2) * H - el.offsetHeight / 2).toFixed(0)}px`;
      if (el.style.left !== left) el.style.left = left;
      if (el.style.top !== top) el.style.top = top;
    });
    if (!wrap.classList.contains('gl-on')) {
      wrap.classList.remove('gl-pending');
      wrap.classList.add('gl-on');
    }
  }

  // wrap the 2D API so every change reaches the model too
  for (const name of SETTERS) {
    if (typeof api[name] !== 'function') continue;
    const orig = api[name].bind(api);
    api[name] = (...args) => { const r = orig(...args); if (m) { m.set?.(name, args); gift.dirty = true; shapeChanged = true; wake(); } else pending.push([name, args]); return r; };
  }
  if (typeof api.setCandles === 'function') {
    const orig = api.setCandles.bind(api);
    api.setCandles = (n, o = {}) => { const r = orig(n, o); if (m) { anchors = m.items(n, o) || []; gift.dirty = true; shapeChanged = true; wake(); } else pending.push(['setCandles', [n, o]]); return r; };
  }
  for (const name of EVENTS) {
    if (typeof api[name] !== 'function') continue;
    const orig = api[name].bind(api);
    api[name] = (...args) => { const r = orig(...args); if (m) { m.event?.(name, args); gift.dirty = true; shapeChanged = true; wake(); } else pending.push([name, args]); return r; };
  }
  // item states change through itemStates (classes) and the voice level (--lvl): watch them
  const mo = new MutationObserver(() => { gift.dirty = true; wake(); });
  if (layer) mo.observe(layer, { subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'], childList: true });
  let started = false;
  function start() {
    if (started) return;
    started = true;
    Promise.all([engine(), loadModel()]).then(([eng, model]) => {
      three = eng;
      const { THREE } = eng;
      scene = new THREE.Scene();
      scene.environment = eng.env;
      root = new THREE.Group();
      scene.add(root);
      const key = new THREE.DirectionalLight(0xfff1e0, 4.2);
      key.position.set(2.4, 5.5, 3.2);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.radius = 5;
      key.shadow.bias = -0.0004;
      Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 14 });
      const fill = new THREE.HemisphereLight(0xffe2c4, 0x1a1210, 1.0);
      scene.add(key, fill);
      const ground = new THREE.Mesh(new THREE.CircleGeometry(7, 64), new THREE.ShadowMaterial({ opacity: 0.38 }));
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      scene.add(ground);
      m = model({ THREE, root, scene, opts, tex: eng.tex, lights: { key, fill, ground }, redraw: () => { gift.dirty = true; wake(); } });
      const view = m.view || { fov: 30, position: [0, 2.4, 5.6], target: [0, 1, 0] };
      camera = new THREE.PerspectiveCamera(view.fov, W / H, 0.1, 80);
      camera.position.copy(v(view.position));
      camera.lookAt(v(view.target));
      // replay what happened before the model existed, in order
      for (const [name, args] of pending) {
        if (name === 'setCandles') anchors = m.items(...args) || [];
        else if (EVENTS.includes(name)) m.event?.(name, args);
        else m.set?.(name, args);
      }
      pending.length = 0;
      if (!anchors.length && api.candles?.length) anchors = m.items(api.candles.length, {}) || [];
      gifts.add(gift);
      gift.dirty = true;
      wake();
    }).catch(() => { wrap.classList.remove('gl-pending'); out.remove(); }); // no 3D: the 2D scene stays as it is
  }
  const io = new IntersectionObserver((e) => {
    onScreen = e[0].isIntersecting;
    if (onScreen) { start(); gift.dirty = true; wake(); }
  }, { rootMargin: '600px' });
  io.observe(wrap);
  if (globalThis.__glPreview) start();
  new ResizeObserver(() => { gift.dirty = true; wake(); }).observe(wrap);
  return api;
}
