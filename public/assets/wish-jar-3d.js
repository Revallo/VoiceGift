// The wish jar in real 3D (2026-12-26): a thick glass jar on a wooden plate, a cork, a satin ribbon with a paper tag, a
// wire of tiny lights inside and the folded wishes (star, heart, crane, scroll). The wishes lie where wish-jar.js
// settles them (wishSpots), so both drawings agree. For the recipient the cork pops off, the jar
// steps back and every friend's wish flies through the mouth to its place over it (freeSpots); the finale is the way back.
import { FLAVORS, ACCENTS, PATTERNS, TOPPERS, SHAPES, profile, jarHeight, wishSpots, freeSpots, OPEN_SCALE, wishKey, wishOwner } from './wish-jar.js';
import { ITEM_COLORS } from './item-options.js';
import { NAME_FONTS, seeded } from './stage.js';

const Y0 = 0.13; // the jar stands on the plate
const MIN = 14, MAX = 40;

// The glass: clear where you look straight through it, bright at the edges, with two long window reflections.
const GLASS_VS = 'varying vec3 vN; varying vec3 vP; varying vec2 vUv2; void main() { vN = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; vUv2 = uv; gl_Position = projectionMatrix * p; }';
const GLASS_FS = `uniform vec3 tint; uniform vec3 edge; uniform float back; uniform float warm; varying vec3 vN; varying vec3 vP; varying vec2 vUv2;
float band(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x)); }
void main() {
  vec3 v = normalize(-vP), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
  float f = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.6);
  float h = vUv2.y;
  float win = band(n.x, -0.76, -0.58, 0.03) * band(h, 0.2, 0.78, 0.03) + 0.55 * band(n.x, -0.52, -0.47, 0.012) * band(h, 0.24, 0.72, 0.03) + 0.6 * band(n.x, 0.72, 0.8, 0.025) * band(h, 0.16, 0.7, 0.05);
  win += 0.5 * band(n.y, 0.5, 0.68, 0.06) * band(n.x, -0.35, 0.3, 0.14);
  win *= 1.0 - back;
  vec3 c = mix(tint, edge, smoothstep(0.35, 1.0, f)) + vec3(1.0, 0.72, 0.36) * warm * 0.16;
  c = mix(c, vec3(1.0), clamp(win + f * 0.35, 0.0, 1.0));
  gl_FragColor = vec4(c, clamp(mix(0.09, 0.05, back) + f * mix(0.72, 0.4, back) + win * 0.6, 0.0, 0.94));
}`;

