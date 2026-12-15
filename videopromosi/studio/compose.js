// Voice Gift promo studio. One page draws one video, frame by frame: render.mjs freezes the clock, then for every frame
// calls STUDIO.seek(t) and takes a screenshot. Everything here is a function of t (seconds), so a frame is always the
// same. The gifts are the app's own scenes (createScene from /assets/themes.js, the real 3D models); the app's own
// CSS animations are held to the film's clock (syncAnims). Every sound is written to CUES, and mix.py builds the
// soundtrack from them, so picture and sound share one timeline.
//   /compose.html?v=natal|ibu|ultah|tutorial|lucu|rating|cover|town|town45&look=noir|ivory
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
        const L = layers[cur.name];
        if (cur.how === 'push') {
          if (prev && prev.name !== cur.name && p < 1) { layers[prev.name].style.opacity = 1; layers[prev.name].style.transform = `translateX(${-30 * p}%)`; }
          L.style.opacity = 1; L.style.transform = `translateX(${(1 - p) * 100}%)`;
        } else if (cur.how === 'cut' || !prev || prev.name === cur.name) {
          L.style.opacity = 1; L.style.transform = 'none';
        } else {
          // two screens are never seen through each other: the old one goes out (0.12 s), then the new one comes in (0.2 s)
          const lin = (t - cur.at) / 0.32, out = clamp(lin / 0.375), inn = E.out(clamp((lin - 0.375) / 0.625));
          if (out < 1) { layers[prev.name].style.opacity = (1 - out).toFixed(3); layers[prev.name].style.transform = 'none'; }
          L.style.opacity = inn.toFixed(3); L.style.transform = `scale(${(1.012 - 0.012 * inn).toFixed(4)})`;
        }
        L.style.zIndex = 1;
        if (prev) layers[prev.name].style.zIndex = 0;
      }
      for (const tp of taps) {
        const p = (t - tp.at);
        const next = plan.find((s) => s.at > tp.at - 0.05);
        if (next && t >= next.at) { tp.el.style.display = 'none'; continue; }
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
function LockScreen(ph, { day1 = 'Kamis, 24 Desember', day2 = 'Jumat, 25 Desember', message = 'Ada kado suara untukmu 🎄<br>12 teman menitipkan suaranya.' } = {}) {
  const s = document.createElement('div'); s.className = 'lock';
  const r = rng(11);
  for (let i = 0; i < 16; i++) { const b = el('i', 'bk', s); const sz = 10 + r() * 40; css(b, { left: `${r() * 266}px`, top: `${300 + r() * 270}px`, width: `${sz}px`, height: `${sz}px`, background: `radial-gradient(circle, rgba(255,${150 + r() * 80 | 0},70,${0.25 + r() * 0.3}), transparent 70%)` }); }
  s.insertAdjacentHTML('beforeend', `<div class="date"></div><div class="time">23:59</div>
    <div class="notif"><div class="ic"><span>V<em>G</em></span></div><div class="tx"><b>Voice Gift <span>sekarang</span></b>${message}</div></div>
    <i class="torch" style="left:26px"></i><i class="torch" style="right:26px"></i>`);
  ph.custom('lock', s);
  const time = s.querySelector('.time'), date = s.querySelector('.date'), note = s.querySelector('.notif');
  return {
    update(t, flip, noteAt) {
      const after = t >= flip;
      time.textContent = after ? '00:00' : '23:59';
      date.textContent = after ? day2 : day1;
      const p = E.back(prog(t, noteAt, 0.55));
      note.style.opacity = clamp((t - noteAt) / 0.25).toFixed(3);
      note.style.transform = `translateY(${((1 - p) * -40).toFixed(2)}px) scale(${(0.94 + 0.06 * p).toFixed(3)})`;
      time.style.transform = `scale(${(1 + 0.04 * Math.exp(-Math.max(0, t - flip) * 6) * (after ? 1 : 0)).toFixed(4)})`;
    }
  };
}

// A group chat (a plain messenger, not any brand's look). msgs: {at, me?, who?, text?, card?, typing?}
function Chat(ph, { title, sub, avatar, field = '', name = 'chat' }) {
  const s = document.createElement('div'); s.className = 'chat';
  s.innerHTML = `<div class="top"><i class="back"></i><div class="av"></div><div class="nm"><span></span><small></small></div></div><div class="list"></div>
    <div class="bar"><div class="field"><span class="tx"></span><i class="caret"></i><span class="ph">Ketik pesan</span></div><div class="send"></div></div>`;
  s.querySelector('.av').textContent = avatar;
  s.querySelector('.nm span').textContent = title;
  s.querySelector('.nm small').textContent = sub;
  ph.custom(name, s);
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
function EndCard({ t0, eyebrow, line, y = 560, site = 'myvoicegift.com' }) {
  const eb = Eyebrow(eyebrow, y - 46);
  const words = Words(line, { y, size: 44, lh: 1.04, stagger: 0.08 });
  const small = Words('Bikin kadomu di', { y: y + 120, size: 13, cls: '', stagger: 0.02 });
  small.box.style.fontFamily = 'var(--k-wide)'; small.box.style.fontStretch = '125%'; small.box.style.letterSpacing = '0.32em'; small.box.style.textTransform = 'uppercase'; small.box.style.color = 'var(--k-mute)'; small.box.style.fontWeight = 600;
  const url = el('div', 'url'); url.textContent = site; url.style.top = `${y + 148}px`; url.style.zIndex = 36;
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

// ---------------------------------------------------------------- "In this town" pieces (2026-12-12)
// The trend's story format (TikTok, November 2026): a deadpan narrator, one big word on screen at a time, a night town
// with warm windows, a looping beat that stops for the quiet moment. Everything here is drawn by us (no one's characters).

// One big word at a time, in the middle of the screen: white, a thick black outline. entries = [{t, end, text, emph}]
const OUTLINE = (() => { const s = []; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; s.push(`${(Math.cos(a) * 4.2).toFixed(2)}px ${(Math.sin(a) * 4.2).toFixed(2)}px 0 #000`); } return s.join(',') + ', 0 6px 0 #000, 0 10px 26px rgba(0,0,0,.55)'; })();
function BigWords({ y = 600, size = 60 } = {}) {
  const box = el('div', 'bigword'); box.style.top = `${y}px`; box.style.textShadow = OUTLINE;
  const span = el('span', '', box);
  const list = [];
  let cur = null;
  return {
    // a spoken line: its words from the manifest, shown as they are said
    line(key, t0, emph = []) {
      const ws = VOICES[key].words || [];
      ws.forEach((w, i) => {
        const next = ws[i + 1];
        const word = w.w.replace(/[.,!?]+$/, '');
        list.push({ t: t0 + w.t, end: next ? t0 + next.t : t0 + w.t + Math.max(w.d, 0.25) + 0.25, text: word.toLowerCase(), emph: emph.includes(word.toLowerCase()) });
      });
    },
    add(t, end, text, emph = false) { list.push({ t, end, text, emph }); },
    update(t) {
      const e = list.find((e) => t >= e.t && t < e.end);
      if (!e) { box.style.visibility = 'hidden'; cur = null; return; }
      box.style.visibility = 'visible';
      if (cur !== e) {
        cur = e; span.textContent = e.text; span.className = e.emph ? 'em' : '';
        span.style.fontSize = `${size}px`;
        const w = span.offsetWidth;
        if (w > 470) span.style.fontSize = `${(size * 470 / w).toFixed(1)}px`;
      }
      const p = E.out(prog(t, e.t, 0.09));
      span.style.transform = `scale(${(1.22 - 0.22 * p).toFixed(3)})`;
    },
    setY(v) { box.style.top = `${v}px`; }
  };
}

// A night town, drawn: three rows of houses with warm windows, a moon, stars; the camera glides along it like a drone.
function Town() {
  const c = el('canvas', 'town'); c.width = 1080; c.height = 1920;
  const x = c.getContext('2d');
  const r = rng(42);
  const ROWS = [
    { base: 640, k: 0.55, speed: 9, wall: '#16110e', roof: '#120e0b' },
    { base: 735, k: 0.8, speed: 20, wall: '#1d1612', roof: '#17110e' },
    { base: 880, k: 1.18, speed: 38, wall: '#271d16', roof: '#1e1611' }
  ];
  const SPAN = 1400; // each row repeats every SPAN px
  for (const row of ROWS) {
    row.houses = [];
    let hx = 0;
    while (hx < SPAN) {
      const w = (64 + r() * 52) * row.k, h = (52 + r() * 46) * row.k, rf = (22 + r() * 26) * row.k;
      const cols = w > 90 * row.k ? 3 : 2, rows = h > 78 * row.k ? 2 : 1;
      const win = [];
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) win.push({ i, j, on: r() < 0.7, ph: r() * 6.28, hue: r() });
      row.houses.push({ x: hx, w, h, rf, cols, rows, win, flat: r() < 0.25 });
      hx += w + (6 + r() * 18) * row.k;
    }
  }
  const STARS = Array.from({ length: 70 }, () => ({ x: r() * 540, y: r() * 560, s: 0.6 + r() * 1.4, ph: r() * 6.28 }));
  const S = { o: 1, glide: (t) => t, party: 0, lone: 0, zoom: 1, zx: 270, zy: 700, blur: 0 };
  // the windows of a house, in screen px (before the zoom)
  function wins(row, hs, ox) {
    const out = [];
    const ww = 12 * row.k, wh = 15 * row.k;
    const gapx = (hs.w - hs.cols * ww) / (hs.cols + 1), gapy = (hs.h - hs.rows * wh) / (hs.rows + 1);
    for (const w of hs.win) out.push({ w, x: ox + gapx + w.i * (ww + gapx), y: row.base - hs.h + gapy + w.j * (wh + gapy), ww, wh });
    return out;
  }
  // the hero window: the lit one nearest the middle of the screen in the front row, when the camera stops
  S.pick = (time) => {
    const row = ROWS[2], off = (S.glide(time) * row.speed) % SPAN;
    let best = null;
    for (let rep = -1; rep <= 1; rep++) for (const hs of row.houses) for (const p of wins(row, hs, hs.x - off + rep * SPAN)) {
      if (!p.w.on) continue;
      const d = Math.abs(p.x + p.ww / 2 - 270) + Math.abs(p.y - 760) * 0.3;
      if (!best || d < best.d) best = { d, w: p.w, x: p.x + p.ww / 2, y: p.y + p.wh / 2 };
    }
    S.hero = best?.w; S.zx = best?.x ?? 270; S.zy = best?.y ?? 760;
    return best;
  };
  S.draw = (t) => {
    c.style.opacity = S.o.toFixed(3);
    c.style.filter = S.blur > 0.05 ? `blur(${S.blur.toFixed(2)}px)` : 'none';
    if (S.o < 0.002) { c.style.visibility = 'hidden'; return; }
    c.style.visibility = 'visible';
    x.setTransform(2, 0, 0, 2, 0, 0);
    // the zoom: towards (zx, zy)
    x.translate(S.zx, S.zy); x.scale(S.zoom, S.zoom); x.translate(-S.zx, -S.zy);
    const sky = x.createLinearGradient(0, 0, 0, 900);
    sky.addColorStop(0, '#07080f'); sky.addColorStop(0.55, '#110f14'); sky.addColorStop(1, '#2a1a10');
    x.fillStyle = sky; x.fillRect(-300, -300, 1140, 1560);
    for (const s of STARS) { x.globalAlpha = (0.35 + 0.65 * Math.abs(Math.sin(t * 1.1 + s.ph))) * 0.8; x.fillStyle = '#FFF4DC'; x.fillRect(s.x, s.y, s.s, s.s); }
    x.globalAlpha = 1;
    // the moon
    const mg = x.createRadialGradient(410, 170, 0, 410, 170, 120); mg.addColorStop(0, 'rgba(255,236,200,0.35)'); mg.addColorStop(1, 'rgba(255,236,200,0)');
    x.fillStyle = mg; x.fillRect(290, 50, 240, 240);
    x.fillStyle = '#FFF1D6'; x.beginPath(); x.arc(410, 170, 26, 0, 7); x.fill();
    // the horizon glow (the town is up late)
    const hg = x.createRadialGradient(270, 760, 0, 270, 760, 520); hg.addColorStop(0, 'rgba(255,120,40,0.20)'); hg.addColorStop(1, 'rgba(255,120,40,0)');
    x.fillStyle = hg; x.fillRect(-300, 200, 1140, 1000);
    for (const row of ROWS) {
      const off = ((S.glide(t) * row.speed) % SPAN + SPAN) % SPAN;
      for (let rep = -1; rep <= 1; rep++) for (const hs of row.houses) {
        const ox = hs.x - off + rep * SPAN;
        if (ox > 560 / Math.min(1, S.zoom) + 300 || ox + hs.w < -300) continue;
        // the house
        x.fillStyle = row.wall; x.fillRect(ox, row.base - hs.h, hs.w, hs.h);
        x.fillStyle = row.roof; x.beginPath();
        if (hs.flat) x.rect(ox - 3 * row.k, row.base - hs.h - 6 * row.k, hs.w + 6 * row.k, 6 * row.k);
        else { x.moveTo(ox - 5 * row.k, row.base - hs.h); x.lineTo(ox + hs.w / 2, row.base - hs.h - hs.rf); x.lineTo(ox + hs.w + 5 * row.k, row.base - hs.h); }
        x.fill();
        // the windows: warm; at the party they flash in colours; when the town goes quiet only the hero's stays on
        for (const p of wins(row, hs, ox)) {
          const hero = p.w === S.hero;
          let a = p.w.on ? 0.85 + 0.15 * Math.sin(t * 2 + p.w.ph) : 0.08;
          if (!hero) a *= 1 - 0.9 * S.lone;
          else a = Math.max(a, S.lone);
          let col = '255,176,72';
          if (S.party > 0 && p.w.on && !hero) {
            const k = Math.floor(t * 6 + p.w.hue * 7) % 4;
            col = ['255,90,160', '90,200,255', '255,200,60', '160,110,255'][k];
            a = lerp(a, 0.95, S.party);
          }
          if (hero) col = '255,190,90';
          x.fillStyle = `rgba(${col},${a.toFixed(3)})`; x.fillRect(p.x, p.y, p.ww, p.wh);
          if (a > 0.3) { x.fillStyle = `rgba(${col},${(a * 0.18).toFixed(3)})`; x.fillRect(p.x - p.ww * 0.5, p.y - p.wh * 0.4, p.ww * 2, p.wh * 1.8); }
        }
      }
      // the ground under the front row
      if (row === ROWS[2]) { x.fillStyle = '#0c0907'; x.fillRect(-300, row.base, 1140, 800); }
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
  };
  return S;
}

// Chat bubbles all over the screen, popping in one after another. items = [{t, who, text, color}]
function Flood(items, seed = 5) {
  const layer = el('div', 'flood');
  const r = rng(seed);
  const list = items.map((m, k) => {
    const b = el('div', 'fbub', layer);
    if (m.who) { const n = el('b', '', b); n.textContent = m.who; n.style.color = m.color || '#FFB37A'; }
    const s = el('span', '', b); s.textContent = m.text;
    const col = k % 2, rowk = Math.floor(k / 2);
    const bx = 30 + r() * (col ? 60 : 110); // left column from the left edge, right column from the right edge
    const by = 120 + ((rowk * 97 + r() * 60) % 700);
    css(b, col ? { right: `${bx}px`, top: `${by}px`, transformOrigin: '100% 100%', borderBottomLeftRadius: '18px', borderBottomRightRadius: '5px' } : { left: `${bx}px`, top: `${by}px` });
    sfx(m.t, 'pop', { g: 0.8 });
    return { b, t: m.t, rot: (r() - 0.5) * 12, sc: 0.95 + r() * 0.3 };
  });
  const S = { o: 1, dim: 0, blur: 0 };
  S.update = (t) => {
    layer.style.opacity = S.o.toFixed(3);
    layer.style.filter = (S.blur > 0.05 ? `blur(${S.blur.toFixed(2)}px) ` : '') + (S.dim > 0 ? `brightness(${(1 - 0.7 * S.dim).toFixed(3)})` : '');
    layer.style.visibility = S.o > 0.002 ? 'visible' : 'hidden';
    for (const m of list) {
      const p = E.back(prog(t, m.t, 0.28));
      m.b.style.opacity = clamp((t - m.t) / 0.08).toFixed(3);
      m.b.style.transform = `rotate(${m.rot.toFixed(2)}deg) scale(${(m.sc * (0.5 + 0.5 * p)).toFixed(3)})`;
    }
  };
  return S;
}

// One chat bubble, big, in the middle of the screen (the town's roll call). items = [{t, end, who, text, sticker, note, color}]
function Spotlight(items, y = 300) {
  const list = items.map((m) => {
    const b = el('div', 'fbub spot');
    b.style.top = `${y}px`;
    if (m.who) { const n = el('b', '', b); n.textContent = m.who; n.style.color = m.color || '#FFB37A'; }
    if (m.sticker) { const s = el('span', 'sticker', b); s.textContent = m.sticker; b.classList.add('has-sticker'); }
    if (m.text) { const s = el('span', '', b); s.textContent = m.text; }
    if (m.note) { const s = el('small', '', b); s.textContent = m.note; }
    sfx(m.t, 'pop');
    return { ...m, b };
  });
  return {
    update(t) {
      for (const m of list) {
        const vis = t >= m.t - 0.05 && t <= m.end + 0.3;
        m.b.style.visibility = vis ? 'visible' : 'hidden';
        if (!vis) continue;
        const p = E.back(prog(t, m.t, 0.32)), q = E.in(prog(t, m.end, 0.25));
        m.b.style.opacity = (clamp((t - m.t) / 0.1) * (1 - q)).toFixed(3);
        m.b.style.transform = `translateX(-50%) rotate(${(-3 + 6 * (m.t % 1)).toFixed(2)}deg) scale(${(1.55 * (0.6 + 0.4 * p) * (1 - 0.15 * q)).toFixed(3)})`;
      }
    }
  };
}

// A recorder on the phone (drawn here, in the app's look): whose voice, a live meter, the words coming in.
function Recorder(ph, takes) {
  const s = document.createElement('div'); s.className = 'recscr';
  s.innerHTML = `<div class="to">Untuk Dimas</div><div class="ttl">Suara <em></em></div><div class="orb"><i></i><i></i><b></b></div>
    <div class="time">0:00</div><div class="meter"></div><div class="live"></div>`;
  ph.custom('rec', s);
  const nm = s.querySelector('.ttl em'), time = s.querySelector('.time'), meter = s.querySelector('.meter'), live = s.querySelector('.live');
  const rings = s.querySelectorAll('.orb i');
  const bars = Array.from({ length: 24 }, () => el('i', '', meter));
  return {
    update(t) {
      const k = takes.findLastIndex((x) => t >= x.t);
      const tk = takes[Math.max(0, k)];
      nm.textContent = tk.who;
      const e = Math.max(0, t - tk.t);
      time.textContent = `0:0${Math.min(9, 2 + Math.floor(e * 3))}`;
      const words = tk.text.split(' ');
      const n = Math.min(words.length, 1 + Math.floor(e * 7));
      live.innerHTML = '';
      words.slice(0, n).forEach((w, i) => { const sp = el('span', i >= n - 2 ? 'new' : '', live); sp.textContent = w + ' '; });
      bars.forEach((b, i) => { const v = 0.25 + 0.75 * Math.abs(Math.sin(t * 13 + i * 1.7) * Math.sin(t * 5.3 + i * 0.6)); b.style.transform = `scaleY(${v.toFixed(3)})`; });
      const lv = 0.5 + 0.5 * Math.abs(Math.sin(t * 9));
      rings[0].style.transform = `scale(${(1.15 + 0.25 * lv).toFixed(3)})`;
      rings[1].style.transform = `scale(${(1.4 + 0.45 * lv).toFixed(3)})`;
    }
  };
}

// Sticker captions for the funny cuts: every line is its own box and pops in ("!" first = the orange punchline).
function Pop(lines, { y = 70, size = 25 } = {}) {
  const box = el('div', 'pop'); css(box, { top: `${y}px`, fontSize: `${size}px` });
  const rows = lines.map((txt, i) => { const hot = txt.startsWith('!'); const s = el('span', hot ? 'hot' : '', box); s.textContent = hot ? txt.slice(1) : txt; return { s, tilt: (i % 2 ? 1 : -1) * 1.4 }; });
  let cued = false;
  return {
    update(t, tin, tout) {
      if (!cued) { cued = true; rows.forEach((_, i) => sfx(tin + i * 0.16, 'pop', { g: 0.8 })); }
      box.style.visibility = t < tin - 0.05 || t > tout + 0.3 ? 'hidden' : 'visible';
      rows.forEach(({ s, tilt }, i) => {
        const p = prog(t, tin + i * 0.16, 0.34), q = E.in(prog(t, tout, 0.22));
        s.style.opacity = (clamp(p * 4) * (1 - q)).toFixed(3);
        s.style.transform = `rotate(${tilt}deg) scale(${(0.55 + 0.45 * E.back(p) - 0.2 * q).toFixed(3)})`;
      });
    }
  };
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

// ---- "In this town", 21 s (2026-12-12). Every birthday in town gets "HBD" in the chat; but not Dimas: his friends record
// their voices, the cake lights candle by candle, one voice plays; then the whole town wants one. A beat at 80 bpm that
// stops for "Tapi Dimas beda."; one big word at a time; the night town at the start.
BUILD.town = async () => {
  const D = 21.3, BEAT = 0.75;
  const DROP = [5.25, 6.75], END = 17.6;
  MUSIC = { style: 'town', dur: D, bpm: 80, drops: [DROP], end: END, under: 9 };
  film.append(makeFrame('', 'In this town · 2026', 'Kado yang bisa didengar'));
  const frame = film.querySelector('.frame');
  const town = Town();
  film.querySelector('canvas.bg').after(film.querySelector('canvas.town'));
  town.glide = (t) => (t < 5 ? t : 5 + 0.4 * (1 - Math.exp(-(t - 5) / 0.4)));
  town.pick(5.6);
  const names = ['Raka', 'Nadia', 'Tasya', 'Bima', 'Sekar', 'Jo', 'Lia', 'Kevin'];
  const bodies = ['stripe', 'gold', 'dots', 'swirl', 'plain', 'stripe', 'tall', 'dots'];
  const flames = ['classic', 'pink', 'blue', 'classic', 'purple', 'green', 'classic', 'pink'];
  const G = await Gift({ occasion: 'birthday', recipient: 'Dimas', cake: { family: 'cake', shape: 'classic', flavor: 'chocolate', name: 'Dimas', topper: 'age', age: 25 } }, 8,
    { names, styles: bodies.map((body, i) => ({ body, flame: flames[i], shape: 'drop' })) }, { top: 235, scale: 1.28 });
  // the chat flood: everybody's birthday, the same three letters
  const C = ['#FFB37A', '#9FD8C4', '#B8A6F0', '#F48AB5', '#FFD877', '#8FC7FF'];
  const hbd = [['Rio', 'hbd'], ['Mega', 'HBD 🎂'], ['Pak RT', 'hbd'], ['Wulan', 'hbd yaa'], ['Doni', 'HBD bro'], ['Tante Sri', 'hbd 🙏'], ['Fajar', 'hbd'], ['Ayu', 'HBD!!'],
    ['Om Budi', 'hbd'], ['Lala', 'hbd 🎉'], ['Gilang', 'HBD'], ['Rina', 'hbd wkwk'], ['Yoga', 'hbd'], ['Sasa', 'HBD 🎂🎂'], ['Bayu', 'hbd'], ['Putri', 'hbd ya']];
  const flood = Flood(hbd.map(([who, text], k) => ({ t: 2.8 + k * 0.15, who, text, color: C[k % C.length] })), 5);
  const want = [['Rio', 'aku juga mau dong 😭'], ['Mega', 'linknya mana??'], ['Pak RT', 'bikinin saya juga'], ['Wulan', 'ultahku bulan depan 👀'], ['Doni', 'kok ga ngajak 😤'],
    ['Tante Sri', 'Tante mau rekam juga'], ['Fajar', 'GILA nangis aku'], ['Ayu', 'next aku ya!!'], ['Om Budi', 'caranya gimana nak'], ['Lala', 'mauuu 🥹'], ['Gilang', 'link pls'], ['Rina', 'aku duluan!!']];
  const flood2 = Flood(want.map(([who, text], k) => ({ t: 15.45 + k * 0.15, who, text, color: C[k % C.length] })), 9);
  // the narrator, word by word
  const big = BigWords({ y: 600, size: 62 });
  const N = (t, key, emph) => { say(t, key, { narrator: true }); big.line(key, t, emph); };
  N(0.15, 'town-n1', ['town']);
  [3.0, 3.75, 4.5].forEach((t) => { say(t, 'town-hbd', { narrator: true }); big.add(t, t + 0.62, 'HBD!', true); });
  N(5.45, 'town-n2', ['dimas']);
  N(6.75, 'town-n3', ['diam-diam']);
  N(9.4, 'town-n4', ['suara']);
  N(15.4, 'town-n5', ['juga']);
  say(17.9, 'town-n6', { narrator: true });
  // the phone: four friends recording, a quick cut each
  const ph = Phone();
  const phone = ph.el; phone.style.top = '200px';
  const takes = [{ t: 6.75, who: 'Raka', text: 'Happy birthday, Dim! Sehat-sehat ya' }, { t: 7.35, who: 'Nadia', text: 'Selamat ultah, Dimas! Kangen banget' },
    { t: 7.95, who: 'Tasya', text: 'Dim, panjang umur yaa, cepet pulang' }, { t: 8.55, who: 'Bima', text: 'Bro, sukses terus di sana!' }];
  const rec = Recorder(ph, takes);
  ph.show(6.6, 'rec', 'cut');
  takes.forEach((k, i) => { if (i) sfx(k.t, 'tap', { g: 0.8 }); });
  // the cake: candle by candle, then one voice
  const cap = Caption(812);
  const VO = [{ t: 11.3, key: 'ultah-raka', who: 'Raka' }];
  [0, 4, 1, 5, 2, 6, 3, 7].forEach((i, k) => lightUp(G, i, 9.55 + k * 0.22, names[i], { chime: k }));
  speak(G, 0, 'ultah-raka', VO[0].t, '#FFB37A');
  sfx(2.72, 'whoosh', { g: 0.7 }); sfx(6.55, 'whoosh', { g: 0.7 }); sfx(8.95, 'whoosh'); sfx(15.35, 'whoosh', { g: 0.7 });
  leakAt(8.9, 1.4, 0.4); flashAt(9.15, 0.6, 0.35);
  EndCard({ t0: END, eyebrow: 'Ulang tahun · kapan saja', line: 'In this town,\n*ultah bisa didengar.*', y: 560 });
  every((t) => {
    // the town: hero of the start, a party in every window, then quiet but for Dimas's; afterwards a soft backdrop
    town.party = win(t, 2.8, 5.3, 0.3, 0.25);
    town.lone = win(t, 5.25, 7.0, 0.35, 0.5);
    town.zoom = 1 + 1.35 * E.inOut(prog(t, 5.25, 1.4)) - 1.35 * E.inOut(prog(t, 6.6, 0.6));
    town.o = t < 6.6 ? 1 : lerp(1, 0.32, E.out(prog(t, 6.6, 0.5))) * (1 - E.inOut(prog(t, END - 0.6, 0.8)));
    town.blur = t < 6.6 ? 0 : 6 * E.out(prog(t, 6.6, 0.5));
    town.draw(t);
    BG.dark = t < 6.6 ? 1 : 1 - E.out(prog(t, 6.6, 0.6));
    BG.glow = 0.55 + 0.45 * E.out(prog(t, 9.0, 1.2));
    BG.glowY = t < 9 ? 0.5 : lerp(0.46, 0.3, E.inOut(prog(t, END - 0.4, 1.2)));
    frame.style.opacity = (0.8 * E.out(prog(t, 0.2, 1.0))).toFixed(3);
    flood.o = 1 - E.out(prog(t, 5.25, 0.3)); flood.dim = 0.35; flood.update(t);
    flood2.o = 1 - E.inOut(prog(t, END - 0.2, 0.45)); flood2.update(t);
    // the phone: in with a jolt, a small jump at every cut, then down and away for the cake
    const inP = E.out5(prog(t, 6.6, 0.35)), out = E.in(prog(t, 8.95, 0.45));
    const k = takes.findLastIndex((x) => t >= x.t), kick = k >= 0 ? Math.exp(-(t - takes[k].t) * 9) : 0;
    css(phone, { transform: `perspective(1400px) translateY(${((1 - inP) * 700 + out * 700).toFixed(1)}px) rotate(${((k % 2 ? 1 : -1) * 2.2 * kick).toFixed(2)}deg) scale(${(1 + 0.05 * kick).toFixed(4)})`, visibility: t > 6.55 && t < 9.5 ? 'visible' : 'hidden' });
    rec.update(t);
    ph.update(t);
    // the words: in the middle; under the cake while it is up
    big.setY(t > 6.55 && t < 9 ? 885 : t >= 9 && t < 15.3 ? 770 : t >= 15.3 ? 470 : 600);
    big.update(t);
    cap.update(t, VO);
    const rise = E.out5(prog(t, 9.0, 1.1));
    G.o = rise * (t < 15.3 ? 1 : 1 - 0.55 * E.out(prog(t, 15.3, 0.5))); G.blur = (1 - rise) * 8 + (t < 15.3 ? 0 : 5 * E.out(prog(t, 15.3, 0.5))) * (1 - E.out(prog(t, END - 0.3, 0.6)));
    G.o = t < END - 0.3 ? G.o : lerp(G.o, 1, E.out(prog(t, END - 0.3, 0.6)));
    G.s = 1.28 * (0.85 + 0.15 * rise) + 0.04 * prog(t, 9, 6) - 0.62 * E.inOut(prog(t, END - 0.4, 1.3));
    G.y = (1 - rise) * 80 - 180 * E.inOut(prog(t, END - 0.4, 1.3)) + 6 * Math.sin(t * 0.7);
    G.place();
  });
  return D;
};

// ---- "In this town", the long cut, 47 s: the rule, the roll call (Pak RT, Tante Sri, Doni), "Tapi Dimas beda.", Dimas
// alone at midnight in Japan, the plan (record, and keep it from Dimas), 00:00, the cake, one voice, the quiet, the
// callback, the whole town wants one.
BUILD.town45 = async () => {
  const D = 47.3;
  const DROP1 = [14.25, 15.75], DROP2 = [36.4, 38.6], END = 43.7;
  MUSIC = { style: 'town', dur: D, bpm: 80, drops: [DROP1, DROP2], end: END, under: 9 };
  film.append(makeFrame('', 'In this town · 2026', 'Kado yang bisa didengar'));
  const frame = film.querySelector('.frame');
  const town = Town();
  film.querySelector('canvas.bg').after(film.querySelector('canvas.town'));
  town.glide = (t) => (t < 14 ? t : 14 + 0.4 * (1 - Math.exp(-(t - 14) / 0.4)));
  town.pick(14.6);
  const names = ['Raka', 'Nadia', 'Tasya', 'Bima', 'Sekar', 'Jo', 'Lia', 'Kevin'];
  const bodies = ['stripe', 'gold', 'dots', 'swirl', 'plain', 'stripe', 'tall', 'dots'];
  const flames = ['classic', 'pink', 'blue', 'classic', 'purple', 'green', 'classic', 'pink'];
  const G = await Gift({ occasion: 'birthday', recipient: 'Dimas', cake: { family: 'cake', shape: 'classic', flavor: 'chocolate', name: 'Dimas', topper: 'age', age: 25 } }, 8,
    { names, styles: bodies.map((body, i) => ({ body, flame: flames[i], shape: 'drop' })) }, { top: 235, scale: 1.28 });
  const C = ['#FFB37A', '#9FD8C4', '#B8A6F0', '#F48AB5', '#FFD877', '#8FC7FF'];
  const hbd = [['Rio', 'hbd'], ['Mega', 'HBD 🎂'], ['Pak RT', 'hbd'], ['Wulan', 'hbd yaa'], ['Doni', 'HBD bro'], ['Tante Sri', 'hbd 🙏'], ['Fajar', 'hbd'], ['Ayu', 'HBD!!'],
    ['Om Budi', 'hbd'], ['Lala', 'hbd 🎉'], ['Gilang', 'HBD'], ['Rina', 'hbd wkwk'], ['Yoga', 'hbd'], ['Sasa', 'HBD 🎂🎂'], ['Bayu', 'hbd'], ['Putri', 'hbd ya']];
  const flood = Flood(hbd.map(([who, text], k) => ({ t: 2.8 + k * 0.15, who, text, color: C[k % C.length] })), 5);
  const want = [['Rio', 'aku juga mau dong 😭'], ['Mega', 'linknya mana??'], ['Pak RT', 'bikinin saya juga'], ['Wulan', 'ultahku bulan depan 👀'], ['Doni', 'kok ga ngajak 😤'],
    ['Tante Sri', 'Tante mau rekam juga'], ['Fajar', 'GILA nangis aku'], ['Ayu', 'next aku ya!!'], ['Om Budi', 'caranya gimana nak'], ['Lala', 'mauuu 🥹'], ['Gilang', 'link pls'], ['Rina', 'aku duluan!!']];
  const flood2 = Flood(want.map(([who, text], k) => ({ t: 41.55 + k * 0.15, who, text, color: C[k % C.length] })), 9);
  // the roll call: one bubble each
  const spot = Spotlight([
    { t: 5.45, end: 6.95, who: 'Pak RT', text: '🎂👍', note: 'stiker', color: '#FFD877' },
    { t: 7.25, end: 10.05, who: 'Tante Sri', text: 'hbd', color: '#F48AB5' },
    { t: 10.35, end: 14.0, who: 'Mantan', text: 'HBD', note: 'terkirim · telat 2 tahun', color: '#8FC7FF' }
  ], 290);
  const big = BigWords({ y: 600, size: 62 });
  const N = (t, key, emph) => { say(t, key, { narrator: true }); big.line(key, t, emph); };
  N(0.15, 'town-n1', ['town']);
  [3.0, 3.75, 4.5].forEach((t) => { say(t, 'town-hbd', { narrator: true }); big.add(t, t + 0.62, 'HBD!', true); });
  N(5.4, 'town-l1', ['stiker']);
  N(7.2, 'town-l2', ['kecil']);
  N(10.3, 'town-l3', ['mantannya', 'dua']);
  N(14.45, 'town-n2', ['dimas']);
  N(15.75, 'town-l4', ['jepang', 'sendirian']);
  N(20.3, 'town-l5', ['rencana']);
  N(21.8, 'town-l6', ['satu', 'suara']);
  N(25.4, 'town-l7', ['dua', 'tahu']);
  N(28.2, 'town-l8', ['tepat', 'linknya']);
  N(30.6, 'town-n4', ['suara']);
  N(36.5, 'town-l9', ['lama']);
  N(38.6, 'town-l10', ['hbd', 'langsung']);
  N(41.5, 'town-n5', ['juga']);
  say(44.0, 'town-n6', { narrator: true });
  // the phone: the secret group, the recorder, the chat with Dimas, the lock screen at midnight
  const ph = Phone();
  const phone = ph.el; phone.style.top = '200px';
  const plan = Chat(ph, { title: 'Geng SMA (tanpa Dimas) 🤫', sub: 'Raka, Nadia, Tasya, Bima, kamu', avatar: '🤫', name: 'plan' });
  plan.msg({ at: -1, who: 'Tasya', text: 'Dimas ultah tengah malam, dia sendirian di sana 🥲', color: '#9FD8C4', silent: true, time: '21.02' });
  const LINK = `${DOMAIN}/g/dimas-k7pq`;
  plan.msg({ at: 20.75, me: true, card: { pic: '🎂', title: 'Kado suara untuk Dimas', url: LINK }, text: 'Rekam ucapan buat Dimas. Rahasia! 🤫', time: '21.05' });
  plan.msg({ at: 21.35, who: 'Raka', text: 'Gas 🎤', color: '#FFB37A', time: '21.05' });
  const takes = [{ t: 22.0, who: 'Raka', text: 'Happy birthday, Dim! Sehat-sehat ya' }, { t: 22.75, who: 'Nadia', text: 'Selamat ultah, Dimas! Kangen banget' },
    { t: 23.5, who: 'Tasya', text: 'Dim, panjang umur yaa, cepet pulang' }, { t: 24.25, who: 'Bima', text: 'Bro, sukses terus di sana!' }];
  const rec = Recorder(ph, takes);
  takes.forEach((k, i) => { if (i) sfx(k.t, 'tap', { g: 0.8 }); });
  const chat = Chat(ph, { title: 'Geng SMA 🎂', sub: 'Dimas, Raka, Nadia, Tasya, Bima', avatar: '🎂', name: 'chat' });
  chat.msg({ at: -1, who: 'Bima', text: 'wkwk', color: '#B8A6F0', silent: true, time: '22.40' });
  chat.msg({ at: 25.75, who: 'Dimas', text: 'kalian lagi ngapain? kok sepi 🤨', color: '#FF8A4C', time: '23.10' });
  chat.msg({ at: 26.5, who: 'Raka', text: 'ga ngapa-ngapain 🙂', color: '#FFB37A', time: '23.10' });
  chat.msg({ at: 27.05, who: 'Nadia', text: 'tidur', color: '#F48AB5', time: '23.11' });
  chat.msg({ at: 27.55, who: 'Tasya', text: '🙂', color: '#9FD8C4', time: '23.11' });
  const lock = LockScreen(ph, { day1: 'Senin, 14 Juni', day2: 'Selasa, 15 Juni', message: 'Ada kado suara untukmu 🎂<br>8 teman menitipkan suaranya.' });
  ph.show(20.0, 'plan', 'cut');
  ph.show(21.95, 'rec', 'cut');
  ph.show(25.3, 'chat', 'push');
  ph.show(28.1, 'lock', 'cut');
  sfx(28.6, 'tick'); sfx(29.1, 'tick'); sfx(29.6, 'tick', { g: 1.3 }); sfx(29.85, 'notif');
  // the cake
  const cap = Caption(812);
  const VO = [{ t: 32.4, key: 'ultah-raka', who: 'Raka' }];
  [0, 4, 1, 5, 2, 6, 3, 7].forEach((i, k) => lightUp(G, i, 30.75 + k * 0.22, names[i], { chime: k }));
  speak(G, 0, 'ultah-raka', VO[0].t, '#FFB37A');
  sfx(2.72, 'whoosh', { g: 0.7 }); sfx(20.1, 'whoosh', { g: 0.7 }); sfx(25.25, 'whoosh', { g: 0.6 }); sfx(30.15, 'whoosh'); sfx(41.45, 'whoosh', { g: 0.7 });
  leakAt(30.0, 1.4, 0.4); flashAt(30.3, 0.6, 0.35);
  EndCard({ t0: END, eyebrow: 'Ulang tahun · kapan saja', line: 'In this town,\n*ultah bisa didengar.*', y: 560 });
  every((t) => {
    town.party = win(t, 2.8, 5.3, 0.3, 0.25);
    town.lone = win(t, 14.25, 20.4, 0.35, 0.5);
    town.zoom = 1 + 1.35 * E.inOut(prog(t, 14.25, 1.4)) + 0.35 * prog(t, 15.7, 4.4) - 1.7 * E.inOut(prog(t, 20.1, 0.5));
    town.o = t < 20.1 ? 1 : lerp(1, 0.32, E.out(prog(t, 20.1, 0.5))) * (1 - E.inOut(prog(t, END - 0.6, 0.8)));
    town.blur = t < 20.1 ? 0 : 6 * E.out(prog(t, 20.1, 0.5));
    town.draw(t);
    BG.dark = t < 20.1 ? 1 : 1 - E.out(prog(t, 20.1, 0.6));
    BG.glow = 0.55 + 0.45 * E.out(prog(t, 30.2, 1.2)) - 0.25 * win(t, DROP2[0], DROP2[1], 0.6, 0.6);
    BG.glowY = t < 30.2 ? 0.5 : lerp(0.46, 0.3, E.inOut(prog(t, END - 0.4, 1.2)));
    frame.style.opacity = (0.8 * E.out(prog(t, 0.2, 1.0))).toFixed(3);
    // the first flood, then (dim, blurred) again for the callback
    flood.o = t < 30 ? 1 - E.out(prog(t, 5.25, 0.3)) : 0.32 * win(t, 38.6, 41.5, 0.4, 0.35);
    flood.dim = 0.35; flood.blur = t < 30 ? 0 : 2.5; flood.update(t);
    flood2.o = 1 - E.inOut(prog(t, END - 0.2, 0.45)); flood2.update(t);
    spot.update(t);
    // the phone
    const inP = E.out5(prog(t, 20.1, 0.4)), dive = E.in(prog(t, 29.95, 0.5));
    const k = takes.findLastIndex((x) => t >= x.t), kick = k >= 0 && t < 25.3 ? Math.exp(-(t - takes[k].t) * 9) : 0;
    css(phone, { transform: `perspective(1400px) translateY(${((1 - inP) * 700).toFixed(1)}px) rotate(${((k % 2 ? 1 : -1) * 2.2 * kick).toFixed(2)}deg) scale(${(1 + 0.05 * kick + 2.2 * dive).toFixed(4)})`, opacity: (1 - E.out(prog(t, 30.25, 0.3))).toFixed(3), visibility: t > 20.05 && t < 30.6 ? 'visible' : 'hidden' });
    plan.update(t); rec.update(t); chat.update(t);
    lock.update(t, 29.6, 29.85);
    ph.update(t);
    big.setY(t > 20.05 && t < 30.2 ? 885 : t >= 30.2 && t < 41.4 ? 770 : t >= 41.4 ? 470 : 600);
    big.update(t);
    cap.update(t, VO);
    const rise = E.out5(prog(t, 30.2, 1.1));
    const back = t < 41.4 ? 0 : E.out(prog(t, 41.4, 0.5)) * (1 - E.out(prog(t, END - 0.3, 0.6)));
    G.o = rise * (1 - 0.55 * back); G.blur = (1 - rise) * 8 + 5 * back;
    G.s = 1.28 * (0.85 + 0.15 * rise) + 0.04 * prog(t, 30.2, 6) + 0.06 * E.inOut(prog(t, DROP2[0], 2.2)) - 0.62 * E.inOut(prog(t, END - 0.4, 1.3));
    G.y = (1 - rise) * 80 - 180 * E.inOut(prog(t, END - 0.4, 1.3)) + 6 * Math.sin(t * 0.7);
    G.place();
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

// ---- Script 1, the funny cut ("lucu", 11 Dec 2026), ~35 s: the same three steps on the real app, told as jokes in
// sticker captions with a narrator. Every time below is counted from the narrator's lines (VOICES[key].dur), so a new
// take of a line moves the picture with it.
BUILD.lucu = async () => {
  const dur = (k) => VOICES[k].dur;
  const N = (t, key) => say(t, key, { narrator: true });
  film.append(makeFrame('', 'Cara bikin · 3 langkah', 'Kado yang bisa didenger'));
  const frame = film.querySelector('.frame');
  const names = ['Sari', 'Dinda', 'Bayu', 'Tasya', 'Kevin', 'Oma', 'Jo', 'Lia', 'Nico', 'Sekar'];
  const colors = ['gold', 'pink', 'mint', 'coral', 'blue', 'lilac', 'white', 'gold', 'coral', 'mint'];
  const shapes = ['round', 'star', 'heart', 'drop', 'round', 'star', 'drop', 'heart', 'round', 'star'];
  const G = await Gift({ occasion: 'christmas', recipient: 'Rina', cake: { family: 'tree', shape: 'classic', name: 'Rina', topper: 'star' } }, 10,
    { names, items: shapes.map((type, i) => ({ type, color: colors[i] })) }, { top: 220, scale: 1.05 });
  const ph = Phone(); const phone = ph.el; phone.style.top = '176px';
  const M = SHOTS;
  // A: the hook, on the tree
  const A1 = 0.25, A2 = A1 + dur('luc-n1') + 0.2;
  N(A1, 'luc-n1'); N(A2, 'luc-n2');
  [0, 1, 2, 3, 4].forEach((i, k) => lightUp(G, i, A2 - 0.45 + k * 0.28, names[i], { chime: k }));
  // B: step 1, log in
  const B = A2 + dur('luc-n2') + 0.3;
  N(B + 0.15, 'luc-n3');
  ph.show(B - 0.6, 'home', 'cut');
  ph.tap(B + 1.1, M.home?.make);
  ph.show(B + 1.4, 'login');
  ph.tap(B + 2.45, M.login?.google);
  sfx(B + 2.7, 'check');
  // C: the gift and the name
  const C = B + 0.15 + dur('luc-n3') + 0.3;
  N(C + 0.15, 'luc-n4');
  ph.show(C, 'new-top', 'push');
  ph.tap(C + 0.6, M['new-top']?.tile);
  ph.tap(C + 1.2, M['new-top']?.gift);
  ph.show(C + 1.7, 'new-name-0');
  ['new-name-1', 'new-name-2', 'new-name-3', 'new-name-4'].forEach((n, i) => { ph.show(C + 2.1 + i * 0.25, n, 'cut'); sfx(C + 2.1 + i * 0.25, 'key'); });
  const CREATE = C + 0.15 + dur('luc-n4') + 0.05;
  ph.tap(CREATE, M['new-name-0']?.create);
  // D: step 2, record; the words write themselves; Helium
  const Dt = CREATE + 0.45;
  N(Dt + 0.15, 'luc-n5');
  ph.show(Dt, 'ready');
  ph.tap(Dt + 0.95, M.ready?.consent);
  ph.show(Dt + 1.02, 'ready-tick', 'cut');
  ph.tap(Dt + 1.75, M['ready-tick']?.mic);
  ph.show(Dt + 1.97, 'rec-0', 'cut');
  const SARI = Dt + 0.15 + dur('luc-n5') + 0.15;
  say(SARI, 'tut-sari');
  [1, 2, 3, 4, 5, 6].forEach((w, i) => ph.show(SARI + 0.3 + i * (dur('tut-sari') - 0.5) / 6, `rec-${w}`, 'cut'));
  const STOP = SARI + dur('tut-sari') + 0.1;
  ph.tap(STOP, M['rec-6']?.stop);
  ph.show(STOP + 0.2, 'words');
  ph.tap(STOP + 1.6, M.words?.next);
  const TW = STOP + 1.85;
  ph.show(TW, 'twist');
  N(TW + 0.2, 'luc-n6');
  ph.tap(TW + 1.2, M.twist?.helium);
  ph.show(TW + 1.4, 'twist-helium');
  sfx(TW + 1.45, 'shimmer', { g: 0.6 });
  // E: step 3, the link in the group chat
  const Et = TW + 0.2 + dur('luc-n6') + 0.35;
  ph.show(Et, 'board');
  sfx(Et + 0.05, 'check');
  N(Et + 0.25, 'luc-n7');
  ph.tap(Et + 0.9, M.board?.invite);
  ph.show(Et + 1.15, 'invite');
  ph.tap(Et + 1.95, M.invite?.wa);
  const chat = Chat(ph, { title: 'Geng Natal 🎄', sub: 'Dinda, Bayu, Tasya, Kevin, kamu', avatar: '🎄' });
  const CH = Et + 2.25;
  ph.show(CH, 'chat', 'push');
  sfx(CH, 'whoosh');
  chat.msg({ at: -1, who: 'Tasya', text: 'Natalan di rumah Rina lagi kan?', color: '#9FD8C4', silent: true, time: '19.40' });
  const LINK = 'myvoicegift.com/g/rina-1zf0';
  chat.typeInto(LINK, CH + 0.15, CH + 0.6);
  chat.msg({ at: CH + 0.6, me: true, card: { pic: '🎄', title: 'Kado suara untuk Rina', url: LINK }, text: 'Rekam ucapan buat Rina ya, rahasia 🤫', time: '19.41' });
  chat.msg({ at: CH + 1.1, typing: true, until: CH + 1.5 });
  chat.msg({ at: CH + 1.5, who: 'Dinda', text: 'Siap, rekam sekarang!', color: '#FFB37A', time: '19.41' });
  chat.msg({ at: CH + 2.0, typing: true, until: CH + 2.4 });
  chat.msg({ at: CH + 2.4, who: 'Bayu', text: 'tumben gua bales 😭 udah rekam ya', color: '#B8A6F0', time: '19.42' });
  // F: the friends' lights pop onto the tree, then the end card
  const OUT = Et + 0.25 + dur('luc-n7') + 0.2;
  [5, 6, 7, 8, 9].forEach((i, k) => lightUp(G, i, OUT + 0.45 + k * 0.25, names[i], { chime: k + 3, rise: false })); // no names here: the tree is shrinking and they ran into each other
  const END = OUT + 1.2;
  N(END + 0.45, 'luc-n8');
  const D = +(END + 0.45 + dur('luc-n8') + 1.1).toFixed(2);
  MUSIC = { style: 'tutorial', dur: D, end: END };
  leakAt(B - 0.3, 1.0, 0.7); leakAt(Dt - 0.2, 1.0, 0.3); leakAt(Et, 1.0, 0.6); leakAt(END - 0.4, 1.4, 0.4);
  sfx(B - 0.15, 'whoosh'); sfx(C - 0.1, 'whoosh'); sfx(Dt, 'whoosh'); sfx(END - 0.2, 'whoosh');
  // the end: plain words and the address, big (11 Dec 2026: no serif line, no pill, no wordmark)
  const endSmall = el('div', 'end-small'); endSmall.textContent = 'Cari sekarang di website';
  const endBig = el('div', 'end-big'); endBig.innerHTML = 'myvoice<em>gift</em>.com';
  const endSub = el('div', 'end-sub'); endSub.textContent = 'Gratis · Link di bio';
  sfx(END + 0.5, 'impact'); sfx(END + 0.5, 'pop');
  every((t) => {
    const a = E.out(prog(t, END + 0.15, 0.45)), b = prog(t, END + 0.5, 0.45), c = E.out(prog(t, END + 1.2, 0.5));
    css(endSmall, { opacity: a.toFixed(3), transform: `translateY(${((1 - a) * 10).toFixed(1)}px)` });
    css(endBig, { opacity: clamp(b * 4).toFixed(3), transform: `scale(${(0.7 + 0.3 * E.back(b)).toFixed(3)})` });
    endSub.style.opacity = c.toFixed(3);
  });
  const P = [
    [Pop(['Kado buat dia:', '!kaos kaki LAGI? 🧦'], { y: 84, size: 29 }), A1 - 0.15, A2 - 0.1],
    [Pop(['Tahun ini kasih yang', '!bisa dia DENGER 🎧'], { y: 84, size: 29 }), A2, B - 0.2],
    [Pop(['1. Login. Sekali tap.', '!lebih cepet dari mikir kado 🤔']), B + 0.1, C - 0.15],
    [Pop(['Ketik namanya.', '!jangan typo nama gebetan 🙏']), C + 0.1, Dt - 0.2],
    [Pop(['2. Rekam suaramu 🎤']), Dt + 0.1, STOP + 0.1],
    [Pop(['Tulisannya muncul sendiri.', '!tinggal cek ✅']), STOP + 0.3, TW + 0.05],
    [Pop(['Suara cempreng?', '!ada efeknya 🎈😭']), TW + 0.2, Et - 0.15],
    [Pop(['3. Lempar link ke grup 📲']), Et + 0.2, CH + 0.9],
    [Pop(["Yang biasanya cuma 'read'", '!sekarang ikut rekam 😭']), CH + 1.1, OUT + 0.1]
  ];
  every((t) => {
    frame.style.opacity = E.out(prog(t, 0.2, 1.2)).toFixed(3);
    for (const [p, a, b] of P) p.update(t, a, b);
    const pin = E.out5(prog(t, B - 0.3, 0.7)), pout = E.in(prog(t, OUT - 0.1, 0.5));
    const drift = Math.sin(t * 0.45) * 2.2;
    css(phone, { transform: `perspective(1600px) translateY(${((1 - pin) * 720 + pout * 660).toFixed(1)}px) rotateY(${drift.toFixed(2)}deg) rotateX(${(1.5 - drift * 0.4).toFixed(2)}deg)`, visibility: t > B - 0.35 && t < OUT + 0.5 ? 'visible' : 'hidden' });
    chat.update(t);
    ph.update(t);
    const away = E.inOut(prog(t, B - 0.4, 0.6)) * (1 - E.out(prog(t, OUT, 0.8)));
    G.o = 1 - away; G.blur = away * 12;
    G.s = 1.05 + 0.04 * prog(t, 0, B) - 0.42 * E.inOut(prog(t, END - 0.3, 1.2));
    G.y = 40 * away - 150 * E.inOut(prog(t, END - 0.3, 1.2)) + 8 * Math.sin(t * 0.6);
    G.place();
    BG.glow = 0.9 - 0.35 * away;
    BG.glowY = lerp(0.48, 0.3, E.inOut(prog(t, END - 0.3, 1.2)));
  });
  return D;
};

// ---- the cover (thumbnail) of the funny cut, one still: render.mjs cover noir --stills 1
// The words and the tree sit inside the middle 4:5 (y 142..817), which is what Instagram's grid shows.
BUILD.cover = async () => {
  const names = ['Sari', 'Dinda', 'Bayu', 'Tasya', 'Kevin', 'Oma', 'Jo', 'Lia', 'Nico', 'Sekar'];
  const colors = ['gold', 'pink', 'mint', 'coral', 'blue', 'lilac', 'white', 'gold', 'coral', 'mint'];
  const shapes = ['round', 'star', 'heart', 'drop', 'round', 'star', 'drop', 'heart', 'round', 'star'];
  const G = await Gift({ occasion: 'christmas', recipient: 'Rina', cake: { family: 'tree', shape: 'classic', name: 'Rina', topper: 'star' } }, 10,
    { names, items: shapes.map((type, i) => ({ type, color: colors[i] })) }, { top: 282, scale: 0.94 });
  at(0, () => names.forEach((_, i) => G.sc.light(i)));
  at(0.1, () => G.sc.lightAll?.());
  MUSIC = null;
  const head = Pop(['Kado buat dia:', '!kaos kaki LAGI? 🧦'], { y: 160, size: 40 });
  const sub = el('div', 'cover-sub'); sub.innerHTML = 'Tahun ini kasih yang <em>bisa dia denger.</em>';
  const steps = el('div', 'cover-steps'); steps.innerHTML = '<span>1 Login</span><span>2 Rekam</span><span>3 Kirim ke grup</span>';
  const url = el('div', 'cover-url'); url.innerHTML = 'myvoice<em>gift</em>.com';
  every((t) => {
    head.update(t, -2, 99);
    G.s = 0.94; G.y = 0; G.o = 1; G.blur = 0; G.place();
    BG.glow = 1.15; BG.glowY = 0.42;
  });
  return 2;
};

// ================================================================ start
// ---- "Rating kado Natal" (16 Dec 2026): the split-screen meme rating. The studio draws the top half (the gifts being
// rated, the bar with the name and score, then the real Christmas tree) and the end card; rating.sh puts the reaction
// memes, with their own sound, under the bar. Each gift lasts as long as its meme (f = frames at 30 fps; rating.sh cuts
// the same lengths). Homelander comes once, last, for Voice Gift: the perfect one.
const RT_ITEMS = [   // photos: CC0 from Openverse (rawpixel, stocksnap), sources in rating/SOURCES.md
  { pic: '🧦', img: 'rating/kaos-kaki.jpg', name: 'Kaos kaki (lagi)', score: '1/10', bg: '#F4EFE8', f: 49 },
  { pic: '💌', img: 'rating/kartu.jpg', name: 'Kartu ucapan doang', score: '2/10', bg: '#F4EFE8', f: 117 },
  { pic: '🕯️', img: 'rating/lilin.jpg', name: 'Lilin aromaterapi', score: '5/10', bg: '#FFE7C7', f: 47 },
  { pic: '☂️', img: 'rating/payung.jpg', name: 'Payung', score: '0/10', bg: '#FFE7C7', f: 110 },
  { pic: '☕', img: 'rating/mug.jpg', name: 'Mug kantor', score: '4/10', bg: '#FFE7C7', f: 47 },
  { pic: '🍪', img: 'rating/kue.jpg', name: 'Hampers kue', score: '8/10', bg: '#F4EFE8', f: 146 },
];
const RT_START = []; let rtF = 0; for (const it of RT_ITEMS) { RT_START.push(rtF / 30); rtF += it.f; }
const RT_VG = rtF / 30, RT_END = RT_VG + 190 / 30;   // Voice Gift: 190 frames of Homelander
BUILD.rating = async () => {
  const D = RT_END + 3.0;
  const link = document.createElement('link'); link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Noto+Color+Emoji&display=block'; document.head.append(link);
  await new Promise((r) => { link.onload = r; link.onerror = r; });
  await document.fonts.load('200px "Noto Color Emoji"', RT_ITEMS.map((i) => i.pic).join('')).catch(() => {});
  // the gift being rated: a picture on a plain light panel, punching in on the cut
  const panel = el('div', 'rt-panel');
  const pic = el('div', 'rt-pic', panel);
  const pics = RT_ITEMS.map((it) => { const p = el('img', '', pic); if (it.img) p.src = it.img; else p.remove(); return p; });
  const emoji = el('span', 'rt-emoji', pic);
  // the header and the bar on the split line
  const head = el('div', 'rt-head'); head.innerHTML = '<b>Rating kado <em>Natal</em></b><span>versi jujur</span>';
  const bar = el('div', 'rt-bar'); const bname = el('span', 'rt-name', bar); const bscore = el('span', 'rt-score', bar);
  const note = el('div', 'rt-note'); note.innerHTML = 'Tiap lampu = <em>suara 1 temen</em>';
  // the real tree, lit bulb by bulb with each friend's name
  const names = ['Dinda', 'Bayu', 'Tasya', 'Kevin', 'Sekar', 'Jo', 'Lia', 'Nico', 'Putri', 'Raka', 'Oma', 'Ucok'];
  const colors = ['gold', 'pink', 'mint', 'coral', 'blue', 'lilac', 'white', 'gold', 'coral', 'mint', 'pink', 'blue'];
  const shapes = ['round', 'star', 'heart', 'drop', 'round', 'star', 'drop', 'heart', 'round', 'star', 'heart', 'drop'];
  const G = await Gift({ occasion: 'christmas', recipient: 'Rina', cake: { family: 'tree', shape: 'classic', name: 'Rina', topper: 'star' } }, 12,
    { names, items: shapes.map((type, i) => ({ type, color: colors[i] })) }, { top: 96, scale: 1.12 });
  const order = [0, 3, 1, 5, 2, 7, 4, 9, 6, 11, 8, 10];
  order.forEach((i, k) => lightUp(G, i, RT_VG + 0.08 + k * 0.11, names[i], { chime: k }));
  const STAR = RT_VG + 2.2;
  at(STAR, () => G.sc.finaleStart?.());
  sfx(STAR, 'star'); flashAt(STAR, 0.8, 0.8); leakAt(STAR - 0.1, 1.6, 0.6);
  Snow(STAR + 0.1, 60);
  RT_START.forEach((t0) => sfx(t0 + 0.22, 'pop'));
  sfx(RT_VG + 0.22, 'pop');
  EndCard({ t0: RT_END + 0.05, eyebrow: 'Natal · 25 Desember', line: 'Kado yang bisa\n*didengar.*', y: 560 });
  let shown = -1;
  every((t) => {
    let i = 0; while (i + 1 < RT_ITEMS.length && t >= RT_START[i + 1]) i++;
    const u = t - RT_START[i], dur = RT_ITEMS[i].f / 30;
    const vg = t >= RT_VG, end = t >= RT_END;
    BG.dark = 0; BG.glow = vg ? 0.9 + 0.5 * Math.exp(-Math.max(0, t - STAR) * 1.4) * (t > STAR ? 1 : 0) : 0.6;
    BG.glowY = end ? 0.3 : 0.16;
    // the gifts
    panel.style.visibility = vg ? 'hidden' : 'visible';
    if (!vg) {
      const it = RT_ITEMS[i];
      if (shown !== i) { shown = i; panel.style.background = it.bg; emoji.textContent = it.pic; pics.forEach((p, k) => { p.style.display = k === i ? 'block' : 'none'; }); emoji.style.display = it.img ? 'none' : 'block'; }
      const punch = 1 + 0.22 * (1 - E.out(clamp(u / 0.2)));
      // a photo fills the panel (a little over-scaled so a slight tilt never shows its corners); an emoji floats a bit lower
      const photo = !!it.img, tilt = (Math.sin(i * 2.1) * 4 + u * (i % 2 ? 1.5 : -1.5)) * (photo ? 0.3 : 1);
      pic.style.top = photo ? '50%' : '58%';
      pic.style.transform = `translate(-50%, -50%) scale(${(punch * (photo ? 1.1 : 1) * (1 + 0.05 * u / dur)).toFixed(4)}) rotate(${tilt.toFixed(2)}deg)`;
    }
    // the bar: the name, then the score pops in
    bar.style.visibility = end ? 'hidden' : 'visible';
    const nm = vg ? 'Voice Gift' : RT_ITEMS[i]?.name || '';
    if (bname.textContent !== nm) bname.textContent = nm;
    const sc = vg ? '100/10' : RT_ITEMS[i]?.score || '';
    if (bscore.textContent !== sc) bscore.textContent = sc;
    const su = vg ? t - RT_VG : u, sp = clamp((su - 0.18) / 0.28);
    bscore.style.opacity = (sp > 0 ? 1 : 0).toString();
    bscore.style.transform = `rotate(${vg ? -4 : -2}deg) scale(${(0.4 + 0.6 * E.back(sp) + (vg ? 0.08 * Math.sin(t * 9) * clamp(su - 0.5) : 0)).toFixed(3)})`;
    bar.classList.toggle('best', vg);
    head.style.visibility = vg ? 'hidden' : 'visible';
    const nu = t - RT_VG;
    note.style.visibility = vg && !end ? 'visible' : 'hidden';
    note.style.opacity = E.out(clamp((nu - 0.9) / 0.4)).toFixed(3);
    // the tree: cut in on the beat, breathes, then moves up for the end card
    G.o = vg ? 1 : 0; G.blur = 0;
    const pe = E.inOut(prog(t, RT_END, 0.9));
    G.s = 1.0 + 0.04 * E.out(prog(t, RT_VG, 3)) - 0.28 * pe + 0.04 * Math.exp(-Math.max(0, t - STAR) * 3) * (t > STAR ? 1 : 0);
    G.y = 6 * Math.sin(t * 1.2) + 10 * pe; G.place();
  });
  return D;
};

const DURATION = await BUILD[VID]();
if (VID === 'cover') CUES.length = 0; // a still: no sound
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
