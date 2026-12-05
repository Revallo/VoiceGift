// The keepsake video (2026-12-05, asked by Revallo: "like the sample gift", not a card with dots).
// The gift plays again for the camera: the title, a 3-2-1, every item lighting with its friend's name rising out of it,
// each voice with its words as they are said (the item rings with the voice), the finale (the candles blown out and the
// first slice, the box opening, the lanterns going…) and a last card with confetti.
// A second, hidden copy of the scene plays it (the page's own scene is left as it is). Every frame, that scene's 3D
// canvas is drawn on a 720×1280 canvas (a phone's story size) with the words over it, and that canvas + the sounds are
// recorded with MediaRecorder: it plays in real time, so the page shows the canvas while it is made.
// 2D-only gifts (fireworks) or no WebGL: the items are drawn as lights where they stand.
import { h, tone } from './common.js';
import { createScene } from './themes.js';
import { BACKDROPS } from './stage.js';
import { playVoice } from './voicefx.js';

const W = 720, H = 1280;
const NOTES = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];
const INK = '#0B0A09', PAPER = '#F4EFE8', MUTE = '#A39C93', ORANGE = '#FF5A1F', AMBER = '#FFB020';
const DISPLAY = "'Archivo', 'Arial Black', system-ui, sans-serif", BODY = "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export const videoSupported = () => typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';

// MP4 where the browser can record it (plays everywhere, WhatsApp takes it), else WebM
function pickType() {
  for (const type of ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']) {
    try { if (MediaRecorder.isTypeSupported(type)) return type; } catch {}
  }
  return '';
}

// a pause that Cancel ends at once
const sleep = (ms, run) => new Promise((r) => {
  if (run?.cancelled) return r();
  const done = () => { run?.pending.delete(done); clearTimeout(id); r(); };
  const id = setTimeout(done, ms);
  run?.pending.add(done);
});
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

// What stands behind the gift, as near as a canvas can paint it: the picture backdrops (garden, sky) as they are, the
// gradient ones as their main gradient.
async function backdropPainter(key) {
  const bg = BACKDROPS[key]?.bg || '';
  if (!bg) return null;
  const url = bg.match(/url\("(data:image\/svg\+xml[^"]+)"\)/)?.[1];
  if (url) {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { return null; }
    return (ctx, x, y, w, hh) => { const k = Math.max(w / img.width, hh / img.height); ctx.drawImage(img, x + (w - img.width * k) / 2, y + (hh - img.height * k) / 2, img.width * k, img.height * k); };
  }
  const grads = [...bg.matchAll(/linear-gradient\(180deg,([^)]*)\)/g)];
  const stops = grads.length ? grads[grads.length - 1][1].split(',').map((s) => s.trim().split(/\s+/)) : null;
  if (!stops) return null;
  return (ctx, x, y, w, hh) => {
    const g = ctx.createLinearGradient(0, y, 0, y + hh);
    stops.forEach(([c, at], i) => { try { g.addColorStop(at ? parseFloat(at) / 100 : i / Math.max(1, stops.length - 1), c); } catch {} });
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, hh);
  };
}

// Lines of text that fit a width (words kept whole; a single very long word is cut by the canvas).
function wrap(ctx, words, width) {
  const lines = [];
  let line = [];
  for (const w of words) {
    const next = [...line, w];
    if (line.length && ctx.measureText(next.map((x) => x.w).join(' ')).width > width) { lines.push(line); line = [w]; }
    else line = next;
  }
  if (line.length) lines.push(line);
  return lines;
}

/**
 * Plays the gift on `canvas` and records it.
 * opts: { canvas, gift, t, first, messages, color(i), loadBuffer(i) → Promise<AudioBuffer>, ac, onProgress(doneSec, totalSec) }
 * → { done: Promise<{ blob, type } | null>, cancel() }   (null = cancelled)
 */
export function makeKeepsakeVideo(opts) {
  const run = { cancelled: false, pending: new Set(), stops: [] };
  const done = record(opts, run);
  return {
    done,
    cancel() {
      run.cancelled = true;
      run.stops.forEach((s) => { try { s(); } catch {} });
      run.wake?.();
      [...run.pending].forEach((f) => f());
    }
  };
}

