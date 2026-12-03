// River lights in real 3D (2026-12-03): a river at night under a full moon (a reflective, rippling surface with the moon's
// path on it), a sky of stars / fireworks / far lanterns, and one krathong per voice: a float of banana leaf (or lotus
// folds, bread, coconut shell) with the friend's flowers and a candle. Unlit = candle out; lit = a flame and its warm
// reflection. Finale: they drift away down the river. Rows as in krathong.js (krathongSpots), smaller far away.
import { FLAVORS, SHAPES, PATTERNS, TOPPERS, krathongSpots, krathongKey } from './krathong.js';
import { KRATHONG_TYPES } from './item-options.js';
import { NAME_FONTS } from './stage.js';

export function model({ THREE, root, scene, opts, tex, redraw, lights }) {
  const st = { night: FLAVORS[opts.flavor] ? opts.flavor : 'moonlit', kind: SHAPES[opts.shape] ? opts.shape : 'classic', sky: PATTERNS[opts.pattern] ? opts.pattern : 'plain', topper: opts.topper || 'none', name: opts.name || '', font: opts.font || 'script' };
  const add = (m, p) => { m.castShadow = true; m.receiveShadow = true; p.add(m); return m; };
  const std = (color, roughness = 0.7, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  let seed = 23;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  lights.ground.visible = false; // the river is the ground here
  lights.key.intensity = 1.2; lights.fill.intensity = 0.5; // moonlight, not a studio

  // ---------- the night: sky, moon, water ----------
  const night = new THREE.Group(); root.add(night);
  let water = null, moonPath = null;
  const ripples = tex.once('ripples', () => tex.canvas(256, 256, (g, w, h) => { g.fillStyle = '#8080ff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { const x = Math.random() * w, y = Math.random() * h, l = 10 + Math.random() * 40; g.strokeStyle = `rgba(${150 + Math.random() * 60},128,255,.5)`; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 3, x + l, y); g.stroke(); } }, { repeat: [8, 8], srgb: false }));
  function buildNight() {
    night.clear();
    const f = FLAVORS[st.night];
    const skyT = tex.canvas(4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, f.sky); gr.addColorStop(1, f.sky2); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(40, 14), new THREE.MeshBasicMaterial({ map: skyT })); sky.position.set(0, 5.5, -14); night.add(sky);
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow('rgba(255,250,225,1)', 'rgba(255,240,200,0)'), color: f.moon })); moon.scale.set(3.2, 3.2, 1); moon.position.set(4.6, 3.9, -13); night.add(moon);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.55, 48), new THREE.MeshBasicMaterial({ color: f.moon })); disc.position.set(4.6, 3.9, -12.9); night.add(disc);
    water = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.MeshPhysicalMaterial({ color: f.water, roughness: 0.12, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.1, normalMap: ripples, normalScale: new THREE.Vector2(0.35, 0.35) }));
    water.rotation.x = -Math.PI / 2; water.position.set(0, 0, -6); water.receiveShadow = true; night.add(water);
    // the moon's path on the water: broken strokes of light, wider towards us
    const pathT = tex.once(`moonpath${f.moon}`, () => tex.canvas(128, 512, (g, w, h) => { for (let y = 0; y < h; y += 9) { const k = y / h, ww = 10 + k * 90 + Math.random() * 20; g.fillStyle = `rgba(255,248,220,${(0.75 - k * 0.45).toFixed(2)})`; g.fillRect(w / 2 - ww / 2 + (Math.random() - 0.5) * 16 * k, y, ww, 2 + k * 3); } }));
    moonPath = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 14), new THREE.MeshBasicMaterial({ map: pathT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: f.moon, opacity: 0.45 }));
    moonPath.rotation.x = -Math.PI / 2; moonPath.position.set(3.3, 0.01, -5.5); night.add(moonPath);
    // the sky's extras (gift.cake.pattern)
    seed = 23;
    if (st.sky === 'stars') { const n = 160, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = (rnd() - 0.5) * 34; a[i * 3 + 1] = 2.6 + rnd() * 8; a[i * 3 + 2] = -13.5; } const pts = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(a, 3)), new THREE.PointsMaterial({ color: '#ffffff', size: 0.07 })); night.add(pts); }
    if (st.sky === 'fireworks') for (const [x, y, c] of [[-5, 6.5, '#FF9EC0'], [2.5, 7.5, '#FFD27A'], [-1.5, 8.2, '#9FD3FF']]) { const burst = new THREE.Group(); for (let k = 0; k < 24; k++) { const ang = (k / 24) * Math.PI * 2; const s = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.005, 0.9, 4), new THREE.MeshBasicMaterial({ color: c })); s.position.set(Math.cos(ang) * 0.75, Math.sin(ang) * 0.75, 0); s.rotation.z = ang - Math.PI / 2; burst.add(s); } burst.position.set(x, y, -13.4); night.add(burst); }
    if (st.sky === 'lanterns') for (let k = 0; k < 26; k++) { const l = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow('rgba(255,200,110,1)', 'rgba(255,150,60,0)') })); l.scale.set(0.18, 0.22, 1); l.position.set((rnd() - 0.5) * 22, 3.2 + rnd() * 6, -13 + rnd() * 2); night.add(l); }
    buildSign();
  }
  // the words above the water (gift.cake.name) with a mark above them
  const sign = new THREE.Group(); root.add(sign);
  function buildSign() {
    sign.clear();
    const fam = (NAME_FONTS[st.font] || NAME_FONTS.script).css;
    const font = `${fam.fontStyle === 'italic' ? 'italic ' : ''}${fam.fontWeight} 120px ${fam.fontFamily}`;
    const draw = () => {
      sign.clear();
      if (st.name) { const t = tex.text(st.name.slice(0, 40), { font, color: '#FFF4DC', shadow: 'rgba(255,190,90,.55)', w: 1400, h: 256 }); const pl = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4 / t.aspect), new THREE.MeshBasicMaterial({ map: t.texture, transparent: true, depthWrite: false })); pl.position.set(0, 2.55, -2.5); sign.add(pl); }
      const tp = TOPPERS[st.topper];
      if (tp?.emoji) { const t = tex.text(tp.emoji, { font: '170px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif', color: '#000', shadow: null, w: 256, h: 256 }); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.texture, transparent: true })); sp.scale.set(0.5, 0.5, 1); sp.position.set(0, 3.05, -2.5); sign.add(sp); }
      redraw?.();
    };
    draw(); tex.fontReady(font).then(draw);
  }

  // ---------- one krathong ----------
  const leafGreen = std('#4E9A3E', 0.6, { side: THREE.DoubleSide }), leafDark = std('#2F6B2A', 0.7), trunk = std('#E9E1C2', 0.85);
  const fold = tex.once('kfold', () => { const g = new THREE.ConeGeometry(0.05, 0.16, 4, 1, true); g.translate(0, 0.08, 0); return g; });
  function makeFloat(kind) {
    const g = new THREE.Group();
    if (kind === 'bread') { add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.12, 32), std('#D9A25A', 0.8)), g).position.y = 0.06; add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), std('#E8C27E', 0.8)), g).scale.y = 0.25; g.children[1].position.y = 0.12; }
    else if (kind === 'coconut') { const sh = add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std('#6B4426', 0.9, { side: THREE.DoubleSide })), g); sh.position.y = 0.16; add(new THREE.Mesh(new THREE.CircleGeometry(0.29, 24), std('#F2EBD8', 0.8)), g).rotation.x = -Math.PI / 2; g.children[1].position.y = 0.15; }
    else {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 32), trunk), g).position.y = 0.05;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.06, 32), leafDark), g).position.y = 0.02;
      const n = kind === 'lotus' ? 10 : 14, tall = kind === 'lotus' ? 1.7 : 1;
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; const f = add(new THREE.Mesh(fold, k % 2 ? leafGreen : leafDark), g); f.position.set(Math.sin(a) * 0.3, 0.06, Math.cos(a) * 0.3); f.rotation.set(0.25, a, 0); f.rotation.order = 'YXZ'; f.scale.set(1.4, tall, 0.8); }
    }
    return g;
  }
  function makeFlowers(type) {
    const c = KRATHONG_TYPES[type]?.tint || '#F59A1E', g = new THREE.Group();
    const m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.5, sheen: 1, sheenColor: new THREE.Color('#ffffff') });
    const spots = [[-0.14, 0.02], [0.14, 0.02], [-0.07, -0.1], [0.07, -0.1], [0, 0.1], [-0.16, -0.06], [0.16, -0.06], [0, -0.02]];
    for (const [x, z] of spots) {
      const f = new THREE.Group();
      if (type === 'jasmine') { for (let k = 0; k < 5; k++) { const p = add(new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), m), f); const a = (k / 5) * Math.PI * 2; p.position.set(Math.cos(a) * 0.022, 0, Math.sin(a) * 0.022); p.scale.set(1, 0.4, 1.5); } }
      else if (type === 'lotus') { for (let k = 0; k < 6; k++) { const p = add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), m), f); const a = (k / 6) * Math.PI * 2; p.position.set(Math.cos(a) * 0.02, 0.03, Math.sin(a) * 0.02); p.scale.set(0.5, 1.3, 0.5); p.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); } }
      else { const b = add(new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), m), f); b.scale.y = 0.75; }
      f.position.set(x, 0.14, z); g.add(f);
    }
    return g;
  }
  const flameTex = tex.flame();
  const floats = new THREE.Group(); root.add(floats);
  let list = [], layout = { n: 0, spots: 0, items: [] };
  function buildFloats() {
    floats.clear();
    const total = Math.min(36, Math.max(layout.n, layout.spots));
    const sp = krathongSpots(total);
    list = sp.map((p, i) => {
      // stage rows (y 186–310) to depth on the water; x spread with the view's width at that depth
      const z = -4.3 + ((p.y - 150) / 160) * 4.6, D = 7.0 - z, x = ((p.x - 195) / 195) * Math.tan(Math.PI / 12) * D * 1.15 * 0.92;
      const g = new THREE.Group(); g.position.set(x, 0, z);
      const type = krathongKey(layout.items[i]?.type, i);
      g.add(makeFloat(st.kind), makeFlowers(type));
      const candle = add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 12), std('#FFF6DD', 0.5)), g); candle.position.y = 0.24;
      const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); flame.scale.set(0.09, 0.18, 1); flame.position.y = 0.42; g.add(flame);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); halo.scale.set(0.7, 0.7, 1); halo.position.y = 0.4; g.add(halo);
      const refl = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.9), new THREE.MeshBasicMaterial({ map: tex.glow('rgba(255,190,100,.7)', 'rgba(255,150,60,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); refl.rotation.x = -Math.PI / 2; refl.position.set(0, 0.012, 0.45); g.add(refl);
      const size = (p.size / 52) * 0.95; g.scale.setScalar(size);
      const anchor = new THREE.Object3D(); anchor.position.y = 0.2; g.add(anchor);
      floats.add(g);
      return { g, flame, halo, refl, anchor, base: g.position.clone(), bob: Number(p.bob), phase: i * 1.3, lit: false, out: false, outT: 0, active: false, lvl: 0, size };
    });
    return list.map((k) => k.anchor);
  }

  const warm = new THREE.PointLight(0xffb060, 0, 9, 1.6); warm.position.set(0, 1.4, 1.5); root.add(warm);
  buildNight();
  return {
    view: { fov: 30, position: [0, 1.9, 7.0], target: [0, 1.25, -3] },
    set(name, args) {
      const [a] = args;
      if (name === 'setFlavor') { st.night = FLAVORS[a] ? a : 'moonlit'; buildNight(); }
      else if (name === 'setShape') { st.kind = SHAPES[a] ? a : 'classic'; buildFloats(); }
      else if (name === 'setPattern') { st.sky = PATTERNS[a] ? a : 'plain'; buildNight(); }
      else if (name === 'setTopper') { st.topper = a; buildSign(); }
      else if (name === 'setName') { st.name = a || ''; buildSign(); }
      else if (name === 'setFont') { st.font = a; buildSign(); }
      else if (name === 'setItemStyle') { layout.items[a] = args[1]; buildFloats(); }
    },
    items(n, o = {}) { layout = { n, spots: o.spots ?? n, items: (o.items || []).slice() }; return buildFloats(); },
    sync(states) {
      let lit = 0;
      states.forEach((s, i) => {
        const k = list[i]; if (!k) return;
        k.g.visible = !s.hidden && !s.spot;
        if (s.out && !k.out) k.outT = 0;
        k.lit = s.lit && !s.spot; k.out = s.out; k.active = s.active; k.lvl = s.speaking ? s.lvl : 0;
        k.flame.visible = k.halo.visible = k.refl.visible = k.lit;
        if (k.lit) lit++;
      });
      warm.intensity = Math.min(14, lit * 0.9);
    },
    event(name) { if (name === 'reset') list.forEach((k) => { k.out = false; k.g.position.copy(k.base); }); },
    tick(t, dt) {
      let moving = false;
      if (water) { ripples.offset.x = t * 0.01; ripples.offset.y = t * 0.006; }
      for (const k of list) {
        if (!k.g.visible) continue;
        const bob = Math.sin(t * (2 * Math.PI / k.bob) + k.phase);
        if (k.out) { k.outT += dt; const p = Math.min(1, k.outT / 6), e = p * p; k.g.position.set(k.base.x + e * 6, 0, k.base.z - e * 5); if (p < 1) moving = true; }
        else k.g.position.y = bob * 0.015;
        k.g.rotation.z = bob * 0.04;
        if (k.lit) { const f = 1 + 0.08 * Math.sin(t * 13 + k.phase) + (k.active ? 0.3 : 0) + k.lvl * 0.4; k.flame.scale.set(0.09 * (2 - f * 0.9), 0.18 * f, 1); k.halo.material.opacity = k.active ? 1 : 0.75; }
        moving = true;
      }
      return moving;
    }
  };
}
