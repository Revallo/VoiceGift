// The lanterns in real 3D (2026-12-03): strings across the night with one lantern per voice hanging from them: a round
// ribbed paper lantern, a sky lantern, star, heart, a Hội An silk lantern, a capiz shell lantern, a red lantern or a
// woven ketupat. Unlit = dark paper; lit = glowing from inside. Finale: they rise into the sky (Hội An ones settle on
// the river). Laid out where lanterns.js puts them (lanternSpots), so the composition matches the 2D one.
import { LIGHTS, SHAPES, ACCENTS, PATTERNS, TOPPERS, lanternSpots, onRiver } from './lanterns.js';
import { ITEM_COLORS } from './item-options.js';
import { motifPattern } from './local.js';
import { NAME_FONTS } from './stage.js';
import { colorFor, initials as initialsOf } from './common.js';

const W = 390, H = 330, K = 0.0122; // stage px → world units at z = 0 (camera below)
const X = (x) => (x - W / 2) * K, Y = (y) => 1.6 + (H / 2 - y) * K;
const sagY = (base, x) => base + 22 * (1 - ((x - 195) / 205) ** 2);
const strings = (total) => total <= 0 ? [] : total <= 4 ? [66] : total <= 12 ? [24, 108] : [8, 67, 126];

export function model({ THREE, root, opts, tex, redraw }) {
  const st = { light: LIGHTS[opts.flavor] ? opts.flavor : 'vanilla', shape: SHAPES[opts.shape] ? opts.shape : 'classic', accent: opts.accent || 'auto', pattern: opts.pattern || 'plain', topper: opts.topper || 'none', name: opts.name || '', font: opts.font || 'script', names: opts.names || '', local: opts.local || '' };
  const lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(Math.max(x, 0.0005), y)), seg);
  const add = (m, p) => { m.castShadow = true; p.add(m); return m; };

  // ---------- one lantern body per shape, unit size (height 1), centred ----------
  const GEO = {};
  const ribbed = (n, bulge = 0.5, ribs = 14, depth = 0.04) => { const p = []; for (let i = 0; i <= n; i++) { const t = i / n; p.push([bulge * Math.pow(Math.sin(Math.PI * t), 0.75) + 0.12, t - 0.5]); } const g = lathe(p, 64), pos = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const a = Math.atan2(v.z, v.x), k = 1 - depth * Math.abs(Math.cos(a * ribs / 2)); pos.setXYZ(i, v.x * k, v.y, v.z * k); } g.computeVertexNormals(); return g; };
  GEO.classic = () => ribbed(24, 0.42);
  GEO.xi = () => ribbed(24, 0.46, 16, 0.05);
  GEO.hoian = () => { const p = []; for (let i = 0; i <= 24; i++) { const t = i / 24; p.push([0.1 + 0.36 * Math.pow(Math.sin(Math.PI * t), 1.4) * (1 + 0.25 * Math.sin(Math.PI * t * 2) * 0), t - 0.5]); } const g = lathe(p, 64), pos = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const a = Math.atan2(v.z, v.x), k = 1 - 0.06 * Math.abs(Math.sin(a * 6)); pos.setXYZ(i, v.x * k, v.y, v.z * k); } g.computeVertexNormals(); return g; };
  GEO.sky = () => lathe([[0.22, -0.5], [0.3, -0.2], [0.38, 0.3], [0.36, 0.48], [0, 0.5]], 40);
  const extruded = (shape) => { const g = new THREE.ExtrudeGeometry(shape, { depth: 0.32, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 4, curveSegments: 18 }); g.center(); return g; };
  GEO.star = () => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.22 : 0.5; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return extruded(s); };
  GEO.heart = () => { const s = new THREE.Shape(); s.moveTo(0, -0.42); s.bezierCurveTo(-0.62, 0.02, -0.38, 0.48, 0, 0.22); s.bezierCurveTo(0.38, 0.48, 0.62, 0.02, 0, -0.42); return extruded(s); };
  GEO.capiz = () => { const g = new THREE.CylinderGeometry(0.42, 0.42, 0.16, 48); g.rotateX(Math.PI / 2); return g; };
  GEO.ketupat = () => { const g = new THREE.OctahedronGeometry(0.48, 0); g.scale(0.85, 1, 0.55); return g; };
  const geo = (k) => tex.once(`lgeo${k}`, GEO[k] || GEO.classic);
  const capGeo = tex.once('lcap', () => new THREE.CylinderGeometry(0.16, 0.2, 0.07, 24));
  const tassel = tex.once('ltassel', () => new THREE.CylinderGeometry(0.02, 0.05, 0.3, 10));

  // the print on the paper (gift.cake.pattern), white on transparent, multiplied by the paper colour
  const patternTex = (k) => {
    if (['kawung', 'laithai', 'banig', 'blossom'].includes(k)) {
      const local = { kawung: 'id', laithai: 'th', banig: 'ph', blossom: 'vn' }[k];
      return tex.once(`lpat${k}`, () => { const c = document.createElement('canvas'); c.width = c.height = 256; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); const img = new Image(); img.onload = () => { const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256); g.drawImage(img, 0, 0, 256, 256); t.needsUpdate = true; redraw?.(); }; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112"><defs>${motifPattern(local, 'm')}</defs><rect width="112" height="112" fill="#fff"/><rect width="112" height="112" fill="url(#m)"/></svg>`); return t; });
    }
    if (k === 'plain' || !PATTERNS[k]) return null;
    return tex.once(`lpat${k}`, () => tex.canvas(256, 256, (g, w, h) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.28)';
      if (k === 'stripes') for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 12, h);
      if (k === 'dots') for (let y = 16; y < h; y += 32) for (let x = (y / 32) % 2 ? 16 : 0; x < w; x += 32) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
      if (k === 'band') { g.fillStyle = '#C9962A'; g.fillRect(0, h * 0.42, w, h * 0.16); }
    }));
  };
  const woven = tex.once('ketupatweave', () => tex.canvas(256, 256, (g, w, h) => { g.fillStyle = '#B9C76A'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 32) for (let x = 0; x < w; x += 32) { g.fillStyle = ((x + y) / 32) % 2 ? '#8FA84A' : '#D7DC8E'; g.fillRect(x + 2, y + 2, 28, 28); } }));
  const capMat = new THREE.MeshPhysicalMaterial({ color: '#C9962A', metalness: 0.9, roughness: 0.3 });
  const stringMat = () => new THREE.MeshStandardMaterial({ color: ACCENTS[st.accent] && st.accent !== 'auto' ? ACCENTS[st.accent].color : '#F3E3B8', emissive: '#FFE6A3', emissiveIntensity: 0.25, roughness: 0.6 });

  const lanternsG = new THREE.Group(); root.add(lanternsG);
  const stringsG = new THREE.Group(); root.add(stringsG);
  const wordsG = new THREE.Group(); root.add(wordsG);
  // the river under Hội An lanterns: a strip of dark water along the bottom (lanterns.js RIVER), soft at its far edge
  const waterFade = tex.once('waterfade', () => tex.canvas(4, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.35, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, { srgb: false }));
  const water = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.4), new THREE.MeshPhysicalMaterial({ color: '#0B2244', roughness: 0.06, metalness: 0.3, clearcoat: 1, transparent: true, alphaMap: waterFade }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, Y(306) - 0.02, 0.2); water.receiveShadow = true; root.add(water);
  let list = [], layout = { n: 0, spots: 0, styles: [], colors: [] };

  function paperMat(color) {
    const map = st.shape === 'ketupat' ? woven : patternTex(st.pattern);
    const base = st.shape === 'xi' ? '#C81E2A' : st.shape === 'ketupat' ? '#ffffff' : color;
    const m = new THREE.MeshPhysicalMaterial({ color: base, map, roughness: 0.75, sheen: 0.4, sheenColor: new THREE.Color('#ffffff'), emissive: st.shape === 'xi' ? new THREE.Color('#FF3B2A') : new THREE.Color(base).lerp(new THREE.Color(LIGHTS[st.light].light), 0.25), emissiveMap: map, emissiveIntensity: 0, side: THREE.DoubleSide });
    m.userData.base = new THREE.Color(base);
    return m;
  }
  function build() {
    lanternsG.clear(); stringsG.clear();
    const total = Math.min(36, Math.max(layout.n, layout.spots));
    const sp = lanternSpots(total);
    // the strings: a soft sagging line per row, glowing faintly
    const sm = stringMat();
    for (const base of strings(total)) {
      const pts = []; for (let x = -10; x <= 400; x += 10) pts.push(new THREE.Vector3(X(x), Y(sagY(base, x)), 0));
      stringsG.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.012, 6), sm));
    }
    list = sp.map((p) => {
      const i = p.i;
      const color = ITEM_COLORS[layout.styles[i]?.color]?.hex || layout.colors[i] || colorFor(i);
      const g = new THREE.Group();
      const top = Y(p.top), size = p.h * K * 1.05;
      const len = p.len * K + size * 0.1;
      const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, len, 4), sm); thread.position.set(X(p.x), top - len / 2, 0); lanternsG.add(thread);
      g.position.set(X(p.x), top - len - size / 2, 0);
      const pm = paperMat(color);
      const body = add(new THREE.Mesh(geo(st.shape), pm), g);
      body.scale.setScalar(size);
      if (['classic', 'xi', 'hoian', 'sky'].includes(st.shape)) {
        const c1 = add(new THREE.Mesh(capGeo, capMat), g); c1.position.y = size * 0.5; c1.scale.setScalar(size);
        if (st.shape !== 'sky') { const c2 = add(new THREE.Mesh(capGeo, capMat), g); c2.position.y = -size * 0.5; c2.scale.setScalar(size); c2.rotation.x = Math.PI; }
        if (st.shape !== 'sky') { const ts = add(new THREE.Mesh(tassel, new THREE.MeshStandardMaterial({ color: st.shape === 'xi' ? '#E8B53A' : color, roughness: 0.8 })), g); ts.position.y = -size * 0.72; ts.scale.setScalar(size); }
      }
      // the guest's initial on the lantern (as in lanterns.js), facing the camera
      const ini = initialsOf(layout.names?.[i] || '');
      if (ini && total <= 21) { const t = tex.text(ini, { font: '800 150px Archivo, sans-serif', color: 'rgba(90,40,20,.55)', shadow: null, w: 256, h: 256 }); const pl = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.45, size * 0.45), new THREE.MeshBasicMaterial({ map: t.texture, transparent: true, depthWrite: false })); pl.position.z = size * (st.shape === 'capiz' ? 0.09 : st.shape === 'star' || st.shape === 'heart' ? 0.22 : 0.43); g.add(pl); }
      lanternsG.add(g);
      const anchor = new THREE.Object3D(); g.add(anchor);
      return { g, pm, base: g.position.clone(), swing: Number(p.swing), drift: p.drift * K, phase: i * 0.7, lit: false, out: false, outT: 0, active: false, lvl: 0, size };
    });
    water.visible = onRiver(st.shape);
    buildWords();
    return list.map((l) => l.g.children[l.g.children.length - 1]);
  }
  // the words under the lanterns (gift.cake.name) and the couple's names, plus the topper mark
  function buildWords() {
    wordsG.clear();
    const fam = (NAME_FONTS[st.font] || NAME_FONTS.script).css;
    const font = `${fam.fontStyle === 'italic' ? 'italic ' : ''}${fam.fontWeight} 120px ${fam.fontFamily}`;
    const draw = () => {
      wordsG.clear();
      const total = list.length, yWords = Y((strings(total).length > 2 ? 246 : 240) + 18 - (onRiver(st.shape) ? 14 : 0));
      if (st.name) { const t = tex.text(st.name.slice(0, 40), { font, color: '#FFF4DC', shadow: 'rgba(255,170,60,.45)', w: 1400, h: 256 }); const pl = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 4.0 / t.aspect), new THREE.MeshBasicMaterial({ map: t.texture, transparent: true, depthWrite: false })); pl.position.set(0, yWords, 0.3); wordsG.add(pl); }
      if (st.names) { const t = tex.text(st.names.slice(0, 50), { font: '700 64px Inter, sans-serif', color: 'rgba(244,239,232,.7)', shadow: null, w: 1400, h: 128 }); const pl = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4 / t.aspect), new THREE.MeshBasicMaterial({ map: t.texture, transparent: true, depthWrite: false })); pl.position.set(0, yWords - 0.36, 0.3); wordsG.add(pl); }
      const tp = TOPPERS[st.topper];
      const mark = tp?.emoji || (tp?.initials ? initialsOf(st.names || '') : '');
      if (mark) { const t = tex.text(mark, { font: tp.emoji ? '170px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif' : '800 140px Archivo, sans-serif', color: '#F2C14E', shadow: null, w: 512, h: 256 }); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.texture, transparent: true })); sp.scale.set(0.5 * t.aspect, 0.5, 1); sp.position.set(0, yWords + 0.4, 0.3); wordsG.add(sp); }
      redraw?.();
    };
    draw();
    tex.fontReady(font).then(draw);
  }

  const glow = new THREE.PointLight(0xffd59a, 0, 9, 1.6); glow.position.set(0, 2.0, 1.2); root.add(glow);
  let t0 = 0;
  return {
    view: { fov: 30, position: [0, 1.6, 7.5], target: [0, 1.6, 0] },
    set(name, args) {
      const [a] = args;
      if (name === 'setFlavor') { st.light = LIGHTS[a] ? a : 'vanilla'; build(); }
      else if (name === 'setShape') { st.shape = SHAPES[a] ? a : 'classic'; build(); }
      else if (name === 'setAccent') { st.accent = a; build(); }
      else if (name === 'setPattern') { st.pattern = a; build(); }
      else if (name === 'setTopper') { st.topper = a; buildWords(); }
      else if (name === 'setName') { st.name = a || ''; buildWords(); }
      else if (name === 'setFont') { st.font = a; buildWords(); }
      else if (name === 'setNames') { st.names = a || ''; buildWords(); }
      else if (name === 'setLocal') { st.local = a; }
      else if (name === 'setLanternStyle') { // repaint just this lantern
        layout.styles[a] = args[1];
        const l = list[a], hex = ITEM_COLORS[args[1]?.color]?.hex;
        if (l && hex && st.shape !== 'xi' && st.shape !== 'ketupat') { l.pm.userData.base.set(hex); l.pm.emissive.set(hex).lerp(new THREE.Color(LIGHTS[st.light].light), 0.25); l.pm.color.copy(l.pm.userData.base).multiplyScalar(l.lit ? 1 : 0.3); }
      }
    },
    items(n, o = {}) { layout = { n, spots: o.spots ?? n, styles: (o.lanterns || []).slice(), colors: o.colors || [], names: o.names || [] }; return build(); },
    sync(states) {
      let lit = 0;
      states.forEach((s, i) => {
        const l = list[i];
        if (!l) return;
        l.g.visible = !s.hidden;
        if (s.out && !l.out) l.outT = 0;
        l.lit = s.lit && !s.spot; l.out = s.out; l.active = s.active; l.lvl = s.speaking ? s.lvl : 0;
        l.pm.emissiveIntensity = l.lit ? (l.active ? 1.0 : 0.6) + l.lvl * 0.6 : 0;
        l.pm.color.copy(l.pm.userData.base).multiplyScalar(l.lit ? 1 : 0.3); // unlit paper is dark
        l.pm.opacity = s.spot ? 0.25 : 1; l.pm.transparent = s.spot;
        if (l.lit) lit++;
      });
      glow.intensity = Math.min(18, lit * 1.2);
    },
    event(name) { if (name === 'reset') list.forEach((l) => { l.out = false; l.g.position.copy(l.base); }); },
    tick(t, dt) {
      t0 = t;
      let moving = false;
      for (const l of list) {
        if (l.out) {
          l.outT += dt;
          const p = Math.min(1, l.outT / 3.2), e = p * p * (3 - 2 * p);
          if (onRiver(st.shape)) l.g.position.set(l.base.x + l.drift * e, l.base.y + (Y(300) - l.base.y) * e, l.base.z + e * 0.6);
          else l.g.position.set(l.base.x + l.drift * e, l.base.y + e * 4.5, l.base.z - e * 1.5);
          if (p < 1) moving = true;
        } else if (l.lit) {
          l.g.rotation.z = Math.sin(t * (2 * Math.PI / l.swing) + l.phase) * 0.05;
          const k = (l.active ? 1.12 : 1) * (1 + l.lvl * 0.18);
          l.g.scale.setScalar(k);
          moving = true;
        }
      }
      void t0;
      return moving;
    }
  };
}
