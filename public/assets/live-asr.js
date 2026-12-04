// Live words while recording (2026-12-04): the friend sees what TWM's ASR hears as they speak.
// Vercel can't hold a WebSocket open, so the page streams to TWM itself: POST /api/message?live=1 asks TWM for a
// one-time stream ticket (~30 s) and gives the page only that wss:// URL (never TWM's login or token). The page sends
// 16 kHz mono PCM as it records (type=raw, enableTransient=1: words come while still speaking); TWM saves audio +
// transcript as a task (saveResult=1), the one the speaker's correction is written to later. The upload then passes
// the task id, and the server reads the words back from TWM (api/message.js liveWords).
// Anything wrong (no ticket, the socket refused or dropped): no live words, and the upload is recognised as before.

const WORD_FIELDS = ['transcript', 'translation', 'targetTranscript', 'text'];

// → { send(int16), finish(): Promise<{ text, taskId }>, cancel() }, or null when there is no stream.
export function liveAsr(url, { onText } = {}) {
  let ws;
  try { ws = new WebSocket(url); } catch { return null; }
  ws.binaryType = 'arraybuffer';
  const queue = []; // audio recorded before TWM is ready (code 180)
  const segs = new Map(); // segment number → { text, final }
  let ready = false, over = false, failed = false, taskId = null, sentEos = false;
  let endNow;
  const ended = new Promise((r) => (endNow = r));
  const end = () => { over = true; endNow(); };

  const words = () => [...segs.keys()].sort((a, b) => a - b).map((k) => segs.get(k).text).join(' ').replace(/\s+/g, ' ').trim();
  const report = () => {
    const keys = [...segs.keys()].sort((a, b) => a - b);
    const done = keys.filter((k) => segs.get(k).final).map((k) => segs.get(k).text).join(' ').trim();
    const now = keys.filter((k) => !segs.get(k).final).map((k) => segs.get(k).text).join(' ').trim();
    onText?.(done, now);
  };

  ws.onmessage = (ev) => {
    if (typeof ev.data !== 'string' || ev.data.length > 64 * 1024) return;
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.taskId != null && /^[0-9]{1,20}$/.test(String(m.taskId))) taskId = String(m.taskId);
    const code = Number(m.code);
    if (code === 180 && !ready) {
      ready = true;
      for (const b of queue.splice(0)) ws.send(b);
      if (sentEos) ws.send('EOS'); // stopped before TWM was ready
    } else if (code === 200) {
      for (const r of Array.isArray(m.result) ? m.result : []) {
        const w = WORD_FIELDS.map((f) => r?.[f]).find((x) => typeof x === 'string');
        if (w == null || segs.size > 300) continue;
        segs.set(Number(r.segment) || 0, { text: String(w).slice(0, 2000).trim(), final: Number(r.final) === 1 });
      }
      report();
      if (Number(m.end) === 1) end();
    } else if (code === 202 || code === 204) {
      end();
    } else if (code >= 400) {
      failed = true;
      end();
    }
  };
  ws.onerror = () => { failed = true; end(); };
  ws.onclose = () => end();

  return {
    send(int16) {
      if (over) return;
      if (ready && ws.readyState === 1) ws.send(int16.buffer);
      else if (queue.length < 600) queue.push(int16.buffer); // ~50 s at most before TWM answers
    },
    // Tells TWM the voice is over and waits (a few seconds at most) for its last words.
    async finish(waitMs = 6000) {
      if (!over) {
        sentEos = true;
        if (ready && ws.readyState === 1) ws.send('EOS');
        await Promise.race([ended, new Promise((r) => setTimeout(r, waitMs))]);
      }
      try { ws.close(); } catch {}
      return { text: words(), taskId: failed && !segs.size ? null : taskId };
    },
    cancel() { over = true; try { ws.close(); } catch {} }
  };
}
