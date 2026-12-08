// /admin/asr: the team's view of the company ASR. Needs ADMIN_KEY, sent as the X-Admin-Key header and kept only for this tab
// (sessionStorage). Everything shown comes from the server and is inserted with h() (text only).
import { h, toast, icon } from './common.js';
import { startRecording } from './recorder.js';
import { liveAsr } from './live-asr.js';

document.querySelectorAll('[data-icon]').forEach((el) => (el.innerHTML = icon[el.dataset.icon]()));

const form = document.getElementById('keyForm');
const out = document.getElementById('out');
const store = { get: () => { try { return sessionStorage.getItem('vg-admin') || ''; } catch { return ''; } },
  set: (v) => { try { v ? sessionStorage.setItem('vg-admin', v) : sessionStorage.removeItem('vg-admin'); } catch {} } };

async function call(method, json) {
  const res = await fetch('/api/asr', {
    method,
    headers: { 'X-Admin-Key': store.get(), ...(json ? { 'Content-Type': 'application/json' } : {}) },
    body: json ? JSON.stringify(json) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}

const box = (title, ...kids) => h('div', { class: 'box' }, h('h2', {}, title), ...kids);
const stat = (label, value) => h('div', {}, h('div', { class: 'num' }, value ?? '–'), h('div', { class: 'small muted' }, label));
const dot = (ok) => h('span', { class: `dot ${ok === true ? 'ok' : ok === false ? 'bad' : ''}` });
const when = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? String(iso || '') : d.toLocaleString(); };

function render(d) {
  const t = d.twm;
  const provider = box('Recognition',
    h('p', { class: 'small', style: { margin: 0 } }, dot(d.provider === 'twm'),
      d.provider === 'twm' ? `Taiwan Mobile ASR (${t.host}${t.model ? `, model ${t.model}` : ''})`
        : d.provider === 'mock' ? 'Mock (no ASR set). Set TWM_ASR_USER + TWM_ASR_PASSWORD on Vercel.'
          : `${d.provider} (TWM not set: TWM_ASR_USER + TWM_ASR_PASSWORD)`));

  const parts = [provider];
  if (d.region) parts.push(timingBox(d.region));
  if (t) {
    const hl = t.health;
    parts.push(box('Server health', hl?.error ? h('p', { class: 'small' }, dot(false), hl.error)
      : h('div', { class: 'stack', style: { gap: '10px' } },
        h('p', { class: 'small', style: { margin: 0 } }, dot(hl.value.ok), hl.value.ok ? 'Running' : 'Not ready', hl.value.statusDesc ? ` · ${hl.value.statusDesc}` : ''),
        h('div', { class: 'grid' },
          stat('free workers', `${hl.value.availableWorkers ?? '–'} / ${hl.value.totalWorkers ?? '–'}`),
          stat('tasks done', hl.value.taskSuccess), stat('tasks failed', hl.value.taskFailed), stat('tasks total', hl.value.taskTotal)))));
    const tk = t.tasks;
    parts.push(box('Latest recognitions on TWM', tk?.error ? h('p', { class: 'small' }, dot(false), tk.error)
      : !tk.value.length ? h('p', { class: 'small muted' }, 'None yet.')
        : h('div', { class: 'rows' }, tk.value.map((x) => h('div', { class: 'rowx small' },
          h('div', {}, dot(x.healthy), `#${x.id} · ${x.status}${x.type === 'raw' ? ' · live' : x.type === 'file' ? ' · upload' : ''}${x.type === 'raw' ? (x.transient ? ' (partial words on)' : ' (partial words off)') : ''}`, h('div', { class: 'muted' }, `${when(x.createTime)} · ${x.audioLength}s · ${x.wordCount} words${x.model ? ` · ${x.model}` : ''}`),
            x.error ? h('div', { class: 'muted' }, x.error) : null))))));
  }

  // Our side: the latest recordings, whichever ASR read them (so a voice that never reached TWM still shows, with why)
  parts.push(box('Latest recordings (Voice Gift)', d.recent?.length
    ? h('div', { class: 'rows' }, d.recent.map((x) => h('div', { class: 'rowx small' },
      h('div', {}, dot(x.provider === 'twm' && x.taskId && !x.error),
        `${x.provider === 'twm' ? 'Taiwan Mobile ASR' : x.provider || '?'}${x.taskId ? ` · TWM #${x.taskId}` : ' · no TWM task'}${x.provider === 'twm' ? (x.live ? ' · live' : ' · upload') : ''}`,
        h('div', { class: 'muted' }, `${when(x.at)} · ${x.kind} · ${x.error ? x.error : `${x.words} words`}${x.note ? ` · ${x.note}` : ''}`)))))
    : h('p', { class: 'small muted' }, 'No recordings yet.')));

  const s = d.stats;
  parts.push(box('Captions (training data)', h('div', { class: 'grid' },
    stat('voices', s.voices), stat('captions checked', s.captioned), stat('fixed by the speaker', s.edited),
    stat('recognised by TWM', s.twm), stat('correction saved on TWM', s.synced), stat('not saved yet', s.failed + s.waiting), stat('words shown live', s.live))));

  // Live words while recording (2026-12-04): how the latest streams went, and a test from this browser
  parts.push(box('Live words while recording',
    h('p', { class: 'small muted', style: { margin: 0 } }, 'Words should come while speaking ("partial"), not only after each pause ("final"). Test it here: talk for a few seconds.'),
    liveTester(),
    d.liveNotes?.length ? h('div', { class: 'rows' }, d.liveNotes.map((x) => h('div', { class: 'rowx small' },
      h('div', {}, dot(x.live), x.live ? 'live' : 'not live', h('div', { class: 'muted' }, `${when(x.at)} · ${x.note}`))))) : h('p', { class: 'small muted' }, 'No recordings with live words yet.')));

  if (d.empty?.length) {
    parts.push(box('Voices with no words from ASR', h('div', { class: 'rows' }, d.empty.map((x) => h('div', { class: 'rowx small' },
      h('div', {}, dot(false), `${x.kind} ${x.id} · ${x.provider || ''}`, h('div', { class: 'muted' }, `${when(x.at)} · ${x.error}`)))))));
  }

  if (d.failed.length) {
    parts.push(box('Corrections that did not reach TWM', h('div', { class: 'rows' }, d.failed.map((f) => {
      const btn = h('button', { class: 'btn sm', type: 'button' }, 'Retry');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const r = await call('POST', { action: 'retry', slug: f.slug, id: f.id, kind: f.kind });
          toast(r.asrSync?.ok ? 'Saved on TWM' : `Still failing: ${r.asrSync?.error || 'unknown'}`);
          load();
        } catch (e) { toast(e.message); btn.disabled = false; }
      });
      return h('div', { class: 'rowx small' },
        h('div', {}, `${f.kind} ${f.id} · task #${f.taskId}`, h('div', { class: 'muted' }, `${when(f.at)} · ${f.error}`)), btn);
    }))));
  }

  parts.push(h('div', { style: { display: 'flex', gap: '8px' } },
    h('button', { class: 'btn sm', type: 'button', onclick: load }, 'Refresh'),
    h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { store.set(''); out.replaceChildren(); form.hidden = false; } }, 'Forget key')));
  out.replaceChildren(...parts);
}

