// Voice Gift promo studio. One page draws one video, frame by frame: render.mjs freezes the clock, then for every frame
// calls STUDIO.seek(t) and takes a screenshot. Everything here is a function of t (seconds), so a frame is always the
// same. The gifts are the app's own scenes (createScene from /assets/themes.js, the real 3D models); the app's own
// CSS animations are held to the film's clock (syncAnims). Every sound is written to CUES, and mix.py builds the
// soundtrack from them, so picture and sound share one timeline.
//   /compose.html?v=natal|ibu|ultah|tutorial&look=noir|ivory
import { createScene } from '/assets/themes.js';

const Q = new URLSearchParams(location.search);
const VID = Q.get('v') || 'natal';
const LOOK = Q.get('look') || 'noir';
document.documentElement.dataset.look = LOOK;
const NOIR = LOOK === 'noir';
const FPS = 30;
const DOMAIN = 'myvoicegift.com'; // the address the films show (2026-12-11; was voicegift.site, before that voicegift-one.vercel.app)
const film = document.getElementById('film');

// ---------------------------------------------------------------- time helpers
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, p) => a + (b - a) * p;
const E = {
  out: (p) => 1 - Math.pow(1 - p, 3),
  out5: (p) => 1 - Math.pow(1 - p, 5),
  inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  sine: (p) => 0.5 - Math.cos(Math.PI * p) / 2,
  back: (p) => { const c = 1.5; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); },
  in: (p) => p * p * p
};
const prog = (t, a, d) => clamp((t - a) / d);
// 0 → 1 over [a, a+fi], 1 → 0 over [b-fo, b]
const win = (t, a, b, fi = 0.5, fo = 0.5) => Math.min(E.out(prog(t, a, fi)), 1 - E.inOut(prog(t, b - fo, fo)));
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }

function el(tag, cls, parent = film, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  parent?.append(e);
  return e;
}
const css = (e, o) => { for (const k in o) e.style[k] = o[k]; };

// ---------------------------------------------------------------- the timeline
const CUES = [];
const EVENTS = [];
const UPDATES = [];
const at = (time, fn) => EVENTS.push({ time, fn, done: false });
const every = (fn) => UPDATES.push(fn);
const sfx = (t, name, o = {}) => CUES.push({ t: +t.toFixed(3), kind: 'sfx', name, ...o });
const say = (t, key, o = {}) => CUES.push({ t: +t.toFixed(3), kind: 'voice', key, ...o });
let MUSIC = null;

// Short-lived effects: made when their time comes, updated with p = 0..1, removed after.
const FX = [];
const fx = (start, dur, make, update) => FX.push({ start, dur, make, update, el: null, done: false });
function runFx(t) {
  for (const f of FX) {
    const p = (t - f.start) / f.dur;
    if (p < 0 || f.done) continue;
    if (p > 1) { f.el?.remove(); f.el = null; f.done = true; continue; }
    if (!f.el) f.el = f.make();
    f.update(p, f.el, t);
  }
}

// The app's own CSS animations and transitions run on the film's clock: each is paused when first seen and then set
// to (film time − when it was seen). Infinite ones (a flicker, a twinkle) keep going; finished ones are let go.
const seen = new Map();
function syncAnims(ms) {
  for (const a of document.getAnimations()) if (!seen.has(a)) { try { a.pause(); } catch {} seen.set(a, ms); }
  for (const [a, born] of seen) {
    try { a.currentTime = (ms - born) * (a.playbackRate || 1); } catch {}
    const tgt = a.effect?.target;
    if (tgt && !tgt.isConnected) seen.delete(a);
  }
}

// ---------------------------------------------------------------- voices: their loudness, frame by frame
const VOICES = await fetch('voices/manifest.json').then((r) => r.json());
const ENV = {};
async function loadEnv(key) {
  const buf = await fetch(`voices/${key}.wav`).then((r) => r.arrayBuffer());
  const ac = new OfflineAudioContext(1, 48000, 48000);
  const audio = await ac.decodeAudioData(buf);
  const d = audio.getChannelData(0), step = Math.round(audio.sampleRate / FPS), out = [];
  let max = 0;
  for (let i = 0; i < d.length; i += step) { let s = 0; for (let j = i; j < Math.min(d.length, i + step); j++) s += d[j] * d[j]; const v = Math.sqrt(s / step); out.push(v); max = Math.max(max, v); }
  let sm = 0;
  ENV[key] = out.map((v) => (sm = sm * 0.45 + (v / max) * 0.55));
}
const lvl = (key, t0, t) => { const e = ENV[key]; if (!e) return 0; const i = Math.floor((t - t0) * FPS); return i < 0 || i >= e.length ? 0 : clamp(e[i] * 1.15); };

// ---------------------------------------------------------------- the background: deep colour, a warm glow, bokeh
const bg = el('canvas', 'bg'); bg.width = 1080; bg.height = 1920;
const g = bg.getContext('2d');
const BOKEH = (() => { const r = rng(7); return Array.from({ length: 44 }, () => ({ x: r(), y: r(), z: 0.3 + r() * 0.7, ph: r() * 6.28, sp: 0.2 + r() * 0.6, hue: r() })); })();
const BG = { glowX: 0.5, glowY: 0.46, glow: 0.9, dark: 0, bokeh: 1, warm: 0 };
function drawBg(t) {
  const W = 1080, H = 1920;
  g.globalCompositeOperation = 'source-over';
  const base = g.createLinearGradient(0, 0, 0, H);
  if (NOIR) { base.addColorStop(0, '#0d0a08'); base.addColorStop(0.55, '#130e0b'); base.addColorStop(1, '#070605'); }
  else { base.addColorStop(0, '#F7F2EA'); base.addColorStop(0.6, '#F1E8DB'); base.addColorStop(1, '#E7D9C5'); }
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // the warm glow behind the subject, breathing
  const gx = BG.glowX * W, gy = BG.glowY * H, gr = 760 + Math.sin(t * 0.8) * 30;
  const glow = g.createRadialGradient(gx, gy, 0, gx, gy, gr);
  if (NOIR) { glow.addColorStop(0, `rgba(255,120,40,${0.30 * BG.glow})`); glow.addColorStop(0.35, `rgba(200,80,25,${0.13 * BG.glow})`); glow.addColorStop(1, 'rgba(0,0,0,0)'); }
  else { glow.addColorStop(0, `rgba(255,190,120,${0.45 * BG.glow})`); glow.addColorStop(0.4, `rgba(255,170,110,${0.16 * BG.glow})`); glow.addColorStop(1, 'rgba(255,255,255,0)'); }
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  // a second, cooler light at the top for depth
  const top = g.createRadialGradient(W * 0.2, -100, 0, W * 0.2, -100, 900);
  top.addColorStop(0, NOIR ? 'rgba(255,214,150,0.07)' : 'rgba(255,255,255,0.7)'); top.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = top; g.fillRect(0, 0, W, H);
  // bokeh: soft discs drifting up, twinkling
  g.globalCompositeOperation = NOIR ? 'lighter' : 'source-over';
  for (const b of BOKEH) {
    const y = ((b.y - t * 0.012 * b.sp) % 1 + 1) % 1;
    const x = b.x + Math.sin(t * 0.3 * b.sp + b.ph) * 0.02;
    const r = (14 + 46 * b.z) * (NOIR ? 1 : 0.8);
    const a = (0.05 + 0.10 * b.z) * (0.6 + 0.4 * Math.sin(t * 1.3 * b.sp + b.ph)) * BG.bokeh * (NOIR ? 1 : 0.55);
    const c = NOIR ? (b.hue < 0.6 ? '255,170,80' : b.hue < 0.85 ? '255,110,40' : '255,236,200') : (b.hue < 0.6 ? '214,140,60' : '232,110,50');
    const grd = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, r);
    grd.addColorStop(0, `rgba(${c},${a})`); grd.addColorStop(0.62, `rgba(${c},${a * 0.8})`); grd.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = grd; g.beginPath(); g.arc(x * W, y * H, r, 0, 7); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  if (BG.dark > 0) { g.fillStyle = `rgba(3,2,2,${BG.dark})`; g.fillRect(0, 0, W, H); }
}

