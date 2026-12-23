// The Christmas tree in real 3D (2026-12-03): a needled fir in a pot, a skirt, unlit decorations, and a string of
// lights winding round it where every voice is one bulb (shape + colour, message.item). Bulbs sit where xmas-tree.js
// puts them (bulbSpots), pushed onto the tree's front surface. Finale (.starlit): the star blazes, a twinkle chases up
// the string and snow falls.
import { FLAVORS, SHAPES, ACCENTS, PATTERNS, TOPPERS, bulbSpots, bulbKey, bulbOwner } from './xmas-tree.js';
import { ITEM_COLORS } from './item-options.js';
import { motifPattern } from './local.js';
import { NAME_FONTS } from './stage.js';

const W = 390, H = 340, K = 0.01182, TOP = 50, BASE = 258, POT = 266, FLOOR = 320;
const X = (x) => (x - W / 2) * K, Y = (y) => 1.6 + (H / 2 - y) * K;

export function model({ THREE, root, opts, tex, redraw }) {
  const st = { flavor: FLAVORS[opts.flavor] ? opts.flavor : 'pine', shape: SHAPES[opts.shape] ? opts.shape : 'classic', accent: ACCENTS[opts.accent] ? opts.accent : 'red', pattern: PATTERNS[opts.pattern] ? opts.pattern : 'plain', topper: TOPPERS[opts.topper] ? opts.topper : 'star', age: opts.age || 0, name: opts.name || '', font: opts.font || 'script', local: opts.local || '' };
  const add = (m, p) => { m.castShadow = true; m.receiveShadow = true; p.add(m); return m; };
  let seed = 5;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const radiusAt = (y) => { const sh = SHAPES[st.shape]; return Math.max(0, (sh.hw * (y - TOP)) / (BASE - TOP)) * K; }; // y in stage px
  // The branches' real surface (2026-12-23): how far from the trunk the outermost tier is at a height (world y) and an
  // angle (0 = the front), waves and all. The lights lie on this, so no tier swallows them.
  const tiers = () => { const T = SHAPES[st.shape].tiers; return Array.from({ length: T }, (_, k) => {
    const top = k === 0 ? TOP : TOP + ((BASE - TOP) * k) / T - 34, bot = TOP + ((BASE - TOP) * (k + 1)) / T;
    return { top, bot, r: radiusAt(bot) + (T > 1 ? 6 * K : 0), h: (bot - top) * K };
  }); };
  function surfaceAt(y, angle, list) {
    const wave = Math.sin((Math.PI / 2 - angle) * SHAPES[st.shape].bumps * 2.2);
    let out = 0;
    for (const t of list) { const f = (Y(t.top) - y) / t.h; if (f > 0 && f < 1.05) out = Math.max(out, t.r * Math.min(1, f) * (1.03 + 0.06 * f * wave)); }
    return out;
  }

  // ---------- needles ----------
  const needles = (hex, snow) => tex.once(`needles${hex}${snow}`, () => tex.canvas(512, 256, (g, w, h) => {
    g.fillStyle = hex; g.fillRect(0, 0, w, h);
    let s = 9; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 2600; i++) { const x = r() * w, y = r() * h, l = 6 + r() * 10, a = Math.PI / 2 + (r() - 0.5) * 0.9; g.strokeStyle = `rgba(${r() > 0.8 ? '220,255,220' : '0,20,0'},${(0.1 + r() * 0.25).toFixed(2)})`; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    if (snow) for (let i = 0; i < 160; i++) { g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(r() * w, r() * h * 0.5, 6 + r() * 10, 3 + r() * 3, 0, 0, 7); g.fill(); }
  }, { repeat: [6, 1] }));
  const tree = new THREE.Group(); root.add(tree);
  function buildTree() {
    tree.clear();
    const f = FLAVORS[st.flavor], sh = SHAPES[st.shape];
    const map = needles(f.tree, f.snow);
    const mat = new THREE.MeshStandardMaterial({ map, color: '#b8c8b8', roughness: 0.95, bumpMap: map, bumpScale: 0.03, envMapIntensity: 0.35 });
    for (const { bot: ytBot, r, h } of tiers()) {
      const geo = new THREE.ConeGeometry(r, h, 72, 6, true);
      const pos = geo.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const a = Math.atan2(v.z, v.x), bottom = (h / 2 - v.y) / h; const k2 = 1 + 0.06 * bottom * Math.sin(a * sh.bumps * 2.2) + 0.03 * Math.sin(a * 37 + v.y * 20); pos.setXYZ(i, v.x * k2, v.y - (bottom > 0.97 ? 0.04 * Math.abs(Math.sin(a * sh.bumps * 2.2)) : 0), v.z * k2); }
      geo.computeVertexNormals();
      const m = add(new THREE.Mesh(geo, mat), tree); m.position.y = Y(ytBot) + h / 2;
      // the underside, so the tier is not hollow from below
      const under = add(new THREE.Mesh(new THREE.CircleGeometry(r * 0.98, 48), new THREE.MeshStandardMaterial({ color: new THREE.Color(f.dark).multiplyScalar(0.5), roughness: 1 })), tree); under.rotation.x = Math.PI / 2; under.position.y = Y(ytBot) + 0.01;
    }
    const trunk = add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, (POT - BASE + 18) * K, 16), new THREE.MeshStandardMaterial({ color: '#6E4526', roughness: 0.9 })), tree); trunk.position.y = Y(BASE + 6);
    buildDecorations();
  }

  // ---------- the pot with the name, and the skirt ----------
  const pot = new THREE.Group(); root.add(pot);
  function buildPot() {
    pot.clear();
    const potR1 = 70 * K, potR0 = 56 * K, potH = (FLOOR - POT) * K;
    let map = null;
    if (['id', 'th', 'ph', 'vn'].includes(st.local)) {
      map = tex.once(`potmotif${st.local}`, () => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const img = new Image(); img.onload = () => { const g = c.getContext('2d'); g.fillStyle = '#D2453D'; g.fillRect(0, 0, 512, 128); g.drawImage(img, 0, 0, 512, 128); t.needsUpdate = true; redraw?.(); }; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 224 56"><defs>${motifPattern(st.local, 'm')}</defs><rect width="224" height="56" fill="#D2453D"/><rect width="224" height="56" fill="url(#m)"/></svg>`); return t; });
    }
    const body = add(new THREE.Mesh(new THREE.CylinderGeometry(potR1 * 0.92, potR0, potH, 48), new THREE.MeshPhysicalMaterial({ color: map ? '#ffffff' : '#C93A33', map, roughness: 0.35, clearcoat: 0.6 })), pot); body.position.y = Y(FLOOR) + potH / 2;
    const rim = add(new THREE.Mesh(new THREE.TorusGeometry(potR1 * 0.94, 0.06, 12, 48), new THREE.MeshPhysicalMaterial({ color: '#E0564C', roughness: 0.3, clearcoat: 0.7 })), pot); rim.rotation.x = Math.PI / 2; rim.position.y = Y(POT) - 0.02;
    const soil = add(new THREE.Mesh(new THREE.CircleGeometry(potR1 * 0.9, 32), new THREE.MeshStandardMaterial({ color: '#3B2616', roughness: 1 })), pot); soil.rotation.x = -Math.PI / 2; soil.position.y = Y(POT) - 0.04;
    if (st.name) {
      const fam = (NAME_FONTS[st.font] || NAME_FONTS.script).css;
      const font = `${fam.fontStyle === 'italic' ? 'italic ' : ''}${fam.fontWeight} ${st.name.length > 14 ? 80 : 110}px ${fam.fontFamily}`;
      const label = new THREE.Mesh(new THREE.CylinderGeometry(potR1 * 0.9 + 0.006, potR0 + 0.01, potH * 0.7, 48, 1, true, -0.9, 1.8), new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.5 }));
      label.position.y = body.position.y - potH * 0.05;
      const draw = () => { label.material.map = tex.text(st.name.slice(0, 30), { font, color: '#FFFFFF', shadow: 'rgba(120,20,20,.6)', w: 1024, h: 256 }).texture; label.material.needsUpdate = true; redraw?.(); };
      draw(); tex.fontReady(font).then(draw);
      pot.add(label);
    }
    const sk = ACCENTS[st.accent];
    if (sk?.color) {
      const map2 = sk.plaid ? tex.once('plaid', () => tex.canvas(128, 128, (g, w, h) => { g.fillStyle = sk.color; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(47,107,58,.55)'; for (let x = 0; x < w; x += 32) { g.fillRect(x, 0, 12, h); g.fillRect(0, x, w, 12); } g.fillStyle = 'rgba(255,255,255,.35)'; for (let x = 20; x < w; x += 32) { g.fillRect(x, 0, 3, h); g.fillRect(0, x, w, 3); } }, { repeat: [4, 4] })) : null;
      const skirt = add(new THREE.Mesh(new THREE.CircleGeometry(potR1 + 0.45, 64), new THREE.MeshPhysicalMaterial({ color: map2 ? '#ffffff' : sk.color, map: map2, roughness: 0.9, sheen: 1, sheenColor: new THREE.Color('#ffffff') })), pot); skirt.rotation.x = -Math.PI / 2; skirt.position.y = Y(FLOOR) + 0.01;
      const trim = add(new THREE.Mesh(new THREE.TorusGeometry(potR1 + 0.44, 0.05, 10, 80), new THREE.MeshStandardMaterial({ color: sk.trim, roughness: 1 })), pot); trim.rotation.x = Math.PI / 2; trim.position.y = Y(FLOOR) + 0.03;
    }
  }

  // ---------- unlit decorations on the branches ----------
  const decor = new THREE.Group(); root.add(decor);
  function onSurface(yPx, side) { const r = radiusAt(yPx) * 0.92, a = side; return new THREE.Vector3(Math.sin(a) * r, Y(yPx), Math.cos(a) * r); }
  function buildDecorations() {
    decor.clear();
    if (st.pattern === 'plain') return;
    seed = 41;
    const cols = ['#C8262F', '#E3B23C', '#3D6FD6', '#E27BA6'];
    for (let k = 0; k < 11; k++) {
      const yPx = TOP + 45 + rnd() * (BASE - TOP - 60), a = (rnd() - 0.5) * 2.2;
      const p = onSurface(yPx, a);
      let m;
      if (st.pattern === 'baubles') { m = add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), new THREE.MeshPhysicalMaterial({ color: cols[k % 4], metalness: 0.6, roughness: 0.18, clearcoat: 1 })), decor); }
      else if (st.pattern === 'candy') { m = new THREE.Group(); const sm = new THREE.MeshPhysicalMaterial({ map: tex.once('candy', () => tex.canvas(32, 128, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#D42A33'; for (let y = -w; y < h; y += 20) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 10); g.lineTo(w, y + 18); g.lineTo(0, y + 8); g.fill(); } })), roughness: 0.3, clearcoat: 1 }); add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 10), sm), m); const hook = add(new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.018, 8, 16, Math.PI), sm), m); hook.position.set(0.045, 0.1, 0); decor.add(m); }
      else { m = new THREE.Group(); const bm = new THREE.MeshPhysicalMaterial({ color: '#D42A33', roughness: 0.4, sheen: 1 }); for (const s of [-1, 1]) { const l = add(new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.015, 8, 18), bm), m); l.position.x = s * 0.04; l.scale.set(1.3, 0.8, 0.5); } decor.add(m); }
      m.position.copy(p); m.lookAt(p.x * 3, p.y, p.z * 3);
    }
  }

  // ---------- the string and the bulbs ----------
  const lights = new THREE.Group(); root.add(lights);
  const SHAPE_GEO = {
    round: () => new THREE.SphereGeometry(0.075, 20, 14),
    drop: () => { const p = []; for (let i = 0; i <= 16; i++) { const t = i / 16; p.push(new THREE.Vector2(Math.max(0.001, 0.075 * Math.sin(Math.PI * t) * (1 - t * 0.35)), -t * 0.2)); } return new THREE.LatheGeometry(p, 20); },
    star: () => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.04 : 0.095; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }); g.center(); return g; },
    heart: () => { const s = new THREE.Shape(); s.moveTo(0, -0.08); s.bezierCurveTo(-0.11, 0.0, -0.07, 0.09, 0, 0.04); s.bezierCurveTo(0.07, 0.09, 0.11, 0.0, 0, -0.08); const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }); g.center(); return g; }
  };
  const glassGeo = (k) => tex.once(`bulb${k}`, SHAPE_GEO[k] || SHAPE_GEO.round);
  const socketGeo = tex.once('socket', () => new THREE.CylinderGeometry(0.03, 0.035, 0.06, 10));
  const socketMat = new THREE.MeshStandardMaterial({ color: '#2B3A2A', roughness: 0.6 });
  const wireMat = new THREE.MeshStandardMaterial({ color: '#1E2A1C', roughness: 0.7 });
  let list = [], layout = { n: 0, spots: 0, items: [] }, starlit = false;
  // a lit bulb's colour goes pale: a deeper glass keeps it readable against the green
  const deep = (hex) => { const c = new THREE.Color(hex), q = {}; c.getHSL(q); return c.setHSL(q.h, Math.min(1, q.s), q.l * (q.l > 0.8 ? 0.95 : 0.84)); };
  function buildLights() {
    lights.clear();
    const total = Math.min(40, Math.max(layout.n, layout.spots, 12));
    const sp = bulbSpots(total, st.shape);
    const size = sp[0]?.size || 30;
    const scale = size / 30;
    // Every bulb hangs outside the branches: leaning with their slope, pushed out until its whole glass is clear of them.
    const ts = tiers(), big = scale * 1.35, glassR = 0.085 * big, lean = Math.atan((SHAPES[st.shape].hw) / (BASE - TOP)) * 0.55;
    const hang = sp.map((p) => {
      const y = Y(p.y), a = Math.asin(Math.max(-0.88, Math.min(0.88, X(p.x) / (radiusAt(p.y) || 1))));
      let d = surfaceAt(y, a, ts) + 0.02;
      for (let k = -1; k <= 6; k++) { const down = (k / 6) * 0.17 * big; d = Math.max(d, surfaceAt(y - down * Math.cos(lean), a, ts) + glassR * 0.8 - down * Math.sin(lean)); }
      return { y, a, d };
    });
    const at = (y, a, d) => new THREE.Vector3(Math.sin(a) * d, y, Math.cos(a) * d);
    const pts = hang.map((q) => at(q.y, q.a, q.d));
    if (pts.length > 1) {
      // the wire runs from bulb to bulb over the branches between them
      const way = [];
      hang.forEach((q, i) => {
        way.push(pts[i]);
        const n = hang[i + 1];
        if (n) for (let k = 1; k < 5; k++) { const t = k / 5, y = q.y + (n.y - q.y) * t - 0.05 * big * 4 * t * (1 - t), a = q.a + (n.a - q.a) * t; way.push(at(y, a, Math.max(surfaceAt(y, a, ts) + 0.025, (q.d + (n.d - q.d) * t) * 0.97))); }
      });
      const wire = add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(way), way.length * 4, 0.011, 6), wireMat), lights); wire.receiveShadow = false;
    }
    list = sp.map((p, i) => {
      const g = new THREE.Group(); g.position.copy(pts[i]);
      const own = bulbOwner(i, layout.n); // an echo looks like the voice it repeats
      const k = bulbKey(layout.items[own], own);
      const hex = `#${deep(ITEM_COLORS[k.color]?.hex || '#F9B949').getHexString()}`;
      const mat = new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.15, clearcoat: 1, emissive: hex, emissiveIntensity: 0 });
      const socket = add(new THREE.Mesh(socketGeo, socketMat), g); socket.position.y = 0.02;
      const glass = new THREE.Mesh(glassGeo(k.type), mat); glass.position.y = k.type === 'drop' ? -0.01 : -0.07; glass.castShadow = true;
      g.add(glass);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow('rgba(255,255,255,.75)', 'rgba(255,255,255,0)'), color: hex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); halo.scale.set(0.36, 0.36, 1); halo.position.y = -0.07; g.add(halo);
      g.scale.setScalar(scale * 1.35);
      g.rotation.set(-lean, hang[i].a, (i % 2 ? 1 : -1) * 0.14, 'YXZ'); // faces outwards, lies along the slope
      const anchor = new THREE.Object3D(); anchor.position.y = -0.05; g.add(anchor);
      lights.add(g);
      return { g, glass, mat, halo, anchor, lit: false, active: false, lvl: 0, spot: false, i };
    });
    return list.map((l) => l.anchor);
  }

  // ---------- the top: a star that blazes in the finale, or a bow / heart / the age ----------
  const topG = new THREE.Group(); root.add(topG);
  let starMat = null, starGlow = null;
  function buildTop() {
    topG.clear(); starMat = null; starGlow = null;
    const yTop = Y(TOP) + 0.12;
    if (st.topper === 'star') {
      const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.11 : 0.26; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3 }); g.center();
      starMat = new THREE.MeshPhysicalMaterial({ color: '#F4C430', metalness: 0.85, roughness: 0.22, emissive: '#FFD34D', emissiveIntensity: 0.15 });
      add(new THREE.Mesh(g, starMat), topG).position.y = yTop;
      starGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow('rgba(255,236,170,.9)', 'rgba(255,200,80,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); starGlow.scale.set(1.4, 1.4, 1); starGlow.position.y = yTop; topG.add(starGlow);
      return;
    }
    const t = TOPPERS[st.topper];
    const label = t?.emoji || (t?.age && st.age ? String(st.age) : '');
    if (!label) return;
    const tx = t.emoji ? tex.text(label, { font: '180px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif', color: '#000', shadow: null, w: 256, h: 256 }) : tex.text(label, { font: '900 200px Archivo, sans-serif', color: '#F2C14E', shadow: 'rgba(90,50,10,.7)', w: 512, h: 256 });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx.texture, transparent: true })); sp.scale.set(0.42 * (t.emoji ? 1 : tx.aspect * 0.7), 0.42, 1); sp.position.y = yTop + 0.08; topG.add(sp);
  }

  // ---------- snow for the finale ----------
  const flakes = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: '#ffffff', size: 0.09, transparent: true, opacity: 0, depthWrite: false }));
  { const n = 220, a = new Float32Array(n * 3); seed = 77; for (let i = 0; i < n; i++) { a[i * 3] = (rnd() - 0.5) * 5; a[i * 3 + 1] = rnd() * 4.2 - 0.4; a[i * 3 + 2] = (rnd() - 0.5) * 2 + 0.6; } flakes.geometry.setAttribute('position', new THREE.BufferAttribute(a, 3)); }
  root.add(flakes);
  const lamp = new THREE.PointLight(0xffd59a, 0, 6, 1.8); lamp.position.set(0, 2.0, 1.4); root.add(lamp);

  buildTree(); buildPot(); buildTop();
  return {
    view: { fov: 30, position: [0, 1.6, 7.55], target: [0, 1.6, 0] },
    set(name, args) {
      const [a, b] = args;
      if (name === 'setFlavor') { st.flavor = FLAVORS[a] ? a : 'pine'; buildTree(); }
      else if (name === 'setShape') { st.shape = SHAPES[a] ? a : 'classic'; buildTree(); buildLights(); }
      else if (name === 'setAccent') { st.accent = a; buildPot(); }
      else if (name === 'setPattern') { st.pattern = a; buildDecorations(); }
      else if (name === 'setTopper') { st.topper = TOPPERS[a] ? a : 'star'; st.age = b || 0; buildTop(); }
      else if (name === 'setLocal') { st.local = a; buildPot(); }
      else if (name === 'setName') { st.name = a || ''; buildPot(); }
      else if (name === 'setFont') { st.font = a; buildPot(); }
      else if (name === 'setItemStyle') { layout.items[a] = b; buildLights(); }
    },
    items(n, o = {}) { layout = { n, spots: o.spots ?? n, items: (o.items || []).slice() }; return buildLights(); },
    sync(states) {
      let lit = 0;
      states.forEach((s, i) => {
        const l = list[i]; if (!l) return;
        l.spot = s.spot; l.lit = s.lit && !s.spot; l.active = s.active; l.lvl = s.speaking ? s.lvl : 0;
        l.glass.visible = !s.spot;
        if (l.lit) lit++;
      });
      lamp.intensity = Math.min(6, lit * 0.35);
    },
    event(name) {
      if (name === 'finaleStart') starlit = true;
      if (name === 'reset') starlit = false;
    },
    tick(t, dt) {
      let moving = false;
      for (const l of list) {
        const chase = starlit ? 0.5 + 0.5 * Math.sin(t * 6 - l.i * 0.45) : 1;
        const on = l.lit ? (l.active ? 1.7 : 0.8) * chase + l.lvl * 1.5 : 0;
        l.mat.emissiveIntensity = on;
        l.mat.color.set(l.mat.emissive).multiplyScalar(l.lit ? 1 : 0.28);
        l.halo.visible = l.lit;
        l.halo.material.opacity = Math.min(1, on * 0.6);
        if (starlit && l.lit) moving = true;
      }
      if (starMat) { starMat.emissiveIntensity = starlit ? 2.2 : 0.15; starGlow.material.opacity = starlit ? 0.9 : 0; }
      flakes.material.opacity = starlit ? 0.9 : 0;
      if (starlit) { const a = flakes.geometry.attributes.position; for (let i = 0; i < a.count; i++) { let y = a.getY(i) - dt * (0.35 + (i % 5) * 0.06); if (y < -0.4) y = 3.8; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(t + i) * dt * 0.05); } a.needsUpdate = true; moving = true; }
      return moving;
    }
  };
}
