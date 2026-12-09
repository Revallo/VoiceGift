// The gift box in real 3D (2026-12-03): one big wrapped box (printed paper, satin ribbon, a full bow, the name on the
// front) with a little wrapped present per voice around it on the floor. Finale: the big lid flies off and a beam of
// warm light comes out (finaleStart), then each little present pops its lid (finaleOut).
import { FLAVORS, SHAPES, ACCENTS, PATTERNS, TOPPERS } from './gift-box.js';
import { motifPattern } from './local.js';
import { NAME_FONTS } from './stage.js';
import { colorFor } from './common.js';

const K = 0.0122; // stage px → world

export function model({ THREE, root, opts, tex, redraw }) {
  const st = { paper: FLAVORS[opts.flavor] ? opts.flavor : 'red', shape: SHAPES[opts.shape] ? opts.shape : 'classic', ribbon: opts.accent, pattern: PATTERNS[opts.pattern] ? opts.pattern : 'plain', topper: opts.topper || 'none', age: opts.age || 0, name: opts.name || '', font: opts.font || 'script', local: opts.local || '' };
  const add = (m, p) => { m.castShadow = true; m.receiveShadow = true; p.add(m); return m; };
  const satin = (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.3, sheen: 1, sheenColor: new THREE.Color('#ffffff'), clearcoat: 0.4 });

  // ---------- the printed paper ----------
  function paperTex() {
    const f = FLAVORS[st.paper];
    const key = `gbpaper${st.paper}${st.pattern}${st.local}`;
    return tex.once(key, () => {
      const c = document.createElement('canvas'); c.width = c.height = 512;
      const g = c.getContext('2d');
      const paint = (img) => {
        g.fillStyle = f.paper; g.fillRect(0, 0, 512, 512); g.fillStyle = f.print;
        if (st.pattern === 'dots') for (let y = 24; y < 512; y += 48) for (let x = (y / 48) % 2 ? 24 : 0; x < 512; x += 48) { g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
        if (st.pattern === 'stripes') for (let x = -512; x < 512; x += 56) { g.beginPath(); g.moveTo(x, 512); g.lineTo(x + 512, 0); g.lineTo(x + 540, 0); g.lineTo(x + 28, 512); g.fill(); }
        if (st.pattern === 'stars') for (let y = 32; y < 512; y += 64) for (let x = (y / 64) % 2 ? 32 : 0; x < 512; x += 64) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 6 : 15; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill(); }
        if (st.pattern === 'checks') { g.globalAlpha = 0.6; for (let y = 0; y < 512; y += 64) for (let x = 0; x < 512; x += 64) if ((x + y) / 64 % 2 === 0) g.fillRect(x, y, 64, 64); g.globalAlpha = 1; }
        if (img) g.drawImage(img, 0, 0, 512, 512);
        // a soft paper grain
        for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},.025)`; g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
      };
      paint(null);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
      if (['id', 'th', 'ph', 'vn'].includes(st.local)) {
        const img = new Image();
        img.onload = () => { paint(img); t.needsUpdate = true; redraw?.(); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112"><defs>${motifPattern(st.local, 'm')}</defs><rect width="112" height="112" fill="url(#m)"/></svg>`);
      }
      return t;
    });
  }

  // ---------- the big box ----------
  const big = new THREE.Group(); root.add(big);
  const lid = new THREE.Group(); big.add(lid);
  let lidHome = new THREE.Vector3(), beam = null, nameMesh = null, boxTop = 1, boxFront = 0.8;
  function bow(color, scale) {
    const m = satin(color), g = new THREE.Group();
    for (const s of [-1, 1]) {
      const loop = add(new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 14, 36), m), g); loop.scale.set(1.35, 0.8, 0.55); loop.position.x = s * 0.22; loop.rotation.z = s * 0.35; loop.rotation.y = s * 0.25;
      const tail = add(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.4, 0.012), m), g); tail.position.set(s * 0.12, -0.05, 0.2); tail.rotation.set(-1.2, 0, s * 0.5);
    }
    add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), m), g).scale.set(1, 0.85, 0.9);
    g.scale.setScalar(scale);
    return g;
  }
  function buildBig() {
    big.clear(); lid.clear(); big.add(lid);
    const sh = SHAPES[st.shape], f = FLAVORS[st.paper];
    const ribbon = ACCENTS[st.ribbon]?.color || '#F6C445';
    const w = sh.w * K * 0.82, h = sh.h * K * 0.82, lh = sh.lid * K * 1.2, d = sh.r > 40 ? w : w * 0.85;
    const round = sh.r > 40;
    const map = paperTex();
    const mat = new THREE.MeshPhysicalMaterial({ map, roughness: 0.55, clearcoat: 0.25, sheen: 0.3, sheenColor: new THREE.Color('#ffffff') });
    map.repeat.set(round ? 3 : 1.5, 1);
    const rib = satin(ribbon);
    if (round) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 64), mat), big).position.y = h / 2;
      for (const a of [0, Math.PI / 2]) { const band = add(new THREE.Mesh(new THREE.CylinderGeometry(w / 2 + 0.006, w / 2 + 0.006, h, 64, 1, true, a - 0.07, 0.14), rib), big); band.position.y = h / 2; const b2 = add(new THREE.Mesh(new THREE.CylinderGeometry(w / 2 + 0.006, w / 2 + 0.006, h, 64, 1, true, a + Math.PI - 0.07, 0.14), rib), big); b2.position.y = h / 2; }
      add(new THREE.Mesh(new THREE.CylinderGeometry(w / 2 + 0.04, w / 2 + 0.04, lh, 64), mat), lid);
    } else {
      add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), big).position.y = h / 2;
      add(new THREE.Mesh(new THREE.BoxGeometry(0.16, h + 0.004, d + 0.012), rib), big).position.y = h / 2;
      add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.012, h + 0.004, 0.16), rib), big).position.y = h / 2;
      add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.09, lh, d + 0.09), mat), lid);
    }
    add(new THREE.Mesh(new THREE.BoxGeometry(0.17, lh + 0.01, (round ? w : d) + 0.11), rib), lid);
    add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.11, lh + 0.01, 0.17), rib), lid);
    const b = bow(ribbon, 1.2); b.position.y = lh / 2 + 0.07; lid.add(b);
    lidHome.set(0, h + lh / 2 - 0.02, 0);
    lid.position.copy(lidHome); lid.rotation.set(0, 0, 0);
    boxTop = h + lh; boxFront = (round ? w / 2 : d / 2) + 0.012;
    // the warm beam that comes out when the lid flies off
    beam = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.9, w * 0.42, 3.2, 40, 1, true), new THREE.MeshBasicMaterial({ map: tex.once('beam', () => tex.canvas(4, 128, (g, W, H) => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,244,194,0)'); gr.addColorStop(1, 'rgba(255,244,194,.85)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); })), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0 }));
    beam.position.y = h + 1.6; big.add(beam);
    buildName(); buildTopper();
  }
  function buildName() {
    if (nameMesh) big.remove(nameMesh);
    nameMesh = null;
    if (!st.name) return;
    const sh = SHAPES[st.shape], f = FLAVORS[st.paper];
    const w = sh.w * K * 0.82, h = sh.h * K * 0.82, round = sh.r > 40;
    const fam = (NAME_FONTS[st.font] || NAME_FONTS.script).css;
    const font = `${fam.fontStyle === 'italic' ? 'italic ' : ''}${fam.fontWeight} ${st.name.length > 14 ? 80 : 110}px ${fam.fontFamily}`;
    const geo = round ? new THREE.CylinderGeometry(w / 2 + 0.01, w / 2 + 0.01, h * 0.42, 64, 1, true, -0.85, 1.7) : new THREE.PlaneGeometry(w * 0.86, h * 0.42);
    nameMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.5 }));
    nameMesh.position.set(0, h * 0.4, round ? 0 : boxFront);
    big.add(nameMesh);
    const draw = () => { nameMesh.material.map = tex.text(st.name.slice(0, 30), { font, color: f.ink, shadow: f.ink === '#FFFFFF' ? 'rgba(0,0,0,.28)' : null, w: 1024, h: 256 }).texture; nameMesh.material.needsUpdate = true; redraw?.(); };
    draw(); tex.fontReady(font).then(draw);
  }
  const topper = new THREE.Group(); lid.add(topper);
  function buildTopper() {
    topper.clear(); lid.add(topper);
    const t = TOPPERS[st.topper];
    const label = t?.emoji || (t?.age && st.age ? String(st.age) : '');
    if (!label) return;
    const tx = t.emoji ? tex.text(label, { font: '180px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif', color: '#000', shadow: null, w: 256, h: 256 }) : tex.text(label, { font: '900 200px Archivo, sans-serif', color: '#F2C14E', shadow: 'rgba(90,50,10,.7)', w: 512, h: 256 });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx.texture, transparent: true })); sp.scale.set(0.45 * (t.emoji ? 1 : tx.aspect * 0.7), 0.45, 1); sp.position.set(0.32, 0.42, 0.05); topper.add(sp);
  }

  // ---------- the little presents ----------
  const presents = new THREE.Group(); root.add(presents);
  const PBOX = new THREE.BoxGeometry(1, 0.72, 1), PLID = new THREE.BoxGeometry(1.08, 0.18, 1.08), PRIB = new THREE.BoxGeometry(0.16, 0.74, 1.012), PRIB2 = new THREE.BoxGeometry(1.012, 0.74, 0.16);
  const cream = satin('#FFF6E0');
  let list = [], layout = { n: 0, spots: 0, colors: [] };
  function slots(total) {
    // arcs on the floor at both sides of the big box (none behind it, where the camera cannot see; a gap in front for
    // the name), filled left, right, left…; stacked on top when they fill up
    const out = [], size = total <= 6 ? 0.42 : total <= 14 ? 0.36 : total <= 26 ? 0.31 : 0.27;
    const rings = [[1.55, 12], [2.1, 16], [1.55, 12]];
    let left = total;
    rings.forEach(([R, cap], r) => {
      const n = Math.min(left, cap); left -= n;
      for (let k = 0; k < n; k++) { const right = k % 2, j = k >> 1, m = Math.ceil((n - right) / 2), u = m === 1 ? 0.35 : j / (m - 1); const al = Math.PI * (0.7 + 0.4 * u + (r % 2 ? 0.03 : 0)), a = right ? Math.PI - al : al; out.push({ x: Math.cos(a) * R, z: Math.sin(a) * R * 0.75, y: r === 2 ? size * 0.9 : 0, size: size * (r === 1 ? 0.9 : 1), rot: k * 0.7 }); }
    });
    return out;
  }
  function buildPresents() {
    presents.clear();
    const total = Math.min(40, Math.max(layout.n, layout.spots));
    const sl = slots(total);
    list = sl.map((s, i) => {
      const color = layout.colors[i] || colorFor(i);
      const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, clearcoat: 0.5, emissive: color, emissiveIntensity: 0 });
      const g = new THREE.Group(); g.position.set(s.x, s.y, s.z); g.rotation.y = s.rot; g.scale.setScalar(s.size);
      const body = add(new THREE.Mesh(PBOX, m), g); body.position.y = 0.36;
      add(new THREE.Mesh(PRIB, cream), g).position.y = 0.36; add(new THREE.Mesh(PRIB2, cream), g).position.y = 0.36;
      const pl = new THREE.Group(); pl.position.y = 0.8; g.add(pl);
      add(new THREE.Mesh(PLID, m), pl);
      const bw = bow('#FFF6E0', 0.75); bw.position.y = 0.14; pl.add(bw);
      const anchor = new THREE.Object3D(); anchor.position.y = 0.45; g.add(anchor);
      presents.add(g);
      return { g, m, base: new THREE.Color(color), lid: pl, anchor, lit: false, out: false, outT: 0, active: false, lvl: 0 };
    });
    return list.map((p) => p.anchor);
  }

  const warm = new THREE.PointLight(0xffd9a0, 0, 7, 1.8); warm.position.set(0, 2.2, 1.6); root.add(warm);
  let opened = false, openT = 0;
  buildBig();
  return {
    view: { fov: 30, position: [0, 2.6, 7.6], target: [0, 1.05, 0] },
    set(name, args) {
      const [a, b] = args;
      if (name === 'setFlavor') { st.paper = FLAVORS[a] ? a : 'red'; buildBig(); }
      else if (name === 'setShape') { st.shape = SHAPES[a] ? a : 'classic'; buildBig(); }
      else if (name === 'setAccent') { st.ribbon = a; buildBig(); }
      else if (name === 'setPattern') { st.pattern = PATTERNS[a] ? a : 'plain'; buildBig(); }
      else if (name === 'setLocal') { st.local = a; buildBig(); }
      else if (name === 'setTopper') { st.topper = a; st.age = b || 0; buildTopper(); }
      else if (name === 'setName') { st.name = a || ''; buildName(); }
      else if (name === 'setFont') { st.font = a; buildName(); }
    },
    items(n, o = {}) { layout = { n, spots: o.spots ?? n, colors: o.colors || [] }; return buildPresents(); },
    sync(states) {
      let lit = 0;
      states.forEach((s, i) => {
        const p = list[i]; if (!p) return;
        p.g.visible = !s.hidden;
        if (s.out && !p.out) p.outT = 0;
        p.lit = s.lit && !s.spot; p.out = s.out; p.active = s.active; p.lvl = s.speaking ? s.lvl : 0;
        p.m.color.copy(p.base).multiplyScalar(p.lit ? 1 : 0.32);
        p.m.emissiveIntensity = p.lit ? (p.active ? 0.45 : 0.12) + p.lvl * 0.4 : 0;
        p.m.transparent = s.spot; p.m.opacity = s.spot ? 0.25 : 1;
        if (p.lit) lit++;
      });
      warm.intensity = Math.min(14, 2 + lit * 0.5);
    },
    event(name) {
      if (name === 'finaleStart') { opened = true; openT = 0; }
      if (name === 'reset') { opened = false; lid.position.copy(lidHome); lid.rotation.set(0, 0, 0); if (beam) beam.material.opacity = 0; list.forEach((p) => { p.out = false; p.lid.position.set(0, 0.8, 0); p.lid.rotation.set(0, 0, 0); }); }
    },
    tick(t, dt) {
      let moving = false;
      if (opened && openT < 1) {
        openT = Math.min(1, openT + dt / 0.9); const e = 1 - (1 - openT) ** 3;
        lid.position.set(lidHome.x + e * 0.9, lidHome.y + e * 1.3, lidHome.z - e * 0.4); lid.rotation.set(-e * 0.5, 0, -e * 0.55);
        beam.material.opacity = e * 0.85; moving = true;
      }
      for (const p of list) {
        if (p.out && p.outT < 1) { p.outT = Math.min(1, p.outT + dt / 0.7); const e = Math.sin(p.outT * Math.PI * 0.75); p.lid.position.set(e * 0.25, 0.8 + e * 0.55, 0); p.lid.rotation.z = e * 0.5; moving = true; }
        if (p.lit && !p.out) { const k = (p.active ? 1.15 : 1) * (1 + p.lvl * 0.15); p.g.children[0].scale.setScalar(k); }
      }
      return moving;
    }
  };
}
