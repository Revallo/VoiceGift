// The tumpeng in real 3D (2026-12-03): a cone of rice on a tray lined with banana leaf, garnish on the cone, a topper,
// and one side dish per voice around it (satay, ketupat, lontong, fried chicken, egg, tempeh, perkedel, krupuk, urap,
// sambal, fried fish, tofu), each modelled as the real food. Finale: the top of the cone lifts off (finaleStart) and the
// dishes hop (finaleOut). A country adds a cloth in its motif under the tray.
import { FLAVORS, SHAPES, ACCENTS, PATTERNS, TOPPERS } from './tumpeng.js';
import { DISH_TYPES } from './item-options.js';
import { motifPattern } from './local.js';
import { NAME_FONTS } from './stage.js';

const KEYS = Object.keys(DISH_TYPES);

export function model({ THREE, root, opts, tex, redraw }) {
  const st = { rice: FLAVORS[opts.flavor] ? opts.flavor : 'turmeric', shape: SHAPES[opts.shape] ? opts.shape : 'classic', tray: ACCENTS[opts.accent] ? opts.accent : 'bamboo', pattern: PATTERNS[opts.pattern] ? opts.pattern : 'plain', topper: opts.topper || 'none', age: opts.age || 0, name: opts.name || '', font: opts.font || 'script', local: opts.local || '' };
  const add = (m, p) => { m.castShadow = true; m.receiveShadow = true; p.add(m); return m; };
  const std = (color, roughness = 0.7, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  const phys = (color, extra = {}) => new THREE.MeshPhysicalMaterial({ color, ...extra });
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const TRAY_R = 1.85, TRAY_Y = 0.12;

  // ---------- the tray, the banana leaf, the cloth ----------
  const base = new THREE.Group(); root.add(base);
  const weave = (c1, c2) => tex.once(`tweave${c1}`, () => tex.canvas(256, 256, (g, w, h) => { g.fillStyle = c1; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) { g.fillStyle = ((x + y) / 16) % 2 ? c2 : c1; g.fillRect(x + 1, y + 1, 14, 14); } }, { repeat: [6, 6] }));
  function buildBase() {
    base.clear();
    const t = ACCENTS[st.tray];
    const map = st.tray === 'bamboo' ? weave(t.color, t.line) : null;
    const trayM = st.tray === 'gold' ? phys(t.color, { metalness: 0.9, roughness: 0.3 }) : st.tray === 'white' ? phys(t.color, { roughness: 0.2, clearcoat: 1 }) : std(map ? '#ffffff' : t.color, 0.8, { map });
    add(new THREE.Mesh(new THREE.CylinderGeometry(TRAY_R, TRAY_R - 0.08, TRAY_Y, 72), trayM), base).position.y = TRAY_Y / 2;
    const rim = add(new THREE.Mesh(new THREE.TorusGeometry(TRAY_R, 0.05, 10, 96), st.tray === 'gold' || st.tray === 'white' ? trayM : std(t.rim, 0.8)), base); rim.rotation.x = Math.PI / 2; rim.position.y = TRAY_Y;
    // banana leaf with a zigzag edge and its veins
    const leafTex = tex.once('bananaleaf', () => tex.canvas(512, 512, (g, w, h) => { g.fillStyle = '#3E8C38'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(20,60,20,.35)'; g.lineWidth = 2; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + Math.cos(a) * w, h / 2 + Math.sin(a) * h); g.stroke(); } g.fillStyle = 'rgba(120,190,90,.35)'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.3, 0, 7); g.fill(); }));
    const leafG = new THREE.CircleGeometry(TRAY_R - 0.05, 60); const pos = leafG.attributes.position;
    for (let i = 1; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), a = Math.atan2(y, x), k = 1 + 0.045 * (Math.abs(((a / (Math.PI * 2)) * 60) % 1 - 0.5) * 2 - 0.5); pos.setXY(i, x * k, y * k); }
    const leaf = add(new THREE.Mesh(leafG, std('#ffffff', 0.55, { map: leafTex })), base); leaf.rotation.x = -Math.PI / 2; leaf.position.y = TRAY_Y + 0.006;
    if (['id', 'th', 'ph', 'vn'].includes(st.local)) {
      const c = document.createElement('canvas'); c.width = c.height = 512; const ct = new THREE.CanvasTexture(c); ct.colorSpace = THREE.SRGBColorSpace;
      const img = new Image(); img.onload = () => { c.getContext('2d').drawImage(img, 0, 0, 512, 512); ct.needsUpdate = true; redraw?.(); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 168 168"><defs>${motifPattern(st.local, 'm', true)}</defs><rect width="168" height="168" fill="url(#m)"/></svg>`);
      const cloth = add(new THREE.Mesh(new THREE.CircleGeometry(TRAY_R + 0.28, 72), std('#ffffff', 0.9, { map: ct })), base); cloth.rotation.x = -Math.PI / 2; cloth.position.y = 0.004;
    }
    buildName();
  }
  function buildName() {
    base.children.filter((c) => c.userData.name).forEach((c) => base.remove(c));
    if (!st.name) return;
    const fam = (NAME_FONTS[st.font] || NAME_FONTS.script).css;
    const font = `${fam.fontStyle === 'italic' ? 'italic ' : ''}${fam.fontWeight} ${st.name.length > 14 ? 80 : 104}px ${fam.fontFamily}`;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(TRAY_R + 0.006, TRAY_R - 0.075, TRAY_Y, 72, 1, true, -0.55, 1.1), new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false }));
    band.position.y = TRAY_Y / 2; band.userData.name = true; band.scale.y = 1.6;
    const draw = () => { band.material.map = tex.text(st.name.slice(0, 30), { font, color: '#FFF6DC', shadow: 'rgba(60,30,10,.7)', w: 1024, h: 160 }).texture; band.material.needsUpdate = true; redraw?.(); };
    draw(); tex.fontReady(font).then(draw);
    base.add(band);
  }

  // ---------- the rice cone, its garnish and its top ----------
  const cone = new THREE.Group(); root.add(cone);
  const coneTop = new THREE.Group(); root.add(coneTop);
  let coneH = 1.6, coneR = 0.7, topHome = 0;
  const grain = (hex) => tex.once(`grain${hex}`, () => tex.canvas(256, 256, (g, w, h) => { g.fillStyle = hex; g.fillRect(0, 0, w, h); for (let i = 0; i < 2400; i++) { g.fillStyle = `rgba(255,255,255,${(0.12 + Math.random() * 0.25).toFixed(2)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 3, 1.4, Math.random() * 3, 0, 7); g.fill(); } }, { repeat: [4, 3] }));
  function buildCone() {
    cone.clear(); coneTop.clear();
    const f = FLAVORS[st.rice], sh = SHAPES[st.shape];
    coneR = sh.hw * 0.0105; coneH = Math.min(2.05, (sh.hw * 1.6 + (130 - sh.tip) * 0.9) * 0.0085);
    const map = grain(f.rice);
    const m = std('#ffffff', 0.92, { map, bumpMap: map, bumpScale: 0.02 });
    const cut = coneH * 0.8; // the top part that lifts off in the finale
    const lower = new THREE.CylinderGeometry(coneR * (1 - cut / coneH) , coneR, cut, 64, 8);
    const l = add(new THREE.Mesh(lower, m), cone); l.position.y = TRAY_Y + cut / 2;
    const upper = new THREE.ConeGeometry(coneR * (1 - cut / coneH), coneH - cut, 48, 4);
    const u = add(new THREE.Mesh(upper, m), coneTop); u.position.y = (coneH - cut) / 2;
    topHome = TRAY_Y + cut; coneTop.position.set(0, topHome, 0); coneTop.rotation.set(0, 0, 0);
    // garnish on the cone
    seed = 13;
    if (st.pattern === 'egg') { const em = std('#F7D24A', 0.6); for (let k = 0; k < 3; k++) { const y0 = 0.25 + k * 0.32; const pts = []; for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2, y = TRAY_Y + y0 * cut + Math.sin(a * 2) * 0.03, r = coneR * (1 - (y - TRAY_Y) / coneH) + 0.01; pts.push(new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r)); } add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 80, 0.025, 6, true), em), cone).scale.set(1, 1, 1); } }
    if (st.pattern === 'cucumber') { const cm = std('#7DB04E', 0.5), wm = std('#E8F2C9', 0.6); for (let k = 0; k < 14; k++) { const y = TRAY_Y + 0.08 + rnd() * cut * 0.85, a = (k / 14) * Math.PI * 2 + rnd() * 0.3, r = coneR * (1 - (y - TRAY_Y) / coneH) + 0.012; const s = new THREE.Group(); add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.015, 20), cm), s); add(new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.017, 20), wm), s); s.position.set(Math.sin(a) * r, y, Math.cos(a) * r); s.lookAt(Math.sin(a) * 9, y + 2, Math.cos(a) * 9); s.rotateX(Math.PI / 2); cone.add(s); } }
    if (st.pattern === 'carrot') { const om = std('#F07A22', 0.5); for (let k = 0; k < 12; k++) { const y = TRAY_Y + 0.1 + rnd() * cut * 0.8, a = (k / 12) * Math.PI * 2, r = coneR * (1 - (y - TRAY_Y) / coneH) + 0.01; const fl = new THREE.Group(); for (let p = 0; p < 5; p++) { const pe = add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), om), fl); const pa = (p / 5) * Math.PI * 2; pe.position.set(Math.cos(pa) * 0.03, Math.sin(pa) * 0.03, 0); pe.scale.set(1, 1, 0.4); } fl.position.set(Math.sin(a) * r, y, Math.cos(a) * r); fl.lookAt(Math.sin(a) * 9, y, Math.cos(a) * 9); cone.add(fl); } }
    buildTopper();
  }
  function buildTopper() {
    coneTop.children.filter((c) => c.userData.topper).forEach((c) => coneTop.remove(c));
    const t = TOPPERS[st.topper];
    const label = t?.emoji || (t?.age && st.age ? String(st.age) : '');
    if (!label) return;
    const tx = t.emoji ? tex.text(label, { font: '180px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif', color: '#000', shadow: null, w: 256, h: 256 }) : tex.text(label, { font: '900 200px Archivo, sans-serif', color: '#F2C14E', shadow: 'rgba(90,50,10,.7)', w: 512, h: 256 });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx.texture, transparent: true })); sp.scale.set(0.42 * (t.emoji ? 1 : tx.aspect * 0.7), 0.42, 1); sp.position.y = (coneH - coneH * 0.8) + 0.2; sp.userData.topper = true; coneTop.add(sp);
  }

  // ---------- the dishes ----------
  const DISH = {
    satay: () => { const g = new THREE.Group(); const meat = std('#8A4A22', 0.55, { emissive: '#3a1405', emissiveIntensity: 0.1 }); const stick = std('#E7D3A6', 0.8); for (let s = 0; s < 3; s++) { const sk = new THREE.Group(); add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 6), stick), sk).rotation.z = Math.PI / 2; for (let k = 0; k < 4; k++) { const c = add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.06, 0.06), meat), sk); c.position.x = -0.12 + k * 0.08; c.rotation.x = k; } sk.position.set(0, 0.05 + s * 0.015, -0.07 + s * 0.07); sk.rotation.y = 0.2 * s; g.add(sk); } return g; },
    ketupat: () => { const g = new THREE.Group(); const k = add(new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), std('#ffffff', 0.7, { map: tex.once('ketupatweave3', () => tex.canvas(64, 64, (c, w, h) => { c.fillStyle = '#9DB34E'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) { c.fillStyle = ((x + y) / 16) % 2 ? '#7E9838' : '#C3CF7A'; c.fillRect(x + 1, y + 1, 14, 14); } })) })), g); k.scale.set(1, 1.15, 0.7); k.position.y = 0.14; return g; },
    lontong: () => { const g = new THREE.Group(); for (let i = 0; i < 2; i++) { const r = add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.26, 20), std('#6E9B3E', 0.6)), g); r.rotation.z = Math.PI / 2; r.position.set(0, 0.06, -0.05 + i * 0.1); const cut = add(new THREE.Mesh(new THREE.CircleGeometry(0.055, 20), std('#F1EEDD', 0.8)), g); cut.position.set(0.131, 0.06, -0.05 + i * 0.1); cut.rotation.y = Math.PI / 2; } return g; },
    chicken: () => { const g = new THREE.Group(); const skin = phys('#B8661F', { roughness: 0.45, clearcoat: 0.6 }); for (let i = 0; i < 2; i++) { const d = new THREE.Group(); add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), skin), d).scale.set(1, 0.8, 1.4); const bone = add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.14, 8), std('#F2E8D2', 0.6)), d); bone.rotation.x = Math.PI / 2; bone.position.z = 0.17; d.position.set(-0.07 + i * 0.14, 0.07, 0); d.rotation.y = i ? 0.5 : -0.4; g.add(d); } return g; },
    egg: () => { const g = new THREE.Group(); for (let i = 0; i < 2; i++) { const e = new THREE.Group(); add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), std('#FBFBF5', 0.4)), e).scale.set(1, 1.25, 1); const y = add(new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 10), std('#F4B11E', 0.5)), e); y.position.y = 0.005; y.scale.y = 0.3; e.rotation.x = Math.PI; e.rotation.z = 0; e.position.set(-0.08 + i * 0.16, 0.01, 0); e.rotation.x = 0; g.add(e); } return g; },
    tempeh: () => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const t = add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.1), std('#B07A3A', 0.85, { bumpMap: grain('#B07A3A'), bumpScale: 0.01 })), g); t.position.set(-0.03 + i * 0.03, 0.03 + i * 0.035, -0.04 + i * 0.04); t.rotation.y = i * 0.4; } return g; },
    perkedel: () => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const p = add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 10), std('#C98A3E', 0.75)), g); p.scale.set(1, 0.5, 1); p.position.set(Math.cos(i * 2.1) * 0.08, 0.04, Math.sin(i * 2.1) * 0.08); } return g; },
    krupuk: () => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const c = new THREE.CylinderGeometry(0.11, 0.11, 0.012, 24); const pos = c.attributes.position; for (let j = 0; j < pos.count; j++) { const x = pos.getX(j), z = pos.getZ(j); pos.setY(j, pos.getY(j) + 0.02 * Math.sin(x * 40) * Math.cos(z * 37)); } c.computeVertexNormals(); const k = add(new THREE.Mesh(c, std('#F1DDB4', 0.8)), g); k.position.set(-0.04 + i * 0.04, 0.03 + i * 0.03, 0); k.rotation.set(0.5 - i * 0.3, i, 0.2); } return g; },
    urap: () => { const g = new THREE.Group(); const greens = [std('#4F8A2E', 0.6), std('#6AA640', 0.6), std('#3B6E23', 0.6)]; for (let i = 0; i < 14; i++) { const l = add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), greens[i % 3]), g); l.scale.set(1.4, 0.4, 0.7); l.position.set((rnd() - 0.5) * 0.18, 0.02 + rnd() * 0.07, (rnd() - 0.5) * 0.18); l.rotation.y = rnd() * 3; } const coco = std('#FFF6E2', 0.9); for (let i = 0; i < 20; i++) { const c = add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.012), coco), g); c.position.set((rnd() - 0.5) * 0.16, 0.09 + rnd() * 0.02, (rnd() - 0.5) * 0.16); } return g; },
    sambal: () => { const g = new THREE.Group(); add(new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0.001, 0), new THREE.Vector2(0.07, 0), new THREE.Vector2(0.11, 0.07), new THREE.Vector2(0.105, 0.075), new THREE.Vector2(0.065, 0.01)], 32), phys('#5A3A2A', { roughness: 0.4, clearcoat: 0.5, side: THREE.DoubleSide })), g); const s = add(new THREE.Mesh(new THREE.CircleGeometry(0.1, 24), phys('#C8261A', { roughness: 0.3, clearcoat: 1 })), g); s.rotation.x = -Math.PI / 2; s.position.y = 0.055; return g; },
    fish: () => { const g = new THREE.Group(); const fm = phys('#A86A2A', { roughness: 0.4, clearcoat: 0.7 }); add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 12), fm), g).scale.set(1.6, 0.35, 0.7); const tail = add(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.1, 3), fm), g); tail.rotation.z = Math.PI / 2; tail.position.x = -0.2; tail.scale.z = 0.3; g.position.y = 0.04; return g; },
    tofu: () => { const g = new THREE.Group(); for (let i = 0; i < 4; i++) { const t = add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.075), std('#D9A548', 0.6)), g); t.position.set((i % 2) * 0.085 - 0.04, 0.04 + Math.floor(i / 2) * 0.0, Math.floor(i / 2) * 0.085 - 0.04); t.rotation.y = i * 0.2; } return g; }
  };
  const dishes = new THREE.Group(); root.add(dishes);
  let list = [], layout = { n: 0, spots: 0, dishes: [] };
  function buildDishes() {
    dishes.clear();
    const total = Math.min(40, Math.max(layout.n, layout.spots));
    const inner = Math.min(total, 12), outer = total - inner;
    const size = total <= 6 ? 1.9 : total <= 12 ? 1.6 : total <= 24 ? 1.2 : 0.95;
    const slots = [];
    for (let k = 0; k < inner; k++) { const a = (k / inner) * Math.PI * 2 + 0.3; slots.push([Math.sin(a) * (coneR + 0.55), Math.cos(a) * (coneR + 0.55)]); }
    for (let k = 0; k < outer; k++) { const a = (k / outer) * Math.PI * 2 + 0.1; slots.push([Math.sin(a) * (TRAY_R - 0.3), Math.cos(a) * (TRAY_R - 0.3)]); }
    list = slots.map(([x, z], i) => {
      const type = DISH_TYPES[layout.dishes[i]?.type] ? layout.dishes[i].type : KEYS[i % KEYS.length];
      const g = new THREE.Group(); g.position.set(x, TRAY_Y + 0.01, z); g.rotation.y = Math.atan2(x, z) + Math.PI; g.scale.setScalar(size);
      seed = 31 + i;
      const food = DISH[type](); g.add(food);
      const mats = []; food.traverse((o) => { if (o.material && !mats.includes(o.material)) { o.material = o.material.clone(); o.material.userData.base = o.material.color.clone(); mats.push(o.material); } });
      const anchor = new THREE.Object3D(); anchor.position.y = 0.08; g.add(anchor);
      dishes.add(g);
      return { g, mats, anchor, base: g.position.clone(), lit: false, out: false, outT: 0, active: false, lvl: 0 };
    });
    return list.map((d) => d.anchor);
  }

  const warm = new THREE.PointLight(0xffd6a0, 0, 7, 1.8); warm.position.set(0, 2.4, 1.6); root.add(warm);
  let lifted = false, liftT = 0;
  buildBase(); buildCone();
  return {
    view: { fov: 30, position: [0, 3.4, 6.4], target: [0, 0.75, 0] },
    set(name, args) {
      const [a, b] = args;
      if (name === 'setFlavor') { st.rice = FLAVORS[a] ? a : 'turmeric'; buildCone(); }
      else if (name === 'setShape') { st.shape = SHAPES[a] ? a : 'classic'; buildCone(); buildDishes(); }
      else if (name === 'setAccent') { st.tray = ACCENTS[a] ? a : 'bamboo'; buildBase(); }
      else if (name === 'setPattern') { st.pattern = PATTERNS[a] ? a : 'plain'; buildCone(); }
      else if (name === 'setTopper') { st.topper = a; st.age = b || 0; buildTopper(); }
      else if (name === 'setLocal') { st.local = a; buildBase(); }
      else if (name === 'setName') { st.name = a || ''; buildName(); }
      else if (name === 'setFont') { st.font = a; buildName(); }
      else if (name === 'setDishStyle') { layout.dishes[a] = b; buildDishes(); }
    },
    items(n, o = {}) { layout = { n, spots: o.spots ?? n, dishes: (o.dishes || []).slice() }; return buildDishes(); },
    sync(states) {
      let lit = 0;
      states.forEach((s, i) => {
        const d = list[i]; if (!d) return;
        d.g.visible = !s.hidden;
        if (s.out && !d.out) d.outT = 0;
        d.lit = s.lit && !s.spot; d.out = s.out; d.active = s.active; d.lvl = s.speaking ? s.lvl : 0;
        for (const m of d.mats) { m.color.copy(m.userData.base).multiplyScalar(d.lit ? 1 : 0.3); m.transparent = s.spot; m.opacity = s.spot ? 0.2 : 1; }
        if (d.lit) lit++;
      });
      warm.intensity = Math.min(14, 2 + lit * 0.5);
    },
    event(name) {
      if (name === 'finaleStart') { lifted = true; liftT = 0; }
      if (name === 'reset') { lifted = false; coneTop.position.set(0, topHome, 0); coneTop.rotation.set(0, 0, 0); list.forEach((d) => { d.out = false; d.g.position.copy(d.base); }); }
    },
    tick(t, dt) {
      let moving = false;
      if (lifted && liftT < 1) { liftT = Math.min(1, liftT + dt / 1.0); const e = 1 - (1 - liftT) ** 3; coneTop.position.set(e * 0.7, topHome + e * 0.6, e * 0.5); coneTop.rotation.z = -e * 0.5; moving = true; }
      for (const d of list) {
        if (d.out && d.outT < 1) { d.outT = Math.min(1, d.outT + dt / 0.6); d.g.position.y = d.base.y + Math.sin(d.outT * Math.PI) * 0.25; moving = true; }
        const k = (d.active ? 1.18 : 1) * (1 + d.lvl * 0.15); d.g.children[0].scale.setScalar(k);
      }
      return moving;
    }
  };
}
