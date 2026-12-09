// Accounts in the browser: who is logged in, the log-in box (on /login and /signup, and in /new when a new gift
// needs an account), and the rows of "Your gifts". Logging in is "Continue with Google" only.
// Google blocks its login inside apps' own browsers (Instagram, Line, Facebook…: "Error 403: disallowed_useragent"),
// so there the button is replaced by a hint to open the page in Chrome or Safari. WhatsApp opens a real browser.
import { h, api, icon, toast, fmtAgo, initials, openSheet, closeSheet } from './common.js';

let current, account;
// A page may have asked already, from its head, while the modules were still loading (index.html, create.html: window.vgAccount).
const early = () => { const p = window.vgAccount; window.vgAccount = null; return p ? p.catch(() => api('/api/account')) : api('/api/account'); };
const askServer = () => (account ||= early().then((data) => {
  if (typeof data.devLogin !== 'boolean' || !(data.googleClientId === null || typeof data.googleClientId === 'string')) {
    throw new Error('Invalid login configuration');
  }
  return data;
}).catch((error) => { account = null; throw error; }));
// The logged-in account ({ name, email }) or null. Asked once per page.
// Moving between pages shouldn't wait for the server each time: the account is remembered for this tab
// (sessionStorage, gone when the tab closes) and the page draws straight away. The server is still asked
// in the background; if it says otherwise (logged out, another account), the page loads again with the truth.
// Only for drawing the page: every API call still checks the session cookie on the server.
const SAVED = 'vg-me';
const saved = () => { try { return JSON.parse(sessionStorage.getItem(SAVED) || 'null'); } catch { return null; } };
export function remember(user) { try { if (user) sessionStorage.setItem(SAVED, JSON.stringify(user)); else sessionStorage.removeItem(SAVED); } catch { /* private mode */ } }
export function me() {
  if (current) return current;
  const fresh = askServer().then((d) => d.user || null);
  const was = saved();
  if (was) {
    current = Promise.resolve(was);
    fresh.then((user) => {
      remember(user);
      checkPush(user);
      if (!user || user.email !== was.email) { try { sessionStorage.removeItem('vg-people'); sessionStorage.removeItem('vg-stats'); } catch {} location.reload(); }
    }).catch(() => {}); // offline: keep what we had
    return current;
  }
  current = fresh.then((user) => { remember(user); checkPush(user); return user; }).catch(() => { current = null; return null; });
  return current;
}

// Notifications belong to an account, but the subscription belongs to the browser. push.js notes whose it is (the
// account's createdAt: it never changes and says nothing about them). When the server names someone else here, or
// nobody (a session that ran out), the subscription ends: its address dies at the push service, and the server drops
// it on its next send. Without this, one person's notifications showed on a phone now used by another (2026-12-05).
export const PUSH_FOR = 'vg-push-for';
async function dropBrowserPush() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    await sub?.unsubscribe();
    localStorage.removeItem(PUSH_FOR);
  } catch { /* no service worker here: nothing to turn off */ }
}
function checkPush(user) {
  let owner = null;
  try { owner = localStorage.getItem(PUSH_FOR); } catch { /* private mode */ }
  return owner && owner !== user?.createdAt ? dropBrowserPush() : undefined;
}

// Pages that need an account: a logged-out visitor goes to log in and comes straight back here.
export async function requireLogin() {
  const user = await me();
  if (!user) location.replace('/signup?next=' + encodeURIComponent(location.pathname + location.search));
  return user;
}

// When the server says nobody is logged in after all (logged out in another tab, say).
export function forgetMe() {
  current = Promise.resolve(null);
  remember(null);
  try { sessionStorage.removeItem('vg-people'); sessionStorage.removeItem('vg-stats'); } catch { /* private mode */ } // Profile's copies (account.js)
}

export async function logOut() {
  await pushGone();
  await api('/api/account', { method: 'POST', json: { action: 'logout' } });
  forgetMe();
}

// This browser's notifications belong to the account that is leaving: the server forgets the address while the
// session still stands, then the subscription ends (push.js turns them on again for whoever asks).
async function pushGone() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) await api('/api/account', { method: 'POST', json: { action: 'push-off', endpoint: sub.endpoint } }).catch(() => {});
  } catch { /* no service worker here: nothing to turn off */ }
  await dropBrowserPush();
}

// Gifts this browser made before it had an account (the home page's "Your gifts") move into the account.
async function claimDeviceGifts() {
  try {
    const mine = JSON.parse(localStorage.getItem('vg-mine') || '[]');
    if (!mine.length) return;
    const { claimed } = await api('/api/account', { method: 'POST', json: { action: 'claim', gifts: mine.map(({ slug, key }) => ({ slug, key })) } });
    localStorage.setItem('vg-mine', JSON.stringify(mine.filter((g) => !claimed.includes(g.slug))));
  } catch {}
}

// An app's own browser (a WebView), where Google refuses to log in.
const IN_APP = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|\bLine\/|TikTok|musical_ly|BytedanceWebview|Snapchat|; wv\)/i;
export const inAppBrowser = () => IN_APP.test(navigator.userAgent);

let gsi;
function loadGoogle() {
  gsi ||= new Promise((resolve, reject) => {
    const s = h('script', { src: 'https://accounts.google.com/gsi/client?hl=en', async: true });
    const fail = () => { gsi = null; s.remove(); reject(new Error('Google didn’t load')); };
    s.onload = () => { if (window.google?.accounts?.id) resolve(window.google.accounts.id); else fail(); };
    s.onerror = fail;
    document.head.append(s);
  });
  return gsi;
}