async function record({ canvas, gift, t, first, messages, color, loadBuffer, ac, onProgress }, run) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  await Promise.all([`900 64px Archivo`, `700 24px Inter`, `500 32px Inter`].map((f) => document.fonts?.load(f).catch(() => {})));
  if (ac.state !== 'running') await ac.resume().catch(() => {});

  // ---- the hidden scene: the same gift, lit and played for the camera ----
  // on the screen as far as the 3D ticker knows (it draws only gifts in view; a clipped box does not count), but invisible;
  // a fixed box never makes the page scroll sideways
  const holder = h('div', { 'aria-hidden': 'true', style: { position: 'fixed', left: '0', top: '0', width: '720px', opacity: '0', pointerEvents: 'none', zIndex: '-1' } });
  const host = h('div', { style: { width: '720px' } });
  holder.append(host);
  document.body.append(holder);
  run.stops.push(() => holder.remove());
  const n = messages.length;
  const sc = createScene(host, gift);
  sc.setCandles(n, { colors: messages.map((m, i) => color(i)), styles: messages.map((m) => m.candle), flowers: messages.map((m) => m.flower), lanterns: messages.map((m) => m.lantern), dishes: messages.map((m) => m.dish), items: messages.map((m) => m.item), names: messages.map((m) => m.sender) });
  sc.setDim?.(0);
  const glCanvas = () => host.querySelector('.stage-wrap.gl-on .gl-canvas');
  for (let k = 0; k < 70 && !glCanvas() && !run.cancelled; k++) await sleep(100, run); // the 3D model loads (≤ 7 s)
  const size = sc.size || { w: 390, h: 340 };
  const GW = 680, GH = Math.round((GW * size.h) / size.w), GX = 20, GY = 350;
  const paintBackdrop = await backdropPainter(gift.cake?.backdrop);
  const at = (i) => {
    const el = sc.candles?.[i];
    if (!el || el.hidden) return null;
    return { x: GX + ((el.offsetLeft + el.offsetWidth / 2) * GW) / size.w, y: GY + ((el.offsetTop + el.offsetHeight / 2) * GH) / size.h };
  };
  const stickers = Array.isArray(gift.cake?.stickers) ? gift.cake.stickers.slice(0, 30) : [];

  // ---- sound: everything goes to the video and to the speakers ----
  const dest = ac.createMediaStreamDestination();
  const master = ac.createGain();
  master.connect(dest);
  master.connect(ac.destination);
  run.stops.push(() => { try { master.disconnect(); } catch {} });
  const chime = (f, when, dur, vol) => tone(ac, f, when, dur, vol, master);

  // ---- what is drawn over the gift, changed by the script below ----
  const S = { dim: 1, titleAt: -1, subAt: -1, sub: '', count: null, rises: [], voice: null, flashAt: -1, endAt: -1, fadeAt: -1, confetti: [] };
  const now = () => performance.now() / 1000;
  const eyebrow = (t.eyebrow?.(first) || `For ${first}`).toUpperCase();
  const title = t.greeting(first);

  // title: Archivo, wide, caps (as on the page), shrunk until it fits in two lines
  let titleSize = 76, titleLines = [];
  for (; titleSize >= 34; titleSize -= 4) {
    setDisplay(ctx, titleSize);
    titleLines = wrap(ctx, title.toUpperCase().split(/\s+/).map((w) => ({ w })), 660);
    if (titleLines.length <= 2 && titleLines.every((l) => ctx.measureText(l.map((x) => x.w).join(' ')).width <= 660)) break;
  }

  function draw() {
    const tn = now();
    ctx.globalAlpha = 1;
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, W, H);
    // the gift's stage: its backdrop as a rounded picture, else the orange glow behind it (as on the page)
    if (paintBackdrop) {
      ctx.save();
      roundRect(ctx, GX, GY, GW, GH, 34);
      ctx.clip();
      paintBackdrop(ctx, GX, GY, GW, GH);
      ctx.restore();
    } else {
      const lit = 1 - S.dim;
      const g = ctx.createRadialGradient(W / 2, GY + GH * 0.55, 10, W / 2, GY + GH * 0.55, 420);
      g.addColorStop(0, `rgba(255, 90, 31, ${0.1 + 0.22 * lit})`);
      g.addColorStop(1, 'rgba(255, 90, 31, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, GY - 120, W, GH + 240);
    }
    // the gift
    const gl = glCanvas();
    ctx.globalAlpha = 1 - 0.55 * S.dim;
    if (gl && gl.width) ctx.drawImage(gl, GX, GY, GW, GH);
    else for (let i = 0; i < n; i++) { // 2D only: each item as a light where it stands
      const p = at(i);
      const el = sc.candles?.[i];
      if (!p || !el) continue;
      const on = el.classList.contains('lit') && !el.classList.contains('out');
      ctx.fillStyle = on ? color(i) : 'rgba(244, 239, 232, 0.18)';
      if (on) { ctx.shadowColor = color(i); ctx.shadowBlur = 28; }
      ctx.beginPath(); ctx.arc(p.x, p.y, on ? 13 : 9, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1 - 0.55 * S.dim;
    ctx.font = `${Math.round(34 * GW / size.w)}px ${BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [emoji, x, y] of stickers) ctx.fillText(String(emoji), GX + (x * GW) / size.w, GY + (y * GH) / size.h);
    ctx.globalAlpha = 1;
    // the speaking item: two rings that grow with the voice
    if (S.voice) {
      const p = at(S.voice.i);
      if (p) {
        const v = S.voice;
        if (v.meter) {
          v.meter.getFloatTimeDomainData(v.wave);
          let sum = 0;
          for (let j = 0; j < v.wave.length; j += 4) sum += v.wave[j] * v.wave[j];
          v.lvl = v.lvl * 0.6 + Math.min(1, Math.sqrt(sum / (v.wave.length / 4)) * 5) * 0.4;
          sc.candles[v.i]?.style.setProperty('--lvl', v.lvl.toFixed(3));
        }
        for (const k of [0, 1]) {
          const ph = (tn * 0.9 + k * 0.5) % 1;
          ctx.strokeStyle = hexA(color(v.i), (1 - ph) * (0.35 + v.lvl * 0.5));
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(p.x, p.y, 22 + ph * (40 + v.lvl * 50), 0, Math.PI * 2); ctx.stroke();
        }
      }
    }
    // names rising out of the items as they light
    for (const r of S.rises) {
      const k = (tn - r.at) / 1.7;
      if (k < 0 || k > 1) continue;
      const p = at(r.i);
      if (!p) continue;
      const a = k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.55) / 0.45);
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 60 * (0.4 + k));
      g.addColorStop(0, hexA(color(r.i), 0.55 * (1 - k)));
      g.addColorStop(1, hexA(color(r.i), 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, 60 * (0.4 + k), 0, Math.PI * 2); ctx.fill();
      ctx.font = `700 30px ${BODY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = PAPER;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
      ctx.shadowBlur = 10;
      ctx.fillText(r.name, Math.min(W - 90, Math.max(90, p.x)), Math.max(GY + 34, p.y - 26 - (r.i % 2) * 36 - ease(k) * 80)); // every other one higher: neighbours don't overlap
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
    // the flash when every item is lit
    if (S.flashAt > 0 && tn - S.flashAt < 0.9) {
      ctx.fillStyle = `rgba(255, 176, 32, ${0.22 * (1 - (tn - S.flashAt) / 0.9)})`;
      ctx.fillRect(0, 0, W, H);
    }
    // 3-2-1
    if (S.count) {
      const k = (tn - S.count.at) / 0.6;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - k * 0.9);
      ctx.translate(W / 2, GY + GH / 2);
      ctx.scale(1.25 - 0.25 * ease(k * 2), 1.25 - 0.25 * ease(k * 2));
      setDisplay(ctx, 260);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ORANGE;
      ctx.fillText(String(S.count.n), 0, 0);
      ctx.restore();
    }
    // eyebrow + title + the line under it
    if (S.titleAt > 0) {
      const a = ease((tn - S.titleAt) / 0.8);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `700 22px ${BODY}`;
      ctx.fillStyle = ORANGE;
      spaced(ctx, eyebrow, W / 2, 112, 3.5);
      setDisplay(ctx, titleSize);
      ctx.fillStyle = PAPER;
      const lh = titleSize * 1.02;
      const top = 150 + titleSize * 0.8 + (titleLines.length === 1 ? lh * 0.4 : 0) + (1 - a) * 18;
      titleLines.forEach((l, k) => ctx.fillText(l.map((x) => x.w).join(' '), W / 2, top + k * lh));
      if (S.sub && S.subAt > 0) {
        ctx.globalAlpha = ease((tn - S.subAt) / 0.6);
        ctx.font = `500 26px ${BODY}`;
        ctx.fillStyle = MUTE;
        ctx.fillText(S.sub, W / 2, 150 + titleSize * 0.8 + lh * 1.75 + 8);
      }
      ctx.globalAlpha = 1;
    }
    // the words of the voice that is playing, said ones bright
    if (S.voice) caption(tn);
    // the last card
    if (S.endAt > 0) {
      for (const c of S.confetti) {
        const k = tn - S.endAt - c.delay;
        if (k < 0) continue;
        const x = c.x + Math.sin(k * c.wob + c.ph) * 26, y = c.y + c.v * k + 260 * k * k;
        if (y > H + 30) continue;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(c.ph + k * c.spin);
        ctx.fillStyle = c.c;
        if (c.petal) { ctx.beginPath(); ctx.ellipse(0, 0, 9, 5, 0, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(-7, -4, 14, 8);
        ctx.restore();
      }
      const a = ease((tn - S.endAt - 0.4) / 0.8);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.font = `700 22px ${BODY}`;
      ctx.fillStyle = ORANGE;
      spaced(ctx, `${n} ${n === 1 ? 'VOICE' : 'VOICES'} · MADE WITH LOVE`, W / 2, GY + GH + 90, 3);
      ctx.font = `500 26px ${BODY}`;
      ctx.fillStyle = PAPER;
      const names = messages.map((m) => String(m.sender || '').trim()).filter(Boolean);
      const lines = wrap(ctx, names.map((w, i) => ({ w: i < names.length - 1 ? `${w},` : w })), 620).slice(0, 4);
      lines.forEach((l, k) => ctx.fillText(l.map((x) => x.w).join(' '), W / 2, GY + GH + 142 + k * 38));
      ctx.globalAlpha = 1;
    }
    // the wordmark
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    setDisplay(ctx, 26);
    const wv = ctx.measureText('VOICE ').width, wg = ctx.measureText('GIFT').width, x0 = W / 2 - (wv + wg) / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = PAPER;
    ctx.fillText('VOICE', x0, H - 56);
    ctx.fillStyle = ORANGE;
    ctx.fillText('GIFT', x0 + wv, H - 56);
    if (S.fadeAt > 0) {
      ctx.fillStyle = `rgba(11, 10, 9, ${ease((tn - S.fadeAt) / 0.6)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function caption(tn) {
    const v = S.voice;
    const el = v.startAt == null ? Infinity : (ac.currentTime - v.startAt - v.lead) * v.rate; // seconds into the recording
    const words = (v.m.words?.length ? v.m.words : String(v.m.text || '').split(/\s+/).filter(Boolean).map((w) => ({ w, start: 0 })));
    let k = -1;
    words.forEach((w, idx) => { if ((w.start || 0) <= el) k = idx; });
    const top = GY + GH + 64;
    // who is speaking: their colour and their name, as they typed it
    ctx.fillStyle = color(v.i);
    ctx.beginPath(); ctx.arc(52, top - 9, 9, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 28px ${BODY}`;
    ctx.fillStyle = PAPER;
    ctx.fillText(String(v.m.sender || ''), 72, top);
    ctx.font = `500 33px ${BODY}`;
    const lines = wrap(ctx, words.map((w, idx) => ({ w: String(w.w || ''), idx })), 636);
    const cur = Math.max(0, lines.findIndex((l) => l.some((x) => x.idx === k)));
    const from = Math.max(0, Math.min(cur - 1, lines.length - 5));
    lines.slice(from, from + 5).forEach((l, li) => {
      let x = 44;
      for (const w of l) {
        ctx.fillStyle = w.idx <= k ? PAPER : 'rgba(244, 239, 232, 0.34)';
        if (w.idx === k) ctx.fillStyle = AMBER;
        ctx.fillText(w.w, x, top + 58 + li * 46);
        x += ctx.measureText(w.w + ' ').width;
      }
    });
    void tn;
  }

  // ---- how long it will take (for the progress line) ----
  const lights = [];
  let lightMs = 300;
  for (let i = 0; i < n; i++) { const d = i === 0 ? 300 : Math.max(170, 700 * Math.pow(0.86, i)); lightMs += d; lights.push(d); }
  const voiceSec = messages.reduce((s, m) => s + (Number(m.durationSec) || 3) + 1.2, 0);
  const total = 1.2 + 1.9 + lightMs / 1000 + 2.2 + voiceSec + 4.5 + 4.2;
  const t0 = now();
  const progress = setInterval(() => onProgress?.(Math.min(total, now() - t0), total), 250);
  run.stops.push(() => clearInterval(progress));

  // ---- the recorder ----
  const type = pickType();
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, { ...(type && { mimeType: type }), videoBitsPerSecond: 4_000_000, audioBitsPerSecond: 128_000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  const stopped = new Promise((r) => (rec.onstop = r));
  let raf = 0;
  const loop = () => { draw(); raf = requestAnimationFrame(loop); };
  run.stops.push(() => cancelAnimationFrame(raf));
  loop();
  rec.start(1000);
  run.stops.push(() => { if (rec.state !== 'inactive') rec.stop(); });

  try {
    // 1 the title over the dark gift
    S.titleAt = now();
    await sleep(1200, run);
    // 2 a 3-2-1
    for (const k of [3, 2, 1]) {
      if (run.cancelled) break;
      S.count = { n: k, at: now() };
      chime(659.25, 0, 0.25, 0.05);
      await sleep(630, run);
    }
    S.count = null;
    // 3 every item lights, with its friend's first name
    for (let i = 0; i < n && !run.cancelled; i++) {
      await sleep(lights[i], run);
      sc.light(i);
      chime(NOTES[i % NOTES.length], 0, 1.1, 0.09);
      S.rises.push({ i, at: now(), name: String(messages[i].sender || '').trim().split(/\s+/)[0] });
      S.dim = Math.max(0, 1 - (i + 1) / n);
    }
    await sleep(700, run);
    S.dim = 0;
    S.flashAt = now();
    [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => chime(f, k * 0.07, 1.9, 0.06));
    S.sub = t.keepSub?.(n) || '';
    S.subAt = now();
    await sleep(2000, run);
    sc.lightAll();
    // 4 every voice, with its words
    for (let i = 0; i < n && !run.cancelled; i++) {
      const m = messages[i];
      sc.setActive(i, true);
      const buf = await loadBuffer(i).catch(() => null);
      if (run.cancelled) break;
      if (buf) {
        const meter = ac.createAnalyser();
        meter.fftSize = 512;
        meter.connect(master);
        let end;
        const ended = new Promise((r) => (end = r));
        run.wake = end;
        const v = playVoice(ac, buf, m.mood, { dest: meter, onended: () => end() });
        run.stops.push(() => v.stop?.());
        S.voice = { i, m, startAt: ac.currentTime, lead: v.lead || 0, rate: v.rate || 1, meter, wave: new Float32Array(512), lvl: 0 };
        await Promise.race([ended, sleep(((v.lead || 0) + (v.duration || buf.duration) + 2.5) * 1000, run)]);
        try { meter.disconnect(); } catch {}
      } else { // the voice could not be loaded: its words alone, for a moment
        S.voice = { i, m, startAt: null, lead: 0, rate: 1, meter: null, lvl: 0 };
        await sleep(3500, run);
      }
      sc.candles?.[i]?.style.removeProperty('--lvl');
      S.voice = null;
      sc.setActive(i, false);
      await sleep(600, run);
    }
    // 5 the finale
    if (!run.cancelled) {
      S.sub = t.finaleTitle || '';
      S.subAt = now();
      const order = (sc.finaleOrder?.(n) || []).filter((x) => x != null);
      if (t.scene === 'cake' && sc.setBend) {
        sc.setBend(1);
        breath(ac, master, 1.5);
        for (const ci of order) { await sleep(1400 / Math.max(1, order.length), run); sc.finaleOut(ci); }
        await sleep(300, run);
        sc.setBend(0);
        if (sc.finaleCut) { await sleep(500, run); sc.finaleCut(); }
        await sleep(1900, run);
      } else {
        if (sc.finaleStart) { sc.finaleStart(); await sleep(1000, run); }
        const step = Math.min(220, 2600 / Math.max(1, order.length));
        for (const [r, ci] of order.entries()) { sc.finaleOut(ci); chime(NOTES[(r * 2) % NOTES.length], 0, 1.6, 0.035); await sleep(step, run); }
        await sleep(1500, run);
      }
    }
    // 6 the last card: confetti (petals for a bouquet), the voices and who sent them
    if (!run.cancelled) {
      S.sub = t.keepSub?.(n) || '';
      S.subAt = now();
      const petal = t.scene === 'bouquet';
      const cols = petal ? ['#FF8FB1', '#FFC2D4', '#FFFFFF', '#FF5A8A'] : [ORANGE, AMBER, PAPER, '#FF8A5B'];
      S.confetti = Array.from({ length: 90 }, () => ({ x: Math.random() * W, y: -30 - Math.random() * 200, v: 80 + Math.random() * 160, wob: 2 + Math.random() * 3, ph: Math.random() * 6, spin: (Math.random() - 0.5) * 8, delay: Math.random() * 0.8, c: cols[Math.floor(Math.random() * cols.length)], petal }));
      S.endAt = now();
      [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => chime(f, k * 0.07, 1.9, 0.07));
      [1046.5, 1318.51, 1567.98, 2093].forEach((f, k) => chime(f, 0.3 + k * 0.09, 0.9, 0.04));
      await sleep(3600, run);
      S.fadeAt = now();
      await sleep(700, run);
    }
  } finally {
    if (rec.state !== 'inactive') rec.stop();
    await stopped;
    cancelAnimationFrame(raf);
    clearInterval(progress);
    try { master.disconnect(); } catch {}
    holder.remove();
  }
  if (run.cancelled || !chunks.length) return null;
  const blobType = (type || chunks[0].type || 'video/webm').split(';')[0];
  return { blob: new Blob(chunks, { type: blobType }), type: blobType };
}

// the soft sound of blowing, for the candles
function breath(ac, out, dur) {
  try {
    const len = Math.floor(ac.sampleRate * dur);
    const b = ac.createBuffer(1, len, ac.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / len);
    const src = ac.createBufferSource();
    src.buffer = b;
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 700;
    const g = ac.createGain();
    g.gain.value = 0.18;
    src.connect(f).connect(g).connect(out);
    src.start();
  } catch {}
}

function setDisplay(ctx, size) {
  ctx.font = `900 ${size}px ${DISPLAY}`;
  try { ctx.fontStretch = 'expanded'; } catch {}
}
function spaced(ctx, text, x, y, gap) {
  if ('letterSpacing' in ctx) { ctx.letterSpacing = `${gap}px`; ctx.fillText(text, x, y); ctx.letterSpacing = '0px'; }
  else ctx.fillText(text, x, y);
}
function roundRect(ctx, x, y, w, hh, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, hh, r);
  else ctx.rect(x, y, w, hh);
}
function hexA(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return `rgba(255, 90, 31, ${a})`;
  const v = parseInt(m[1], 16);
  return `rgba(${v >> 16}, ${(v >> 8) & 255}, ${v & 255}, ${Math.max(0, Math.min(1, a))})`;
}