// Timing (2026-12-08): how far the functions are from storage and from TWM. Measured on the server only when "Measure"
// is tapped (POST action "timing": it takes a TWM stream ticket, so never with the page's own load); the last numbers
// stay through a Refresh. A call that failed reads "failed" and the rest still shows.
let lastTiming = null;
function timingBox(region) {
  const ms = (x) => (x == null ? '–' : x.failed ? 'failed' : `${x.ms} ms`);
  const grid = h('div', { class: 'grid' });
  const draw = () => {
    const tm = lastTiming;
    grid.replaceChildren(stat('functions run in', tm?.region || region), ...(tm ? [stat('storage, one read', ms(tm.storage)),
      stat('TWM health, one call', ms(tm.twmHealth)), stat('TWM stream ticket', ms(tm.twmTicket))] : []));
  };
  draw();
  const btn = h('button', { class: 'btn sm', type: 'button' }, 'Measure');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = 'Measuring…';
    try { lastTiming = (await call('POST', { action: 'timing' })).timing; draw(); } catch (e) { toast(e.message); }
    btn.disabled = false;
    btn.textContent = 'Measure';
  });
  return box('Timing', grid,
    h('p', { class: 'small muted', style: { margin: '12px 0' } }, `The functions run in ${region}; TWM’s server is in Taiwan.`), btn);
}

// Opens a TWM stream from this browser (a ticket from POST /api/asr), streams the mic, and lists every step:
// the socket, TWM's codes, each partial / final result with its time. Shows exactly where live words stop.
function liveTester() {
  const log = h('pre', { class: 'small', style: { whiteSpace: 'pre-wrap', margin: 0, maxHeight: '260px', overflow: 'auto' } });
  const words = h('p', { style: { margin: 0, fontSize: '18px' } });
  const btn = h('button', { class: 'btn sm', type: 'button' }, 'Test live words');
  let rec = null, live = null;
  const add = (line) => { log.append(line, document.createElement('br')); log.scrollTop = log.scrollHeight; };
  btn.addEventListener('click', async () => {
    if (rec) {
      btn.disabled = true;
      await rec.stop(); rec = null;
      add('stopped: EOS sent');
      const r = await live.finish();
      add(`result: task ${r.taskId || '–'} · ${r.note}`);
      btn.disabled = false; btn.textContent = 'Test live words';
      return;
    }
    log.textContent = ''; words.textContent = '';
    try {
      const recP = startRecording({ maxSec: 30, onPcm: (p) => live?.send(p) }); // inside the tap (iOS)
      add('asking for a ticket…');
      const { url } = await call('POST', { action: 'live-ticket' });
      add(`ticket ok → ${new URL(url).host}`);
      live = liveAsr(url, { onEvent: add, onText: (done, now) => words.replaceChildren(h('span', {}, done + ' '), h('span', { class: 'muted' }, now)) });
      if (!live) { add('the browser could not open the socket'); (await recP).cancel(); return; }
      rec = await recP;
      add('mic on: talk now');
      btn.textContent = 'Stop';
    } catch (e) { add(`failed: ${e.message}`); }
  });
  return h('div', { class: 'stack', style: { gap: '8px' } }, btn, words, log);
}

async function load() {
  out.replaceChildren(h('div', { class: 'loading' }, h('div', { class: 'spinner' })));
  try {
    render(await call('GET'));
    form.hidden = true;
  } catch (e) {
    out.replaceChildren(h('p', { class: 'small' }, e.message));
    if (e.status === 403 || e.status === 429) { store.set(''); form.hidden = false; }
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  store.set(document.getElementById('key').value.trim());
  document.getElementById('key').value = '';
  load();
});

if (store.get()) load(); else form.hidden = false;