let onGoogle; // the box on screen now; Google's button calls it with the ID token
let googleReady;

// "Continue with Google" (or, inside an app's browser, how to get to it). onDone(user) runs once they're logged in.
export function loginBox({ onDone }) {
  const err = h('p', { class: 'small err', role: 'alert', hidden: true });
  const fail = (msg) => { err.textContent = msg; err.hidden = !msg; };
  const slot = h('div', { class: 'google-box' }, h('div', { class: 'google-btn' }, h('div', { class: 'spinner' })));
  // what is kept is on /privacy (the name and email from Google, and Google's id for the account)
  const note = h('p', { class: 'small muted center', style: { margin: 0 } }, 'New here? The same button makes your account. ', h('a', { href: '/privacy' }, 'Privacy'));
  const box = h('div', { class: 'card stack', id: 'loginBox', style: { gap: '14px' } }, slot, err, note);

  async function logIn(json) {
    fail('');
    try {
      const { user } = await api('/api/account', { method: 'POST', json });
      current = Promise.resolve(user);
      remember(user);
      await checkPush(user); // notifications another account turned on in this browser stop here
      await claimDeviceGifts();
      await onDone(user);
    } catch (e) {
      fail(e.message);
    }
  }
  onGoogle = ({ credential }) => logIn({ action: 'google', credential });

  const retry = h('button', { type: 'button', class: 'btn ghost', id: 'retryLogin', onclick: () => { account = null; loadLogin(); } }, 'Try again');
  function loadLogin() {
    fail('');
    note.hidden = false;
    slot.replaceChildren(h('div', { class: 'spinner' }));
    askServer().then(async ({ googleClientId, devLogin }) => {
      const parts = [];
      if (googleClientId && inAppBrowser()) {
        note.hidden = true;
        const copy = h('button', { type: 'button', class: 'btn ghost sm', onclick: async () => {
          try { await navigator.clipboard.writeText(location.href); copy.textContent = 'Link copied'; } catch { copy.textContent = 'Use ⋯ → Open in browser'; }
        } }, 'Copy this page’s link');
        parts.push(h('div', { class: 'inapp-hint', id: 'inAppHint' },
          h('b', {}, 'Open this page in Chrome or Safari'),
          h('span', {}, 'Google login doesn’t work in this browser. Tap ⋯ (top right) and choose “Open in browser”, or copy the link into Chrome or Safari.'),
          copy));
      } else if (googleClientId) {
        const btn = h('div', { class: 'google-btn', id: 'googleBtn' });
        parts.push(btn);
        slot.replaceChildren(btn);
        try {
          const id = await loadGoogle();
          if (googleReady !== googleClientId) {
            id.initialize({ client_id: googleClientId, callback: (r) => onGoogle?.(r), ux_mode: 'popup', context: 'signin' });
            googleReady = googleClientId;
          }
          // a light button on the paper pill (look.css #googleBtn), as wide as the pill inside its 6px rim
          id.renderButton(btn, { theme: 'outline', size: 'large', shape: 'rectangular', text: 'continue_with', logo_alignment: 'center', locale: 'en', width: Math.max(200, Math.min(400, (btn.clientWidth || 332) - 12)) });
        } catch {
          fail('Google didn’t load. Check your connection and try again.');
          note.hidden = true;
          parts.push(retry);
        }
      } else if (!devLogin) {
        note.hidden = true;
        parts.push(h('p', { class: 'small', role: 'status', style: { margin: 0, color: 'var(--soft)' } }, 'Google sign-in is unavailable right now. Please try again.'), retry);
      }
      if (devLogin) { // local only (DEV_LOGIN=1): stands in for Google, for tests
        const nameIn = h('input', { class: 'input', id: 'devName', placeholder: 'Name', maxlength: '40' });
        const emailIn = h('input', { class: 'input', id: 'devEmail', type: 'email', placeholder: 'email@example.com', autocapitalize: 'none' });
        const go = h('button', { type: 'submit', class: 'btn ghost', id: 'devLoginBtn' }, 'Dev login');
        const form = h('form', { class: 'stack', style: { gap: '10px' }, onsubmit: (e) => { e.preventDefault(); logIn({ action: 'dev-login', name: nameIn.value, email: emailIn.value }); } },
          h('p', { class: 'or-line' }, 'local dev login'), nameIn, emailIn, go);
        parts.push(form);
      }
      slot.replaceChildren(...parts);
    }).catch(() => {
      note.hidden = true;
      slot.replaceChildren(h('p', { class: 'small', role: 'alert', style: { margin: 0, color: 'var(--soft)' } }, 'Could not load sign-in. Check your connection and try again.'), retry);
    });
  }
  loadLogin();
  return box;
}

// The log-in pop-up (home, 2026-12-04): a sheet on a phone, a dialog on a laptop. `why` says what is waiting.
export function openLoginSheet({ why = '', onDone }) {
  const close = h('button', { type: 'button', class: 'icon-btn login-x', 'aria-label': 'Close', onclick: closeSheet, html: icon.x(14) });
  // No mark on top (2026-12-04): the title, what is waiting, Google's button.
  openSheet({ content: h('div', { class: 'login-sheet' }, close,
    h('h2', {}, 'Log ', h('em', {}, 'in')),
    why && h('p', { class: 'login-why' }, why),
    loginBox({ onDone: async (user) => { closeSheet(); await onDone(user); } })) });
}
