// The home's gift box at Christmas (2026-12-23, asked by Revallo: the box stays, dressed: Santa hat, lights, snow).
// hero-gift.js keeps the logic (sway, drag, the opening, what comes out). Here the same box is drawn with three.js in
// the same place and size, so the hat, the string of lights and the snow on the lid share its light and shadows.
// Units are the hero's CSS pixels. No WebGL or no three.js: the plain box stays.
const S = 136, L = 148, H = 30, RW = 11;        // look.css .hero-gift: box, lid, lid height, half the ribbon
const VIEW = { w: 480, h: 560, up: 130 };       // the canvas: wider and higher than the stage (340×380), so nothing is cut
const EYE = { z: 900, y: 133 };                 // its perspective: 900px, origin 35 % of 380
const rad = (d) => (d * Math.PI) / 180;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// smooth 3D value noise, -1..1 (folds, snow)
function noise3(x, y, z) {
  const hash = (i, j, k) => { const n = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return n - Math.floor(n); };
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), e = (t) => t * t * (3 - 2 * t), m = (a, b, t) => a + (b - a) * t;
  const u = e(x - i), v = e(y - j), w = e(z - k);
  const f = (dk) => m(m(hash(i, j, k + dk), hash(i + 1, j, k + dk), u), m(hash(i, j + 1, k + dk), hash(i + 1, j + 1, k + dk), u), v);
  return m(f(0), f(1), w) * 2 - 1;
}

