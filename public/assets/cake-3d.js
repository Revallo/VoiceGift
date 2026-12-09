// The cake in real 3D (2026-12-03): the approved prototype (docs/superpowers/specs/2026-12-03-cake-prototype.html) made
// to follow every option of cake.js. Drawn by gl.js over the 2D cake's logic (contract at the top of gl.js).
// Shapes: two tiers, drip, three tiers, square sheet, naked, rainbow, ruffles, dome, stripes, rosettes, pearl tiers,
// giant cupcake, pancakes. Candles: one per voice, only the visible group of six (the others are `hidden`).
import { FLAVORS, ACCENTS, TOPPERS, CANDLES_PER_PAGE } from './cake.js';
import { NAME_FONTS } from './stage.js';
import { colorFor } from './common.js';

const STAND_TOP = 0.47;
const RAINBOW = ['#E8484F', '#F59A2F', '#F6D04D', '#5DBB63', '#4D8FE0', '#9466D6'];
const SPRINKLES = ['#F6B93B', '#5CC8A8', '#FF6FA3', '#6FB7FF', '#FF7A3D', '#FFFFFF'];
const FLAME_TINT = { classic: '#ffffff', blue: '#7FC4FF', pink: '#FF9AD0', green: '#8DFFAE', purple: '#C39BFF', ice: '#DDF6FF' };

