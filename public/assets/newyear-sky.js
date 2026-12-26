// The New Year banner's picture (newyear-banner.js, 2026-12-26) in three.js: a night city in three rows, a moon, the year
// as gold and red foil balloons, a stacked tower, a big wheel, and fireworks that light the roofs. It is laid out round the
// banner's words and countdown (their boxes are measured), draws ~30 times a second only while it is on screen, and is one
// still picture with reduced motion. nightSky(canvas, { year, words, count }) → { stop }. `at` = one still moment (tests).
import { loadThree } from './gl.js';

const GROUND = -7.6;
const PALETTE = ['#FFB020', '#FF5A7E', '#7C9BFF', '#58E0C4', '#FF7A3C', '#D08CFF'];
const SPARKS = 130, LAUNCH_EVERY = 5.7;
// the balloons' digits: tubes through these points; `o` = a closed loop [cx, cy, rx, ry]
const DIGITS = {
  0: [{ o: [0, 0.1, 1.35, 2.65] }],
  1: [[[-0.9, 1.9], [-0.3, 2.35], [0.25, 2.8]], [[0.25, 2.8], [0.25, 0], [0.25, -2.6]]],
  2: [[[-1.35, 1.75], [-0.95, 2.55], [0, 2.85], [1.05, 2.5], [1.35, 1.55], [0.95, 0.45], [0, -0.65], [-0.85, -1.65], [-1.35, -2.5]], [[-1.35, -2.5], [0, -2.54], [1.4, -2.5]]],
  3: [[[-1.2, 2.3], [-0.3, 2.8], [0.8, 2.6], [1.25, 1.7], [0.8, 0.7], [-0.1, 0.3]], [[-0.1, 0.3], [1, -0.1], [1.4, -1.2], [0.9, -2.3], [-0.2, -2.65], [-1.3, -2.1]]],
  4: [[[0.6, 2.8], [-0.4, 0.9], [-1.4, -0.8]], [[-1.4, -0.8], [0, -0.84], [1.5, -0.8]], [[0.7, 0.8], [0.7, -1], [0.7, -2.6]]],
  5: [[[1.2, 2.7], [0, 2.74], [-1.1, 2.7]], [[-1.1, 2.7], [-1.15, 1.6], [-1.2, 0.5]], [[-1.2, 0.5], [0, 0.85], [1.15, 0.2], [1.35, -1.1], [0.6, -2.35], [-0.5, -2.6], [-1.35, -2.1]]],
  6: [[[0.9, 2.7], [-0.4, 1.9], [-1.2, 0.4], [-1.3, -1.1]], { o: [0, -1.1, 1.3, 1.45] }],
  7: [[[1.4, 2.7], [0.95, 1.4], [0.35, 0], [-0.1, -1.4], [-0.3, -2.6]], [[-1.35, 2.7], [0, 2.74], [1.4, 2.7]]],
  8: [{ o: [0, 1.6, 1.05, 1.2] }, { o: [0, -1.2, 1.35, 1.4] }],
  9: [{ o: [0, 1.3, 1.3, 1.45] }, [[1.3, 1.3], [1.2, -0.2], [0.4, -1.7], [-0.9, -2.5]]]
};

