// Shared helpers for every page.
import { icon } from './icons.js';
export { icon };

export const PALETTE = ['#FF6B6B', '#F9A01B', '#2EC4B6', '#5B8DEF', '#A66CFF', '#FF7FB0', '#43AA8B', '#F9844A', '#3DA5D9', '#7B61FF', '#EF476F', '#8AC926'];

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Tiny DOM builder. Text is always set with textContent (never innerHTML) so names can't inject markup.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v; // only for trusted static markup (icons)
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === undefined || c === null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export async function api(path, opts = {}) {
  const init = { method: opts.method || 'GET', headers: {} };
  if (opts.keepalive) init.keepalive = true;
  if (opts.json !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.json);
  } else if (opts.body !== undefined) {
    init.headers['Content-Type'] = 'application/octet-stream';
    init.body = opts.body;
  }
  let res;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error('No connection. Please check your internet and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

let toastTimer;
export function toast(msg, ms = 2600) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), ms);
}


export function showScreen(name) {
  for (const s of $$('[data-screen]')) s.hidden = s.dataset.screen !== name;
  window.scrollTo(0, 0);
  document.querySelector('.app')?.scrollTo(0, 0); // on a wide screen the phone frame scrolls, not the page
}

export function slugFromPath() {
  const part = location.pathname.split('/').filter(Boolean)[1] || '';
  try { return decodeURIComponent(part); } catch { return ''; } // a broken %-code: no gift, so the page says so
}

export function fmtAgo(iso) {
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

// The account's own face: its Google picture when there is one, else its initials on solid orange (CSS).
export function avatar(el, user) {
  const text = initials(user.name || user.email || '?');
  if (!user.picture) { el.textContent = text; return; }
  const img = new Image();
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.onerror = () => { el.textContent = text; };
  img.src = user.picture;
  el.replaceChildren(img);
}
// the short name on a chip: the first word, or the first two when it is a title ("Kak Rina", not "Kak")
const TITLES = /^(kak|pak|bu|ibu|om|tante|mas|mbak|bang|abang|oma|opa|bapak|teh|a|cik|koh|ci|ko|uncle|aunty|auntie|mr\.?|mrs\.?|ms\.?|dr\.?)$/i;
export function shortName(n) {
  const w = String(n || '').trim().split(/\s+/);
  return TITLES.test(w[0]) && w[1] ? `${w[0]} ${w[1]}` : w[0] || '';
}

export function initials(name) {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const pick = parts.length > 1 && /^(pak|bu|ibu|kak|om|tante|mas|mbak|bang|dek)$/i.test(parts[0]) ? parts[1] : parts[0];
  return pick[0].toUpperCase();
}

export function colorFor(i) {
  return PALETTE[i % PALETTE.length];
}

export async function copyText(text, done = 'Link copied') {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } }, text);
    document.body.append(ta);
    ta.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch {} finally { ta.remove(); }
    if (!copied) {
      toast('Could not copy link');
      return false;
    }
  }
  toast(done);
  return true;
}

