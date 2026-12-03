// The angpao tree in real 3D (2026-12-03): a branching blossom tree (mai, đào, kumquat or both) in a pot, vase, bonsai
// tray or basket, with one red envelope per voice hanging from the branches on a thread (the friend's design printed on
// it). Unlit = muted and still; lit = bright and swaying. Finale: each envelope opens and a gold coin pops out.
import { FLAVORS, SHAPES, ACCENTS, PATTERNS, TOPPERS, ENVELOPES, envelopeKey } from './lixi.js';
import { NAME_FONTS } from './stage.js';

export function model({ THREE, root, opts, tex, redraw }) {
  const st = { flavor: FLAVORS[opts.flavor] ? opts.flavor : 'mai', shape: SHAPES[opts.shape] ? opts.shape : 'classic', pot: ACCENTS[opts.accent] ? opts.accent : 'blue', pattern: PATTERNS[opts.pattern] ? opts.pattern : 'plain', topper: opts.topper || 'none', name: opts.name || '', font: opts.font || 'script' };
  const add = (m, p) => { m.castShadow = true; m.receiveShadow = true; p.add(m); return m; };
  const std = (color, roughness = 0.7, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  let seed = 3;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const lathe = (pts, seg = 64) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(Math.max(x, 0.0005), y)), seg);

  // ---------- the pot ----------
  const potG = new THREE.Group(); root.add(potG);
  let potTop = 0.7, potR = 0.6;
  function buildPot() {
    potG.clear();
    const a = ACCENTS[st.pot];
    const band = tex.once(`potband${st.pot}`, () => tex.canvas(512, 128, (g, w, h) => { g.fillStyle = st.pot === 'blue' ? a.light : a.color; g.fillRect(0, 0, w, h); g.strokeStyle = st.pot === 'blue' ? a.color : a.light; g.lineWidth = 5; for (let x = 0; x < w; x += 64) { g.beginPath(); g.arc(x + 32, h / 2, 22, 0, 7); g.stroke(); g.beginPath(); g.moveTo(x, h / 2); g.lineTo(x + 10, h / 2); g.stroke(); } g.fillStyle = st.pot === 'blue' ? a.color : a.light; g.fillRect(0, 6, w, 8); g.fillRect(0, h - 14, w, 8); }, { repeat: [3, 1] }));
    const glaze = new THREE.MeshPhysicalMaterial({ map: band, roughness: 0.2, clearcoat: 1, metalness: st.pot === 'gold' ? 0.7 : 0 });
    if (st.shape === 'vase') { add(new THREE.Mesh(lathe([[0, 0], [0.32, 0], [0.48, 0.35], [0.5, 0.75], [0.28, 1.15], [0.22, 1.3], [0.3, 1.38], [0, 1.38]]), glaze), potG); potTop = 1.36; potR = 0.24; }
    else if (st.shape === 'bonsai') { add(new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.28, 1.0), glaze), potG).position.y = 0.14; potTop = 0.28; potR = 0.7; }
    else if (st.shape === 'basket') { const w = tex.once('lxweave', () => tex.canvas(256, 256, (g, W, H) => { g.fillStyle = '#B8874F'; g.fillRect(0, 0, W, H); for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 32) { g.fillStyle = (x / 32 + y / 16) % 2 ? '#9C6E3C' : '#CFA068'; g.fillRect(x, y, 30, 14); } }, { repeat: [6, 2] })); add(new THREE.Mesh(lathe([[0, 0], [0.5, 0], [0.72, 0.55], [0.75, 0.6], [0, 0.6]]), std('#ffffff', 0.9, { map: w })), potG); potTop = 0.58; potR = 0.68; }
    else { add(new THREE.Mesh(lathe([[0, 0], [0.42, 0], [0.62, 0.3], [0.68, 0.62], [0.72, 0.7], [0, 0.7]]), glaze), potG); potTop = 0.7; potR = 0.66; }
    const soil = add(new THREE.Mesh(new THREE.CircleGeometry(potR * 0.95, 40), std('#3A2616', 1)), potG); soil.rotation.x = -Math.PI / 2; soil.position.y = potTop - 0.03;
    if (st.name) {
      const fam = (NAME_FONTS[st.font] || NAME_FONTS.script).css;
      const font = `${fam.fontStyle === 'italic' ? 'italic ' : ''}${fam.fontWeight} ${st.name.length > 14 ? 80 : 104}px ${fam.fontFamily}`;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.36), new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false }));
      sign.position.set(0, -0.3, 1.1); sign.rotation.x = -0.35;
      const draw = () => { sign.material.map = tex.text(st.name.slice(0, 30), { font, color: '#FFE9B0', shadow: 'rgba(120,20,20,.8)', w: 1024, h: 220 }).texture; sign.material.needsUpdate = true; redraw?.(); };
      draw(); tex.fontReady(font).then(draw);
      sign.position.y = 0.12; potG.add(sign);
    }
  }

  // ---------- the tree: branches as tubes, blossoms instanced near the tips ----------
  const treeG = new THREE.Group(); root.add(treeG);
  let tips = [];
  function buildTree() {
    treeG.clear(); tips = [];
    const f = FLAVORS[st.flavor];
    const bark = std('#5A3B26', 0.95);
    seed = 17;
    const grow = (from, dir, len, rad, depth) => {
      const to = from.clone().addScaledVector(dir, len);
      const mid = from.clone().lerp(to, 0.5).add(new THREE.Vector3((rnd() - 0.5) * 0.15, 0, (rnd() - 0.5) * 0.1));
      add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, mid, to), 8, rad, 6), bark), treeG);
      if (depth === 0) { tips.push(to); return; }
      const n = depth > 1 ? 3 : 2;
      for (let k = 0; k < n; k++) { const d = dir.clone().add(new THREE.Vector3((rnd() - 0.5) * 2.1, 0.3 + rnd() * 0.35, (rnd() - 0.5) * 0.9)).normalize(); grow(to, d, len * (0.68 + rnd() * 0.12), rad * 0.62, depth - 1); }
      if (depth <= 2) tips.push(to.clone());
    };
    grow(new THREE.Vector3(0, potTop - 0.05, 0), new THREE.Vector3(0, 1, 0), st.shape === 'vase' ? 0.62 : 0.95, 0.08, 3);
    // blossoms: little five-petal flowers, instanced
    const petal = new THREE.SphereGeometry(0.03, 8, 6); petal.scale(1, 0.35, 0.7);
    const n = 420, im = new THREE.InstancedMesh(petal, std('#ffffff', 0.6), n * 2);
    const heartM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.012, 6, 4), std(f.heart, 0.5), n);
    const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), c1 = new THREE.Color(f.petal), c2 = new THREE.Color(f.petal2), cm = f.mix ? new THREE.Color(f.mix) : null;
    for (let i = 0; i < n; i++) {
      const tip = tips[i % tips.length];
      const p = tip.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.5, (rnd() - 0.3) * 0.36, (rnd() - 0.5) * 0.36));
      q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3));
      for (let k = 0; k < 2; k++) { mx.compose(p.clone().add(new THREE.Vector3(k ? 0.02 : -0.02, 0, 0)), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i * 2 + k, mx); im.setColorAt(i * 2 + k, cm && i % 3 === 0 ? cm : rnd() > 0.5 ? c1 : c2); }
      mx.compose(p, q, new THREE.Vector3(1, 1, 1)); heartM.setMatrixAt(i, mx);
    }
    im.castShadow = true; treeG.add(im, heartM);
    if (f.fruit) { const fm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshPhysicalMaterial({ color: '#F28C1E', roughness: 0.3, clearcoat: 0.6 }), 40); for (let i = 0; i < 40; i++) { const t = tips[(i * 7) % tips.length]; mx.compose(t.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.4, -rnd() * 0.2, (rnd() - 0.5) * 0.3)), q.identity(), new THREE.Vector3(1, 1, 1)); fm.setMatrixAt(i, mx); } treeG.add(fm); }
    // extras on the branches (gift.cake.pattern)
    if (st.pattern !== 'plain') {
      const cnt = 18;
      for (let i = 0; i < cnt; i++) {
        const t = tips[(i * 5) % tips.length].clone().add(new THREE.Vector3((rnd() - 0.5) * 0.3, -0.08, (rnd() - 0.5) * 0.2));
        if (st.pattern === 'lights') { const b = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshStandardMaterial({ color: ['#FFD56B', '#FF7A7A', '#7FD3FF', '#9BE58B'][i % 4], emissive: ['#FFD56B', '#FF7A7A', '#7FD3FF', '#9BE58B'][i % 4], emissiveIntensity: 1.4 })); b.position.copy(t); treeG.add(b); }
        else if (st.pattern === 'lanterns') { const l = add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), new THREE.MeshStandardMaterial({ color: '#D42A2A', emissive: '#FF5A3A', emissiveIntensity: 0.4 })), treeG); l.scale.y = 0.8; l.position.copy(t); }
        else { const cr = add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 10), std('#D42A2A', 0.5)), treeG); cr.position.copy(t); }
      }
    }
    buildTopper();
  }
  function buildTopper() {
    treeG.children.filter((c) => c.userData.topper).forEach((c) => treeG.remove(c));
    const t = TOPPERS[st.topper];
    if (!t?.emoji) return;
    const tx = tex.text(t.emoji, { font: '180px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif', color: '#000', shadow: null, w: 256, h: 256 });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx.texture, transparent: true })); sp.scale.set(0.4, 0.4, 1);
    const top = tips.reduce((a, b) => (b.y > a.y ? b : a), tips[0]); sp.position.set(top.x, top.y + 0.35, top.z); sp.userData.topper = true; treeG.add(sp);
  }

  // ---------- the envelopes ----------
  const envG = new THREE.Group(); root.add(envG);
  const envTex = (type) => tex.once(`env${type}`, () => {
    const c = document.createElement('canvas'); c.width = 160; c.height = 232; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const img = new Image(); img.onload = () => { c.getContext('2d').drawImage(img, 0, 0, 160, 232); t.needsUpdate = true; redraw?.(); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 58">${ENVELOPES[type].svg}</svg>`);
    return t;
  });
  const ENV = new THREE.BoxGeometry(0.2, 0.29, 0.012);
  const coinGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.012, 24);
  const coinMat = new THREE.MeshPhysicalMaterial({ color: '#E5B53A', metalness: 1, roughness: 0.25 });
  let list = [], layout = { n: 0, spots: 0, items: [] };
  function buildEnvelopes() {
    envG.clear();
    const total = Math.min(36, Math.max(layout.n, layout.spots));
    // hooks: the outer branch tips facing the camera, highest first, spread left to right
    const hooks = tips.filter((t) => t.z > -0.25).sort((a, b) => b.y - a.y);
    const size = total <= 8 ? 1.3 : total <= 16 ? 1.1 : total <= 26 ? 0.92 : 0.8;
    list = Array.from({ length: total }, (_, i) => {
      const h = hooks[(i * 7) % hooks.length].clone().add(new THREE.Vector3(((i * 13) % 7 - 3) * 0.03, 0, 0.12 + (i % 3) * 0.05));
      const type = envelopeKey(layout.items[i]?.type, i);
      const g = new THREE.Group(); g.position.copy(h);
      const len = 0.12 + (i % 4) * 0.05;
      const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, len, 4), std('#C9A24A', 0.5)); thread.position.y = -len / 2; g.add(thread);
      const m = new THREE.MeshPhysicalMaterial({ map: envTex(type), roughness: 0.4, clearcoat: 0.5, emissive: '#ffffff', emissiveMap: envTex(type), emissiveIntensity: 0 });
      const back = std(ENVELOPES[type].tint, 0.5);
      const env = add(new THREE.Mesh(ENV, [back, back, back, back, m, back]), g); env.position.y = -len - 0.145;
      env.scale.setScalar(size);
      const coin = add(new THREE.Mesh(coinGeo, coinMat), g); coin.rotation.x = Math.PI / 2; coin.position.set(0, -len - 0.08, 0.01); coin.visible = false;
      const anchor = new THREE.Object3D(); anchor.position.y = -len - 0.145; g.add(anchor);
      envG.add(g);
      return { g, m, env, coin, anchor, len, lit: false, out: false, outT: 0, active: false, lvl: 0, phase: i * 0.9 };
    });
    return list.map((e) => e.anchor);
  }

  const warm = new THREE.PointLight(0xffd9a0, 0, 8, 1.8); warm.position.set(0, 2.8, 1.8); root.add(warm);
  buildPot(); buildTree();
  return {
    view: { fov: 30, position: [0, 2.3, 7.4], target: [0, 1.45, 0] },
    set(name, args) {
      const [a] = args;
      if (name === 'setFlavor') { st.flavor = FLAVORS[a] ? a : 'mai'; buildTree(); buildEnvelopes(); }
      else if (name === 'setShape') { st.shape = SHAPES[a] ? a : 'classic'; buildPot(); buildTree(); buildEnvelopes(); }
      else if (name === 'setAccent') { st.pot = ACCENTS[a] ? a : 'blue'; buildPot(); }
      else if (name === 'setPattern') { st.pattern = PATTERNS[a] ? a : 'plain'; buildTree(); }
      else if (name === 'setTopper') { st.topper = a; buildTopper(); }
      else if (name === 'setName') { st.name = a || ''; buildPot(); }
      else if (name === 'setFont') { st.font = a; buildPot(); }
      else if (name === 'setItemStyle') { layout.items[a] = args[1]; const e = list[a]; if (e) { const type = envelopeKey(args[1]?.type, a); e.m.map = envTex(type); e.m.emissiveMap = e.m.map; e.m.needsUpdate = true; } }
    },
    items(n, o = {}) { layout = { n, spots: o.spots ?? n, items: (o.items || []).slice() }; return buildEnvelopes(); },
    sync(states) {
      let lit = 0;
      states.forEach((s, i) => {
        const e = list[i]; if (!e) return;
        e.g.visible = !s.hidden;
        if (s.out && !e.out) e.outT = 0;
        e.lit = s.lit && !s.spot; e.out = s.out; e.active = s.active; e.lvl = s.speaking ? s.lvl : 0;
        e.m.color.setScalar(e.lit ? 1 : 0.35); e.m.emissiveIntensity = e.lit ? (e.active ? 0.35 : 0.08) + e.lvl * 0.3 : 0;
        e.m.transparent = s.spot; e.m.opacity = s.spot ? 0.25 : 1;
        if (e.lit) lit++;
      });
      warm.intensity = Math.min(14, 2 + lit * 0.5);
    },
    event(name) { if (name === 'reset') list.forEach((e) => { e.out = false; e.coin.visible = false; }); },
    tick(t, dt) {
      let moving = false;
      for (const e of list) {
        if (e.lit && !e.out) { e.g.rotation.z = Math.sin(t * 1.6 + e.phase) * 0.06; moving = true; }
        if (e.out && e.outT < 1) { e.outT = Math.min(1, e.outT + dt / 0.8); e.coin.visible = true; e.coin.position.y = -e.len - 0.08 + Math.sin(e.outT * Math.PI * 0.6) * 0.3; e.coin.rotation.z = e.outT * 8; moving = true; }
        const k = (e.active ? 1.15 : 1) * (1 + e.lvl * 0.15); e.env.scale.setScalar(k * (layout.n <= 8 ? 1.3 : layout.n <= 16 ? 1.1 : layout.n <= 26 ? 0.92 : 0.8));
      }
      return moving;
    }
  };
}
