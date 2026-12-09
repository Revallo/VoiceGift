// The bouquet in real 3D (2026-12-03): paper wrap (or a hat box, a basket, a hand-tied bunch), a ribbon and bow, real
// foliage, and one flower per voice (round peony, rose, tulip, daisy in the friend's colour), or a fan of folded notes
// (money bouquet) / a snack pack (snack bouquet). Drawn by gl.js over bouquet.js's logic (contract at the top of gl.js).
import { WRAPS, ACCENTS, PATTERNS, TOPPERS, SHAPES, WRAP_MOTIFS } from './bouquet.js';
import { ITEM_COLORS, FLOWER_TYPES } from './item-options.js';
import { snackSvg, snackKey, moneySvg, motifPattern } from './local.js';
import { NAME_FONTS } from './stage.js';
import { colorFor } from './common.js';

const MAX = 40;

export function model({ THREE, root, opts, tex, redraw }) {
  const st = {
    wrap: WRAPS[opts.flavor] ? opts.flavor : 'strawberry', shape: SHAPES[opts.shape] ? opts.shape : 'classic', accent: opts.accent || 'auto',
    pattern: PATTERNS[opts.pattern] ? opts.pattern : 'round', topper: opts.topper || 'none', greens: opts.greens || 'leaf',
    name: opts.name || '', font: opts.font || 'script', local: opts.local || ''
  };
  const lathe = (pts, seg = 64, phiStart = 0, phiLength = Math.PI * 2) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(Math.max(x, 0.0005), y)), seg, phiStart, phiLength);
  let seed = 3;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const add = (m, parent) => { m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const treat = () => SHAPES[st.shape]?.treat || '';

  // ---------- an SVG (snack pack, banknotes, wrap motif) as a texture; ready a moment later ----------
  const svgTex = (key, svg, w, h, transparent = true) => tex.once(key, () => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const img = new Image();
    img.onload = () => { const g = c.getContext('2d'); if (!transparent) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); } g.drawImage(img, 0, 0, w, h); t.needsUpdate = true; redraw?.(); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" `));
    return t;
  });

  // ---------- flowers: one shared geometry per kind ----------
  const G = {};
  // a peony-like round bloom: a dome of soft petal ridges
  G.round = (() => { const p = []; for (let i = 0; i <= 20; i++) { const t = i / 20, a = t * Math.PI * 0.55; p.push([0.16 * Math.sin(a) * (1 + 0.15 * (1 - t)), 0.1 * Math.cos(a) - 0.02]); } const g = lathe(p, 48); const pos = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const a = Math.atan2(v.z, v.x), r = Math.hypot(v.x, v.z), k = 1 + 0.09 * Math.cos(11 * a + r * 60) ; pos.setXYZ(i, v.x * k, v.y + 0.012 * Math.cos(7 * a + r * 80), v.z * k); } g.computeVertexNormals(); return g; })();
  // a rose: a tight spiral bud and a ring of cupped outer petals
  G.roseBud = (() => { const p = []; for (let i = 0; i <= 18; i++) { const t = i / 18; p.push([0.07 * Math.sin(t * Math.PI * 0.9) + 0.01, t * 0.11]); } const g = lathe(p, 40); const pos = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const a = Math.atan2(v.z, v.x), k = 1 + 0.22 * Math.max(0, Math.cos(a * 1 + v.y * 70)); pos.setXYZ(i, v.x * k, v.y, v.z * k); } g.computeVertexNormals(); return g; })();
  G.petal = new THREE.SphereGeometry(0.085, 14, 10, 0, Math.PI, 0, Math.PI * 0.6);
  // a rose petal (2026-12-04): a curved sheet, cupped across, its top edge rolling outwards
  G.rosePetal = (() => {
    const w = 0.1, h = 0.1, g = new THREE.PlaneGeometry(w, h, 8, 8); g.translate(0, h / 2, 0);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), t = y / h, u = x / (w / 2);
      const width = 0.5 + 0.5 * Math.sqrt(Math.max(0, Math.sin(Math.min(1, t) * Math.PI * 0.62))); // narrow at the base, broad and round at the top
      const top = y - 0.022 * u * u * t; // a rounded top edge, no points
      pos.setXYZ(i, x * width, top, -0.06 * (1 - u * u) * (0.6 + 0.4 * t) + 0.025 * t * t * t);
    }
    g.computeVertexNormals();
    return g;
  })();
  // a tulip: a closed cup with three pointed lobes
  G.tulip = (() => { const p = []; for (let i = 0; i <= 18; i++) { const t = i / 18; p.push([0.085 * Math.sin(t * Math.PI * 0.62) * (1 + 0.2 * t), t * 0.2]); } const g = lathe(p, 36); const pos = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const a = Math.atan2(v.z, v.x), t = v.y / 0.2; pos.setXYZ(i, v.x * (1 + 0.1 * Math.cos(3 * a) * t), v.y + t * t * 0.035 * Math.cos(3 * a), v.z * (1 + 0.1 * Math.cos(3 * a) * t)); } g.computeVertexNormals(); return g; })();
  // a daisy: long flat petals round a domed heart
  G.daisyPetal = (() => { const g = new THREE.SphereGeometry(0.05, 10, 6); g.scale(1, 0.18, 0.32); g.translate(0.07, 0, 0); return g; })();
  G.daisyHeart = new THREE.SphereGeometry(0.045, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  G.bud = (() => { const g = new THREE.SphereGeometry(0.06, 14, 10); g.scale(1, 1.35, 1); return g; })();
  const matCache = new Map();
  const petalMat = (hex) => { if (!matCache.has(hex)) matCache.set(hex, new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.55, sheen: 1, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.45, side: THREE.DoubleSide, emissive: hex, emissiveIntensity: 0 })); return matCache.get(hex); };
  const yellow = new THREE.MeshStandardMaterial({ color: '#F2B824', roughness: 0.8 });
  const budMat = new THREE.MeshStandardMaterial({ color: '#5E8F48', roughness: 0.7 });
  function makeBloom(type, hex) {
    const g = new THREE.Group();
    const m = petalMat(hex);
    if (type === 'rose') {
      // a rose: a tight bud, then three rings of cupped petals, each ring more open
      // (2026-12-04) bigger, more open outer petals and a darker heart, so a rose never reads as the round peony
      const heart = petalMat(`#${new THREE.Color(hex).multiplyScalar(0.7).getHexString()}`);
      const bud = add(new THREE.Mesh(G.roseBud, heart), g); bud.scale.set(0.7, 1.05, 0.7);
      // rings of curved petals round a spiral heart: upright inside, opening wider ring by ring
      [[4, 0.02, 0.1, 0.8, heart], [6, 0.042, 0.35, 1.05, m], [8, 0.066, 0.75, 1.25, m]].forEach(([n, r, tilt, sc, mat], ring) => {
        for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + ring * 0.55; const p = add(new THREE.Mesh(G.rosePetal, mat), g); p.rotation.order = 'YXZ'; p.position.set(Math.sin(a) * r, -0.005 - ring * 0.01, Math.cos(a) * r); p.rotation.set(tilt, a, 0); p.scale.setScalar(sc); }
      });
    } else if (type === 'tulip') { add(new THREE.Mesh(G.tulip, m), g); }
    else if (type === 'daisy') { for (let k = 0; k < 16; k++) { const p = add(new THREE.Mesh(G.daisyPetal, m), g); p.rotation.y = (k / 16) * Math.PI * 2; p.rotation.z = 0.12; } add(new THREE.Mesh(G.daisyHeart, yellow), g); }
    else add(new THREE.Mesh(G.round, m), g);
    return g;
  }
  // a fan of folded notes (money bouquet) and a snack pack (snack bouquet)
  function makeTreat(kind, i, item) {
    const g = new THREE.Group();
    if (kind === 'money') {
      const t = svgTex(`money${st.local}`, moneySvg(st.local), 256, 256);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshStandardMaterial({ map: t, transparent: true, side: THREE.DoubleSide, roughness: 0.7, alphaTest: 0.05 }));
      p.position.y = 0.12; add(p, g);
    } else {
      const k = snackKey(item?.snack, i, st.local);
      const t = svgTex(`snack${k}`, snackSvg(k), 200, 240);
      const geo = new THREE.BoxGeometry(0.26, 0.32, 0.07, 6, 6, 2), pos = geo.attributes.position, v = new THREE.Vector3();
      for (let j = 0; j < pos.count; j++) { v.fromBufferAttribute(pos, j); const puff = (1 - (v.x / 0.13) ** 2) * (1 - (v.y / 0.16) ** 2); pos.setZ(j, v.z * (0.4 + puff * 1.4)); }
      geo.computeVertexNormals();
      const front = new THREE.MeshPhysicalMaterial({ map: t, transparent: true, roughness: 0.25, clearcoat: 0.8 });
      const pack = new THREE.Mesh(geo, [new THREE.MeshStandardMaterial({ color: '#ddd' }), new THREE.MeshStandardMaterial({ color: '#ddd' }), new THREE.MeshStandardMaterial({ color: '#ddd' }), new THREE.MeshStandardMaterial({ color: '#ddd' }), front, front]);
      pack.material[0].visible = pack.material[1].visible = pack.material[2].visible = pack.material[3].visible = false;
      pack.position.y = 0.14; add(pack, g);
    }
    return g;
  }

  // ---------- foliage between the flowers ----------
  const leafGeo = (kind) => tex.once(`leafgeo${kind}`, () => {
    const s = new THREE.Shape();
    if (kind === 'ivy') { s.moveTo(0, 0); s.bezierCurveTo(-0.07, 0.02, -0.08, 0.09, -0.03, 0.1); s.lineTo(0, 0.14); s.lineTo(0.03, 0.1); s.bezierCurveTo(0.08, 0.09, 0.07, 0.02, 0, 0); }
    else { const w = kind === 'olive' ? 0.018 : kind === 'ruscus' ? 0.035 : 0.05, l = kind === 'olive' ? 0.16 : kind === 'ruscus' ? 0.1 : 0.2; s.moveTo(0, 0); s.quadraticCurveTo(w * 1.6, l * 0.45, 0, l); s.quadraticCurveTo(-w * 1.6, l * 0.45, 0, 0); }
    const g = new THREE.ShapeGeometry(s, 8); const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, -Math.abs(pos.getX(i)) * 0.6); // a gentle fold along the middle vein
    g.computeVertexNormals();
    return g;
  });
  const greenMat = { leaf: '#3E7D3A', fern: '#4C8C35', ruscus: '#356B30', olive: '#8FA88C', ivy: '#2F5E2C' };
  function foliage(group, center, R, count) {
    const kind = st.greens;
    if (kind === 'none') return;
    const mat = new THREE.MeshStandardMaterial({ color: greenMat[kind] || '#3E7D3A', roughness: 0.6, side: THREE.DoubleSide });
    seed = 41;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + rnd() * 0.2;
      const stem = new THREE.Group();
      stem.position.set(center.x + Math.sin(a) * R * 0.75, center.y - 0.05, center.z + Math.cos(a) * R * 0.75);
      stem.rotation.set(0, a, 0);
      const out = new THREE.Group(); out.rotation.x = 1.0 + rnd() * 0.3; stem.add(out); // lean outwards
      const leaves = kind === 'fern' ? 9 : kind === 'leaf' ? 3 : 6;
      for (let j = 0; j < leaves; j++) {
        const lf = new THREE.Mesh(leafGeo(kind === 'fern' ? 'olive' : kind), mat);
        const along = 0.05 + j * (kind === 'fern' ? 0.035 : 0.06);
        lf.position.set(0, along, 0);
        lf.rotation.set(0, 0, (j % 2 ? 1 : -1) * (kind === 'leaf' ? 0.35 : 0.9));
        lf.scale.setScalar(kind === 'fern' ? 0.8 - j * 0.05 : 1);
        lf.castShadow = true; out.add(lf);
      }
      group.add(stem);
    }
  }

  // ---------- the wrap / box / basket / stems ----------
  const holder = new THREE.Group(); root.add(holder);
  const dome = { y: 1.75, r: 0.78 };
  // the country's motif (kawung, Thai gold, banig, mai blossoms) printed over a colour; none without a country
  function addMotif(m, color, rx = 3, ry = 2) {
    if (!WRAP_MOTIFS?.[st.local]) return m;
    const svg = `<svg viewBox="0 0 280 280"><defs>${motifPattern(st.local, 'm')}</defs><rect width="280" height="280" fill="${color}"/><rect width="280" height="280" fill="url(#m)"/></svg>`;
    m.map = svgTex(`wrapmotif${st.local}${color}${rx}x${ry}`, svg, 512, 512, false); m.color.set('#ffffff');
    m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.map.repeat.set(rx, ry);
    return m;
  }
  function paperMat(color, motif) {
    const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.78, sheen: 0.4, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide, bumpMap: tex.streaks(), bumpScale: 0.004 });
    return motif ? addMotif(m, color) : m;
  }
  const crinkle = (g, top) => { const pos = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const t = Math.max(0, (v.y - top * 0.7) / (top * 0.3)); const a = Math.atan2(v.z, v.x); const k = 1 + t * 0.06 * Math.sin(a * 9); pos.setXYZ(i, v.x * k, v.y + t * 0.05 * Math.sin(a * 6), v.z * k); } g.computeVertexNormals(); return g; };
  function bow(color, at, scale = 1) {
    const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, sheen: 1, sheenColor: new THREE.Color('#ffffff'), clearcoat: 0.3, side: THREE.DoubleSide });
    const g = new THREE.Group();
    for (const s of [-1, 1]) {
      const loop = add(new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 10, 28), m), g); loop.scale.set(1.3, 0.75, 0.5); loop.position.x = s * 0.1; loop.rotation.z = s * 0.25;
      const tail = add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.008), m), g); tail.position.set(s * 0.05, -0.15, 0.01); tail.rotation.z = s * 0.3;
    }
    add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), m), g);
    g.position.copy(at); g.scale.setScalar(scale);
    holder.add(g);
    return m;
  }
  function buildHolder() {
    holder.clear();
    const w = WRAPS[st.wrap] || WRAPS.strawberry;
    const ribbon = ACCENTS[st.accent] && st.accent !== 'auto' ? ACCENTS[st.accent].color : w.bow;
    const s = st.shape;
    if (s === 'box') {
      const boxM = new THREE.MeshPhysicalMaterial({ color: w.back, roughness: 0.45, clearcoat: 0.5 });
      // the box's side is printed with the country's motif (the lid and top stay plain)
      const sideM = addMotif(new THREE.MeshPhysicalMaterial({ color: w.back, roughness: 0.45, clearcoat: 0.5 }), w.back, 6, 1.4);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.85, 64), [sideM, boxM, boxM]), holder).position.y = 0.425;
      const lid = add(new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 64), [sideM, boxM, boxM]), holder); lid.position.set(0.15, 0.4, -0.95); lid.rotation.x = -1.2;
      const band = add(new THREE.Mesh(new THREE.TorusGeometry(0.855, 0.03, 8, 80), new THREE.MeshPhysicalMaterial({ color: ribbon, roughness: 0.35, sheen: 1 })), holder); band.rotation.x = Math.PI / 2; band.position.y = 0.45;
      bow(ribbon, new THREE.Vector3(0.45, 0.55, 0.72), 1);
      Object.assign(dome, { y: 1.02, r: 0.8, flat: 0.45 });
    } else if (s === 'basket') {
      const weave = tex.once('weave', () => tex.canvas(256, 256, (g, W, H) => { g.fillStyle = '#B8874F'; g.fillRect(0, 0, W, H); for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 32) { g.fillStyle = (x / 32 + y / 16) % 2 ? '#9C6E3C' : '#CFA068'; g.fillRect(x, y, 30, 14); } }));
      weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(6, 2);
      const bm = new THREE.MeshStandardMaterial({ map: weave, roughness: 0.9 });
      add(new THREE.Mesh(lathe([[0, 0], [0.62, 0], [0.92, 0.7], [0.95, 0.74], [0, 0.74]]), bm), holder);
      const handle = add(new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.035, 10, 60, Math.PI), bm), holder); handle.position.y = 0.72; handle.position.z = -0.25;
      bow(ribbon, new THREE.Vector3(-0.78, 0.95, -0.2), 0.9);
      // with a country: a cloth in its motif lines the basket and folds over the rim
      if (WRAP_MOTIFS?.[st.local]) {
        const cloth = crinkle(lathe([[0.86, 0.5], [0.97, 0.74], [1.0, 0.8], [0.9, 0.84]], 64), 0.84);
        add(new THREE.Mesh(cloth, addMotif(new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), w.front, 8, 1)), holder);
      }
      Object.assign(dome, { y: 0.98, r: 0.82, flat: 0.45 });
    } else if (s === 'tied') {
      const stemM = new THREE.MeshStandardMaterial({ color: '#5E8F48', roughness: 0.7 });
      seed = 9; for (let k = 0; k < 14; k++) { const a = rnd() * Math.PI * 2, r = rnd() * 0.08; const c = add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.25, 6), stemM), holder); c.position.set(Math.sin(a) * r, 0.62, Math.cos(a) * r); c.rotation.set(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12); }
      const collar = add(new THREE.Mesh(crinkle(lathe([[0.1, 0.75], [0.45, 1.25], [0.52, 1.35]], 48), 1.35), paperMat(w.back, true)), holder); collar.receiveShadow = false;
      add(new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.03, 8, 30), new THREE.MeshPhysicalMaterial({ color: ribbon, roughness: 0.35, sheen: 1 })), holder).rotation.x = Math.PI / 2;
      holder.children[holder.children.length - 1].position.y = 0.62;
      bow(ribbon, new THREE.Vector3(0, 0.62, 0.12), 0.9);
      void collar;
      Object.assign(dome, { y: 1.42, r: 0.72, flat: 0.75 });
    } else {
      // the soft wrap (also money and snack bouquets): a tall back sheet and a lower front sheet round the cone
      const back = crinkle(lathe([[0.1, 0.2], [0.55, 1.1], [1.0, 1.95]], 64), 1.95);
      add(new THREE.Mesh(back, paperMat(w.back, true)), holder).receiveShadow = false; // the motif on all the paper (2026-12-04)
      const front = crinkle(lathe([[0.13, 0.18], [0.6, 0.95], [0.98, 1.58]], 64, -Math.PI * 0.62, Math.PI * 1.24), 1.58);
      add(new THREE.Mesh(front, paperMat(w.front, true)), holder).receiveShadow = false;
      const band = add(new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.035, 8, 40), new THREE.MeshPhysicalMaterial({ color: ribbon, roughness: 0.35, sheen: 1 })), holder); band.rotation.x = Math.PI / 2; band.position.y = 0.55;
      bow(ribbon, new THREE.Vector3(0, 0.56, 0.4), 1.25);
      Object.assign(dome, { y: 2.0, r: 0.86, flat: 0.5 });
    }
    buildTag(w);
  }

  // ---------- the name on a kraft tag hanging from the ribbon ----------
  const tag = new THREE.Group(); root.add(tag);
  function buildTag(w) {
    tag.clear();
    if (!st.name) return;
    const fam = (NAME_FONTS[st.font] || NAME_FONTS.script).css;
    const font = `${fam.fontStyle === 'italic' ? 'italic ' : ''}${fam.fontWeight} ${st.name.length > 12 ? 64 : 92}px ${fam.fontFamily}`;
    const draw = () => {
      tag.clear();
      const card = tex.canvas(512, 220, (g, W, H) => { g.fillStyle = '#F3E6CC'; g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 26); g.fill(); g.strokeStyle = 'rgba(120,80,40,.35)'; g.lineWidth = 4; g.stroke(); g.fillStyle = '#B78B57'; g.beginPath(); g.arc(46, H / 2, 12, 0, 7); g.fill(); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = w.text; g.fillText(st.name.slice(0, 24), W / 2 + 18, H / 2 + 4); });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.27), new THREE.MeshStandardMaterial({ map: card, roughness: 0.85, side: THREE.DoubleSide }));
      p.castShadow = true;
      const y = st.shape === 'box' ? 0.3 : st.shape === 'basket' ? 0.35 : st.shape === 'tied' ? 0.38 : 0.42;
      const z = st.shape === 'box' ? 0.87 : st.shape === 'basket' ? 0.86 : st.shape === 'tied' ? 0.2 : 0.42;
      p.position.set(0.04, y, z); p.rotation.set(-0.12, 0, -0.08);
      tag.add(p);
      redraw?.();
    };
    draw();
    tex.fontReady(font).then(draw);
  }

  // ---------- the items ----------
  const items = new THREE.Group(); root.add(items);
  const greensGroup = new THREE.Group(); root.add(greensGroup);
  const topperGroup = new THREE.Group(); root.add(topperGroup);
  let list = []; // { g, bloom, bud, kind, hex, anchor, s }
  const anchors = []; // one array, refilled in place: gl.js keeps it, so a rebuild (new style, flowers, greens) moves the buttons too
  let layout = { n: 0, spots: 0, styles: [], colors: [] };
  function spots(total) {
    // a dome of flowers, all on the half the camera sees (the back half is folded to the front): a spiral over a spherical cap, messages spread (seeded shuffle)
    const out = [];
    const ga = Math.PI * (3 - Math.sqrt(5));
    const R = dome.r * (total > 20 ? 1.08 : 1);
    for (let i = 0; i < total; i++) {
      const t = total === 1 ? 0 : i / (total - 1);
      const polar = Math.sqrt(t) * 1.15; // 0 = the top of the dome
      const a = i * ga + 0.6;
      const x = Math.sin(polar) * Math.sin(a) * R, z = Math.sin(polar) * Math.abs(Math.cos(a)) * R * 0.85 + 0.12, y = dome.y + Math.cos(polar) * R * (dome.flat || 0.7) - R * 0.25;
      out.push({ x, y, z, polar, a });
    }
    seed = 11 + total;
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
  function buildItems() {
    items.clear(); greensGroup.clear();
    const total = Math.min(MAX, Math.max(layout.n, layout.spots));
    const size = 1.35 * (total <= 3 ? 1.9 : total <= 7 ? 1.4 : total <= 12 ? 1.35 : total <= 20 ? 1.15 : total <= 30 ? 0.98 : 0.86);
    const sp = spots(Math.max(total, 1));
    const kind = treat();
    list = [];
    for (let i = 0; i < total; i++) {
      const p = sp[i];
      const style = layout.styles[i] || {};
      const hex = ITEM_COLORS[style.color]?.hex || layout.colors[i] || colorFor(i);
      const type = FLOWER_TYPES[style.type] ? style.type : st.pattern;
      const g = new THREE.Group();
      g.position.set(p.x, p.y, p.z);
      // face outwards from the dome's middle and a little to the camera
      g.lookAt(new THREE.Vector3(p.x * 2.2, p.y + 1.6, p.z * 2.2 + 1.2));
      g.rotateX(Math.PI / 2);
      const bloom = kind ? makeTreat(kind, i, style) : makeBloom(type, hex);
      const bud = new THREE.Mesh(G.bud, budMat); bud.castShadow = true;
      g.add(bloom, bud);
      g.scale.setScalar(size);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 5), budMat); stem.position.y = -0.25; g.add(stem);
      const anchor = new THREE.Object3D(); anchor.position.y = 0.06; g.add(anchor);
      items.add(g);
      list.push({ g, bloom, bud, kind, hex, anchor, size, lit: null });
    }
    foliage(greensGroup, new THREE.Vector3(0, dome.y - dome.r * 0.25, 0.12), dome.r * 1.05, Math.round(10 + total * 0.4));
    buildTopper();
    anchors.length = 0;
    anchors.push(...list.map((x) => x.anchor));
    return anchors;
  }
  function buildTopper() {
    topperGroup.clear();
    const t = TOPPERS[st.topper];
    if (!t?.emoji) return;
    const tx = tex.text(t.emoji, { font: '180px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif', color: '#000', shadow: null, w: 256, h: 256 });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx.texture, transparent: true }));
    sp.scale.set(0.42, 0.42, 1); sp.position.set(-dome.r * 0.78, dome.y + 0.18, 0.45);
    const pick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 6), new THREE.MeshStandardMaterial({ color: '#C8B08A' }));
    pick.position.set(-dome.r * 0.7, dome.y - 0.1, 0.35); pick.rotation.z = 0.3;
    topperGroup.add(pick, sp);
  }

  const light = new THREE.PointLight(0xffe2c0, 0, 6, 2);
  light.position.set(0, 2.6, 1.4);
  root.add(light);

  buildHolder();
  return {
    view: { fov: 30, position: [0, 2.15, 6.6], target: [0, 1.22, 0] },
    set(name, args) {
      const [a, b] = args;
      if (name === 'setFlavor') { st.wrap = WRAPS[a] ? a : 'strawberry'; buildHolder(); }
      else if (name === 'setShape') { st.shape = SHAPES[a] ? a : 'classic'; buildHolder(); buildItems(); }
      else if (name === 'setAccent') { st.accent = a; buildHolder(); }
      else if (name === 'setPattern') { st.pattern = PATTERNS[a] ? a : 'round'; buildItems(); }
      else if (name === 'setTopper') { st.topper = a; buildTopper(); }
      else if (name === 'setGreens') { st.greens = a; buildItems(); }
      else if (name === 'setLocal') { st.local = a; buildHolder(); if (treat()) buildItems(); }
      else if (name === 'setName') { st.name = a || ''; buildTag(WRAPS[st.wrap]); }
      else if (name === 'setFont') { st.font = a; buildTag(WRAPS[st.wrap]); }
      else if (name === 'setFlowerStyle') { layout.styles[a] = b; const old = list[a]; buildItems(); if (old && list[a]) list[a].lit = null; }
    },
    items(n, o = {}) {
      layout = { n, spots: o.spots ?? n, styles: (o.flowers || []).slice(), colors: o.colors || [] };
      return buildItems();
    },
    sync(states) {
      let lit = 0;
      states.forEach((s, i) => {
        const it = list[i];
        if (!it) return;
        it.g.visible = !s.hidden;
        const open = s.lit && !s.spot;
        it.bloom.visible = open || false;
        it.bud.visible = !open;
        const k = (s.active ? 1.18 : 1) * (1 + (s.speaking ? s.lvl * 0.25 : 0));
        it.bloom.scale.setScalar(k);
        if (open) lit++;
      });
      light.intensity = Math.min(10, lit * 0.6);
    },
    event() {},
    tick() { return false; }
  };
}