export function model({ THREE, root, opts, tex, redraw }) {
  const st = {
    flavor: FLAVORS[opts.flavor] ? opts.flavor : 'strawberry', shape: opts.shape || 'classic', accent: opts.accent || 'auto',
    pattern: opts.pattern || 'none', topper: opts.topper || 'none', age: opts.age || 0, name: opts.name || '', font: opts.font || 'script', local: opts.local || ''
  };
  const lathe = (pts, seg = 96) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(Math.max(x, 0.0005), y)), seg);
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const mix = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);

  // ---------- shared shapes ----------
  function tierGeo(r, h, round = 0.045) {
    const p = [[0, 0], [r - 0.02, 0]];
    for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * (Math.PI / 2); p.push([r - 0.02 + 0.02 * Math.cos(a), 0.02 + 0.02 * Math.sin(a)]); }
    for (let i = 0; i <= 10; i++) { const a = (i / 10) * (Math.PI / 2); p.push([r - round + round * Math.cos(a), h - round + round * Math.sin(a)]); }
    p.push([0, h]);
    return lathe(p);
  }
  // a piped star-tip swirl: a teardrop turned, its ridges twisting as they rise
  const ROSETTE = (() => {
    const p = [];
    for (let i = 0; i <= 28; i++) { const t = i / 28; p.push([0.085 * Math.pow(1 - t, 0.75) * (0.75 + 0.45 * Math.sin(t * Math.PI * 0.9)), t * 0.17]); }
    const g = lathe(p, 48), pos = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const a = Math.atan2(v.z, v.x), k = 1 + 0.17 * Math.cos(8 * a + v.y * 38); pos.setXYZ(i, v.x * k, v.y, v.z * k); }
    g.computeVertexNormals();
    return g;
  })();
  const PEARL = new THREE.SphereGeometry(0.036, 16, 12);
  const BERRY = (() => { const p = []; for (let i = 0; i <= 20; i++) { const t = i / 20; p.push([0.082 * Math.pow(Math.sin(Math.PI * (0.32 + 0.68 * t)), 0.85), t * 0.2]); } return lathe(p, 32); })();
  const stripeTex = (colors, w = 64, h = 256, step = 36, slant = 28) => tex.once(`stripe${colors.join()}${slant}`, () => tex.canvas(w, h, (g) => {
    g.fillStyle = colors[0]; g.fillRect(0, 0, w, h);
    for (let y = -w, k = 0; y < h + w; y += step, k++) { g.fillStyle = colors[1 + (k % (colors.length - 1))]; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y - slant); g.lineTo(w, y - slant + step * 0.45); g.lineTo(0, y + step * 0.45); g.fill(); }
  }));

  // ---------- materials (rebuilt when the flavour / cream changes) ----------
  const china = new THREE.MeshPhysicalMaterial({ color: '#F7F4EF', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 });
  let mats = {};
  function makeMats() {
    const f = FLAVORS[st.flavor] || FLAVORS.strawberry;
    const cream = ACCENTS[st.accent] && st.accent !== 'auto' ? ACCENTS[st.accent].color : f.frost;
    const darkFlavor = ['chocolate', 'blackforest'].includes(st.flavor);
    mats = {
      body: new THREE.MeshPhysicalMaterial({ color: f.b1, roughness: 0.62, sheen: 0.6, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.5, bumpMap: tex.streaks(), bumpScale: 0.012 }),
      top: new THREE.MeshPhysicalMaterial({ color: f.top2 || f.frost, roughness: 0.6, sheen: 0.5, sheenColor: new THREE.Color('#ffffff') }),
      pipe: new THREE.MeshPhysicalMaterial({ color: cream, roughness: 0.55, sheen: 0.5, sheenColor: new THREE.Color('#ffffff') }),
      sponge: new THREE.MeshStandardMaterial({ color: darkFlavor ? '#4A2A1C' : mix(f.b1, '#E8C48E', 0.55), roughness: 0.95 }),
      gan: new THREE.MeshPhysicalMaterial({ color: darkFlavor ? '#F3E7D4' : '#24100A', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }),
      text: f.text
    };
  }

  const cake = new THREE.Group();
  root.add(cake);
  const stand = new THREE.Mesh(lathe([[0, 0], [0.7, 0], [0.72, 0.03], [0.6, 0.06], [0.2, 0.12], [0.15, 0.32], [0.2, 0.4], [1.32, 0.43], [1.36, 0.46], [1.3, 0.48], [0, 0.47]]), china);
  stand.castShadow = stand.receiveShadow = true;
  root.add(stand);
  const mat = new THREE.Group(); // the country's mat under the stand
  root.add(mat);
  let top = { y: 1.6, r: 0.6 }, bottom = { y: STAND_TOP, r: 1, h: 0.6 }, front = null; // where candles, the topper and the name go

  const add = (mesh, parent = cake) => { mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const ring = (geo, material, r, y, n, s = 1, twist = 3) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.2; const m = add(new THREE.Mesh(geo, material)); m.position.set(Math.sin(a) * r, y, Math.cos(a) * r); m.scale.setScalar(s); m.rotation.y = a * twist; } };
  const pearls = (r, y, material = mats.pipe, size = 1) => {
    const n = Math.round((2 * Math.PI * r) / (0.075 * size));
    const im = new THREE.InstancedMesh(PEARL, material, n), mx = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; mx.compose(new THREE.Vector3(Math.sin(a) * (r + 0.005), y, Math.cos(a) * (r + 0.005)), new THREE.Quaternion(), new THREE.Vector3(size, size, size)); im.setMatrixAt(i, mx); }
    add(im);
  };
  const drip = (r, y, n = 26) => {
    add(new THREE.Mesh(lathe([[0, y + 0.014], [r - 0.03, y + 0.016], [r + 0.006, y + 0.002], [r + 0.018, y - 0.03], [r + 0.012, y - 0.06], [r - 0.02, y - 0.07]]), mats.gan));
    seed = 11;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.1, len = 0.06 + rnd() * rnd() * 0.3, w = 0.022 + rnd() * 0.012;
      const d = add(new THREE.Mesh(new THREE.CapsuleGeometry(w, len, 6, 10), mats.gan));
      d.position.set(Math.sin(a) * (r - 0.004), y - 0.02 - len / 2, Math.cos(a) * (r - 0.004)); d.scale.set(1, 1, 0.7); d.rotation.y = a;
      const b = add(new THREE.Mesh(new THREE.SphereGeometry(w * 1.18, 14, 10), mats.gan));
      b.position.set(Math.sin(a) * (r - 0.002), y - 0.02 - len - w * 0.2, Math.cos(a) * (r - 0.002)); b.scale.set(1, 1.1, 0.75); b.rotation.y = a;
    }
  };
  // a round tier, dressed for the shape
  function tier(r, h, y, kind) {
    if (kind === 'naked' || kind === 'rainbow') {
      // layers you can see: sponge (or rainbow sponge) and thin cream between, a rough scraped side
      const layers = kind === 'rainbow' ? RAINBOW.length : 3;
      const lh = (h - 0.02 * (layers - 1)) / layers;
      for (let k = 0; k < layers; k++) {
        const sm = kind === 'rainbow' ? new THREE.MeshStandardMaterial({ color: RAINBOW[k], roughness: 0.9 }) : mats.sponge;
        add(new THREE.Mesh(tierGeo(r, lh, 0.012), sm)).position.y = y + k * (lh + 0.02);
        if (k < layers - 1) add(new THREE.Mesh(tierGeo(r - 0.012, 0.022, 0.008), mats.pipe)).position.y = y + k * (lh + 0.02) + lh - 0.002;
      }
      const cap = add(new THREE.Mesh(tierGeo(r - 0.01, 0.04, 0.02), mats.pipe)); cap.position.y = y + h - 0.035;
      return;
    }
    let geo = tierGeo(r, h);
    let m = mats.body;
    if (kind === 'ruffle') {
      geo = tierGeo(r, h); const pos = geo.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const rr = Math.hypot(v.x, v.z); if (rr > r * 0.9 && v.y > 0.02 && v.y < h - 0.03) { const a = Math.atan2(v.z, v.x); const k = 1 + 0.035 * Math.abs(Math.sin(v.y * 34)) + 0.012 * Math.sin(a * 22); pos.setXYZ(i, v.x * k, v.y, v.z * k); } }
      geo.computeVertexNormals();
    }
    if (kind === 'stripe') m = new THREE.MeshPhysicalMaterial({ map: tex.once(`vstripe${st.flavor}`, () => tex.canvas(512, 64, (g, w, hh) => { g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, hh); g.fillStyle = FLAVORS[st.flavor].b1; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 16, hh); })), roughness: 0.6, sheen: 0.5, sheenColor: new THREE.Color('#fff') });
    const mesh = add(new THREE.Mesh(geo, m)); mesh.position.y = y;
    pearls(r, y + 0.03);
    if (kind === 'pearl') for (const k of [0.84, 0.94]) pearls(r, y + h * k, mats.pipe, 0.7); // above the name
    if (kind === 'rosette') {
      const rows = Math.max(2, Math.round(h / 0.17));
      for (let k = 0; k < rows; k++) { const n = Math.round((2 * Math.PI * r) / 0.16); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + (k % 2) * (Math.PI / n); const ro = add(new THREE.Mesh(ROSETTE, mats.pipe)); ro.position.set(Math.sin(a) * (r - 0.02), y + 0.05 + k * (h - 0.05) / rows, Math.cos(a) * (r - 0.02)); ro.rotation.set(Math.PI / 2, 0, -a); ro.rotation.order = 'YXZ'; ro.rotation.y = a; ro.rotation.x = Math.PI / 2; ro.scale.setScalar(0.85); } }
    }
  }

  // ---------- the cake ----------
  function buildCake() {
    for (const c of [...cake.children]) { cake.remove(c); c.geometry && c.geometry !== ROSETTE && c.geometry !== PEARL && c.geometry !== BERRY && c.geometry.dispose?.(); }
    makeMats();
    const s = st.shape;
    let y = STAND_TOP;
    stand.visible = true;
    front = null;
    if (s === 'sheet') {
      const w = 1.75, d = 1.15, h = 0.55, rr = 0.06;
      const shape = new THREE.Shape(); const x0 = -w / 2, z0 = -d / 2;
      shape.moveTo(x0 + rr, z0); shape.lineTo(x0 + w - rr, z0); shape.quadraticCurveTo(x0 + w, z0, x0 + w, z0 + rr); shape.lineTo(x0 + w, z0 + d - rr); shape.quadraticCurveTo(x0 + w, z0 + d, x0 + w - rr, z0 + d); shape.lineTo(x0 + rr, z0 + d); shape.quadraticCurveTo(x0, z0 + d, x0, z0 + d - rr); shape.lineTo(x0, z0 + rr); shape.quadraticCurveTo(x0, z0, x0 + rr, z0);
      const g = new THREE.ExtrudeGeometry(shape, { depth: h - 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 4, curveSegments: 8 });
      g.rotateX(-Math.PI / 2); g.translate(0, 0.03, 0);
      const Y = STAND_TOP; // on the stand, like the round cakes
      const board = add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.22, 0.05, d + 0.22), new THREE.MeshPhysicalMaterial({ color: '#E9D9B8', roughness: 0.5, metalness: 0.4 }))); board.position.y = Y + 0.025;
      const m = add(new THREE.Mesh(g, mats.body)); m.position.y = Y + 0.05;
      for (const [px, pz, len, rotY] of [[0, d / 2, w, 0], [0, -d / 2, w, 0], [w / 2, 0, d, Math.PI / 2], [-w / 2, 0, d, Math.PI / 2]]) { const n = Math.round(len / 0.075); for (let i = 0; i < n; i++) { const u = -len / 2 + (i + 0.5) * (len / n); const p = add(new THREE.Mesh(PEARL, mats.pipe)); p.position.set(rotY ? px : u, Y + 0.08, rotY ? u : pz); } }
      for (let i = 0; i < 6; i++) { const ro = add(new THREE.Mesh(ROSETTE, mats.pipe)); ro.position.set(-w / 2 + 0.12, Y + h + 0.05, -d / 2 + 0.12 + i * (d - 0.24) / 5); ro.position.x = i % 2 ? w / 2 - 0.12 : -w / 2 + 0.12; ro.position.z = -d / 2 + 0.15 + Math.floor(i / 2) * ((d - 0.3) / 2); }
      top = { y: Y + h + 0.05, r: 0.55 }; bottom = { y: Y + 0.05, r: d / 2, h, flat: true, w };
    } else if (s === 'dome') {
      const p = []; for (let i = 0; i <= 24; i++) { const a = (i / 24) * (Math.PI / 2); p.push([1.0 * Math.cos(a), 0.92 * Math.sin(a)]); }
      p.unshift([0, 0]);
      add(new THREE.Mesh(lathe(p), mats.body)).position.y = y;
      pearls(1.0, y + 0.03);
      ring(ROSETTE, mats.pipe, 0.42, y + 0.8, 10, 0.75);
      top = { y: y + 0.9, r: 0.3 }; bottom = { y, r: 1.0, h: 0.6, dome: true };
    } else if (s === 'cupcake') {
      const wrapP = [[0, 0], [0.6, 0], [0.82, 0.62], [0.8, 0.64], [0, 0.64]];
      const wg = lathe(wrapP, 96), pos = wg.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const rr = Math.hypot(v.x, v.z); if (rr > 0.55) { const a = Math.atan2(v.z, v.x), k = 1 + 0.035 * Math.cos(a * 28); pos.setXYZ(i, v.x * k, v.y, v.z * k); } }
      wg.computeVertexNormals();
      add(new THREE.Mesh(wg, new THREE.MeshPhysicalMaterial({ color: FLAVORS[st.flavor].b1, roughness: 0.45, clearcoat: 0.4 }))).position.y = y;
      const swirl = add(new THREE.Mesh(ROSETTE, mats.pipe)); swirl.position.y = y + 0.6; swirl.scale.set(10.2, 6.6, 10.2);
      top = { y: y + 1.6, r: 0.25 }; bottom = { y, r: 0.82, h: 0.62, wrapper: true };
    } else if (s === 'pancake') {
      const cakeM = new THREE.MeshStandardMaterial({ color: '#D79A55', roughness: 0.75 });
      const edgeM = new THREE.MeshStandardMaterial({ color: '#A8652C', roughness: 0.85 });
      for (let k = 0; k < 6; k++) { const m = add(new THREE.Mesh(tierGeo(0.95 - (k % 2) * 0.02, 0.11, 0.05), k % 2 ? cakeM : edgeM)); m.position.y = y + k * 0.105; m.rotation.y = k; }
      const syrup = new THREE.MeshPhysicalMaterial({ color: '#7A3B0C', roughness: 0.08, clearcoat: 1, transmission: 0.2, thickness: 0.2 });
      const sy = y + 6 * 0.105;
      add(new THREE.Mesh(lathe([[0, sy + 0.012], [0.8, sy + 0.01], [0.93, sy - 0.02], [0.9, sy - 0.05], [0, sy - 0.04]]), syrup));
      const butter = add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.22), new THREE.MeshStandardMaterial({ color: '#F6E39A', roughness: 0.4 }))); butter.position.set(0.05, sy + 0.07, 0.05); butter.rotation.y = 0.5;
      ring(BERRY, new THREE.MeshPhysicalMaterial({ color: '#C3122B', roughness: 0.32, clearcoat: 0.8 }), 0.62, sy, 6, 1.1, 1);
      top = { y: sy + 0.01, r: 0.45 }; bottom = { y, r: 0.95, h: 0.6, pancake: true };
    } else {
      // round tiers: two, three (tower) or the classic with a drip
      const tiers = s === 'tower' ? [[1.0, 0.5], [0.76, 0.42], [0.52, 0.38]] : [[1.0, 0.62], [0.68, 0.5]];
      tiers.forEach(([r, h], k) => {
        tier(r, h, y, s);
        if (k === 0) bottom = { y, r, h };
        if (k < tiers.length - 1 && !['naked', 'rainbow', 'rosette'].includes(s)) ring(ROSETTE, mats.pipe, r - 0.12, y + h - 0.01, Math.round(r * 18), 0.95);
        y += h;
        top = { y, r };
      });
      if (s === 'drip') drip(top.r, top.y);
      if (['classic', 'drip', 'pearl', 'tower', 'stripe', 'ruffle'].includes(s)) ring(ROSETTE, mats.pipe, top.r - 0.13, top.y + (s === 'drip' ? 0.012 : 0) - 0.01, Math.round(top.r * 15), 0.85);
      if (s === 'naked') { // fresh berries on a naked cake, pressed into the top cream
        const red = new THREE.MeshPhysicalMaterial({ color: '#C3122B', roughness: 0.32, clearcoat: 0.8 });
        seed = 5; for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; const b = add(new THREE.Mesh(BERRY, red)); b.position.set(Math.sin(a) * (top.r - 0.14), top.y - 0.02, Math.cos(a) * (top.r - 0.14)); b.rotation.set(0.4 + rnd() * 0.3, rnd() * 6, 0); }
      }
    }
    buildName();
    buildPattern();
    buildTopper();
    placeCandles();
  }

  // ---------- the name, piped on the front of the cake ----------
  const nameGroup = new THREE.Group();
  root.add(nameGroup);
  function buildName() {
    nameGroup.clear();
    const text = (st.name || '').slice(0, 40);
    if (!text) return;
    const fam = (NAME_FONTS[st.font] || NAME_FONTS.script).css;
    const size = text.length > 14 ? 90 : 130;
    const font = `${fam.fontStyle === 'italic' ? 'italic ' : ''}${fam.fontWeight} ${size}px ${fam.fontFamily}`;
    const draw = () => {
      nameGroup.clear();
      const t = tex.text(text, { font, color: mats.text, w: 1024, h: 256 });
      const m = new THREE.MeshStandardMaterial({ map: t.texture, transparent: true, roughness: 0.5, depthWrite: false });
      if (bottom.flat) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.42), m); pl.position.set(0, bottom.y + bottom.h * 0.48, bottom.r + 0.035); nameGroup.add(pl); }
      else if (bottom.pancake || bottom.dome) { const pl = new THREE.Mesh(new THREE.CylinderGeometry(bottom.r + 0.01, bottom.r + 0.01, 0.3, 64, 1, true, -0.8, 1.6), m); pl.position.y = bottom.y + (bottom.dome ? 0.25 : 0.34); if (bottom.dome) pl.scale.set(0.97, 1, 0.97); nameGroup.add(pl); }
      else { const rr = bottom.r + (bottom.wrapper ? 0.05 : 0.004); const band = new THREE.Mesh(new THREE.CylinderGeometry(rr, bottom.wrapper ? rr - 0.06 : rr, bottom.wrapper ? 0.3 : Math.min(0.34, bottom.h * 0.55), 96, 1, true, -0.8, 1.6), m); band.position.y = bottom.y + (bottom.wrapper ? 0.34 : bottom.h * 0.5); nameGroup.add(band); }
      redraw?.();
    };
    draw();
    tex.fontReady(font).then(draw);
  }

  // ---------- little decorations around the name (sprinkles, dots, hearts, stars) ----------
  const patternGroup = new THREE.Group();
  root.add(patternGroup);
  function buildPattern() {
    patternGroup.clear();
    if (!st.pattern || st.pattern === 'none' || bottom.flat) return;
    seed = 21;
    const r = bottom.r + 0.012, y0 = bottom.y + 0.1, h = (bottom.h || 0.5) - 0.2;
    const heart = () => { const s = new THREE.Shape(); s.moveTo(0, -0.03); s.bezierCurveTo(-0.05, 0.0, -0.035, 0.04, 0, 0.02); s.bezierCurveTo(0.035, 0.04, 0.05, 0.0, 0, -0.03); return new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: false }); };
    const star = () => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? 0.014 : 0.034; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); } return new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: false }); };
    const geo = st.pattern === 'sprinkles' ? new THREE.CapsuleGeometry(0.008, 0.035, 3, 6) : st.pattern === 'dots' ? new THREE.SphereGeometry(0.02, 10, 8) : st.pattern === 'hearts' ? heart() : star();
    const count = st.pattern === 'sprinkles' ? 70 : 26;
    for (let i = 0; i < count; i++) {
      let a = (rnd() * 2 - 1) * 1.5;
      if (Math.abs(a) < 0.55 && rnd() < 0.85) a = Math.sign(a || 1) * (0.55 + rnd() * 0.9); // keep the middle (the name) clear
      const c = st.pattern === 'hearts' ? '#E8456B' : st.pattern === 'stars' ? '#F2C14E' : SPRINKLES[i % SPRINKLES.length];
      const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.35, clearcoat: 0.6 }));
      const yy = y0 + rnd() * h;
      m.position.set(Math.sin(a) * r, yy, Math.cos(a) * r);
      m.rotation.y = a;
      if (st.pattern === 'sprinkles') m.rotation.z = rnd() * Math.PI;
      m.castShadow = true;
      patternGroup.add(m);
    }
  }

  // ---------- the topper: the age or a figure on a stick ----------
  const topperGroup = new THREE.Group();
  root.add(topperGroup);
  function buildTopper() {
    topperGroup.clear();
    const t = TOPPERS[st.topper];
    if (!t || st.topper === 'none') return;
    const label = t.age ? (st.age ? String(st.age) : '') : t.emoji;
    if (!label) return;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 8), new THREE.MeshStandardMaterial({ color: '#E8D6B0', roughness: 0.6 }));
    stick.position.y = top.y + 0.2; stick.castShadow = true;
    const tx = t.age
      ? tex.text(label, { font: '900 200px Archivo, "Arial Black", sans-serif', color: '#F2C14E', shadow: 'rgba(90,50,10,.7)', w: 512, h: 256 })
      : tex.text(label, { font: '180px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif', color: '#000', shadow: null, w: 256, h: 256 });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx.texture, transparent: true }));
    const hgt = 0.34;
    sp.scale.set(hgt * tx.aspect * (t.age ? 0.7 : 1), hgt, 1);
    sp.position.y = top.y + 0.5 + hgt / 2;
    topperGroup.add(stick, sp);
  }

  // ---------- the mat of the country under the cake (opts.local) ----------
  function buildMat() {
    mat.clear();
    const k = st.local;
    if (!['id', 'th', 'ph', 'vn'].includes(k)) return;
    const t = tex.once(`mat${k}`, () => tex.canvas(512, 512, (g, w, h) => {
      const c = { id: ['#2F7D32', '#4FA34A'], th: ['#5B2A86', '#E2B43A'], ph: ['#D9B27C', '#8C5A2B'], vn: ['#A3161E', '#E2B43A'] }[k];
      g.fillStyle = c[0]; g.fillRect(0, 0, w, h);
      g.strokeStyle = c[1]; g.lineWidth = k === 'ph' ? 10 : 3;
      if (k === 'id') for (let i = 0; i < 40; i++) { g.beginPath(); const a = (i / 40) * Math.PI * 2; g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + Math.cos(a) * w, h / 2 + Math.sin(a) * h); g.stroke(); }
      else if (k === 'ph') { for (let x = 0; x < w; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } g.strokeStyle = '#B07C45'; for (let y = 0; y < h; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }
      else { g.beginPath(); g.arc(w / 2, h / 2, w * 0.47, 0, 7); g.stroke(); g.beginPath(); g.arc(w / 2, h / 2, w * 0.42, 0, 7); g.stroke(); }
    }));
    const cloth = new THREE.Mesh(new THREE.CircleGeometry(1.5, 64), new THREE.MeshStandardMaterial({ map: t, roughness: k === 'vn' ? 0.25 : 0.8, metalness: k === 'vn' ? 0.1 : 0 }));
    cloth.rotation.x = -Math.PI / 2; cloth.position.y = 0.004; cloth.receiveShadow = true;
    mat.add(cloth);
  }

  // ---------- candles ----------
  const candleGroup = new THREE.Group();
  root.add(candleGroup);
  const candles = []; // { g, body, flames[], halo, anchor, smoke, style, color, lit, out, active, t0 }
  const bodyMat = (style, color) => {
    const b = style?.body || 'stripe';
    if (b === 'gold') return tex.once('goldwax', () => new THREE.MeshPhysicalMaterial({ color: '#D4A93A', metalness: 1, roughness: 0.25 }));
    const map = b === 'plain' ? null : b === 'dots' ? tex.once(`dots${color}`, () => tex.canvas(64, 128, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; for (let y = 6; y < h; y += 14) for (let x = (y / 14) % 2 ? 6 : 16; x < w; x += 20) { g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill(); } }))
      : b === 'swirl' ? stripeTex([color, '#FFFFFF', '#FFD86B'], 64, 256, 24, 30) : b === 'tall' ? stripeTex([color, '#FFFFFF'], 64, 256, 22, 0) : b === 'chunky' ? stripeTex([color, mix(color, '#ffffff', 0.35).getStyle()], 64, 256, 40, 0) : stripeTex(['#FFF6EA', color]);
    return new THREE.MeshPhysicalMaterial({ color: map ? '#ffffff' : color, map, roughness: 0.45, clearcoat: 0.3 });
  };
  const flameTex = (shape) => shape === 'heart' || shape === 'star' ? tex.once(`flame${shape}`, () => tex.canvas(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); grd.addColorStop(0, 'rgba(255,255,240,1)'); grd.addColorStop(0.5, 'rgba(255,200,90,.9)'); grd.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = grd; g.beginPath();
    if (shape === 'heart') { g.moveTo(64, 104); g.bezierCurveTo(10, 70, 18, 22, 64, 44); g.bezierCurveTo(110, 22, 118, 70, 64, 104); } else { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 22 : 54; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } }
    g.fill();
  })) : tex.flame();
  function makeCandle(i, style, color) {
    const s = style || {};
    const body = s.body || 'stripe';
    const hgt = body === 'tall' ? 0.44 : body === 'chunky' ? 0.24 : 0.34, rad = body === 'chunky' ? 0.036 : body === 'tall' ? 0.017 : 0.021;
    const g = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, hgt, 20), bodyMat(s, color)); stick.position.y = hgt / 2; stick.castShadow = true;
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 6), new THREE.MeshBasicMaterial({ color: '#1b1410' })); wick.position.y = hgt + 0.02;
    g.add(stick, wick);
    const shape = s.shape || (['heart', 'sparkler'].includes(s.flame) ? s.flame : 'drop');
    const tint = FLAME_TINT[s.flame] || '#ffffff';
    const flames = [];
    const n = shape === 'twin' ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex(shape), color: tint, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      const [w, h] = shape === 'tall' ? [0.06, 0.22] : shape === 'round' ? [0.1, 0.11] : shape === 'heart' || shape === 'star' ? [0.12, 0.12] : shape === 'sparkler' ? [0.16, 0.16] : [0.075, 0.15];
      f.userData.base = [w, h];
      f.position.set(n === 2 ? (k ? 0.022 : -0.022) : 0, hgt + 0.03 + h / 2, 0);
      g.add(f); flames.push(f);
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow(), color: tint, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    halo.scale.set(0.5, 0.5, 1); halo.position.y = hgt + 0.08; g.add(halo);
    const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow('rgba(220,220,220,.55)', 'rgba(200,200,200,0)'), transparent: true, depthWrite: false, opacity: 0 }));
    smoke.scale.set(0.12, 0.2, 1); smoke.position.y = hgt + 0.1; g.add(smoke);
    const anchor = new THREE.Object3D(); anchor.position.y = hgt * 0.55; g.add(anchor);
    return { g, flames, halo, smoke, anchor, shape, rainbow: s.flame === 'rainbow', hgt, lit: false, out: false, active: false, lvl: 0, smokeT: -1, phase: i * 1.7 };
  }
  let count = { n: 0, spots: 0 }, colors = [], styles = [];
  function placeCandles() {
    // up to six stand on a front arc of the top (like cake.js candleSpots); more stand in two rows
    const total = candles.length;
    for (let i = 0; i < total; i++) {
      const page = Math.floor(i / CANDLES_PER_PAGE), start = page * CANDLES_PER_PAGE;
      const cnt = Math.min(CANDLES_PER_PAGE, total - start), at = i - start;
      const c = candles[i];
      if (cnt > 6) { // up to 12: two rows across the top, the front one half a step aside, so none hides behind another
        const back = Math.ceil(cnt / 2), front = at >= back, k = front ? at - back : at, m = front ? cnt - back : back;
        const u = m <= 1 ? 0 : -1 + (2 * k) / (m - 1), w = front ? 0.5 : 0.72;
        c.g.position.set(u * top.r * w, top.y - 0.02, top.r * (front ? 0.3 + 0.2 * Math.sqrt(1 - u * u) : -0.12 + 0.12 * Math.sqrt(1 - u * u)));
        continue;
      }
      const u = cnt <= 1 ? 0 : -1 + (2 * at) / (cnt - 1);
      const R = Math.max(0.18, top.r * 0.62) * (cnt <= 3 ? 0.6 : 1);
      c.g.position.set(u * R, top.y - 0.02, Math.sqrt(Math.max(0, 1 - u * u)) * R * 0.5 - (cnt > 3 ? R * 0.15 : 0));
    }
    topperGroup.position.z = -Math.min(0.25, top.r * 0.35);
  }
  function buildCandles() {
    candleGroup.clear();
    candles.length = 0;
    const total = Math.min(60, Math.max(count.n, count.spots));
    for (let i = 0; i < total; i++) { const c = makeCandle(i, styles[i], colors[i] || colorFor(i)); candles.push(c); candleGroup.add(c.g); }
    placeCandles();
    return candles.map((c) => c.anchor);
  }
  const light = new THREE.PointLight(0xffa04a, 0, 6, 2);
  root.add(light);
  let bend = 0, slice = null, sliceT = -1;

  // the first slice: a wedge of the bottom tier lifted out onto a little plate
  function cutSlice() {
    if (slice) return;
    slice = new THREE.Group();
    const r = bottom.flat ? 0.7 : bottom.r, h = bottom.flat ? 0.6 : (bottom.h || 0.6);
    const s = new THREE.Shape(); s.moveTo(0, 0); s.absarc(0, 0, r, -0.32, 0.32, false); s.lineTo(0, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 16 }); g.rotateX(-Math.PI / 2);
    // the wedge sits in the middle of its plate (2026-12-05: it used to stick out of a small plate, far from it):
    // the tip turned to the front-left, the wedge centred on the plate, standing on it, the plate big enough to hold it
    g.rotateY(Math.PI * 0.8);
    g.computeBoundingBox();
    const bb = g.boundingBox;
    g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    const plateR = Math.max(0.55, Math.hypot(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2 * 1.12);
    const layers = tex.once(`layers${st.flavor}`, () => tex.canvas(64, 256, (cg, w, hh) => { cg.fillStyle = mats.sponge.color.getStyle(); cg.fillRect(0, 0, w, hh); cg.fillStyle = mats.pipe.color.getStyle(); for (let y = 60; y < hh; y += 70) cg.fillRect(0, y, w, 12); }));
    const wedge = new THREE.Mesh(g, [mats.top, new THREE.MeshStandardMaterial({ map: layers, roughness: 0.9 })]);
    wedge.castShadow = true;
    const plate = new THREE.Mesh(lathe([[0, 0], [0.5, 0], [0.55, 0.03], [0.5, 0.035], [0, 0.03]]), china);
    plate.castShadow = plate.receiveShadow = true;
    plate.scale.set(plateR / 0.55, 1, plateR / 0.55);
    wedge.position.set(0, 0.035, 0);
    slice.add(plate, wedge);
    slice.scale.setScalar(0.48);
    slice.position.set(1.32, 0, 0.92); // beside the stand, front right, inside the picture
    root.add(slice);
    sliceT = 0;
  }

  const api = {
    view: { fov: 30, position: [0, 2.55, 6.0], target: [0, 1.0, 0] },
    set(name, args) {
      const [a, b] = args;
      if (name === 'setFlavor') { st.flavor = FLAVORS[a] ? a : 'strawberry'; buildCake(); }
      else if (name === 'setShape') { st.shape = a; buildCake(); }
      else if (name === 'setAccent') { st.accent = a; buildCake(); }
      else if (name === 'setPattern') { st.pattern = a; buildPattern(); }
      else if (name === 'setTopper') { st.topper = a; st.age = b || 0; buildTopper(); }
      else if (name === 'setLocal') { st.local = a; buildMat(); }
      else if (name === 'setName') { st.name = a || ''; buildName(); }
      else if (name === 'setFont') { st.font = a; buildName(); }
      else if (name === 'setCandleStyle') { styles[a] = b; const old = candles[a]; if (old) { const c = makeCandle(a, b, colors[a] || colorFor(a)); c.g.position.copy(old.g.position); Object.assign(c, { lit: old.lit, out: old.out }); candleGroup.remove(old.g); candleGroup.add(c.g); candles[a] = c; old.anchor.position.copy(c.anchor.position); c.g.add(old.anchor); c.anchor = old.anchor; } }
    },
    items(n, o = {}) {
      count = { n, spots: o.spots ?? n };
      colors = o.colors || []; styles = (o.styles || []).slice();
      return buildCandles();
    },
    sync(states) {
      let litVisible = 0;
      states.forEach((s, i) => {
        const c = candles[i];
        if (!c) return;
        c.g.visible = !s.hidden && !s.spot;
        if (c.lit && s.out && !c.out) c.smokeT = 0; // just blown out
        c.lit = s.lit && !s.out; c.out = s.out; c.active = s.active; c.lvl = s.speaking ? s.lvl : 0;
        if (c.g.visible && c.lit) litVisible++;
      });
      api.litVisible = litVisible;
    },
    event(name, args) {
      if (name === 'setBend') bend = args[0] || 0;
      if (name === 'finaleCut') cutSlice();
      if (name === 'reset') { bend = 0; if (slice) { root.remove(slice); slice = null; } candles.forEach((c) => { c.smokeT = -1; }); }
    },
    tick(t, dt) {
      let moving = false, glow = 0;
      for (const c of candles) {
        const on = c.lit && c.g.visible;
        for (const f of c.flames) {
          f.visible = on;
          if (!on) continue;
          const k = 1 + 0.08 * Math.sin(t * 13 + c.phase) + 0.05 * Math.sin(t * 23 + c.phase * 2);
          const big = (c.active ? 1.3 : 1) * (1 + c.lvl * 0.5);
          const [w, h] = f.userData.base;
          f.scale.set(w * (2 - k) * big * (1 - 0.2 * bend), h * k * big * (1 - 0.3 * bend), 1);
          f.material.rotation = -bend * 0.7 + (c.shape === 'sparkler' ? t * 3 : 0);
          if (c.rainbow) f.material.color.setHSL((t * 0.25 + c.phase) % 1, 0.9, 0.7);
        }
        c.halo.visible = on;
        if (on) { c.halo.material.opacity = c.active ? 1 : 0.75; glow += c.active ? 1.6 : 1; moving = true; }
        if (c.smokeT >= 0) { c.smokeT += dt; const p = c.smokeT / 1.6; c.smoke.material.opacity = Math.max(0, 0.6 * (1 - p)); c.smoke.position.y = c.hgt + 0.1 + p * 0.35; c.smoke.scale.set(0.12 + p * 0.15, 0.2 + p * 0.2, 1); if (p >= 1) c.smokeT = -1; moving = true; }
      }
      light.intensity = Math.min(14, glow * 2.2);
      light.position.set(0, top.y + 0.6, 0.4);
      if (sliceT >= 0) { sliceT = Math.min(1, sliceT + dt * 1.4); slice.position.y = Math.sin(sliceT * Math.PI) * 0.25; if (sliceT >= 1) sliceT = -1; moving = true; }
      return moving;
    }
  };
  makeMats();
  buildMat();
  buildCake();
  return api;
}