function buildBox(T) {
  const root = new T.Group(), lid = new T.Group();
  const add = (parent, geo, mat, cast = true) => { const m = new T.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
  const noiseTex = (size, contrast) => {
    const d = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) { const v = 255 * (0.5 + (Math.random() - 0.5) * contrast); d.set([v, v, v, 255], i * 4); }
    const t = new T.DataTexture(d, size, size);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true;
    return t;
  };
  // a slab with soft edges
  const slab = (w, h, d, r = 2.5) => {
    const s = new T.Shape(), x = w / 2 - r, y = h / 2 - r;
    s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 3 });
    g.translate(0, 0, -(d - 2 * r) / 2);
    return g;
  };
  const paper = new T.MeshStandardMaterial({ color: '#3a322c', roughness: 0.48, metalness: 0.05, bumpMap: noiseTex(128, 0.5), bumpScale: 0.25 });
  const satin = new T.MeshPhysicalMaterial({ color: '#FF5A1F', roughness: 0.38, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new T.Color('#FFB08A') });

  // ----- the box: four walls and a floor, open at the top -----
  const wall = 4, inner = new T.MeshStandardMaterial({ color: '#120f0d', roughness: 0.9 });
  for (let i = 0; i < 4; i++) {
    const side = new T.Group();
    side.rotation.y = (i * Math.PI) / 2;
    const w = add(side, slab(S, S, wall, 1.5), paper); w.position.z = S / 2 - wall / 2;
    const rib = add(side, slab(RW * 2, S, 2, 0.8), satin); rib.position.z = S / 2 + 0.6;
    root.add(side);
  }
  add(root, new T.BoxGeometry(S - 2, 3, S - 2), inner).position.y = -S / 2 + 2;

  // ----- the lid, hinged on its back edge -----
  lid.position.set(0, S / 2, -L / 2);
  const top = new T.Group(); top.position.z = L / 2; lid.add(top); // its middle; y = 0 is the box's rim
  add(top, slab(L, H, L, 3), paper).position.y = H / 2;
  for (const turn of [0, Math.PI / 2]) {
    const g = new T.Group(); g.rotation.y = turn; top.add(g);
    add(g, slab(RW * 2, 2, L + 1, 0.8), satin).position.y = H + 0.4;
    for (const z of [-1, 1]) add(g, slab(RW * 2, H, 2, 0.8), satin).position.set(0, H / 2, (z * (L + 1)) / 2);
  }
  root.add(lid);

  // ----- snow lying on the lid and hanging over its edges: the lid's own surface, thickened where snow lies -----
  {
    const N = 110, over = 20, half = L / 2, pos = [], idx = [];
    for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) {
      const u = (a / N) * 2 * (half + over) - half - over, v = (b / N) * 2 * (half + over) - half - over;
      const ex = Math.max(0, Math.abs(u) - half), ez = Math.max(0, Math.abs(v) - half), drop = Math.min(over, Math.hypot(ex, ez));
      const x = Math.max(-half, Math.min(half, u)), z = Math.max(-half, Math.min(half, v));
      const edge = Math.max(Math.abs(x), Math.abs(z)) / half;                       // more at the edges, and round the hat
      const hat = 1 - smooth(0, 20, Math.abs(Math.hypot(x, z) - 56));
      const n = noise3(x * 0.035 + 4, 0, z * 0.035) + 0.35 * noise3(x * 0.11, 3, z * 0.11);
      const hang = 6 + 8 * (noise3(x * 0.075, 9, z * 0.075) + 0.6);                 // how far this bit hangs down
      let t = (n * 0.9 + smooth(0.55, 1, edge) * 0.75 + hat * 0.6 + 0.3) * 7;
      t = Math.min(t, 7) - (drop > 0 ? 9 * smooth(hang * 0.55, hang, drop) : 0);
      t = Math.max(t, -2.5);
      const c = Math.min(1, drop / 4), nx = drop ? (Math.sign(u) * ex) / drop : 0, nz = drop ? (Math.sign(v) * ez) / drop : 0;
      pos.push(x + nx * t * c, H + 0.8 + t * (1 - c) - drop, z + nz * t * c);
    }
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const i = a * (N + 1) + b; idx.push(i, i + 1, i + N + 1, i + 1, i + N + 2, i + N + 1); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    add(top, g, new T.MeshStandardMaterial({ color: '#EEF4FA', roughness: 0.85 }));
  }

  // ----- the hat: a felt cone that bends over, fur round the brim, the pompom resting on the lid -----
  const hat = new T.Group(); hat.position.y = H + 2; top.add(hat);
  {
    const V = (x, y, z) => new T.Vector3(x, y, z);
    const curve = new T.CatmullRomCurve3([V(0, 0, 0), V(-5, 32, -3), V(1, 64, 0), V(26, 82, 1), V(56, 67, 2), V(71, 39, 4)]);
    const A = 90, B = 64, frames = curve.computeFrenetFrames(A, false), pos = [], uv = [], idx = [];
    for (let a = 0; a <= A; a++) {
      const t = a / A, p = curve.getPointAt(t), bend = smooth(0.3, 0.5, t) * (1 - smooth(0.8, 1, t));
      const r = 47 * (1 - t) ** 0.85 + 6.5 * smooth(0, 1, t) + 3 * Math.sin(t * Math.PI);
      for (let b = 0; b <= B; b++) {
        const th = (b / B) * Math.PI * 2, n = frames.normals[a].clone().multiplyScalar(Math.cos(th)).addScaledVector(frames.binormals[a], Math.sin(th));
        const under = smooth(-0.2, 0.9, -n.y + (n.x + n.z) * 0.4);                  // cloth gathers inside the bend
        const c = Math.cos(th), s = Math.sin(th);
        const fold = 0.075 * noise3(c * 1.5 + 7, s * 1.5, t * 5) + bend * (0.03 + 0.075 * under) * Math.sin(t * 58 + 1.6 * noise3(c * 1.2, s * 1.2, t * 3)) + 0.02 * noise3(c * 5, s * 5, t * 16);
        const q = p.clone().addScaledVector(n, r * (1 + fold));
        pos.push(q.x, q.y, q.z); uv.push((b / B) * 3, t * 2);
      }
    }
    for (let a = 0; a < A; a++) for (let b = 0; b < B; b++) { const i = a * (B + 1) + b; idx.push(i, i + 1, i + B + 1, i + 1, i + B + 2, i + B + 1); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    add(hat, g, new T.MeshPhysicalMaterial({ color: '#B3121D', roughness: 0.92, side: T.DoubleSide, bumpMap: noiseTex(256, 1), bumpScale: 0.3, sheen: 1, sheenRoughness: 0.45, sheenColor: new T.Color('#FF5A55') }));

    // fur = the same shape again and again, each a little bigger with fewer hairs left
    const hairs = (geo, len, ru, rv, at) => {
      const tex = noiseTex(128, 1); tex.repeat.set(ru, rv);
      const core = add(hat, geo, new T.MeshStandardMaterial({ color: '#D9D2CB', roughness: 1 })); core.position.copy(at);
      const n = 18, P = geo.attributes.position, Q = geo.attributes.normal;
      for (let i = 1; i <= n; i++) {
        const k = i / n, sh = geo.clone(), a = sh.attributes.position;
        for (let j = 0; j < a.count; j++) {
          const lump = 1 + 0.35 * noise3(P.getX(j) * 0.09, P.getY(j) * 0.09, P.getZ(j) * 0.09), d = len * k * lump;
          a.setXYZ(j, P.getX(j) + Q.getX(j) * d, P.getY(j) + Q.getY(j) * d - k * k * len * 0.25, P.getZ(j) + Q.getZ(j) * d);
        }
        const m = new T.MeshStandardMaterial({ color: new T.Color('#CFC7C0').lerp(new T.Color('#FFFFFF'), k), roughness: 1, alphaMap: tex, alphaTest: 0.12 + 0.8 * k });
        add(hat, sh, m, false).position.copy(at);
      }
    };
    const brim = new T.TorusGeometry(47, 10, 18, 90); brim.rotateX(Math.PI / 2);
    hairs(brim, 6.5, 2.2, 0.55, V(0, 8, 0));
    hairs(new T.SphereGeometry(11.5, 36, 24), 7, 0.75, 0.4, V(75, 21, 5));
  }

  // ----- the string of lights: one wire wound twice round the box, hanging a little between the corners -----
  const bulbs = [];
  {
    const R = S / 2 + 4.5, cut = 7, turns = 2, y0 = 40, y1 = -46, pts = [];
    const ring = (f) => { // f 0..4 round the box, the corners cut
      const side = Math.floor(f) % 4, u = f - Math.floor(f), x = (u * 2 - 1) * (R - cut * 0.4), z = R - cut * smooth(0.86, 1, Math.abs(u * 2 - 1)) * 0.6;
      const a = (side * Math.PI) / 2;
      return [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a), u];
    };
    const steps = turns * 4 * 10;
    for (let i = 0; i <= steps; i++) {
      const f = (i / steps) * turns * 4, [x, z, u] = ring(Math.min(f, turns * 4 - 1e-4));
      const sag = (11 + 5 * noise3(Math.floor(f) * 3.7, 1, 0)) * 4 * u * (1 - u);
      pts.push(new T.Vector3(x, y0 + (y1 - y0) * (i / steps) - sag + 1.5 * noise3(i * 0.4, 5, 0), z));
    }
    const wire = new T.CatmullRomCurve3(pts), green = new T.MeshStandardMaterial({ color: '#1F4A30', roughness: 0.6 });
    add(root, new T.TubeGeometry(wire, 420, 1.15, 6), green);
    // a second strand twisted round the first, as on a real string
    const twist = wire.getSpacedPoints(420).map((p, i) => new T.Vector3(p.x + Math.sin(i * 0.9) * 1, p.y + Math.cos(i * 0.9) * 1.3, p.z + Math.cos(i * 0.9) * 0.6));
    add(root, new T.TubeGeometry(new T.CatmullRomCurve3(twist), 840, 0.75, 5), green);
    const glass = new T.LatheGeometry([[0, -15], [1.6, -14], [3.5, -10.5], [4.3, -7], [3.8, -3.5], [2.6, -1], [2.4, 0]].map(([x, y]) => new T.Vector2(x, y)), 16);
    const cap = new T.CylinderGeometry(2.5, 2.9, 5.5, 12), glowTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(0.25, 'rgba(255,255,255,.32)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      return new T.CanvasTexture(c);
    })();
    const COLORS = ['#FF9E1F', '#FF1E14', '#12B84A', '#FF9E1F', '#1F78FF'], n = 38;
    for (let i = 0; i < n; i++) {
      const p = wire.getPointAt((i + 0.5) / n), g = new T.Group(), color = new T.Color(COLORS[i % COLORS.length]);
      const out = Math.abs(p.x) > Math.abs(p.z) ? new T.Vector3(Math.sign(p.x), 0, 0) : new T.Vector3(0, 0, Math.sign(p.z));
      g.position.copy(p).addScaledVector(out, 2.2);
      g.rotation.set(-out.z * 0.22 + noise3(i * 1.7, 0, 0) * 0.3, 0, out.x * 0.22 + noise3(i * 2.3, 4, 0) * 0.45);
      add(g, cap, green).position.y = -2;
      const mat = new T.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 1.5, roughness: 0.15, clearcoat: 1 });
      add(g, glass, mat, false).position.y = -4;
      const glow = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
      glow.scale.setScalar(40); glow.position.set(out.x * 5, -11, out.z * 5); g.add(glow);
      root.add(g);
      bulbs.push({ mat, glow: glow.material, phase: noise3(i * 5.1, 2, 0) * 9 });
    }
    // the bulbs' light on the paper: one warm lamp in front of every side
    for (let i = 0; i < 4; i++) {
      const lamp = new T.PointLight(['#FFB060', '#FF8A5A', '#FFB060', '#9FD0A0'][i], 2600, 130);
      lamp.position.set(Math.sin((i * Math.PI) / 2) * (S / 2 + 26), -14, Math.cos((i * Math.PI) / 2) * (S / 2 + 26));
      root.add(lamp);
    }
  }
  const inside = new T.PointLight('#FFB84D', 0, 260); inside.position.y = -10; root.add(inside);
  return { root, lid, hat, bulbs, inside };
}