export function model({ THREE, root, opts, tex, redraw }) {
  const pick = (list, k, d) => (Object.hasOwn(list, k ?? '') ? k : d);
  const st = { glass: pick(FLAVORS, opts.flavor, 'clear'), shape: pick(SHAPES, opts.shape, 'classic'), ribbon: pick(ACCENTS, opts.accent, 'red'), pattern: pick(PATTERNS, opts.pattern, 'lights'), topper: pick(TOPPERS, opts.topper, 'star'), age: opts.age || 0, name: opts.name || '', font: opts.font || 'script' };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const add = (m, p, shadow = true) => { m.castShadow = shadow; m.receiveShadow = shadow; p.add(m); return m; };
  const satin = (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, sheen: 0.25, sheenColor: new THREE.Color(c), clearcoat: 0.3, side: THREE.DoubleSide });

  // ---------- the wooden plate ----------
  const wood = new THREE.MeshPhysicalMaterial({ roughness: 0.55, clearcoat: 0.35, map: tex.once('wjwood', () => tex.canvas(512, 512, (g) => {
    g.fillStyle = '#B87A45'; g.fillRect(0, 0, 512, 512);
    const rnd = seeded(11);
    for (let i = 0; i < 90; i++) { const y = rnd() * 512; g.strokeStyle = `rgba(${rnd() > 0.5 ? '110,62,28' : '222,164,104'},${0.1 + rnd() * 0.22})`; g.lineWidth = 1 + rnd() * 5; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(150, y + rnd() * 26 - 13, 340, y + rnd() * 26 - 13, 512, y); g.stroke(); }
  })) });
  const world = new THREE.Group(); root.add(world); // steps back when the wishes are out, so they all fit over it
  const plate = add(new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [1.24, 0], [1.31, 0.03], [1.33, 0.07], [1.3, 0.11], [1.22, 0.125], [0, 0.125]].map(([x, y]) => new THREE.Vector2(x, y)), 72), wood), world);
  plate.castShadow = true;

  // ---------- the jar ----------
  const jar = new THREE.Group(); jar.position.y = Y0; world.add(jar);
  const wishes = new THREE.Group(); jar.add(wishes);
  const shell = new THREE.Group(); jar.add(shell);
  const cork = new THREE.Group(); jar.add(cork);
  const neckwear = new THREE.Group(); jar.add(neckwear);
  const uni = { tint: { value: new THREE.Color() }, edge: { value: new THREE.Color() }, warm: { value: 0 } };
  const glass = (back) => new THREE.ShaderMaterial({ vertexShader: GLASS_VS, fragmentShader: GLASS_FS, uniforms: { ...uni, back: { value: back } }, transparent: true, depthWrite: false, side: back ? THREE.BackSide : THREE.FrontSide });
  const glassBack = glass(1), glassFront = glass(0);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#5a4630' });
  const BULB_ON = new THREE.Color('#FFE3A0').multiplyScalar(1.5), BULB_OFF = new THREE.Color('#6b573d');
  const corkMat = new THREE.MeshStandardMaterial({ roughness: 0.92, map: tex.once('wjcork', () => tex.canvas(256, 128, (g) => {
    g.fillStyle = '#D6A269'; g.fillRect(0, 0, 256, 128);
    const rnd = seeded(5);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${rnd() > 0.35 ? '122,74,36' : '244,206,154'},${0.18 + rnd() * 0.45})`; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 128, 1 + rnd() * 5, 1 + rnd() * 2, rnd() * 3, 0, 7); g.fill(); }
  })) });
  const goldMat = new THREE.MeshPhysicalMaterial({ color: '#FFC53D', metalness: 0.65, roughness: 0.28, clearcoat: 0.6 });
  const mouthGlow = tex.glow('rgba(255,238,180,.95)', 'rgba(255,180,70,0)');
  let corkHome = V(0, 2, 0), beam = null, tag = null, H = 2;

  // a puffy five-pointed star, folded: every facet is flat
  function starGeo(R, inner, depth) {
    const pos = [], P = [];
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? R * inner : R; P.push([Math.cos(a) * r, Math.sin(a) * r]); }
    for (let i = 0; i < 10; i++) {
      const [ax, ay] = P[i], [bx, by] = P[(i + 1) % 10], rim = depth * 0.34;
      // the face (two halves of every ray), then the thin side
      for (const s of [1, -1]) pos.push(0, 0, s * depth, ...(s > 0 ? [ax, ay, rim, bx, by, rim] : [bx, by, -rim, ax, ay, -rim]));
      pos.push(ax, ay, rim, ax, ay, -rim, bx, by, rim, bx, by, rim, ax, ay, -rim, bx, by, -rim);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    return g;
  }
  const flat = (tris) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(2), 3)); g.computeVertexNormals(); return g; };
  function craneGeo() {
    const nose = [0.34, 0.02, 0], belly = [0, -0.5, 0], back = [0, 0.16, 0];
    const fl = [0.32, -0.04, 0.17], fr = [0.32, -0.04, -0.17], bl = [-0.32, -0.04, 0.17], br = [-0.32, -0.04, -0.17];
    const head = [0.86, 0.66, 0], beak = [1.08, 0.36, 0], tail = [-1.05, 0.62, 0];
    const wing = (z) => [[0.06, 0.92, z * 0.62], [-0.46, 0.74, z * 0.72]]; // a wide wing: its outer edge has two corners
    const [l1, l2] = wing(1), [r1, r2] = wing(-1);
    return flat([[fl, belly, bl], [fr, br, belly], [fl, fr, belly], [bl, belly, br], [fl, bl, back], [fr, back, br], [fl, back, fr], [bl, br, back],
      [fl, head, fr], [nose, head, fl], [fr, head, nose], [head, beak, [0.74, 0.44, 0.05]], [head, [0.74, 0.44, -0.05], beak],
      [bl, tail, br], [bl, back, tail], [br, tail, back],
      [fl, l1, bl], [bl, l1, l2], [back, l1, fl], [back, l2, l1], [back, bl, l2], [fr, br, r1], [br, r2, r1], [back, fr, r1], [back, r1, r2], [back, r2, br]]);
  }
  function heartGeo() {
    const s = new THREE.Shape();
    s.moveTo(0, -0.78); s.bezierCurveTo(-0.5, -0.42, -0.86, -0.08, -0.86, 0.3); s.bezierCurveTo(-0.86, 0.78, -0.2, 0.92, 0, 0.42); s.bezierCurveTo(0.2, 0.92, 0.86, 0.78, 0.86, 0.3); s.bezierCurveTo(0.86, -0.08, 0.5, -0.42, 0, -0.78);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.13, bevelSegments: 5, curveSegments: 14 });
    g.translate(0, 0, -0.1); return g;
  }
  const GEO = { luckystar: starGeo(1.06, 0.6, 0.46), foldheart: heartGeo(), crane: craneGeo(), scroll: new THREE.CylinderGeometry(0.3, 0.3, 1.7, 26).rotateZ(Math.PI / 2) };
  const BAND = new THREE.CylinderGeometry(0.325, 0.325, 0.26, 26).rotateZ(Math.PI / 2), KNOT = new THREE.SphereGeometry(0.12, 12, 8), CURL = new THREE.TorusGeometry(0.17, 0.035, 8, 22).rotateY(Math.PI / 2);
  const bandMat = satin('#FFF6E0'), inkMat = new THREE.MeshStandardMaterial({ color: '#8a6a4a', roughness: 0.8 });

  function buildJar() {
    shell.clear(); cork.clear(); neckwear.clear();
    const f = FLAVORS[st.glass], pts = profile(st.shape), neck = pts.at(-1)[0];
    H = jarHeight(st.shape);
    uni.tint.value.set(f.glass); uni.edge.value.set(f.glass).lerp(new THREE.Color('#ffffff'), 0.35);
    // three.js gives linear colours; this shader writes straight to the screen
    uni.tint.value.convertLinearToSRGB(); uni.edge.value.convertLinearToSRGB();
    const outline = pts.map(([r, y]) => new THREE.Vector2(r, y));
    const wall = new THREE.LatheGeometry([new THREE.Vector2(0.001, 0), ...outline], 96);
    const b = new THREE.Mesh(wall, glassBack); b.renderOrder = 1; shell.add(b);
    const fr = new THREE.Mesh(wall, glassFront); fr.renderOrder = 5; shell.add(fr);
    // the thick foot and the rolled lip
    const foot = new THREE.Mesh(new THREE.TorusGeometry(pts[4][0] * 0.93, 0.045, 14, 80).rotateX(Math.PI / 2), glassFront); foot.position.y = 0.05; foot.renderOrder = 5; shell.add(foot);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(neck + 0.012, 0.05, 16, 80).rotateX(Math.PI / 2), glassFront); lip.position.y = H; lip.renderOrder = 6; shell.add(lip);
    if (st.pattern === 'lights') fairyLights(pts);
    else if (st.pattern !== 'plain') {
      const m = new THREE.Mesh(new THREE.LatheGeometry(outline.slice(6, -14).map((p) => new THREE.Vector2(p.x + 0.008, p.y)), 72), new THREE.MeshBasicMaterial({ map: printTex(st.pattern), transparent: true, depthWrite: false, opacity: 0.7 }));
      m.renderOrder = 6; shell.add(m);
    }
    // the cork, half in the neck
    add(new THREE.Mesh(new THREE.CylinderGeometry(neck + 0.03, neck - 0.045, 0.36, 48), corkMat), cork);
    corkHome = V(0, H + 0.1, 0); cork.position.copy(corkHome); cork.rotation.set(0, 0, 0);
    buildTopper();
    // the ribbon round the neck, its bow and the tag
    const ribbonMat = st.ribbon === 'twine' ? new THREE.MeshStandardMaterial({ color: ACCENTS.twine.color, roughness: 0.95 }) : satin(new THREE.Color(ACCENTS[st.ribbon].color).multiplyScalar(0.72));
    const ry = H - 0.13, rr = neck + 0.03;
    if (st.ribbon === 'twine') for (const o of [-0.045, 0, 0.045]) { const t = add(new THREE.Mesh(new THREE.TorusGeometry(rr, 0.024, 8, 64).rotateX(Math.PI / 2), ribbonMat), neckwear); t.position.y = ry + o; }
    else { const t = add(new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 0.13, 64, 1, true), ribbonMat), neckwear); t.position.y = ry; }
    const bow = new THREE.Group(); bow.position.set(0, ry, rr + 0.03); neckwear.add(bow);
    const thin = st.ribbon === 'twine' ? 0.45 : 1;
    for (const s of [-1, 1]) {
      const loop = add(new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.042 * thin, 12, 32), ribbonMat), bow); loop.scale.set(1.35, 0.8, 0.8); loop.position.set(s * 0.17, 0.02, 0.02); loop.rotation.set(0, s * 0.35, s * 0.28);
      const curve = new THREE.CatmullRomCurve3([V(0, 0, 0.02), V(s * 0.16, -0.1, 0.09), V(s * 0.25, -0.26, 0.12), V(s * 0.38, -0.36, 0.13)]);
      const tail = add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.032 * thin, 6), ribbonMat), bow); tail.scale.z = 0.7;
    }
    add(new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 10), ribbonMat), bow).position.z = 0.03;
    buildTag();
    beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: mouthGlow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    beam.position.set(0, H + 0.12, 0.1); beam.scale.set(neck * 5, neck * 4, 1); beam.renderOrder = 7; shell.add(beam);
  }
  function printTex(kind) {
    return tex.once(`wjprint${kind}`, () => tex.canvas(1024, 512, (g) => {
      g.fillStyle = 'rgba(255,255,255,.8)';
      for (let r = 0; r < 5; r++) for (let c = 0; c < 12; c++) {
        const x = 42 + c * 85.3 + (r % 2) * 42, y = 50 + r * 102, s = 13;
        g.beginPath();
        if (kind === 'dots') g.arc(x, y, 9, 0, 7);
        else if (kind === 'stars') for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? s * 0.46 : s; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
        else { g.moveTo(x, y + s); g.bezierCurveTo(x - s * 1.7, y - s * 0.2, x - s * 0.8, y - s * 1.3, x, y - s * 0.4); g.bezierCurveTo(x + s * 0.8, y - s * 1.3, x + s * 1.7, y - s * 0.2, x, y + s); }
        g.fill();
      }
    }));
  }
  // a thin copper wire wound inside the glass, with little warm lights
  function fairyLights(pts) {
    const at = [], turns = 3.6, y1 = H - 0.55;
    const rAt = (y) => { const k = pts.findIndex((p) => p[1] >= y); return pts[Math.max(0, k)][0]; };
    for (let i = 0; i <= 150; i++) { const t = i / 150, y = 0.26 + t * (y1 - 0.26), a = Math.PI + t * turns * Math.PI * 2, r = rAt(y) - 0.07 - Math.sin(i * 0.9) * 0.018; at.push(V(Math.sin(a) * r, y + Math.sin(i * 0.5) * 0.03, Math.cos(a) * r)); }
    const c = new THREE.CatmullRomCurve3(at);
    shell.add(new THREE.Mesh(new THREE.TubeGeometry(c, 420, 0.0065, 4), new THREE.MeshStandardMaterial({ color: '#C98B4E', metalness: 0.7, roughness: 0.4 })));
    const n = 34, bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.023, 10, 8), bulbMat, n), m4 = new THREE.Matrix4();
    const halo = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const p = c.getPointAt((i + 0.5) / n); m4.makeTranslation(p.x, p.y, p.z); bulbs.setMatrixAt(i, m4); halo.set([p.x, p.y, p.z], i * 3); }
    shell.add(bulbs);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(halo, 3));
    const pt = new THREE.Points(g, haloMat); pt.renderOrder = 4; shell.add(pt);
  }
  const haloMat = new THREE.PointsMaterial({ size: 0.24, map: tex.glow('rgba(255,206,120,.85)', 'rgba(255,170,60,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });

  function buildTopper() {
    const t = TOPPERS[st.topper];
    if (st.topper === 'star') {
      const s = add(new THREE.Mesh(starGeo(0.3, 0.5, 0.1), goldMat), cork); s.position.y = 0.43; s.rotation.y = -0.18;
      return;
    }
    const label = t?.emoji || (t?.age && st.age ? String(st.age) : '');
    if (!label) return;
    const tx = t.emoji ? tex.text(label, { font: '180px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif', color: '#000', shadow: null, w: 256, h: 256 }) : tex.text(label, { font: '900 200px Archivo, sans-serif', color: '#F2C14E', shadow: 'rgba(90,50,10,.7)', w: 512, h: 256 });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx.texture, transparent: true })); sp.scale.set(0.5 * (t.emoji ? 1 : tx.aspect * 0.8), 0.5, 1); sp.position.y = 0.42; cork.add(sp);
  }
  function buildTag() {
    if (tag) neckwear.remove(tag);
    tag = null;
    if (!st.name) return;
    const pts = profile(st.shape), y = H - 0.45, k = pts.findIndex((p) => p[1] >= y - 0.12), z = pts[k][0] + 0.1;
    const fam = (NAME_FONTS[st.font] || NAME_FONTS.script).css, text = st.name.slice(0, 30);
    const fontOf = (px) => `${fam.fontStyle === 'italic' ? 'italic ' : ''}${fam.fontWeight} ${px}px ${fam.fontFamily}`;
    const paint = () => tex.canvas(1024, 300, (g) => {
      const r = 46; g.beginPath(); g.moveTo(r, 8); g.lineTo(1024 - r, 8); g.quadraticCurveTo(1016, 8, 1016, r); g.lineTo(1016, 300 - r); g.quadraticCurveTo(1016, 292, 1024 - r, 292); g.lineTo(r, 292); g.quadraticCurveTo(8, 292, 8, 300 - r); g.lineTo(8, r); g.quadraticCurveTo(8, 8, r, 8);
      g.fillStyle = '#FFF4DC'; g.fill(); g.lineWidth = 7; g.strokeStyle = '#D9B982'; g.stroke();
      let px = 150; do { g.font = fontOf(px); px -= 6; } while (g.measureText(text).width > 900 && px > 40);
      g.fillStyle = '#6B3B22'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 512, 164);
    });
    const mat = new THREE.MeshStandardMaterial({ map: paint(), transparent: true, roughness: 0.75, alphaTest: 0.4 });
    tag = add(new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.375), mat), neckwear);
    tag.position.set(0, y - 0.05, z); tag.rotation.set(-0.2, 0, -0.05); tag.renderOrder = 8;
    const mine = tag;
    tex.fontReady(fontOf(150)).then(() => { if (tag !== mine) return; mat.map.dispose(); mat.map = paint(); redraw?.(); });
  }

  // ---------- the wishes ----------
  let list = [], layout = { n: 0, spots: 0, items: [] };
  const halo = tex.glow('rgba(255,255,255,.75)', 'rgba(255,255,255,0)');
  function dress(w, item, i) {
    const k = wishKey(item, i);
    w.body.clear();
    const paper = add(new THREE.Mesh(GEO[k.type], w.m), w.body);
    if (k.type === 'crane') paper.rotation.set(0.1, 0.28, -w.a * 0.7); // its side, wings and long neck to the front
    if (k.type === 'scroll') { add(new THREE.Mesh(BAND, bandMat), w.body); add(new THREE.Mesh(KNOT, bandMat), w.body).position.set(0, 0.1, 0.33); for (const s of [-1, 1]) w.body.add(new THREE.Mesh(CURL, inkMat)).children.at(-1).position.x = s * 0.85; }
    w.m.flatShading = k.type === 'luckystar' || k.type === 'crane'; w.m.needsUpdate = true;
    const near = k.type === 'scroll' ? 1.22 : k.type === 'crane' ? 1.36 : 1.05;
    w.fit = near;
    w.base.set(ITEM_COLORS[k.color].hex);
    // paper keeps its colour under the studio lights: a little deeper than the swatch
    const hsl = {}; w.base.getHSL(hsl); w.base.setHSL(hsl.h, Math.min(1, hsl.s * 1.15), hsl.l * 0.8);
    w.glow.material.color.set(ITEM_COLORS[k.color].hex);
  }
  function buildWishes() {
    wishes.clear();
    const total = Math.min(MAX, Math.max(layout.n, layout.spots, MIN)), n = layout.n;
    const outs = freeSpots(n);
    list = wishSpots(total, st.shape).map((p, i) => {
      const m = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.25, side: THREE.DoubleSide, emissiveIntensity: 0 });
      const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
      g.position.set(p.x, p.y, p.z); body.rotation.set(((i * 5) % 7) * 0.07 - 0.2, ((i * 3) % 7) * 0.12 - 0.36, p.a);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); gl.scale.setScalar(p.s * 4.4); gl.position.z = -0.05; g.add(gl);
      wishes.add(g);
      const f = outs[i]; // its place outside, in the units of the small jar
      const w = { g, body, m, glow: gl, base: new THREE.Color(), home: V(p.x, p.y, p.z), s: p.s, a: p.a, turn: ((i * 3) % 7) * 0.12 - 0.36, fly: f && V(f.x / OPEN_SCALE, f.y / OPEN_SCALE - Y0, 0.3), flyS: f && f.s / OPEN_SCALE, size: 0, lift: 0, lit: false, out: false, flyT: 0, active: false, lvl: 0, i };
      dress(w, layout.items[wishOwner(i, n)], wishOwner(i, n));
      return w;
    });
    return list.map((w) => w.g);
  }

  // gold dust that hangs in the jar once wishes glow
  const DUST = 46, dustGeo = new THREE.BufferGeometry(), dustSeed = [];
  { const rnd = seeded(31); for (let i = 0; i < DUST; i++) dustSeed.push([rnd() * 6.28, 0.2 + rnd() * 0.62, rnd(), rnd() * 6.28]); }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
  const dustMat = new THREE.PointsMaterial({ size: 0.055, map: tex.glow('rgba(255,236,170,1)', 'rgba(255,190,80,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const dust = new THREE.Points(dustGeo, dustMat); dust.renderOrder = 4; dust.frustumCulled = false; jar.add(dust);
  function moveDust(t) {
    const a = dustGeo.attributes.position, pts = profile(st.shape);
    dustSeed.forEach(([ang, r, h, ph], i) => {
      const y = 0.2 + ((h + t * 0.018) % 1) * (H - 0.4), R = pts[Math.max(0, pts.findIndex((p) => p[1] >= y))][0] * r;
      a.setXYZ(i, Math.sin(ang + t * 0.12) * R, y + Math.sin(t * 0.7 + ph) * 0.03, Math.cos(ang + t * 0.12) * R);
    });
    a.needsUpdate = true;
  }
  moveDust(0);

  const warm = new THREE.PointLight(0xffc67a, 0, 6, 1.7); warm.position.set(0, 1.1, 0.9); jar.add(warm);
  let opened = false, openT = 0, litN = 0;
  buildJar();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const me = {
    view: { fov: 30, position: [0, 2.35, 6.9], target: [0, 1.42, 0] },
    set(name, args) {
      const [a, b] = args;
      if (name === 'setFlavor') { st.glass = pick(FLAVORS, a, 'clear'); buildJar(); }
      else if (name === 'setShape') { st.shape = pick(SHAPES, a, 'classic'); buildJar(); } // setCandles follows with the new places
      else if (name === 'setAccent') { st.ribbon = pick(ACCENTS, a, 'red'); buildJar(); }
      else if (name === 'setPattern') { st.pattern = pick(PATTERNS, a, 'lights'); buildJar(); }
      else if (name === 'setTopper') { st.topper = pick(TOPPERS, a, 'star'); st.age = b || 0; buildJar(); }
      else if (name === 'setName') { st.name = a || ''; buildTag(); }
      else if (name === 'setFont') { st.font = a; buildTag(); }
      else if (name === 'setItemStyle') { layout.items[a] = b; list.forEach((w, i) => { if (wishOwner(i, layout.n) === a) dress(w, b, a); }); }
    },
    items(n, o = {}) { layout = { n, spots: o.spots ?? n, items: [...(o.items || [])] }; return buildWishes(); },
    sync(states) {
      litN = 0;
      // an echo moves with its voice: whoever speaks, all their wishes do
      const talk = states.findIndex((s) => s.active), lvl = talk >= 0 && states[talk].speaking ? states[talk].lvl : 0;
      states.forEach((s, i) => {
        const w = list[i]; if (!w) return;
        w.g.visible = !s.hidden;
        w.lit = s.lit && !s.spot; w.out = !s.el?.classList.contains('free') || s.out; w.active = s.active; w.lvl = i === talk ? lvl : 0;
        w.m.color.copy(w.base).multiplyScalar(w.lit ? 1 : 0.4);
        w.m.emissive.copy(w.base); w.m.emissiveIntensity = w.lit ? (w.active ? 0.6 : 0.2) + w.lvl * 0.5 : 0;
        w.m.transparent = s.spot; w.m.opacity = s.spot ? 0.28 : 1;
        w.glow.material.opacity = w.lit ? (w.active ? 0.6 : 0.16) + w.lvl * 0.35 : 0;
        if (w.lit) litN++;
      });
      const k = list.length ? litN / list.length : 0;
      warm.intensity = opened ? 7 : k * 5;
      uni.warm.value = k;
      dustMat.opacity = k * 0.9; haloMat.opacity = k * 0.8;
      bulbMat.color.copy(BULB_OFF).lerp(BULB_ON, k);
      if (still) me.tick(0, 10); // gl.js never ticks then: everything goes straight to where it ends
    },
    event(name) {
      if (name === 'openUp') opened = true;
      if (name === 'closeUp') opened = false;
    },
    tick(t, dt) {
      let moving = litN > 0 && (opened || openT > 0 || list.some((w) => w.active)); // the gold dust drifts while a wish speaks
      if (moving) moveDust(t);
      if (opened || openT > 0) {
        if (openT !== (opened ? 1 : 0)) {
          openT = opened ? Math.min(1, openT + dt / 1.15) : Math.max(0, openT - dt / 0.9);
          const x = openT, up = Math.sin(Math.min(1, x * 1.05) * Math.PI) * 1.05;
          // up, over and down beside the plate, leaning on it
          cork.position.set(1.52 * x, corkHome.y + (0.36 - corkHome.y) * x ** 1.6 + up, 0.75 * x);
          cork.rotation.set(0.5 * x, 0, -1.45 * x - Math.sin(x * Math.PI) * 1.4);
          moving = true;
        }
        world.scale.setScalar(1 - (1 - OPEN_SCALE) * openT * openT * (3 - 2 * openT));
        beam.material.opacity = Math.min(1, openT * 2) * (0.75 + Math.sin(t * 2) * 0.08);
      }
      for (const w of list) {
        const want = (w.active ? 1.3 : 1) * (1 + w.lvl * 0.25) * (w.lit ? 1 : 0.94) * (w.fly ? w.s + (w.flyS - w.s) * w.flyT : w.s) * w.fit;
        w.size = w.size ? w.size + (want - w.size) * Math.min(1, dt * 11) : want;
        if (Math.abs(want - w.size) > 0.002) moving = true;
        w.body.scale.setScalar(w.size);
        w.lift += ((w.active ? 0.24 : 0) - w.lift) * Math.min(1, dt * 9);
        const goal = w.fly && !w.out ? 1 : 0;
        if (w.flyT || goal) {
          w.flyT = goal ? Math.min(1, w.flyT + dt / 1.3) : Math.max(0, w.flyT - dt / 1);
          const x = w.flyT;
          if (x < 0.42) { const q = (x / 0.42) ** 1.4; w.g.position.set(w.home.x * (1 - q), w.home.y + (H + 0.12 - w.home.y) * q, w.home.z * (1 - q)); }
          else { const q = 1 - (1 - (x - 0.42) / 0.58) ** 3; w.g.position.set(w.fly.x * q, H + 0.12 + (w.fly.y - H - 0.12) * q + Math.sin(q * Math.PI) * 0.35, w.fly.z * q + w.lift); }
          w.g.position.y += x * Math.sin(t * 1.3 + w.i) * 0.035;
          w.body.rotation.y = w.turn * (1 - x) + x * Math.sin(t * 0.8 + w.i * 1.7) * 0.35;
          w.body.rotation.z = w.a * (1 - x * 0.7);
          moving = true;
        } else w.g.position.set(w.home.x, w.home.y, w.home.z + w.lift);
      }
      return moving;
    }
  };
  return me;
}