// ---------------------------------------------------------------- overlays: grain, vignette, leak, flash, frame
const vign = el('div', 'vignette');
const leak = el('div', 'leak');
const flash = el('div', 'flash');
const grain = el('div', 'grain');
const GRAINS = (() => { const r = rng(3); return Array.from({ length: 8 }, () => { const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'); const im = x.createImageData(200, 200); for (let i = 0; i < im.data.length; i += 4) { const v = r() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } x.putImageData(im, 0, 0); return `url(${c.toDataURL()})`; }); })();
const LEAKS = [];
const FLASHES = [];
const leakAt = (t0, dur = 1.1, x = 0.3) => LEAKS.push({ t0, dur, x });
const flashAt = (t0, dur = 0.5, a = 0.85) => FLASHES.push({ t0, dur, a });
function overlays(t, f) {
  grain.style.backgroundImage = GRAINS[f % GRAINS.length];
  grain.style.backgroundPosition = `${(f * 37) % 200}px ${(f * 61) % 200}px`;
  let la = 0, lx = 0;
  for (const l of LEAKS) { const p = (t - l.t0) / l.dur; if (p >= 0 && p <= 1) { const a = Math.sin(Math.PI * p); if (a > la) { la = a; lx = lerp(-30, 30, p) + (l.x - 0.5) * 60; } } }
  css(leak, { opacity: (la * (NOIR ? 0.75 : 0.55)).toFixed(3), transform: `translateX(${lx}%)` });
  let fa = 0;
  for (const l of FLASHES) { const p = (t - l.t0) / l.dur; if (p >= 0 && p <= 1) fa = Math.max(fa, l.a * (p < 0.15 ? p / 0.15 : 1 - E.out((p - 0.15) / 0.85))); }
  flash.style.opacity = fa.toFixed(3);
}

function makeFrame(left, right, foot) {
  const f = el('div', 'frame');
  f.innerHTML = `<div class="rule"></div><i class="corner c1"></i><i class="corner c2"></i><i class="corner c3"></i><i class="corner c4"></i>
    <div class="mark l"><b>Voice <em>Gift</em></b></div><div class="mark r"></div><div class="foot"></div>`;
  f.querySelector('.mark.r').textContent = right;
  f.querySelector('.foot').textContent = foot;
  return f;
}

// ---------------------------------------------------------------- words that arrive one by one
// spec: lines joined by \n, *word* = the emphasised (gold / orange) word(s). Each line can start later (lineDelay).
function Words(spec, { y, size = 38, cls = 'serif', lh = 1.12, stagger = 0.07, lineDelay = 0, align = 'center' } = {}) {
  const box = el('div', `words ${cls} glowtext`);
  css(box, { top: `${y}px`, fontSize: `${size}px`, lineHeight: lh, textAlign: align });
  const words = [];
  spec.split('\n').forEach((line, li) => {
    const ln = el('span', 'ln', box);
    let emph = false;
    line.split(/(\s+)/).forEach((tok) => {
      if (!tok) return;
      if (/^\s+$/.test(tok)) { ln.append(' '); return; }
      let txt = tok;
      const open = txt.startsWith('*'), close = txt.endsWith('*') || txt.endsWith('*,') || txt.endsWith('*.');
      txt = txt.replace(/\*/g, '');
      if (open) emph = true;
      const w = el(emph ? 'em' : 'span', 'w', ln);
      w.textContent = txt;
      words.push({ w, li });
      if (close) emph = false;
    });
  });
  return {
    box,
    update(t, tin, tout) {
      if (t < tin - 0.1 || t > tout + 0.8) { box.style.visibility = 'hidden'; return; }
      box.style.visibility = 'visible';
      words.forEach(({ w, li }, i) => {
        const p = E.out(prog(t, tin + li * lineDelay + i * stagger, 0.75));
        const q = E.inOut(prog(t, tout + i * 0.025, 0.55));
        const o = p * (1 - q);
        w.style.opacity = o.toFixed(3);
        w.style.transform = `translateY(${((1 - p) * 0.55 - q * 0.25).toFixed(3)}em)`;
        const b = (1 - p) * 9 + q * 7;
        w.style.filter = b > 0.05 ? `blur(${b.toFixed(2)}px)` : 'none';
      });
    }
  };
}
function Eyebrow(text, y) {
  const e = el('div', 'eyebrow'); e.textContent = text; e.style.top = `${y}px`;
  return { el: e, update(t, tin, tout) { const o = win(t, tin, tout, 0.6, 0.45); e.style.opacity = o.toFixed(3); e.style.letterSpacing = `${(0.6 - 0.22 * E.out(prog(t, tin, 1.2))).toFixed(3)}em`; } };
}
// A friend's words under the gift while their voice plays: who, then what they say, word by word.
function Caption(y) {
  const c = el('div', 'caption'); c.style.top = `${y}px`;
  c.innerHTML = '<div class="who"><i></i><span></span></div><div class="said"></div>';
  const who = c.querySelector('.who span'), said = c.querySelector('.said');
  let cur = null, spans = [];
  return {
    update(t, list) {
      const v = list.find((v) => t >= v.t - 0.2 && t <= v.t + VOICES[v.key].dur + 0.6);
      if (!v) { c.style.opacity = 0; return; }
      if (cur !== v) {
        cur = v; who.textContent = v.who; said.textContent = '';
        spans = VOICES[v.key].text.split(' ').map((w) => { const s = el('span', '', said); s.textContent = w + ' '; return s; });
      }
      const dur = VOICES[v.key].dur;
      c.style.opacity = win(t, v.t - 0.2, v.t + dur + 0.6, 0.3, 0.45).toFixed(3);
      const n = spans.length;
      spans.forEach((s, i) => { const p = E.out(prog(t, v.t + (i / n) * dur * 0.92, 0.35)); s.style.opacity = (0.18 + 0.82 * p).toFixed(3); });
    }
  };
}

// ---------------------------------------------------------------- a phone
const SHOTS = await fetch('shots/meta.json').then((r) => r.json()).catch(() => ({}));
const K = 266 / 390; // app px → screen px
function Phone() {
  const ph = el('div', 'phone');
  ph.innerHTML = '<div class="screen"><div class="base"></div></div><div class="island"></div><div class="glare"></div><div class="dimmer"></div>';
  const screen = ph.querySelector('.screen');
  const layers = {};
  const plan = []; // {at, name}
  const taps = [];
  const api = {
    el: ph, screen,
    img(name) { if (!layers[name]) { const i = el('img', 'scr', screen); i.src = `shots/${name}.png`; layers[name] = i; screen.querySelector('.base').before(i); } return layers[name]; },
    custom(name, node) { node.classList.add('scr'); screen.querySelector('.base').before(node); layers[name] = node; return node; },
    show(time, name, how = 'fade') { if (!layers[name]) api.img(name); plan.push({ at: time, name, how }); plan.sort((a, b) => a.at - b.at); },
    // a finger taps (x, y in the app's own 390×844 px); the screen it is on is the one showing then
    tap(time, pt, { sound = 'tap' } = {}) {
      if (!pt) return;
      const t = el('div', 'tap', screen); t.innerHTML = '<i class="ring"></i><i class="dot"></i>';
      css(t, { left: `${pt.x * K}px`, top: `${pt.y * K}px` });
      taps.push({ at: time, el: t });
      sfx(time, sound);
    },
    update(t) {
      let k = -1;
      plan.forEach((s, i) => { if (t >= s.at) k = i; });
      const names = Object.keys(layers);
      for (const n of names) layers[n].style.opacity = 0;
      if (k >= 0) {
        const cur = plan[k], p = E.out(prog(t, cur.at, cur.how === 'cut' ? 0.01 : 0.32));
        const prev = plan[k - 1];
        if (prev && prev.name !== cur.name && p < 1) { layers[prev.name].style.opacity = 1; layers[prev.name].style.transform = cur.how === 'push' ? `translateX(${-30 * p}%)` : 'none'; }
        const L = layers[cur.name];
        L.style.opacity = cur.how === 'push' ? 1 : p.toFixed(3);
        L.style.transform = cur.how === 'push' ? `translateX(${(1 - p) * 100}%)` : `scale(${(1.015 - 0.015 * p).toFixed(4)})`;
        L.style.zIndex = 1;
        if (prev) layers[prev.name].style.zIndex = 0;
      }
      for (const tp of taps) {
        const p = (t - tp.at);
        const dot = tp.el.querySelector('.dot'), ring = tp.el.querySelector('.ring');
        const vis = p > -0.32 && p < 0.38;
        tp.el.style.display = vis || (p >= 0 && p < 0.7) ? 'block' : 'none';
        const press = p < 0 ? E.out(clamp((p + 0.32) / 0.32)) : 1 - E.out(clamp(p / 0.38));
        dot.style.opacity = (vis ? press : 0).toFixed(3);
        dot.style.transform = `scale(${(1.25 - 0.35 * (p < 0 ? E.out(clamp((p + 0.32) / 0.32)) : 1)).toFixed(3)})`;
        const r = clamp(p / 0.6);
        ring.style.opacity = p >= 0 ? (1 - r).toFixed(3) : 0;
        ring.style.transform = `scale(${(1 + 1.8 * E.out(r)).toFixed(3)})`;
      }
    }
  };
  return api;
}

// A lock screen at midnight (Christmas): the clock turns 00:00, a gift arrives.
function LockScreen(ph) {
  const s = document.createElement('div'); s.className = 'lock';
  const r = rng(11);
  for (let i = 0; i < 16; i++) { const b = el('i', 'bk', s); const sz = 10 + r() * 40; css(b, { left: `${r() * 266}px`, top: `${300 + r() * 270}px`, width: `${sz}px`, height: `${sz}px`, background: `radial-gradient(circle, rgba(255,${150 + r() * 80 | 0},70,${0.25 + r() * 0.3}), transparent 70%)` }); }
  s.insertAdjacentHTML('beforeend', `<div class="date">Kamis, 24 Desember</div><div class="time">23:59</div>
    <div class="notif"><div class="ic"><span>V<em>G</em></span></div><div class="tx"><b>Voice Gift <span>sekarang</span></b>Ada kado suara untukmu 🎄<br>12 teman menitipkan suaranya.</div></div>
    <i class="torch" style="left:26px"></i><i class="torch" style="right:26px"></i>`);
  ph.custom('lock', s);
  const time = s.querySelector('.time'), date = s.querySelector('.date'), note = s.querySelector('.notif');
  return {
    update(t, flip, noteAt) {
      const after = t >= flip;
      time.textContent = after ? '00:00' : '23:59';
      date.textContent = after ? 'Jumat, 25 Desember' : 'Kamis, 24 Desember';
      const p = E.back(prog(t, noteAt, 0.55));
      note.style.opacity = clamp((t - noteAt) / 0.25).toFixed(3);
      note.style.transform = `translateY(${((1 - p) * -40).toFixed(2)}px) scale(${(0.94 + 0.06 * p).toFixed(3)})`;
      time.style.transform = `scale(${(1 + 0.04 * Math.exp(-Math.max(0, t - flip) * 6) * (after ? 1 : 0)).toFixed(4)})`;
    }
  };
}

// A group chat (a plain messenger, not any brand's look). msgs: {at, me?, who?, text?, card?, typing?}
function Chat(ph, { title, sub, avatar, field = '' }) {
  const s = document.createElement('div'); s.className = 'chat';
  s.innerHTML = `<div class="top"><i class="back"></i><div class="av"></div><div class="nm"><span></span><small></small></div></div><div class="list"></div>
    <div class="bar"><div class="field"><span class="tx"></span><i class="caret"></i><span class="ph">Ketik pesan</span></div><div class="send"></div></div>`;
  s.querySelector('.av').textContent = avatar;
  s.querySelector('.nm span').textContent = title;
  s.querySelector('.nm small').textContent = sub;
  ph.custom('chat', s);
  const list = s.querySelector('.list'), tx = s.querySelector('.field .tx'), caret = s.querySelector('.caret'), phd = s.querySelector('.ph');
  const items = [];
  return {
    msg(m) {
      const w = el('div', 'msg' + (m.me ? ' me' : ''), list);
      const b = el('div', 'bub', w);
      if (m.typing) { b.classList.add('typing'); b.innerHTML = '<i></i><i></i><i></i>'; }
      else {
        if (m.who) { const n = el('span', 'who', b); n.textContent = m.who; n.style.color = m.color || '#FFB37A'; }
        if (m.card) b.insertAdjacentHTML('beforeend', `<span class="card"><span class="pic">${m.card.pic}</span><span class="meta"><b></b><span></span></span></span>`), b.querySelector('.meta b').textContent = m.card.title, b.querySelector('.meta span').textContent = m.card.url;
        if (m.text) { const tt = el('span', '', b); tt.textContent = m.text; }
        el('span', 'tm', b).textContent = m.time || '20.14';
      }
      items.push({ ...m, w, b, h: 0 });
      if (!m.typing && !m.silent) sfx(m.at, m.me ? 'send' : 'pop');
    },
    typeInto(text, from, to) { this.typed = { text, from, to }; },
    update(t) {
      // what is being typed (or pasted) in the box
      const ty = this.typed;
      let shown = field;
      if (ty) { if (t >= ty.to) shown = ''; else if (t >= ty.from) shown = ty.text; }
      tx.textContent = shown; phd.style.display = shown ? 'none' : '';
      caret.style.opacity = Math.floor(t * 2.2) % 2 === 0 ? 1 : 0;
      for (const m of items) {
        if (!m.h) { m.w.style.maxHeight = 'none'; m.h = m.w.scrollHeight || 40; }
        const end = m.until ?? Infinity;
        const p = E.out(prog(t, m.at, 0.35)), q = t >= end ? E.out(prog(t, end, 0.2)) : 0;
        const v = p * (1 - q);
        m.w.style.maxHeight = `${(m.h * v).toFixed(1)}px`;
        m.b.style.opacity = v.toFixed(3);
        m.b.style.transform = `scale(${(0.8 + 0.2 * E.back(prog(t, m.at, 0.4))).toFixed(3)})`;
        if (m.typing) m.b.querySelectorAll('i').forEach((d, i) => { d.style.opacity = (0.35 + 0.65 * Math.max(0, Math.sin(t * 9 - i * 0.9))).toFixed(2); });
      }
    }
  };
}

// ---------------------------------------------------------------- a gift: the app's real scene
const giftLayer = el('div', 'layer'); giftLayer.style.zIndex = 15;
async function Gift(gift, n, opts = {}, { top = 200, scale = 1 } = {}) {
  const box = el('div', 'giftbox', giftLayer);
  box.innerHTML = '<div class="halo"></div><div class="host"></div>';
  css(box, { top: `${top}px` });
  const sc = createScene(box.querySelector('.host'), gift, {});
  sc.setCandles(n, { spots: n, ...opts });
  const state = { box, sc, x: 0, y: 0, s: scale, o: 1, blur: 0 };
  state.place = () => {
    css(box, { transform: `translateX(-50%) translate(${state.x}px, ${state.y}px) scale(${state.s})`, opacity: state.o, filter: state.blur > 0.05 ? `blur(${state.blur}px)` : 'none', visibility: state.o > 0.001 ? 'visible' : 'hidden' });
  };
  state.center = (i) => { const c = sc.candles?.[i]; if (!c) return null; const r = c.getBoundingClientRect(), f = film.getBoundingClientRect(); return { x: r.left + r.width / 2 - f.left, y: r.top + r.height / 2 - f.top, h: r.height }; };
  state.place();
  return state;
}
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
// an item lights: a chime, a burst of light, a streak, and the friend's name rising from it
function lightUp(G, i, time, name, { chime = i, rise = true } = {}) {
  at(time, () => G.sc.light(i));
  sfx(time, 'chime', { i: chime });
  fx(time, 1.0, () => el('i', 'spark'), (p, e) => { const c = G.center(i); if (!c) return; css(e, { left: `${c.x}px`, top: `${c.y}px`, opacity: (1 - p) * (p < 0.12 ? p / 0.12 : 1), transform: `scale(${0.3 + 1.1 * E.out(p)})` }); });
  fx(time, 0.8, () => el('i', 'streak'), (p, e) => { const c = G.center(i); if (!c) return; css(e, { left: `${c.x}px`, top: `${c.y}px`, opacity: Math.sin(Math.PI * p) * 0.9, transform: `scaleX(${0.2 + E.out(p)})` }); });
  if (rise && name) fx(time + 0.05, 1.7, () => { const s = el('span', 'rise'); s.textContent = name; return s; }, (p, e) => { const c = G.center(i); if (!c) return; css(e, { left: `${clamp(c.x, 50, 490)}px`, top: `${c.y - 16 - 46 * E.out(p)}px`, opacity: (p < 0.15 ? p / 0.15 : 1 - E.in(clamp((p - 0.55) / 0.45))).toFixed(3), filter: `blur(${(p < 0.15 ? (1 - p / 0.15) * 6 : 0).toFixed(2)}px)` }); });
}
// a voice plays from item i: the item is active and its rings follow the voice
function speak(G, i, key, time, color = '#FFD877') {
  say(time, key);
  let ring = null;
  at(time, () => { G.sc.setActive(i, true); const c = G.sc.candles[i]; if (c) { ring = el('i', 'vring', c, '<i></i><i></i>'); ring.style.setProperty('--c', color); } });
  at(time + VOICES[key].dur + 0.15, () => { G.sc.setActive(i, false); ring?.remove(); G.sc.candles[i]?.style.removeProperty('--lvl'); });
  every((t) => { if (t >= time && t <= time + VOICES[key].dur) G.sc.candles[i]?.style.setProperty('--lvl', lvl(key, time, t).toFixed(3)); });
}
// snow, drawn by us (the same every frame)
function Snow(from, count = 70) {
  const r = rng(21);
  const flakes = Array.from({ length: count }, () => { const e = el('i', 'snow'); const s = 2 + r() * 4.5; css(e, { width: `${s}px`, height: `${s}px`, opacity: 0 }); return { e, x: r() * 540, sp: 40 + r() * 70, ph: r() * 6, off: r() * 960, s }; });
  every((t) => { for (const f of flakes) { const tt = t - from; if (tt < 0) { f.e.style.opacity = 0; continue; } const y = (f.off * 0.15 + tt * f.sp) - 40 + (f.off - 480) * 0; css(f.e, { left: `${f.x + Math.sin(tt * 1.2 + f.ph) * 14}px`, top: `${(y + f.off) % 1000 - 40}px`, opacity: (Math.min(1, tt / 0.8) * (0.35 + f.s / 9) * (NOIR ? 1 : 0.9)).toFixed(3), boxShadow: NOIR ? '0 0 6px rgba(255,255,255,.7)' : '0 0 0 1px rgba(160,120,80,.25)' }); } });
}

// An end card: a few words, the address, the wordmark.
function EndCard({ t0, eyebrow, line, y = 560 }) {
  const eb = Eyebrow(eyebrow, y - 46);
  const words = Words(line, { y, size: 44, lh: 1.04, stagger: 0.08 });
  const small = Words('Bikin kadomu di', { y: y + 120, size: 13, cls: '', stagger: 0.02 });
  small.box.style.fontFamily = 'var(--k-wide)'; small.box.style.fontStretch = '125%'; small.box.style.letterSpacing = '0.32em'; small.box.style.textTransform = 'uppercase'; small.box.style.color = 'var(--k-mute)'; small.box.style.fontWeight = 600;
  const url = el('div', 'url'); url.textContent = DOMAIN; url.style.top = `${y + 148}px`; url.style.zIndex = 36;
  const wm = el('div', 'wordmark'); wm.innerHTML = 'Voice <em>Gift</em>'; wm.style.top = `${y + 236}px`; wm.style.zIndex = 36;
  sfx(t0, 'impact');
  sfx(t0 + 1.2, 'shimmer');
  every((t) => {
    eb.update(t, t0 + 0.05, 99);
    words.update(t, t0 + 0.15, 99);
    small.update(t, t0 + 0.9, 99);
    const pu = E.out(prog(t, t0 + 1.15, 0.8));
    css(url, { opacity: pu.toFixed(3), transform: `translateX(-50%) translateY(${(1 - pu) * 14}px)`, filter: `blur(${(1 - pu) * 6}px)` });
    const pw = E.out(prog(t, t0 + 1.6, 1.0));
    css(wm, { opacity: pw.toFixed(3), letterSpacing: `${(0.3 - 0.29 * pw).toFixed(3)}em` });
  });
}

// ================================================================ the videos
const BUILD = {};

// ---- Script 2: Christmas, 20 s. POV midnight → the tree lights, voice by voice → light the star → end card.
BUILD.natal = async () => {
  const D = 20.5;
  MUSIC = { style: 'natal', dur: D, start: 2.55, finale: 13.45, end: 17.0 };
  film.append(makeFrame('', 'Edisi Natal · 2026', 'Kado yang bisa didengar'));
  const frame = film.querySelector('.frame');
  const names = ['Dinda', 'Bayu', 'Mama', 'Tasya', 'Kevin', 'Oma', 'Jo', 'Lia', 'Papa', 'Nico', 'Sekar', 'Ucok'];
  const colors = ['gold', 'pink', 'mint', 'coral', 'blue', 'lilac', 'white', 'gold', 'coral', 'mint', 'pink', 'blue'];
  const shapes = ['round', 'star', 'heart', 'drop', 'round', 'star', 'drop', 'heart', 'round', 'star', 'heart', 'drop'];
  const G = await Gift({ occasion: 'christmas', recipient: 'Rina', cake: { family: 'tree', shape: 'classic', name: 'Rina', topper: 'star' } }, 12,
    { names, items: shapes.map((type, i) => ({ type, color: colors[i] })) }, { top: 205, scale: 1.12 });
  // the phone at midnight
  const ph = Phone();
  const lock = LockScreen(ph);
  ph.show(0, 'lock', 'cut');
  const phone = ph.el; phone.style.top = '218px';
  const pov = Words('POV: jam *00:00*\ntanggal 25,', { y: 92, size: 40, lineDelay: 0.25 });
  pov.box.classList.add('night'); // the intro stays black in both looks
  const pov2 = Words('dan tiap lampu di pohon ini\n*suara temanmu.*', { y: 78, size: 34, lineDelay: 0.3 });
  const one = Words('Satu lampu,\n*satu suara.*', { y: 80, size: 42, lineDelay: 0.35 });
  const star = Words('Nyalakan\n*bintangnya.*', { y: 80, size: 44, lineDelay: 0.3 });
  const cap = Caption(808);
  const VO = [{ t: 3.35, key: 'natal-dinda', who: 'Dinda' }, { t: 8.75, key: 'natal-bayu', who: 'Bayu' }];
  sfx(0.0, 'tick'); sfx(0.5, 'tick');
  sfx(1.0, 'tick', { g: 1.3 });
  sfx(1.35, 'notif');
  at(0, () => { G.sc.setDim?.(0); });
  // the bulbs light up the string, each with its friend's name; two voices play
  const order = [0, 3, 1, 5, 2, 7, 4, 9, 6, 11, 8, 10];
  order.forEach((i, k) => lightUp(G, i, 2.95 + k * (k < 4 ? 0.42 : 0.3), names[i], { chime: k }));
  speak(G, 0, 'natal-dinda', VO[0].t, '#F9B949');
  speak(G, 1, 'natal-bayu', VO[1].t, '#F48AB5');
  // the finale: a finger on the star
  const starTap = el('div', 'tap'); starTap.innerHTML = '<i class="ring"></i><i class="dot"></i>'; starTap.style.zIndex = 34; film.append(starTap);
  const TAP = 13.45;
  sfx(TAP, 'tap');
  at(TAP + 0.05, () => G.sc.finaleStart?.());
  sfx(TAP + 0.05, 'star');
  flashAt(TAP + 0.05, 0.9, 0.9);
  leakAt(TAP - 0.1, 1.8, 0.6);
  leakAt(2.35, 1.2, 0.3);
  Snow(TAP + 0.2, 80);
  EndCard({ t0: 17.0, eyebrow: 'Natal · 25 Desember', line: 'Kado Natal\n*yang bisa didengar.*', y: 560 });
  every((t) => {
    // background: black until midnight, then the warm room
    BG.dark = 1 - E.inOut(prog(t, 2.3, 1.2)) * 1;
    BG.glow = 0.5 + 0.5 * E.out(prog(t, 2.5, 2)) + 0.6 * Math.exp(-Math.max(0, t - TAP) * 1.2) * (t > TAP ? 1 : 0);
    BG.glowY = lerp(0.47, 0.3, E.inOut(prog(t, 16.6, 1.2)));
    frame.style.opacity = (E.out(prog(t, 3.0, 1.2))).toFixed(3);
    // the phone: still, then the camera dives into its screen
    lock.update(t, 1.0, 1.35);
    const dive = E.in(prog(t, 2.2, 0.6));
    css(phone, { transform: `scale(${(0.98 + 0.03 * prog(t, 0, 2.2) + 2.4 * dive).toFixed(4)})`, opacity: (1 - E.out(prog(t, 2.55, 0.3))).toFixed(3), visibility: t > 2.9 ? 'hidden' : 'visible' });
    ph.screen.style.filter = `brightness(${(0.35 + 0.65 * E.out(prog(t, 0.05, 0.6))).toFixed(3)})`;
    ph.update(t);
    pov.update(t, 0.25, 2.35);
    pov2.update(t, 2.9, 6.1);
    one.update(t, 6.5, 12.5);
    star.update(t, 12.75, 16.45);
    cap.update(t, VO);
    // the tree: rises out of the phone, breathes, then makes room for the end card
    const rise = E.out5(prog(t, 2.45, 1.4));
    G.o = rise; G.blur = (1 - rise) * 10;
    G.s = 1.12 * (0.82 + 0.18 * rise) + 0.03 * prog(t, 3, 10) + 0.05 * E.inOut(prog(t, TAP - 0.6, 1.4)) - 0.48 * E.inOut(prog(t, 16.6, 1.3));
    G.y = -150 * E.inOut(prog(t, 16.6, 1.3)) + 10 * Math.sin(t * 0.6);
    G.place();
    // the tap on the star
    const top = G.box.querySelector('.host').getBoundingClientRect();
    const sx = top.left + top.width / 2 - film.getBoundingClientRect().left, sy = top.top + top.height * 0.1;
    const p = t - TAP;
    starTap.style.display = p > -0.4 && p < 0.8 ? 'block' : 'none';
    css(starTap, { left: `${sx}px`, top: `${sy}px` });
    starTap.querySelector('.dot').style.opacity = (p < 0 ? E.out(clamp((p + 0.4) / 0.4)) : 1 - E.out(clamp(p / 0.4))).toFixed(3);
    starTap.querySelector('.ring').style.opacity = p >= 0 ? (1 - clamp(p / 0.7)).toFixed(3) : 0;
    starTap.querySelector('.ring').style.transform = `scale(${1 + 2.5 * E.out(clamp(p / 0.7))})`;
  });
  return D;
};

// ---- Script 3: Mother's Day, 20 s. The siblings' chat → the link → three replies → the bouquet, flower by flower.
BUILD.ibu = async () => {
  const D = 20.5;
  MUSIC = { style: 'ibu', dur: D, bloom: 8.1, end: 16.2 };
  film.append(makeFrame('', 'Hari Ibu · 22 Desember', 'Untuk Ibu, dari semua anaknya'));
  const kids = ['Sinta', 'Andi', 'Raka', 'Nadia', 'Bima'];
  const G = await Gift({ occasion: 'custom', customTitle: 'Hari Ibu', recipient: 'Ibu', cake: { family: 'bouquet', shape: 'classic', name: 'Untuk Ibu', greens: 'eucalyptus', flavor: NOIR ? undefined : undefined } }, 5,
    { names: kids, flowers: [{ type: 'rose', color: 'pink' }, { type: 'tulip', color: 'coral' }, { type: 'daisy', color: 'white' }, { type: 'rose', color: 'lilac' }, { type: 'round', color: 'gold' }] }, { top: 215, scale: 1.1 });
  const ph = Phone();
  const phone = ph.el; phone.style.top = '232px';
  const chat = Chat(ph, { title: 'Anak-anak Ibu 🌷', sub: 'Sinta, Andi, Raka, Nadia, Bima', avatar: '🌷' });
  ph.show(0, 'chat', 'cut');
  chat.msg({ at: -1, who: 'Andi', text: 'Hari Ibu mau kasih apa ya? 🤔', color: '#FFB37A', silent: true, time: '20.02' });
  chat.msg({ at: -1, who: 'Nadia', text: 'Bingung… tahun lalu cuma kue 😅', color: '#9FD8C4', silent: true, time: '20.03' });
  const LINK = `${DOMAIN}/g/ibu-m4wr`;
  chat.typeInto(LINK, 2.35, 2.95);
  sfx(2.35, 'paste');
  chat.msg({ at: 2.95, me: true, card: { pic: '💐', title: 'Kado suara untuk Ibu', url: LINK }, text: 'Rekam suara buat Ibu ya. Rahasia! 🤫', time: '20.14' });
  chat.msg({ at: 3.7, typing: true, until: 4.25 });
  chat.msg({ at: 4.25, who: 'Andi', text: 'Aku ikut! 🙋‍♂️', color: '#FFB37A', time: '20.15' });
  chat.msg({ at: 4.95, typing: true, until: 5.45 });
  chat.msg({ at: 5.45, who: 'Raka', text: 'Udah rekam. Jangan bilang Ibu ya', color: '#B8A6F0', time: '20.15' });
  chat.msg({ at: 6.15, typing: true, until: 6.6 });
  chat.msg({ at: 6.6, who: 'Nadia', text: 'Baru ngomong dua kalimat udah nangis 😭', color: '#9FD8C4', time: '20.16' });
  const q1 = Words('Kapan terakhir kamu\nbilang *makasih* ke Ibu?', { y: 84, size: 36, lineDelay: 0.25 });
  const q2 = Words('Semua anak rekam suara.\n*Diam-diam.*', { y: 84, size: 36, lineDelay: 1.6 });
  const q3 = Words('Tiap bunga,\n*suara satu anak.*', { y: 84, size: 40, lineDelay: 0.35 });
  const cap = Caption(812);
  const VO = [{ t: 10.0, key: 'ibu-sinta', who: 'Sinta · anak pertama' }];
  [0, 1, 2, 3, 4].forEach((i, k) => lightUp(G, i, 8.45 + k * 0.38, kids[i], { chime: k }));
  speak(G, 0, 'ibu-sinta', VO[0].t, '#F48AB5');
  leakAt(7.6, 1.4, 0.4);
  flashAt(8.0, 0.6, 0.35);
  EndCard({ t0: 16.2, eyebrow: 'Hari Ibu · 22 Desember', line: 'Kado Hari Ibu\n*yang bisa didengar.*', y: 560 });
  every((t) => {
    BG.glow = 0.55 + 0.45 * E.out(prog(t, 7.8, 1.5));
    BG.glowY = t < 8 ? 0.55 : lerp(0.46, 0.3, E.inOut(prog(t, 15.8, 1.2)));
    film.querySelector('.frame').style.opacity = E.out(prog(t, 0.1, 1.2)).toFixed(3);
    chat.update(t);
    ph.update(t);
    // the phone floats in, tilts with a slow drift, then sinks away for the bouquet
    const inP = E.out5(prog(t, 0, 0.9)), out = E.in(prog(t, 7.55, 0.6));
    css(phone, { transform: `perspective(1400px) translateY(${((1 - inP) * 60 + out * 520).toFixed(1)}px) rotateX(${(4 - 3 * prog(t, 0, 7.5) + out * 12).toFixed(2)}deg) rotateY(${(-7 + 9 * prog(t, 0, 7.5)).toFixed(2)}deg) scale(${(0.96 + 0.04 * prog(t, 0, 7.5)).toFixed(4)})`, opacity: (inP * (1 - out)).toFixed(3), visibility: t > 8.2 ? 'hidden' : 'visible' });
    q1.update(t, 0.25, 2.25);
    q2.update(t, 2.55, 7.45);
    q3.update(t, 8.6, 15.75);
    cap.update(t, VO);
    const rise = E.out5(prog(t, 7.85, 1.3));
    G.o = rise; G.blur = (1 - rise) * 8;
    G.s = 1.1 * (0.85 + 0.15 * rise) + 0.04 * prog(t, 8, 8) - 0.42 * E.inOut(prog(t, 15.8, 1.3));
    G.y = (1 - rise) * 80 - 165 * E.inOut(prog(t, 15.8, 1.3)) + 6 * Math.sin(t * 0.7);
    G.place();
  });
  return D;
};

// ---- Birthday, 23.6 s. A friend far away: the chat → the link → replies → the cake, candle by candle → blow → end card.
BUILD.ultah = async () => {
  const D = 23.6;
  const BLOW = 18.0;
  MUSIC = { style: 'ultah', dur: D, rise: 7.85, blow: BLOW, end: 19.8 };
  film.append(makeFrame('', 'Ulang tahun · 2026', 'Kado yang bisa didengar'));
  const frame = film.querySelector('.frame');
  const names = ['Raka', 'Nadia', 'Tasya', 'Bima', 'Sekar', 'Jo', 'Lia', 'Kevin'];
  const bodies = ['stripe', 'gold', 'dots', 'swirl', 'plain', 'stripe', 'tall', 'dots'];
  const flames = ['classic', 'pink', 'blue', 'classic', 'purple', 'green', 'classic', 'pink'];
  const G = await Gift({ occasion: 'birthday', recipient: 'Dimas', cake: { family: 'cake', shape: 'classic', flavor: 'chocolate', name: 'Dimas', topper: 'age', age: 25 } }, 8,
    { names, styles: bodies.map((body, i) => ({ body, flame: flames[i], shape: 'drop' })) }, { top: 235, scale: 1.28 });
  const ph = Phone();
  const phone = ph.el; phone.style.top = '232px';
  const chat = Chat(ph, { title: 'Geng SMA 🎂', sub: 'Raka, Nadia, Tasya, Bima, kamu', avatar: '🎂' });
  ph.show(0, 'chat', 'cut');
  chat.msg({ at: -1, who: 'Tasya', text: 'Besok Dimas ultah lho 🎂', color: '#9FD8C4', silent: true, time: '21.02' });
  chat.msg({ at: -1, who: 'Bima', text: 'Dia masih di Jepang kan? 🥲', color: '#B8A6F0', silent: true, time: '21.03' });
  const LINK = `${DOMAIN}/g/dimas-k7pq`;
  chat.typeInto(LINK, 2.35, 2.95);
  sfx(2.35, 'paste');
  chat.msg({ at: 2.95, me: true, card: { pic: '🎂', title: 'Kado suara untuk Dimas', url: LINK }, text: 'Rekam ucapan buat Dimas ya. Rahasia! 🤫', time: '21.05' });
  chat.msg({ at: 3.7, typing: true, until: 4.25 });
  chat.msg({ at: 4.25, who: 'Raka', text: 'Siap! Udah rekam 🎤', color: '#FFB37A', time: '21.06' });
  chat.msg({ at: 4.95, typing: true, until: 5.45 });
  chat.msg({ at: 5.45, who: 'Nadia', text: 'Aku sambil nyanyi dikit 😂', color: '#F48AB5', time: '21.06' });
  chat.msg({ at: 6.15, typing: true, until: 6.6 });
  chat.msg({ at: 6.6, who: 'Tasya', text: 'Pasti dia nangis 😭', color: '#9FD8C4', time: '21.07' });
  const q1 = Words('POV: sahabatmu ultah,\ntapi dia *jauh.*', { y: 84, size: 36, lineDelay: 0.25 });
  const q2 = Words('Semua teman rekam suara.\n*Diam-diam.*', { y: 84, size: 36, lineDelay: 1.6 });
  const q3 = Words('Tiap lilin,\n*satu suara.*', { y: 84, size: 42, lineDelay: 0.35 });
  const q4 = Words('Tiup\n*lilinnya.*', { y: 84, size: 46, lineDelay: 0.3 });
  const cap = Caption(812);
  const VO = [{ t: 9.2, key: 'ultah-raka', who: 'Raka' }, { t: 13.25, key: 'ultah-nadia', who: 'Nadia' }];
  [0, 4, 1, 5, 2, 6, 3, 7].forEach((i, k) => lightUp(G, i, 8.45 + k * 0.3, names[i], { chime: k }));
  speak(G, 0, 'ultah-raka', VO[0].t, '#FFB37A');
  speak(G, 1, 'ultah-nadia', VO[1].t, '#F48AB5');
  leakAt(7.6, 1.4, 0.4);
  flashAt(8.0, 0.6, 0.35);
  // the finale: a finger holds on the cake, the flames bend, the candles go out left to right
  const hold = el('div', 'tap'); hold.innerHTML = '<i class="ring"></i><i class="dot"></i>'; hold.style.zIndex = 34; film.append(hold);
  sfx(BLOW, 'tap');
  sfx(BLOW + 0.25, 'whoosh');
  const order = G.sc.finaleOrder ? G.sc.finaleOrder(8) : [0, 1, 2, 3, 4, 5, 6, 7];
  order.forEach((i, k) => at(BLOW + 0.35 + k * 0.07, () => G.sc.finaleOut(i)));
  every((t) => { const p = t < BLOW ? 0 : t < BLOW + 0.4 ? (t - BLOW) / 0.4 : Math.max(0, 1 - (t - BLOW - 0.4) / 0.6); G.sc.setBend?.(p > 0.01 ? p : 0); });
  flashAt(BLOW + 0.65, 0.9, 0.55);
  leakAt(BLOW + 0.5, 1.6, 0.6);
  EndCard({ t0: 19.8, eyebrow: 'Ulang tahun · kapan saja', line: 'Kado ultah\n*yang bisa didengar.*', y: 560 });
  every((t) => {
    BG.glow = 0.55 + 0.45 * E.out(prog(t, 7.8, 1.5)) - 0.3 * E.out(prog(t, BLOW + 0.3, 0.5)) * (1 - E.out(prog(t, BLOW + 1.2, 1.2)));
    BG.glowY = t < 8 ? 0.55 : lerp(0.46, 0.3, E.inOut(prog(t, 19.4, 1.2)));
    frame.style.opacity = E.out(prog(t, 0.1, 1.2)).toFixed(3);
    chat.update(t);
    ph.update(t);
    const inP = E.out5(prog(t, 0, 0.9)), out = E.in(prog(t, 7.55, 0.6));
    css(phone, { transform: `perspective(1400px) translateY(${((1 - inP) * 60 + out * 520).toFixed(1)}px) rotateX(${(4 - 3 * prog(t, 0, 7.5) + out * 12).toFixed(2)}deg) rotateY(${(-7 + 9 * prog(t, 0, 7.5)).toFixed(2)}deg) scale(${(0.96 + 0.04 * prog(t, 0, 7.5)).toFixed(4)})`, opacity: (inP * (1 - out)).toFixed(3), visibility: t > 8.2 ? 'hidden' : 'visible' });
    q1.update(t, 0.25, 2.25);
    q2.update(t, 2.55, 7.45);
    q3.update(t, 8.6, 17.1);
    q4.update(t, 17.45, 19.35);
    cap.update(t, VO);
    const rise = E.out5(prog(t, 7.85, 1.3));
    G.o = rise; G.blur = (1 - rise) * 8;
    G.s = 1.28 * (0.85 + 0.15 * rise) + 0.04 * prog(t, 8, 8) + 0.05 * E.inOut(prog(t, BLOW - 0.8, 1.0)) - 0.62 * E.inOut(prog(t, 19.4, 1.3));
    G.y = (1 - rise) * 80 - 180 * E.inOut(prog(t, 19.4, 1.3)) + 6 * Math.sin(t * 0.7);
    G.place();
    // the press and hold on the cake
    const host = G.box.querySelector('.host').getBoundingClientRect(), f = film.getBoundingClientRect();
    const p = t - BLOW;
    hold.style.display = p > -0.4 && p < 1.3 ? 'block' : 'none';
    css(hold, { left: `${host.left + host.width * 0.62 - f.left}px`, top: `${host.top + host.height * 0.55 - f.top}px` });
    hold.querySelector('.dot').style.opacity = (p < 0 ? E.out(clamp((p + 0.4) / 0.4)) : p < 0.6 ? 1 : 1 - E.out(clamp((p - 0.6) / 0.4))).toFixed(3);
    hold.querySelector('.ring').style.opacity = p >= 0 && p < 0.9 ? (0.8 * (1 - ((p * 1.6) % 1))).toFixed(3) : 0;
    hold.querySelector('.ring').style.transform = `scale(${(1 + 1.6 * ((p * 1.6) % 1)).toFixed(3)})`;
  });
  return D;
};

// ---- Script 1: the tutorial, ~37 s. Three steps on the real app, a narrator, the tree at both ends.
BUILD.tutorial = async () => {
  const D = 37.0;
  MUSIC = { style: 'tutorial', dur: D, end: 32.7 };
  film.append(makeFrame('', 'Cara bikin · 3 langkah', 'Kado dari suara teman-temanmu'));
  const frame = film.querySelector('.frame');
  const names = ['Sari', 'Dinda', 'Bayu', 'Tasya', 'Kevin', 'Oma', 'Jo', 'Lia', 'Nico', 'Sekar'];
  const colors = ['gold', 'pink', 'mint', 'coral', 'blue', 'lilac', 'white', 'gold', 'coral', 'mint'];
  const shapes = ['round', 'star', 'heart', 'drop', 'round', 'star', 'drop', 'heart', 'round', 'star'];
  const G = await Gift({ occasion: 'christmas', recipient: 'Rina', cake: { family: 'tree', shape: 'classic', name: 'Rina', topper: 'star' } }, 10,
    { names, items: shapes.map((type, i) => ({ type, color: colors[i] })) }, { top: 220, scale: 1.05 });
  const N = (t, key) => say(t, key, { narrator: true });
  N(0.3, 'tut-n1'); N(4.75, 'tut-n2'); N(10.55, 'tut-n3'); N(15.75, 'tut-n4'); N(22.75, 'tut-n5'); N(26.4, 'tut-n6'); N(32.95, 'tut-n7');
  // A: the promise, on the tree
  const a1 = Words('Bikin kado dari *suara*\nteman-temanmu.', { y: 86, size: 38, lineDelay: 0.25 });
  const a2 = Words('Cuma *3 langkah.*', { y: 650, size: 40 });
  const steps = el('div', 'steps'); steps.style.top = '730px';
  steps.innerHTML = '<span><b>1</b>Login</span><span><b>2</b>Rekam</span><span><b>3</b>Kirim</span>';
  [0, 1, 2, 3, 4].forEach((i, k) => lightUp(G, i, 0.7 + k * 0.42, names[i], { chime: k }));
  // the phone, with the real app
  const ph = Phone();
  const phone = ph.el; phone.style.top = '196px';
  const M = SHOTS;
  ph.show(4.7, 'home', 'cut');
  ph.tap(6.15, M.home?.make);
  ph.show(6.45, 'login');
  ph.tap(8.35, M.login?.google);
  sfx(8.6, 'check');
  ph.show(10.45, 'new-top', 'push');
  ph.tap(11.05, M['new-top']?.tile);
  ph.tap(11.75, M['new-top']?.gift);
  ph.show(12.35, 'new-name-0');
  ['new-name-1', 'new-name-2', 'new-name-3', 'new-name-4'].forEach((n, i) => { ph.show(12.85 + i * 0.28, n, 'cut'); sfx(12.85 + i * 0.28, 'key'); });
  ph.tap(14.55, M['new-name-0']?.create);
  flashAt(14.75, 0.45, 0.4);
  ph.show(15.0, 'ready');
  ph.tap(16.55, M.ready?.consent);
  ph.show(16.62, 'ready-tick', 'cut');
  ph.tap(17.4, M['ready-tick']?.mic);
  ph.show(17.62, 'rec-0', 'cut');
  say(18.55, 'tut-sari');
  [1, 2, 3, 4, 5, 6].forEach((w, i) => ph.show(18.85 + i * 0.58, `rec-${w}`, 'cut'));
  ph.tap(22.45, M['rec-6']?.stop);
  ph.show(22.65, 'words');
  ph.tap(24.25, M.words?.next);
  ph.show(24.5, 'twist');
  ph.tap(25.55, M.twist?.add);
  ph.show(25.8, 'board');
  sfx(25.9, 'check');
  ph.tap(26.75, M.board?.invite);
  ph.show(27.0, 'invite');
  ph.tap(27.95, M.invite?.wa);
  const chat = Chat(ph, { title: 'Geng Natal 🎄', sub: 'Dinda, Bayu, Tasya, Kevin, kamu', avatar: '🎄' });
  ph.show(28.25, 'chat', 'push');
  sfx(28.25, 'whoosh');
  chat.msg({ at: -1, who: 'Tasya', text: 'Natalan di rumah Rina lagi kan?', color: '#9FD8C4', silent: true, time: '19.40' });
  const LINK = `${DOMAIN}/g/rina-bie3`;
  chat.typeInto(LINK, 28.4, 28.85);
  chat.msg({ at: 28.85, me: true, card: { pic: '🎄', title: 'Kado suara untuk Rina', url: LINK }, text: 'Rekam ucapan buat Rina ya, rahasia 🤫', time: '19.41' });
  chat.msg({ at: 29.35, typing: true, until: 29.75 });
  chat.msg({ at: 29.75, who: 'Dinda', text: 'Siap, aku rekam sekarang!', color: '#FFB37A', time: '19.41' });
  chat.msg({ at: 30.15, typing: true, until: 30.5 });
  chat.msg({ at: 30.5, who: 'Bayu', text: 'Udah! Jangan bilang Rina 🤫', color: '#B8A6F0', time: '19.42' });
  // new lights pop onto the tree as the friends record
  [5, 6, 7, 8, 9].forEach((i, k) => lightUp(G, i, 31.15 + k * 0.28, names[i], { chime: k + 3 }));
  const b1 = Words('*Login* pakai Google.\nSekali tap.', { y: 70, size: 34, lineDelay: 0.25 });
  const c1 = Words('Pilih momen, pilih kado,\ntulis *namanya.*', { y: 70, size: 32, lineDelay: 0.25 });
  const d1 = Words('*Rekam* suaramu.', { y: 86, size: 38 });
  const d2 = Words('Tulisannya muncul *sendiri.*\nTinggal cek.', { y: 70, size: 32, lineDelay: 0.6 });
  const e1 = Words('Kirim link ke *grup.*', { y: 86, size: 36 });
  const e2 = Words('Teman-temanmu rekam\n*diam-diam.*', { y: 70, size: 34, lineDelay: 0.3 });
  const eb = [Eyebrow('Langkah 01', 44), Eyebrow('Langkah 01', 44), Eyebrow('Langkah 02', 44), Eyebrow('Langkah 03', 44)];
  eb[1].el.textContent = 'Lalu';
  leakAt(4.4, 1.0, 0.7); leakAt(15.3, 1.0, 0.3); leakAt(26.1, 1.0, 0.6); leakAt(32.3, 1.4, 0.4);
  sfx(4.55, 'whoosh'); sfx(10.35, 'whoosh'); sfx(15.0, 'whoosh'); sfx(32.5, 'whoosh');
  EndCard({ t0: 32.7, eyebrow: 'Gratis · Untuk Natal ini', line: 'Bikin kado\n*yang bisa didengar.*', y: 548 });
  every((t) => {
    frame.style.opacity = E.out(prog(t, 0.2, 1.2)).toFixed(3);
    a1.update(t, 0.35, 3.35);
    a2.update(t, 2.7, 4.35);
    const ps = win(t, 3.0, 4.45, 0.5, 0.35);
    steps.style.opacity = ps.toFixed(3);
    steps.querySelectorAll('span').forEach((s, i) => { const p = E.out(prog(t, 3.05 + i * 0.15, 0.5)); s.style.transform = `translateY(${(1 - p) * 12}px)`; s.style.opacity = p.toFixed(3); });
    eb[0].update(t, 4.7, 10.2); b1.update(t, 4.8, 10.05);
    eb[1].update(t, 10.45, 15.35); c1.update(t, 10.55, 15.2);
    eb[2].update(t, 15.4, 26.0); d1.update(t, 15.5, 22.35); d2.update(t, 22.6, 25.9);
    eb[3].update(t, 26.15, 32.35); e1.update(t, 26.25, 29.0); e2.update(t, 29.15, 32.25);
    // the phone: in from below at 4.6, out (down) at 30.8; a slow drift and tilt meanwhile
    const pin = E.out5(prog(t, 4.45, 0.8)), pout = E.in(prog(t, 30.75, 0.55));
    const drift = Math.sin(t * 0.45) * 2.2;
    css(phone, { transform: `perspective(1600px) translateY(${((1 - pin) * 700 + pout * 640).toFixed(1)}px) rotateY(${drift.toFixed(2)}deg) rotateX(${(1.5 - drift * 0.4).toFixed(2)}deg)`, visibility: t > 4.4 && t < 31.4 ? 'visible' : 'hidden' });
    chat.update(t);
    ph.update(t);
    // the tree: hero, away while the phone is up, back for the new lights, then up for the end card
    const away = E.inOut(prog(t, 4.3, 0.6)) * (1 - E.out(prog(t, 30.85, 0.9)));
    G.o = 1 - away; G.blur = away * 12;
    G.s = 1.05 + 0.04 * prog(t, 0, 4.5) - 0.42 * E.inOut(prog(t, 32.4, 1.2));
    G.y = 40 * away - 150 * E.inOut(prog(t, 32.4, 1.2)) + 8 * Math.sin(t * 0.6);
    G.place();
    BG.glow = 0.9 - 0.35 * away;
    BG.glowY = lerp(0.48, 0.3, E.inOut(prog(t, 32.4, 1.2)));
  });
  return D;
};

// ================================================================ start
const DURATION = await BUILD[VID]();
await Promise.all([...new Set(CUES.filter((c) => c.kind === 'voice').map((c) => c.key))].map(loadEnv));
await document.fonts.ready;
await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));

let frameNo = 0;
window.STUDIO = {
  fps: FPS,
  duration: DURATION,
  cues: () => ({ video: VID, look: LOOK, duration: DURATION, music: MUSIC, cues: [...CUES].sort((a, b) => a.t - b.t) }),
  gl: () => [...document.querySelectorAll('.stage-wrap')].map((w) => w.classList.contains('gl-on')),
  seek(t) {
    for (const ev of EVENTS) if (!ev.done && t >= ev.time) { ev.done = true; try { ev.fn(); } catch (e) { console.error(e); } }
    drawBg(t);
    for (const u of UPDATES) u(t);
    runFx(t);
    overlays(t, frameNo++);
    syncAnims(t * 1000);
  }
};
window.STUDIO_READY = true;
