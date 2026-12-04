// Live words while recording (2026-12-04): the friend sees what TWM's ASR hears as they speak.
// Vercel can't hold a WebSocket open, so the page streams to TWM itself: POST /api/message?live=1 asks TWM for a
// one-time stream ticket (~30 s) and gives the page only that wss:// URL (never TWM's login or token). The page sends
// 16 kHz mono PCM as it records (type=raw, enableTransient=1: words come while still speaking); TWM saves audio +
// transcript as a task (saveResult=1), the one the speaker's correction is written to later. The upload then passes
// the task id, and the server reads the words back from TWM (api/message.js liveWords).
// Anything wrong (no ticket, the socket refused or dropped): no live words, and the upload is recognised as before.

const WORD_FIELDS = ['transcript', 'translation', 'targetTranscript', 'text'];

// → { send(int16), finish(): Promise<{ text, taskId, note }>, cancel(), note() }, or null when there is no stream.
// note(): what happened, in short ("open 100 180 · 12 partial · 3 final · first words 0.9 s · close 1000"), kept on the
// message (asrLiveNote) and shown on /admin/asr, so a stream that never shows words while speaking can be told apart:
// no partial results (only "final" ones after each pause) vs. the socket refused vs. no ticket.
export function liveAsr(url, { onText, onEvent } = {}) {
  let ws;
  try { ws = new WebSocket(url); } catch (e) { return null; }
  const t0 = performance.now();
  const seen = { codes: [], partial: 0, final: 0, firstWords: null, close: null, error: '', sent: 0 };
  const event = (line) => onEvent?.(`${((performance.now() - t0) / 1000).toFixed(1)} s · ${line}`);
  const note = () => [
    `codes ${seen.codes.join(' ') || 'none'}`, `${seen.partial} partial`, `${seen.final} final`,
    seen.firstWords != null ? `first words ${seen.firstWords.toFixed(1)} s` : 'no words', `sent ${Math.round(seen.sent / 32000)} s audio`,
    seen.error, seen.close != null ? `close ${seen.close}` : ''
  ].filter(Boolean).join(' · ').slice(0, 300);
  ws.onopen = () => event('socket open');
  ws.binaryType = 'arraybuffer';
  const queue = []; // audio recorded before TWM is ready (code 180)
  const segs = new Map(); // segment number → { text, final }
  let ready = false, over = false, failed = false, taskId = null, sentEos = false, lastMsgAt = 0;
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
    lastMsgAt = performance.now();
    if (m.taskId != null && /^[0-9]{1,20}$/.test(String(m.taskId))) taskId = String(m.taskId);
    const code = Number(m.code);
    if (code !== 200 && seen.codes.length < 12) { seen.codes.push(code); event(`code ${code}${m.message ? ` ${String(m.message).slice(0, 60)}` : ''}${m.taskId ? ` task ${m.taskId}` : ''}`); }
    if (code === 180 && !ready) {
      ready = true;
      for (const b of queue.splice(0)) ws.send(b);
      if (sentEos) ws.send('EOS'); // stopped before TWM was ready
    } else if (code === 200) {
      for (const r of Array.isArray(m.result) ? m.result : []) {
        const w = WORD_FIELDS.map((f) => r?.[f]).find((x) => typeof x === 'string');
        if (w == null || segs.size > 300) continue;
        segs.set(Number(r.segment) || 0, { text: String(w).slice(0, 2000).trim(), final: Number(r.final) === 1 });
        if (Number(r.final) === 1) seen.final++; else seen.partial++;
        if (seen.firstWords == null && String(w).trim()) seen.firstWords = (performance.now() - t0) / 1000;
        event(`${Number(r.final) === 1 ? 'final' : 'partial'} #${Number(r.segment) || 0}: ${String(w).slice(0, 80)}`);
      }
      report();
      if (Number(m.end) === 1) end();
    } else if (code === 202 || code === 204) {
      end();
    } else if (code >= 400) {
      failed = true;
      seen.error = `error ${code} ${String(m.message || m.explanation || '').slice(0, 60)}`;
      end();
    }
  };
  ws.onerror = () => { failed = true; if (!seen.error) seen.error = ws.readyState === 3 && !seen.codes.length ? 'socket refused' : 'socket error'; event(seen.error); end(); };
  ws.onclose = (e) => { seen.close = e.code; event(`socket closed ${e.code}${e.reason ? ` ${e.reason}` : ''}`); end(); };

  return {
    send(int16) {
      if (over) return;
      seen.sent += int16.byteLength;
      if (ready && ws.readyState === 1) ws.send(int16.buffer);
      else if (queue.length < 600) queue.push(int16.buffer); // ~50 s at most before TWM answers
    },
    // Tells TWM the voice is over and waits (a few seconds at most) for its last words.
    async finish(waitMs = 6000) {
      if (!over) {
        sentEos = true;
        if (ready && ws.readyState === 1) ws.send('EOS');
        const eosAt = performance.now();
        // TWM may not say "done" (204 / end=1) right after EOS: once every sentence is final and it has been quiet for
        // a moment, the words are complete; no need to sit out the whole wait (the friend is looking at a loader).
        const quiet = new Promise((r) => {
          const iv = setInterval(() => {
            const pending = [...segs.values()].some((s) => !s.final);
            if (over || (segs.size && !pending && performance.now() - Math.max(lastMsgAt, eosAt) > 900)) { clearInterval(iv); r(); }
          }, 150);
          ended.then(() => clearInterval(iv));
        });
        await Promise.race([ended, quiet, new Promise((r) => setTimeout(r, waitMs))]);
      }
      try { ws.close(); } catch {}
      console.info(`[live words] ${note()}`); // for the team: how the stream went, in the browser's console
      return { text: words(), taskId: failed && !segs.size ? null : taskId, note: note() };
    },
    cancel() { over = true; try { ws.close(); } catch {} },
    note
  };
}
