// One gift from "Create gift" to Send (2026-12-05, asked by Revallo: the same gift stays on screen, only the panel
// beside it changes). A new document would end the scene (its JS, its 3D canvas), so the flow stays in the document
// /new loaded: the picked gift's live scene is lifted out of its page, the sections of the next page (the friends'
// page as "Gift ready", then the gift's dashboard) take the old ones' place, the address follows (/new → /g/ with
// history.replaceState, so Back never reaches a second "Create gift"; /g/ → /m/ with pushState since 2026-12-09, so
// Back from the gift's page goes to "Gift ready": create.js loads it the plain way then), and the next page's own
// script lands the scene in its gift slot (.flow-gift in look.css: the same size and spot on all three pages).
//
// Pages call giftScene(host, gift) where they used createScene(): with no flow going on (a link, a reload, Back, a
// friend's visit) it is createScene(). Any failure on the way (fetch, parse, import) is the caller's to catch with
// location.replace(url): the same page, loaded the plain way.
import { createScene } from './themes.js';

export const flow = {
  on: false, // this document went past "Create gift": /new's own history handling is over (create.js)
  scene: null, // a lifted scene, waiting for the next page's giftScene()
  from: null, // where it was on screen when lifted
  onLeave: null, // (url) => goes to the gift's page inside this document (set by create.js, used by record.js leave())
  url: '' // the page this document shows now (swapTo)
};

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// moveBefore keeps a moved element's state (running animations); older browsers append, which is fine too
const put = (parent, el) => { try { parent.moveBefore(el, null); } catch { parent.append(el); } };
const FIXED = ['position', 'left', 'top', 'width', 'margin', 'zIndex', 'pointerEvents'];

// Takes a scene out of its page and holds it where it is on screen, so the page under it can change.
export function lift(scene) {
  const w = scene.wrap, r = w.getBoundingClientRect(), host = w.parentElement;
  if (host) host.style.minHeight = `${r.height}px`; // its place stays open while the page leaves
  flow.scene = scene;
  flow.from = r;
  Object.assign(w.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, margin: '0', zIndex: '3', pointerEvents: 'none' });
  put(document.body, w);
}

// The gift for a page's slot: the scene the flow carries (it glides the rest of the way), or a new one.
export function giftScene(host, gift) {
  const sc = flow.scene, from = flow.from;
  if (!sc) return createScene(host, gift);
  flow.scene = flow.from = null;
  // A host with no box yet (its section shows at the end of the page's load): the gift stays held where it is until
  // the host has one, then lands and glides in the same frame, so it is never drawn in a place it then jumps from.
  let tries = 0;
  const land = () => {
    if (!host.getBoundingClientRect().width && tries++ < 90) return requestAnimationFrame(land);
    for (const k of FIXED) sc.wrap.style[k] = '';
    put(host, sc.wrap);
    glide(sc.wrap, from, arrived);
    setTimeout(() => document.documentElement.classList.remove('flow-on'), 900);
  };
  land();
  return sc;
}

// From where it was to where it is now (an inverse transform that eases out). No move worth showing: nothing.
// The panel of the new page waits for a gift with a way to go (.flow-wait in look.css, set by swapTo): `near` lets it
// in, at once when the gift hardly moves, else when the gift is most of the way.
const arrived = () => document.documentElement.classList.remove('flow-wait');
function glide(el, from, near) {
  const to = el.getBoundingClientRect();
  if (!from || !to.width || still()) return near();
  const dx = from.left - to.left, dy = from.top - to.top, k = from.width / to.width;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(k - 1) < 0.01) return near();
  const far = Math.hypot(dx, dy) > 60;
  if (!far) near();
  // Held at the start for two frames: the page that just loaded is still busy (its items, its 3D frame), and a glide
  // begun now would lose its first half to that. A longer way takes a little longer (a phone: from mid-page to the top).
  const start = `translate(${dx}px, ${dy}px) scale(${k})`;
  Object.assign(el.style, { transformOrigin: '0 0', transform: start });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    Object.assign(el.style, { transformOrigin: '', transform: '' });
    const ms = Math.min(520, 260 + Math.hypot(dx, dy) * 0.5);
    el.animate([{ transformOrigin: '0 0', transform: start }, { transformOrigin: '0 0', transform: 'none' }],
      { duration: ms, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    if (far) setTimeout(near, ms * 0.55); // it eases out: by now it is nearly in its place
  }));
}

// The pages the flow moves through: their own HTML files (vercel.json rewrites /g/:slug and /m/:slug to them).
const FILES = { g: '/record.html', m: '/manage.html' };
const SCRIPTS = { g: '/assets/record.js', m: '/assets/manage.js' };
const pages = new Map();
const pageOf = (url) => FILES[new URL(url, location.href).pathname.split('/')[1]];
function page(file) {
  if (!pages.has(file)) pages.set(file, fetch(file).then(async (res) => {
    if (!res.ok || res.redirected) throw new Error(`flow: ${file} ${res.status}`);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    if (!doc.querySelector('main#app > section .flow-host')) throw new Error(`flow: ${file} has no gift slot`);
    return doc;
  }));
  return pages.get(file);
}
// While the gift is being saved: fetch what the next two pages need, so the hops are short.
export function preload() {
  for (const k of Object.keys(FILES)) {
    page(FILES[k]).catch(() => pages.delete(FILES[k]));
    if (!document.querySelector(`link[rel="modulepreload"][href="${SCRIPTS[k]}"]`)) {
      document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: SCRIPTS[k] }));
    }
  }
}

// Replaces this document's sections with those of the page at `url` (all of them: its loading, error and other
// screens too) and takes its <body> classes and its address. The old panel fades out to the left first; the new one
// comes in when its script shows it (.flow-out / .flow-in in look.css). Then the caller imports that page's script.
export async function swapTo(url, { push = false } = {}) {
  const file = pageOf(url);
  if (!file) throw new Error(`flow: no page for ${url}`);
  const doc = await page(file);
  const app = document.querySelector('main#app');
  const seen = [...app.children].find((s) => s.matches('section:not([hidden])'));
  if (seen && !still()) {
    seen.classList.add('flow-out');
    await wait(180);
  }
  document.documentElement.classList.add('flow-on');
  document.querySelector('.toast')?.remove();
  app.replaceChildren(...[...doc.querySelectorAll('main#app > section')].map((s) => document.importNode(s, true)));
  document.body.className = doc.body.className; // exactly that page's own, so it looks as after a reload
  if (push) history.pushState(null, '', url); else history.replaceState(null, '', url);
  flow.url = url;
  // the lifted gift was measured where the page was scrolled; the page now goes to its top, so the measure goes with it
  // (a phone, "Add to the gift" far down the page: the gift used to fall in from 480 px above the screen)
  const dy = scrollY;
  window.scrollTo(0, 0);
  if (flow.from && dy) flow.from = new DOMRect(flow.from.left, flow.from.top + dy, flow.from.width, flow.from.height);
  for (const s of app.children) s.classList.add('flow-in', 'flow-kept');
  setTimeout(() => { for (const s of app.children) s.classList.remove('flow-in'); }, 1500);
  // a gift is carried along: the new panel waits until giftScene() has landed it (glide), or for 1.5 s at most
  if (flow.scene && !still()) {
    document.documentElement.classList.add('flow-wait');
    setTimeout(arrived, 1500);
  }
}
