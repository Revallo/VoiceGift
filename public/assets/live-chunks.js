// Live words while recording, a phrase at a time (2026-12-04). The browser cannot stream to TWM itself (Chrome refuses
// the gateway's WebSocket handshake, the ASR server's own socket refuses the gateway's ticket), so the page listens for
// pauses: each phrase is cut at a pause (or after 5 s of talking without one) and sent to POST /api/message?live=piece,
// which has TWM recognise it (lib/twm-asr.js twmPiece) and returns the words. They show under the meter while the friend
// goes on speaking. Nothing of a piece is stored; the whole voice is still uploaded and recognised as one at the end.
//
// liveChunks({ slug, onText(done, now), onOff }) → { send(int16), finish(): Promise<{ text, note }>, cancel() }
//   onText(done, now): done = the words so far; now = '…' while a piece is still being read
//   onOff(): live words are not available (no TWM on the server): the page can fall back to its own hint

const RATE = 16000;
const PAUSE_SEC = 0.3; // quiet this long after some speech = the end of a phrase
const MIN_VOICE_SEC = 0.35; // a piece needs at least this much speech
const MAX_PIECE_SEC = 5; // talking on without a pause: cut anyway, so words keep coming
const PRE_ROLL_SEC = 0.25; // quiet kept before the first word of a piece (soft starts)

export function liveChunks({ slug, onText, onOff } = {}) {
  const t0 = performance.now();
  const results = []; // piece index → text ('' when no words), undefined while waiting
  const pending = new Set();
  let piece = [], pieceSamples = 0, voiced = 0, quiet = 0;
  let floor = 0.004; // the room's noise level, followed slowly
  let off = false, over = false, sent = 0, failed = 0, firstWords = null;

  const words = () => results.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const report = () => onText?.(words(), pending.size ? '…' : '');

  async function post(pcm, i) {
    const p = (async () => {
      try {
        const res = await fetch(`/api/message?${new URLSearchParams({ slug, live: 'piece', consent: '1' })}`, {
          method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: wav(pcm)
        });
        const data = await res.json().catch(() => ({}));
        if (data.off) { off = true; onOff?.(); }
        if (!res.ok || data.error) { failed++; if (res.status === 429 || res.status === 401) off = true; }
        results[i] = String(data.text || '').trim();
        if (results[i] && firstWords == null) firstWords = (performance.now() - t0) / 1000;
      } catch { failed++; results[i] = ''; }
    })();
    pending.add(p);
    report();
    await p;
    pending.delete(p);
    if (!over || pending.size === 0) report();
  }

  function cut() {
    if (voiced >= MIN_VOICE_SEC && !off) {
      const pcm = new Int16Array(pieceSamples);
      let o = 0;
      for (const c of piece) { pcm.set(c, o); o += c.length; }
      post(pcm, sent++);
    }
    piece = []; pieceSamples = 0; voiced = 0; quiet = 0;
  }

  return {
    send(int16) {
      if (over || off || !int16.length) return;
      let sum = 0;
      for (let i = 0; i < int16.length; i++) sum += int16[i] * int16[i];
      const rms = Math.sqrt(sum / int16.length) / 32768;
      const loud = rms > Math.max(0.012, floor * 3);
      floor = loud ? floor : Math.max(0.0015, floor * 0.9 + rms * 0.1);
      const sec = int16.length / RATE;
      piece.push(int16); pieceSamples += int16.length;
      if (loud) { voiced += sec; quiet = 0; } else quiet += sec;
      if (voiced === 0) {
        // nothing said yet: keep only a little quiet in front of the first word
        while (piece.length > 1 && (pieceSamples - piece[0].length) / RATE >= PRE_ROLL_SEC) pieceSamples -= piece.shift().length;
        return;
      }
      if ((quiet >= PAUSE_SEC && voiced >= MIN_VOICE_SEC) || pieceSamples / RATE >= MAX_PIECE_SEC) cut();
    },
    // The voice is over: the last phrase goes too, then the words (≤ waitMs) for the upload's note.
    async finish(waitMs = 4000) {
      if (!over) {
        cut();
        over = true;
        if (pending.size) await Promise.race([Promise.all([...pending]), new Promise((r) => setTimeout(r, waitMs))]);
      }
      report();
      const note = [`pieces ${sent}`, `failed ${failed}`, firstWords != null ? `first words ${firstWords.toFixed(1)} s` : 'no words', off ? 'off' : ''].filter(Boolean).join(' · ');
      console.info(`[live words] ${note}`);
      return { text: words(), note };
    },
    cancel() { over = true; off = true; }
  };
}

// 16 kHz mono 16-bit WAV of one piece
function wav(pcm) {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return buf;
}