function fallingSnow(section) {
  const snow = document.createElement('div');
  snow.className = 'hero-snow';
  snow.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 46; i++) {
    const f = document.createElement('i'), near = Math.random() ** 2.2, size = 2 + near * 7, time = 17 - near * 8 + Math.random() * 3; // near = bigger, faster, softer
    f.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;opacity:${0.35 + Math.random() * 0.45};filter:blur(${(0.4 + near * 1.3).toFixed(1)}px);animation-duration:${time}s,${3 + Math.random() * 3}s;animation-delay:${-Math.random() * time}s,${-Math.random() * 5}s;--dx:${Math.round(8 + Math.random() * 22)}px`;
    snow.append(f);
  }
  section.querySelector('.part-acc').append(snow);
}

// hero = what heroGift3d() returned
export async function dressForChristmas(hero, section) {
  fallingSnow(section);
  let T, renderer;
  const canvas = document.createElement('canvas');
  try {
    T = await import('./vendor/three.module.min.js');
    renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch { return; }
  const { stage, rig } = hero, phone = matchMedia('(pointer: coarse)').matches;
  canvas.className = 'hg-gl';
  canvas.setAttribute('aria-hidden', 'true');
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(VIEW.w, VIEW.h, false);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  const scene = new T.Scene(), box = buildBox(T);
  scene.add(box.root);
  // a dim studio for soft reflections, a warm key light from the upper left, a cool rim from behind
  const room = new T.Scene();
  const panel = (color, x, y, z, w, h) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color, side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  room.background = new T.Color('#1a1613');
  panel('#fff3e2', -4, 6, 4, 5, 4); panel('#ffb27a', 6, 1, 3, 2, 5); panel('#8fb4ff', 1, 4, -7, 7, 3);
  const pm = new T.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(room, 0.04).texture;
  pm.dispose();
  scene.add(new T.HemisphereLight('#fff1e0', '#3a2417', 1.3));
  const key = new T.DirectionalLight('#FFF0DC', 2.6);
  key.position.set(-190, 380, 300); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.bias = -0.0006; key.shadow.normalBias = 1.2;
  Object.assign(key.shadow.camera, { left: -190, right: 190, top: 230, bottom: -190, near: 50, far: 1000 });
  scene.add(key);
  const rim = new T.DirectionalLight('#9DBBFF', 1.1); rim.position.set(160, 160, -260); scene.add(rim);

  // the stage's own CSS perspective, so what flies out of the box still starts at its mouth
  const cam = new T.Camera(), near = 100, k = near / EYE.z;
  cam.position.z = EYE.z;
  cam.projectionMatrix.makePerspective((-VIEW.w / 2) * k, (VIEW.w / 2) * k, (EYE.y + VIEW.up) * k, (EYE.y + VIEW.up - VIEW.h) * k, near, 2000);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  const place = () => {
    const cs = getComputedStyle(rig);
    box.root.scale.setScalar(parseFloat(cs.scale) || 1);
    box.baseY = EYE.y - parseFloat(cs.top);
  };
  place();
  addEventListener('resize', place);

  let open = 0, speed = 0, last = 0, lean = 0, leanV = 0, squash = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  hero.onPose = ({ rx, ry, fy, now }) => {
    if (phone && now - last < 30) return; // about 30 a second is enough on a phone
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016), t = now / 1000;
    last = now;
    // the lid on a spring; the hat leans after it
    const to = rig.classList.contains('hg-open') ? 1 : 0;
    speed += ((to - open) * 130 - speed * 13) * dt; open = Math.max(-0.02, open + speed * dt);
    if (open < 0) speed = Math.abs(speed) * 0.2;
    leanV += (-lean * 90 - leanV * 7 - speed * 2.2) * dt; lean += leanV * dt;
    squash += ((stage.querySelector('.hg-squash') ? 1 : 0) - squash) * Math.min(1, dt * 18);
    const { root, lid, hat, bulbs, inside } = box, s = parseFloat(getComputedStyle(rig).scale) || 1;
    root.position.y = box.baseY - fy - squash * 8 * s;
    root.scale.set(s * (1 + 0.07 * squash), s * (1 - 0.12 * squash), s * (1 + 0.07 * squash));
    root.rotation.set(rad(-rx), rad(ry), 0);
    lid.position.y = S / 2 + 62 * open;
    lid.rotation.set(rad(-34) * open, 0, rad(9) * open);
    hat.rotation.set(lean * 0.12, 0, -lean * 0.1);
    inside.intensity = 9000 * Math.max(0, open);
    for (const b of bulbs) { const v = still ? 1 : 0.72 + 0.28 * Math.sin(t * 1.5 + b.phase); b.mat.emissiveIntensity = 0.25 + 0.75 * v; b.glow.opacity = 0.75 * v; }
    renderer.render(scene, cam);
    if (!canvas.isConnected) { rig.after(canvas); requestAnimationFrame(() => stage.classList.add('hg-3d')); }
  };
  canvas.addEventListener('webglcontextlost', () => { hero.onPose = null; stage.classList.remove('hg-3d'); canvas.remove(); });
}
