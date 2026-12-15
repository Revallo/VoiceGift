// Records the microphone as 16 kHz mono 16-bit WAV — the format speech recognition wants,
// and it plays on every browser (no conversion needed on the server).

const TARGET_RATE = 16000;
// The longest recording (friends' wishes and the recipient's thank-you). 90 s of 16 kHz mono WAV ≈ 2.9 MB, under the
// 4 MB upload limit (lib/http.js) and Vercel's 4.5 MB. The server checks the same (lib/gifts.js MAX_RECORDING_SEC).
export const MAX_RECORDING_SEC = 90;
// 0:07, 1:30
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function micSupported() {
  return Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
}

// Call this directly inside a click handler (iOS needs the AudioContext created during the tap).
// onPcm(Int16Array): each piece as it is recorded, already 16 kHz mono 16-bit (live words: assets/live-asr.js).
export async function startRecording({ maxSec = MAX_RECORDING_SEC, onLevel, onTick, onAutoStop, onPcm } = {}) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    ctx.close();
    throw e;
  }
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});

  const source = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  let samples = 0;
  let stopped = false;

  proc.onaudioprocess = (e) => {
    if (stopped) return;
    const data = e.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(data));
    samples += data.length;
    if (onPcm) onPcm(toInt16(downsample(data, ctx.sampleRate, TARGET_RATE)));
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] * data[i];
    onLevel?.(Math.min(1, Math.sqrt(sum / (data.length / 4)) * 4));
    const sec = samples / ctx.sampleRate;
    onTick?.(sec);
    if (sec >= maxSec) onAutoStop?.();
  };
  source.connect(proc);
  proc.connect(ctx.destination); // output is silent; ScriptProcessor only runs when connected

  function cleanup() {
    stopped = true;
    try { proc.disconnect(); source.disconnect(); } catch {}
    stream.getTracks().forEach((t) => t.stop());
    ctx.close().catch(() => {});
  }

  return {
    async stop() {
      const rate = ctx.sampleRate;
      cleanup();
      const all = new Float32Array(samples);
      let off = 0;
      for (const c of chunks) { all.set(c, off); off += c.length; }
      const pcm = downsample(all, rate, TARGET_RATE);
      return { wav: encodeWav(pcm, TARGET_RATE), durationSec: pcm.length / TARGET_RATE };
    },
    cancel: cleanup
  };
}

function downsample(input, fromRate, toRate) {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

function toInt16(samples) {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function encodeWav(samples, rate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

// The microphone was refused (the person tapped Don't Allow, or the site is set to deny it).
export const micDenied = (err) => Boolean(err && (err.name === 'NotAllowedError' || err.name === 'SecurityError'));

// Safari (and every browser on an iPhone, all WebKit) remembers a refused microphone for as long as the page lives:
// asking again in the same page is refused at once, with no question, even after the person allowed it in the
// settings (2026-12-10, found by Revallo). Only a reload asks again. So "Try again" after a refusal reloads there.
export function micNeedsReload() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios || (/Safari\//.test(ua) && !/Chrome|Chromium|Edg\/|OPR\/|Firefox|Android/.test(ua));
}

// What the browser says of this site's microphone: 'granted', 'denied', 'prompt', or '' when it can't tell.
// 'granted' while the microphone was still refused means the site is allowed but the device blocks the browser itself
// (2026-12-10, found by Revallo on a Mac: Safari set to Allow for the site, the mic still off).
export async function micState() {
  try { return (await navigator.permissions.query({ name: 'microphone' })).state || ''; } catch { return ''; }
}

// The device, not the site: the browser app has no microphone (macOS Privacy & Security, the iPhone's Settings).
function deviceSteps() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const app = /Edg\//.test(ua) ? 'Microsoft Edge' : /Firefox/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Google Chrome' : 'Safari';
  if (ios) return `This site is allowed, but your phone blocks the microphone for ${app}. Open the Settings app, find ${app} and switch Microphone on (also check Screen Time, Content & Privacy). Then reload this page.`;
  if (/Macintosh/.test(ua)) return `This site is allowed, but this Mac blocks the microphone for ${app}. Open System Settings, Privacy & Security, Microphone, and switch ${app} on. Then quit ${app}, open it again and come back to this link.`;
  return `This site is allowed, but the device blocks the microphone for ${app}. Allow it in the device’s privacy settings, then reload this page.`;
}

// Where to switch the microphone back on, said for the browser in hand.
function allowSteps() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios && /CriOS|FxiOS|EdgiOS/.test(ua)) return 'Open your phone’s Settings, find this browser and switch Microphone on.';
  if (ios) return 'Tap “aA” in the address bar, then Website Settings, and set Microphone to Allow.';
  if (micNeedsReload()) return 'In the Safari menu, open Settings for this website and set Microphone to Allow.';
  return 'Tap the icon left of the address, and set Microphone to Allow.';
}

// Explains why the mic didn't start, including in-app browsers that block it.
// `then`: what to do after allowing it (the friends' page has a Try again button that reloads when it must)
// `state`: micState() when known; 'granted' points at the device's settings instead of the site's.
export function micErrorHelp(err, then = 'Then tap Try again.', state = '') {
  const ua = navigator.userAgent;
  const inApp = /FBAN|FBAV|Instagram|Line\/|WhatsApp|MicroMessenger|; wv\)/i.test(ua);
  if (inApp) return 'This browser blocks the microphone. Open the link in Chrome or Safari.';
  if (micDenied(err) && state === 'granted') return deviceSteps();
  if (micDenied(err)) return `The microphone is off for this site. ${allowSteps()} ${then}`;
  if (err && err.name === 'NotFoundError') return 'No microphone was found on this device.';
  if (!window.isSecureContext) return 'The microphone only works on a secure (https) link.';
  return 'The microphone could not start. Try opening the link in Chrome or Safari.';
}