export async function nightSky(canvas, { year, words, count, at = null }) {
  const THREE = await loadThree();
  await document.fonts.ready; // the words are measured
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const vec = (x, y, z = 0) => new THREE.Vector3(x, y, z);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const scene = new THREE.Scene();
  const paint = (w, h, f) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    f(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  // ---------- the sky, its light and what the gold reflects ----------
  scene.background = paint(4, 256, (g) => {
    const l = g.createLinearGradient(0, 0, 0, 256);
    l.addColorStop(0, '#0B0A24'); l.addColorStop(0.5, '#1C1550'); l.addColorStop(0.82, '#4A2470'); l.addColorStop(1, '#8A3A6E');
    g.fillStyle = l; g.fillRect(0, 0, 4, 256);
  });
  scene.fog = new THREE.Fog('#3B2266', 78, 128);
  const studio = new THREE.Scene();
  studio.background = new THREE.Color('#1b1238');
  for (const [c, x, y, z, w, h, k] of [['#fff1d0', 0, 9, 3, 12, 4, 9], ['#ff7a3c', -9, 1, 4, 3, 9, 5], ['#7c8cff', 9, 0, 3, 3, 9, 5], ['#ffd58a', 2, -8, 6, 10, 2, 3], ['#ffffff', -4, 5, 9, 3, 3, 9]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m);
  }
  const pmrem = new THREE.PMREMGenerator(renderer), env = pmrem.fromScene(studio, 0.03).texture;
  scene.add(new THREE.HemisphereLight('#C3AEFF', '#6a2f4c', 1.35));
  const moonlight = new THREE.DirectionalLight('#FFE6E0', 1.5);
  moonlight.position.set(-20, 18, 24);
  scene.add(moonlight);
  {
    const p = [], c = [];
    for (let i = 0; i < 420; i++) { p.push((rnd() - 0.5) * 150, rnd() * 14 - 3, -34); const b = 0.25 + rnd() * 0.75; c.push(b, b, b * 1.1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true })));
  }
  const moon = new THREE.Mesh(new THREE.SphereGeometry(1.55, 40, 28), new THREE.MeshStandardMaterial({ color: '#FFF0CF', roughness: 1, fog: false, emissive: '#5b4a35', map: paint(256, 128, (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(190,170,150,${0.25 + rnd() * 0.4})`; g.beginPath(); g.arc(rnd() * 256, 14 + rnd() * 100, 2 + rnd() * 9, 0, 7); g.fill(); }
  }) }));
  scene.add(moon);

  // ---------- the city ----------
  const windows = paint(256, 256, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const r = rnd();
      if (r >= 0.52) continue;
      g.fillStyle = r < 0.32 ? '#FFC46B' : r < 0.44 ? '#FF9450' : '#9DB4FF';
      g.globalAlpha = 0.55 + rnd() * 0.45;
      g.fillRect(x * 32 + 8, y * 32 + 7, 16, 18);
    }
  });
  windows.wrapS = windows.wrapT = THREE.RepeatWrapping;
  windows.anisotropy = 8;
  const walls = ['#5A3F86', '#40306C', '#7A4482', '#4B3C78'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, emissive: '#fff', emissiveMap: windows, emissiveIntensity: 1.05 }));
  const roof = new THREE.MeshStandardMaterial({ color: '#A07BB8', roughness: 0.8 });
  const beacons = [];
  function house(x, z, w, h, d, turn, k) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, ox = Math.floor(rnd() * 8) / 8, oy = Math.floor(rnd() * 8) / 8;
    // whole windows on every wall, whatever its size
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ox + uv.getX(i) * Math.max(2, Math.round((i < 8 ? d : w) / 0.62)) / 8, oy + uv.getY(i) * Math.max(2, Math.round(h / 0.72)) / 8);
    const put = (mesh, y) => { mesh.position.set(x, GROUND + y, z); mesh.rotation.y = turn; scene.add(mesh); return mesh; };
    put(new THREE.Mesh(g, [walls[k], walls[k], roof, roof, walls[k], walls[k]]), h / 2);
    put(new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, 0.45, d * 0.45), roof), h + 0.2);
    if (rnd() < 0.3) {
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 1.5, 6), roof), h + 1.1);
      const b = put(new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: '#FF4A3A' })), h + 1.9);
      b.userData.at = rnd() * 6;
      beacons.push(b);
    }
  }
  for (const [z, low, high, step] of [[-20, 3, 6.2, 3.5], [-9, 1.9, 4, 3.3], [3, 1, 2.3, 3.1]])
    for (let x = -66; x < 66; x += step * (0.8 + rnd() * 0.5)) house(x, z + rnd() * 3, 1.9 + rnd() * 1.4, low + rnd() * (high - low), 1.9 + rnd() * 1.2, (rnd() < 0.5 ? -1 : 1) * (0.3 + rnd() * 0.4), Math.floor(rnd() * 4));

  const tower = new THREE.Group();
  {
    const m = new THREE.MeshStandardMaterial({ color: '#2F8E86', roughness: 0.4, metalness: 0.3, emissive: '#1f6e66', emissiveIntensity: 0.8 }), light = new THREE.MeshBasicMaterial({ color: '#FFD98A' });
    const add = (g, mat, y) => { const o = new THREE.Mesh(g, mat); o.position.y = y; o.rotation.y = 0.62; tower.add(o); };
    add(new THREE.CylinderGeometry(1, 1.45, 2.6, 4), m, 1.3);
    for (let i = 0; i < 7; i++) {
      add(new THREE.CylinderGeometry(1.12 - i * 0.03, 0.86 - i * 0.03, 0.86, 4), m, 3.05 + i * 0.92);
      add(new THREE.CylinderGeometry(1.16 - i * 0.03, 1.16 - i * 0.03, 0.08, 4), light, 3.5 + i * 0.92);
    }
    add(new THREE.CylinderGeometry(0.4, 0.6, 0.8, 4), m, 9.7);
    add(new THREE.CylinderGeometry(0.03, 0.13, 2, 8), light, 11);
    tower.scale.setScalar(0.92); tower.position.set(0, GROUND, -6); scene.add(tower);
  }
  const wheel = new THREE.Group(), rim = new THREE.Group();
  {
    const m = new THREE.MeshStandardMaterial({ color: '#FF6FA0', emissive: '#c22d63', emissiveIntensity: 0.7, roughness: 0.4 });
    for (const z of [-0.35, 0.35]) { const t = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.08, 8, 48), m); t.position.z = z; rim.add(t); }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, c = ['#FFB020', '#6C8CFF', '#3FB8A5', '#FF5A1F'][i % 4];
      if (i < 6) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 5.4, 5), m); s.rotation.z = a; rim.add(s); }
      const cab = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.8 }));
      cab.position.set(Math.cos(a) * 2.7, Math.sin(a) * 2.7, 0); rim.add(cab);
    }
    wheel.add(rim);
    for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4, 6), m); leg.position.set(s * 0.8, -1.85, 0.5); leg.rotation.z = s * 0.42; wheel.add(leg); }
    wheel.position.set(0, GROUND + 3.6, 5); wheel.rotation.y = -0.5; scene.add(wheel);
  }

  // ---------- the year in foil balloons ----------
  const foil = (color, k) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.2, envMap: env, envMapIntensity: k, fog: false });
  const gold = foil('#FFB02E', 1.25), red = foil('#FF7A45', 1.35), string = new THREE.MeshBasicMaterial({ color: '#FFE3A6' });
  const balloon = (digit, mat) => {
    const g = new THREE.Group(), R = 0.8;
    for (const part of DIGITS[digit]) {
      const closed = Boolean(part.o);
      const pts = closed ? Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2, [cx, cy, rx, ry] = part.o; return vec(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry); }) : part.map(([x, y]) => vec(x, y));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), 64, R, 20, closed), mat));
      if (!closed) for (const e of [pts[0], pts.at(-1)]) { const s = new THREE.Mesh(new THREE.SphereGeometry(R, 20, 14), mat); s.position.copy(e); g.add(s); }
    }
    const knot = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.35, 10), mat); knot.position.y = -3.35; g.add(knot);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([vec(0, -3.4), vec(0.35, -4.6), vec(-0.3, -6), vec(0.2, -8)]), 24, 0.03, 5), string));
    scene.add(g);
    return g;
  };
  const digits = [...String(year)].map((d, i) => balloon(d, i % 2 ? red : gold));

  // ---------- the fireworks: 6 in turn, each a rising spark, then a ball of trails ----------
  const glow = paint(32, 32, (g) => { const l = g.createRadialGradient(16, 16, 0, 16, 16, 16); l.addColorStop(0, '#fff'); l.addColorStop(0.35, 'rgba(255,255,255,.7)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.fillRect(0, 0, 32, 32); });
  const additive = { vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false };
  const buffer = (n, mesh, mat) => {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new mesh(g, mat); m.frustumCulled = false; scene.add(m);
    return { pos, col, g };
  };
  const works = Array.from({ length: 6 }, (_, k) => {
    const dir = Array.from({ length: SPARKS }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / SPARKS, q = Math.sqrt(1 - y * y), a = i * 2.39996, s = 0.86 + rnd() * 0.2; return [Math.cos(a) * q * s, y * s, Math.sin(a) * q * s]; });
    const light = k < 3 ? new THREE.PointLight('#fff', 0, 60, 1.2) : null;
    if (light) scene.add(light);
    return { dir, light, trails: buffer(SPARKS * 6, THREE.LineSegments, new THREE.LineBasicMaterial(additive)), heads: buffer(SPARKS, THREE.Points, new THREE.PointsMaterial({ ...additive, size: 6, sizeAttenuation: false, map: glow })),
      off: k * 0.95, turn: -1, c: vec(0, 0, -13), r: 4, a: new THREE.Color(), b: new THREE.Color() };
  });
  const RISE = 0.7, LIFE = 2.6;
  function launch(t, from, to) {
    works.forEach((f, k) => {
      const q = t + f.off + 20, n = Math.floor(q / LAUNCH_EVERY), z = n * 7 + k * 13;
      let u = q - n * LAUNCH_EVERY;
      if (n !== f.turn) { // a new one: its place, size and two colours
        f.turn = n;
        const w = Math.abs(Math.sin(z * 12.9898) * 43758.5) % 1, w2 = Math.abs(Math.sin(z * 78.233) * 12543.1) % 1;
        f.c.set(from + (to - from) * ((k + 0.15 + w * 0.7) / 6), 1.2 + w2 * 4, -15);
        f.r = 3.4 + w2 * 2.6;
        f.a.set(PALETTE[z % 6]); f.b.set(PALETTE[(z + 2) % 6]);
      }
      const { c, trails, heads } = f;
      trails.col.fill(0); heads.col.fill(0);
      if (f.light) f.light.intensity = 0;
      if (u < RISE) {
        for (let i = 0; i < 14; i++) {
          const e = Math.max(0, u - i * 0.022) / RISE, b = (1 - i / 14) * 0.9;
          heads.pos.set([c.x + Math.sin(e * 9) * 0.12, GROUND + (c.y - GROUND) * (1 - (1 - e) ** 2), c.z], i * 3);
          heads.col.set([b, b * 0.75, b * 0.4], i * 3);
        }
      } else if ((u -= RISE) < LIFE) {
        const where = (d, s) => { const e = f.r * (1 - Math.exp(-2.6 * s)); return [c.x + d[0] * e, c.y + d[1] * e - 0.42 * s * s, c.z + d[2] * e]; };
        const fade = Math.max(0, 1 - u / LIFE) ** 1.3 * Math.min(1, 0.08 + u * 3.2);
        for (let i = 0; i < SPARKS; i++) {
          const d = f.dir[i], C = i % 3 ? f.a : f.b, B = fade * (u > 1.1 ? 0.45 + 0.55 * Math.sin(u * 34 + i * 5) : 1);
          let p = where(d, u);
          heads.pos.set(p, i * 3);
          heads.col.set([C.r * B + B * 0.45, C.g * B + B * 0.45, C.b * B + B * 0.45], i * 3);
          for (let s = 0; s < 3; s++) {
            const o = where(d, Math.max(0, u - (s + 1) * 0.12)), j = (i * 3 + s) * 6, b0 = fade * (1 - s / 3) * 1.7, b1 = fade * (1 - (s + 1) / 3) * 1.7;
            trails.pos.set([...p, ...o], j);
            trails.col.set([C.r * b0, C.g * b0, C.b * b0, C.r * b1, C.g * b1, C.b * b1], j);
            p = o;
          }
        }
        if (f.light) { f.light.position.set(c.x, c.y, c.z + 7); f.light.color.copy(f.a); f.light.intensity = 420 * Math.exp(-2.4 * u); }
      }
      for (const b of [trails, heads]) b.g.attributes.position.needsUpdate = b.g.attributes.color.needsUpdate = true;
    });
  }

  // ---------- layout: round the words and the countdown, wherever the page puts them ----------
  const camera = new THREE.PerspectiveCamera(9, 1, 1, 300);
  let lay = null, ratio = Math.min(2, devicePixelRatio), pointer = 0;
  function measure() {
    const r = canvas.getBoundingClientRect(), w = r.width, h = r.height;
    if (!w) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const unit = 13 / h, half = (w * unit) / 2, phone = w < 500;
    const left = (words.getBoundingClientRect().right - r.left) * unit - half, right = (count.getBoundingClientRect().left - r.left) * unit - half;
    const k = phone ? 0.62 : Math.max(0.5, Math.min(1, (right - left - 3) / 19) * 1.12), mid = phone ? half - 6.2 : (left + right) / 2, wide = 9.6 * k;
    lay = { half, phone, left, k, mid };
    for (const d of digits) d.scale.setScalar(k);
    moon.position.set(phone ? half - 11.6 : left + 3.2, phone ? 2.6 : 2.3, -20);
    moon.scale.setScalar(phone ? 0.6 : 1);
    const g1 = mid - wide - left, g2 = right - mid - wide;
    tower.visible = !phone && g1 > 6;
    tower.position.x = mid - wide - g1 * 0.36;
    wheel.visible = phone || g2 > 6;
    wheel.position.set(phone ? half - 13.4 : mid + wide + g2 * 0.48, GROUND + (phone ? 2.3 : 4.4), 5);
    wheel.scale.setScalar(phone ? 0.62 : 1.15);
    for (const f of works) f.turn = -1;
  }
  function draw(t) {
    if (!lay) return;
    const { half, phone, left, k, mid } = lay;
    camera.position.set(pointer * 5 + Math.sin(t * 0.25) * 2.2, 10, 82);
    camera.lookAt(0, -0.4, 0);
    camera.updateProjectionMatrix();
    digits.forEach((d, i) => {
      const bob = Math.sin(t * 1.1 + i * 1.3) * 0.22;
      if (phone) d.position.set(mid + (i % 2 ? 1.75 : -1.75), (i < 2 ? 3.1 : -1.35) + bob * 0.6, 8); // two rows of two
      else d.position.set(mid + (i - 1.5) * 4.55 * k, 0.7 + bob + (i % 2 ? 0.35 : -0.1), 8);
      d.rotation.set(-0.08, Math.sin(t * 0.6 + i) * 0.34, Math.sin(t * 0.9 + i * 2) * 0.06);
    });
    moon.rotation.y = t * 0.03;
    rim.rotation.z = t * 0.25;
    for (const b of beacons) b.visible = Math.sin(t * 2.4 + b.userData.at) > -0.2;
    launch(t, phone ? left : left - 4, half + (phone ? 2 : -2));
    renderer.render(scene, camera);
  }

  // ---------- the loop ----------
  const still = at ?? (matchMedia('(prefers-reduced-motion: reduce)').matches ? 3.2 : null);
  let raf = 0, last = 0, seen = true, every = 32, slow = 0;
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const gap = now - last;
    if (gap < every) return;
    last = now;
    // a weak phone: fewer pixels first, then fewer frames
    if (gap > 60 && gap < 400) { if (++slow === 20 && ratio > 1) { ratio = 1; slow = 0; measure(); } else if (slow === 20) every = 80; } else if (gap < 45) slow = 0;
    draw(now / 1000);
  };
  const sync = () => {
    cancelAnimationFrame(raf); raf = 0;
    if (still == null && seen && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); }
  };
  const fit = new ResizeObserver(() => { measure(); draw(still ?? performance.now() / 1000); });
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); });
  const move = (e) => { pointer += ((e.clientX / innerWidth - 0.5) * 2 - pointer) * 0.15; };
  const stop = () => {
    cancelAnimationFrame(raf); raf = 0; fit.disconnect(); io.disconnect();
    document.removeEventListener('visibilitychange', sync); removeEventListener('pointermove', move);
    pmrem.dispose(); renderer.dispose();
  };
  canvas.addEventListener('webglcontextlost', () => { stop(); canvas.style.opacity = 0; });
  measure(); draw(still ?? performance.now() / 1000);
  fit.observe(canvas); io.observe(canvas);
  document.addEventListener('visibilitychange', sync);
  addEventListener('pointermove', move, { passive: true });
  return { stop };
}