export function waShare(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function addStars(root, n = 24, maxTop = 70) {
  const box = h('div', { class: 'stars', 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) {
    box.append(h('i', { style: { left: `${Math.random() * 100}%`, top: `${Math.random() * maxTop}%`, animationDelay: `${-Math.random() * 4}s`, animationDuration: `${2 + Math.random() * 3}s` } }));
  }
  root.prepend(box);
}


// The phone's back (2026-12-05): an open sheet is a step in the history, so Back (Android's button or gesture) closes
// the sheet instead of leaving the page. Closing it any other way (×, Escape, the backdrop, a button) takes that step
// back out. A navigation right after closing still wins (tested in Chromium).
let activeSheet = null;
let sheetStep = false; // the history has our sheet's step on top
let skipPop = false; // the popstate of our own history.back()
window.addEventListener('popstate', (e) => {
  if (skipPop) { skipPop = false; e.stopImmediatePropagation(); return; }
  if (sheetStep && activeSheet) { sheetStep = false; e.stopImmediatePropagation(); closeSheet(); }
});
// A sheet's step left on top with no sheet (a reload, a tab the phone threw away and loaded again): taken back out,
// so one Back leaves the page instead of doing nothing.
const dropStaleStep = () => { if (history.state?.vgSheet && !activeSheet) { skipPop = true; history.back(); } };
dropStaleStep();
window.addEventListener('pageshow', (e) => { if (e.persisted) dropStaleStep(); });
export function closeSheet() {
  if (!activeSheet) return;
  const { backdrop, onClose, keyHandler } = activeSheet;
  activeSheet = null;
  window.removeEventListener('keydown', keyHandler);
  backdrop.classList.add('closing');
  setTimeout(() => backdrop.remove(), 220);
  if (sheetStep) { sheetStep = false; skipPop = true; history.back(); }
  if (typeof onClose === 'function') onClose();
}

// Back buttons in the top bar are a real Back (2026-12-09, asked by Revallo: the arrow went to its fixed page, e.g. home,
// whatever came before, so it and the phone's back disagreed). When the page before this one is another page of this
// site, the arrow is the phone's back: that page comes back as it was, scrolled where it was. Otherwise (opened from a
// link outside, a new tab, straight after logging in, or the entry before is this same page) it opens its own link.
// The page before this one in the tab, when it is a page of this site (a URL), else null.
export function pageBefore() {
  try {
    // the Navigation API knows the entry (only same-site entries are listed); else where we came from
    const nav = window.navigation, at = nav?.currentEntry?.index;
    const before = nav?.entries ? (at > 0 ? nav.entries()[at - 1]?.url : '') : document.referrer;
    const prev = before && new URL(before);
    return prev && prev.origin === location.origin && history.length > 1 ? prev : null;
  } catch { return null; }
}
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('.top-bar a.icon-btn[data-icon="back"]');
  if (!a || a.dataset.own || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const prev = pageBefore();
  if (prev && prev.pathname !== location.pathname && !/^\/(login|signup)$/.test(prev.pathname)) {
    e.preventDefault();
    history.back();
  }
});

// Where the gift being made stands, at the right of the bar on /new (2026-12-16, asked by Revallo: it is kept in the
// account from the first change, so there is no Save button, only this word). how: 'saving' | 'saved' | 'failed';
// only 'failed' is a button (a tap tries again), and `why` is its tooltip.
export function paintSave(el, how, why = '') {
  if (!el) return;
  const words = { saving: 'Saving…', saved: 'Saved', failed: 'Not saved' }[how];
  el.hidden = false;
  el.dataset.how = how;
  el.disabled = how !== 'failed';
  el.title = how === 'failed' ? why : '';
  el.setAttribute('aria-label', how === 'failed' ? 'Not saved. Try again' : words);
  el.replaceChildren(h('i', { html: how === 'saved' ? icon.check(12, 3) : how === 'failed' ? icon.refresh(13) : '' }), h('span', {}, words));
}

export function openSheet({ title = '', subtitle = '', content = null, onClose = null } = {}) {
  if (activeSheet) { // a sheet over a sheet: the first one is closed properly, so what it borrowed goes back
    const prev = activeSheet;
    activeSheet = null;
    prev.backdrop.remove();
    window.removeEventListener('keydown', prev.keyHandler);
    if (typeof prev.onClose === 'function') prev.onClose();
  }
  const bodyBox = h('div', { class: 'sheet-body' });
  if (Array.isArray(content)) bodyBox.append(...content);
  else if (content instanceof Node) bodyBox.append(content);

  const sheet = h('div', { class: 'bottom-sheet', role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'sheet-handle-wrap', onclick: closeSheet }, h('span', { class: 'sheet-handle' })),
    (title || subtitle) && h('div', { class: 'sheet-head' },
      h('div', { class: 'sheet-titles' },
        title && h('h3', { class: 'sheet-title' }, title),
        subtitle && h('span', { class: 'sheet-sub' }, subtitle)
      ),
      h('button', { type: 'button', class: 'sheet-close', 'aria-label': 'Close sheet', onclick: closeSheet, html: icon.x(14) })
    ),
    bodyBox
  );

  const backdrop = h('div', {
    class: 'sheet-backdrop',
    onclick: (ev) => { if (ev.target === backdrop) closeSheet(); }
  }, sheet);

  const keyHandler = (ev) => { if (ev.key === 'Escape') closeSheet(); };
  window.addEventListener('keydown', keyHandler);
  activeSheet = { backdrop, onClose, keyHandler };
  if (!sheetStep) { history.pushState({ ...(history.state || {}), vgSheet: 1 }, ''); sheetStep = true; } // a sheet over a sheet: one step
  document.body.append(backdrop);
  return { close: closeSheet, sheet, bodyBox };
}

// Soft chime for candles lighting, built with Web Audio (no files).
export function tone(ac, freq, when = 0, dur = 1, vol = 0.1, destination = ac?.destination) {
  if (!ac) return;
  try {
    const t = ac.currentTime + when;
    for (const [mult, v] of [[1, vol], [2, vol * 0.22]]) {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq * mult, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (mult === 1 ? 1 : 0.5));
      o.connect(g);
      g.connect(destination);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  } catch {}
}
