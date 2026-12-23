import { $, $$, h, api, icon, showScreen, addStars, toast, openSheet, closeSheet, paintSave } from './common.js';
import { NAME_FONTS, DEFAULT_FONT, BACKDROPS } from './stage.js';
import { TUNES, playTune } from './music.js';
import { OCCASIONS, GIFT_INFO, GIFT_KEYS, TEMPLATES, usualStyle, theme as themeOf, normalize, createScene, applyTheme as applyThemeOf } from './themes.js';
import { me, forgetMe, loginBox } from './auth.js';
import { LOCALES, detectLocal, localKey } from './local.js';
import { isTreat } from './bouquet.js';
import { flow, lift, preload, swapTo } from './flow.js';
import { getDraft, removeDraft } from './drafts.js';

addStars($('#app'), 20, 40);
$$('[data-logo]').forEach((el) => (el.innerHTML = icon.gift(14)));
$$('[data-icon]').forEach((el) => (el.innerHTML = icon[el.dataset.icon]()));

const params = new URLSearchParams(location.search);
// Every theme on this page carries the "Other" title typed so far (gift.customTitle).
let customTitle = '';
const theme = (o, sh, f) => themeOf(o, sh, f, customTitle);
const applyTheme = (o, sh, f) => applyThemeOf(o, sh, f, customTitle);
// /new?occasion=…&gift=…&style=… (a template on home). Older links: ?occasion= alone, ?shape=, ?occasion=tumpeng.
// A gift in the link counts as picked: an occasion then no longer moves the carousel.
const start = (() => {
  const occ = params.get('occasion'), gift = params.get('gift'), style = params.get('style') || params.get('shape');
  const n = normalize(occ, style, gift);
  const o = OCCASIONS[n.occasion];
  // only an occasion: its first suggested gift (wedding → lanterns, lebaran → ketupat lanterns)
  const family = GIFT_INFO[gift] || occ === 'tumpeng' || ['tumpeng', 'angpao', 'imlek', 'river'].includes(style) ? n.family : o.suggest[0];
  const shapes = theme(n.occasion, 'classic', family).decorate.shapes;
  const shape = style && family === n.family && shapes[n.shape] ? n.shape : usualStyle(n.occasion, family);
  return { occasion: n.occasion, family, shape, giftPicked: Boolean(GIFT_INFO[gift]) };
})();
const state = {
  occasion: start.occasion,
  family: start.family, // the gift: cake, tumpeng, bouquet, lanterns, angpao, river
  shape: start.shape, // its style (drip cake, tall cone, flower box, ketupat…)
  giftPicked: start.giftPicked, // picked by the person: then choosing an occasion leaves the gift alone
  locked: false, // editing a gift friends already recorded on: the gift can't change (their candles, dishes…)
  flavor: '',
  font: NAME_FONTS[params.get('font')] ? params.get('font') : DEFAULT_FONT, // the letters of the name on the gift
  nameTouched: false,
  sel: -1,
  created: null,
  verifyPin: String(1000 + Math.floor(Math.random() * 9000)), // random; the organizer sees and changes it under Send on /m/
  accent: '', pattern: '', topper: 'none', greens: 'leaf', age: 21, backdrop: 'party', music: 'none',
  local: detectLocal(), // the country's touches (local.js); a guess from the phone, changed in the decorate step
  dots: [] // a drawing from before Draw was removed (2026-12-04): kept as it is when an old gift is edited
};
let t = theme(state.occasion, state.shape, state.family);
const MAX_STICKERS = 30;

// ---------- steps + back ----------
function go(screen) {
  history.pushState({ screen }, '');
  showScreen(screen);
  if (screen === 'decorate') renderPeeks();
}
// a reload inside Customize keeps that step (the draft below shows it again), so Back still goes to the questions
const reloadedIn = history.state?.screen === 'decorate' && !params.get('edit') ? 'decorate' : '';
if (!reloadedIn) history.replaceState({ screen: 'who' }, '');
window.addEventListener('popstate', (e) => {
  // Past "Create gift" this document shows the gift's own pages (handOver) and none of this page's steps. Forward
  // into an old step of it (Customize, opened before Create) steps straight back to the gift. Never a reload here:
  // loading /new afresh and then going Back left an empty Make a gift under the gift's address, where Create made
  // a second gift. Any other step (a closed sheet's, on the gift's page) is not this page's to handle.
  // Back from the gift's page to "Gift ready" (2026-12-09): this document shows the gift's page, so that page is
  // loaded the plain way.
  if (flow.on) {
    if (location.pathname === '/new') history.back();
    else if (flow.url && location.pathname !== new URL(flow.url, location.href).pathname) location.reload();
    return;
  }
  // a /new loaded afresh by Forward (after a reload on "Gift ready"), then Back to the gift's address: load that page
  if (location.pathname !== '/new') return location.reload();
  // the steps from before the gift was first saved still carry /new: a reload there must open the kept gift too
  if (made && !location.search.includes(made.slug)) history.replaceState(history.state, '', draftUrl());
  stopPreview();
  const to = e.state?.screen || 'who';
  showScreen(to);
  if (to === 'who') renderCarousel(); // the kinds now show the design made in Customize
});
$$('[data-back]').forEach((b) => b.addEventListener('click', () => history.back()));

// ---------- the first screen ----------
// Create gift is one tap (2026-12-03, was slide-only); saveGift() ignores a second tap while it saves.
const sampleName = () => t.recipientPlaceholder.replace(/^e\.g\.\s*/, '');
const recipientOr = () => $('#recipient').value.trim() || sampleName();
const candlesFor = (family) => (family === 'cake' ? 6 : 8);
const styleFor = (family) => (family === state.family ? state.shape : usualStyle(state.occasion, family));
// A gift drawn with its own defaults for this occasion (the carousel's neighbours, the peeks in Customize).
function miniScene(host, family, shape, rec) {
  const kt = theme(state.occasion, shape, family);
  const sameScene = kt.scene === t.scene;
  const cake = { family, shape, flavor: sameScene && !kt.decorate.accent ? state.flavor : kt.decorate.flavor, font: state.font, name: kt.decorate.name(rec), greens: state.greens, local: state.local,
    accent: kt.decorate.accent, pattern: kt.decorate.pattern, topper: kt.decorate.topper, backdrop: kt.decorate.backdrop || (sameScene ? state.backdrop : 'party') };
  const sc = createScene(host, { occasion: state.occasion, recipient: rec, cake });
  sc.setCandles(candlesFor(family));
  sc.lightAll();
  sc.cake = cake; // what it was drawn with (handOver compares it with what is saved)
  return sc;
}

// The gifts as big live drawings you slide: the one in the middle is the gift. It carries the design made in
// Customize; its neighbours show their own look. Every gift goes with every occasion (a birthday tumpeng is fine);
// the occasion's usual gifts (its `suggest` list) come first (2026-11-28). A gift friends already recorded on stays alone (locked).
let kindScenes = [];
function renderCarousel() {
  const box = $('#kinds');
  const rec = recipientOr();
  kindScenes = [];
  const keys = state.locked ? [state.family] : [...new Set([...OCCASIONS[state.occasion].suggest, ...GIFT_KEYS])].filter((k) => GIFT_INFO[k]);
  wheel(box, keys.map((k) => [k, GIFT_INFO[k]]), state.family, (key, g) => {
    const mini = h('div', { class: 'mini' });
    const el = h('button', { type: 'button', class: 'kind', role: 'radio', 'aria-label': g.label }, mini);
    let sc;
    if (key === state.family && scene) {
      const cake = { ...decor($('#cakeName').value || t.decorate.name(rec)), dots: state.dots, stickers: scene.stickers.get() };
      sc = createScene(mini, { occasion: state.occasion, recipient: rec, cake });
      sc.setCandles(candlesFor(key));
      sc.lightAll();
      sc.cake = cake;
    } else sc = miniScene(mini, key, styleFor(key), rec);
    sc.kind = [key, styleFor(key)];
    kindScenes.push(sc);
    return el;
  }, (k) => { state.giftPicked = true; setFamily(k); }, openCustomize); // tapping the gift in the middle opens Customize
  $('#kindLock').hidden = !state.locked;
  $('#kindLock').textContent = state.locked ? `Friends already added their ${t.items}, so it stays a ${GIFT_INFO[state.family].label.toLowerCase()}.` : '';
  showKindName();
}
function showKindName() {
  $('#kindName').textContent = GIFT_INFO[state.family].label;
  $('#decorKindName').textContent = t.decorate.shapes[state.shape]?.label || '';
  for (const el of $('#kinds').children) el.setAttribute('aria-checked', String(el.dataset.v === state.family));
  const keys = Object.keys(t.decorate.shapes);
  $('#kindDots').replaceChildren(...keys.map((k) => h('i', { class: k === state.shape ? 'on' : '' })));
}
// In Customize the styles before and after peek in at the sides, so it's plain the gift can be swiped.
function renderPeeks() {
  if (!scene || $('[data-screen="decorate"]').hidden) return;
  const keys = Object.keys(t.decorate.shapes), at = keys.indexOf(state.shape), rec = recipientOr();
  for (const [id, dir] of [['#kindPrev', -1], ['#kindNext', 1]]) {
    const key = keys[(at + dir + keys.length) % keys.length];
    const mini = h('div', { class: 'mini' });
    $(id).replaceChildren(mini);
    $(id).setAttribute('aria-label', `${dir < 0 ? 'Previous' : 'Next'} style: ${t.decorate.shapes[key]?.label || key}`);
    miniScene(mini, state.family, key, rec);
  }
}

// Everything picked in the decorate step, as stored in gift.cake.
const decor = (name) => ({ family: state.family, flavor: state.flavor || t.decorate.flavor, shape: state.shape, font: state.font, name, accent: state.accent, pattern: state.pattern, topper: state.topper, greens: state.greens, age: state.age, backdrop: state.backdrop, music: state.music, local: state.local });
// Lists with local entries (backdrops, lantern motifs) show only the ones of the picked country.
const forLocal = (list) => Object.entries(list).filter(([, v]) => !v.local || v.local === state.local);

// The occasions: a row of tiles. Picking one changes the words, stickers and colours, never the design.
// Until a gift is picked, it also brings its usual gift (wedding → lanterns, Imlek → angpao tree).
// `retired` occasions (Thank you, Just because, New business, 2026-12-01) only show when editing a gift that has one.
// Photo tiles are off (2026-12-03): no photos made by other people. Put our own photos in public/img/occasions/<key>.webp
// and list the keys here to switch them back on.
const OCCASION_PHOTOS = new Set([]);
const occasionTiles = () => Object.values(OCCASIONS).filter((o) => !o.retired || o.key === state.occasion);
$('#occasions').replaceChildren(...occasionTiles().map((o) => {
  // a real photo with the label under it (2026-12-03, public/img/occasions, credits in CREDITS.md); retired ones keep the icon
  const photo = OCCASION_PHOTOS.has(o.key);
  const b = h('button', { type: 'button', class: 'occ' + (photo ? ' photo' : ''), role: 'radio', 'data-v': o.key, onclick: () => { if (o.key !== state.occasion) setOccasion(o.key); } });
  b.innerHTML = photo ? `<img src="/img/occasions/${o.key}.webp" alt="" width="240" height="300" decoding="async"><span></span>` : `<i>${icon[o.icon](28)}</i><span></span>`;
  b.lastChild.textContent = o.label;
  return b;
}));
let firstOccasion = true;
function setOccasion(key) {
  state.occasion = key;
  const o = OCCASIONS[key];
  // until the person picks a gift, an occasion brings its usual one; a picked gift stays, whatever the occasion
  if (!state.giftPicked && !state.locked && !firstOccasion) { state.family = o.suggest[0]; state.shape = usualStyle(state.occasion, state.family); }
  $$('#occasions .occ').forEach((c) => { c.classList.toggle('on', c.dataset.v === key); c.setAttribute('aria-checked', String(c.dataset.v === key)); });
  // The row stays where it is (2026-12-04: it used to jump to centre the tapped tile, so the tile slid away under the
  // finger); it only slides, gently, when the picked tile is partly hidden at an edge.
  const row = $('#occasions'), on = $('#occasions .occ.on');
  if (on) {
    const r = row.getBoundingClientRect(), e = on.getBoundingClientRect(), pad = 12;
    const by = e.left < r.left + pad ? e.left - r.left - pad : e.right > r.right - pad ? e.right - r.right + pad : 0;
    if (by) row.scrollBy({ left: by, behavior: firstOccasion ? 'auto' : 'smooth' });
  }
  if (firstOccasion) {
    // the first time, take the flavor asked for in the link (?flavor=), if this gift has it
    firstOccasion = false;
    t = applyTheme(state.occasion, state.shape, state.family);
    const asked = params.get('flavor');
    resetDecor(t.decorate);
    if (asked && t.decorate.swatches[asked]) state.flavor = asked;
    // a quick start from home (?tpl=): its whole design, as drawn on home (TEMPLATES in themes.js)
    const tpl = TEMPLATES.find((x) => x.id === params.get('tpl') && x.gift === state.family);
    const d = t.decorate, ok = { flavor: d.swatches, accent: d.accents, pattern: d.patterns, topper: d.toppers, greens: d.greens || {}, backdrop: BACKDROPS };
    for (const [k, v] of Object.entries(tpl?.look || {})) if (ok[k]?.[v]) state[k] = v;
    if (tpl?.look?.age) state.age = tpl.look.age;
    buildDecorate();
  } else retheme();
  $('#recipient').placeholder = t.recipientPlaceholder;
  $('#customTitleField').hidden = key !== 'custom';
  renderCarousel();
}
// "Other": the typed title becomes the words (greeting, and the text on the gift while it is short enough).
$('#customTitle').addEventListener('input', () => {
  customTitle = $('#customTitle').value;
  t = applyTheme(state.occasion, state.shape, state.family);
  const rec = recipientOr();
  if (!state.nameTouched) { $('#cakeName').value = t.decorate.name(rec); scene.setName($('#cakeName').value); }
  for (const sc of kindScenes) { const [f, sh] = sc.kind; sc.setName(theme(state.occasion, sh, f).decorate.name(rec)); }
});
// every decorate choice back to the gift's own (the first time, or when the gift draws another scene)
const fallback = { accent: (d) => Object.keys(d.accents)[0], pattern: (d) => Object.keys(d.patterns)[0], topper: () => 'none',
  backdrop: () => (BACKDROPS[state.backdrop]?.local ? state.backdrop : 'party'), flavor: (d) => d.flavor };
function resetDecor(d) {
  for (const k of ['flavor', 'accent', 'pattern', 'topper', 'backdrop']) state[k] = d[k] || fallback[k](d);
  state.greens = 'leaf';
}
$('#recipient').addEventListener('input', () => {
  const rec = recipientOr();
  for (const sc of kindScenes) { const [f, sh] = sc.kind; sc.setName(theme(state.occasion, sh, f).decorate.name(rec)); sc.setNames?.(rec); }
  if (!state.nameTouched) { $('#cakeName').value = t.decorate.name(rec); scene.setName($('#cakeName').value); }
  scene.setNames?.(rec);
});

// Logged in: "Your name" starts as the account's name.
// Logged out: log in first, then come back here.
me().then((u) => {
  if (!u) return location.replace('/login?next=' + encodeURIComponent(location.pathname + location.search));
  if (!$('#organizer').value.trim()) $('#organizer').value = u.name;
});

// Names first: both are needed before the gift is made.
function checkNames() {
  const err = $('#whoError');
  let msg = '';
  if (state.occasion === 'custom' && !customTitle.trim()) msg = 'What is the gift for?';
  else if (!$('#recipient').value.trim()) msg = 'Who is it for?';
  else if (!$('#organizer').value.trim()) msg = 'Add your name.';
  err.hidden = !msg;
  err.textContent = msg;
  if (msg) (msg.startsWith('What') ? $('#customTitle') : msg.startsWith('Who') ? $('#recipient') : $('#organizer')).focus();
  return !msg;
}
$('#whoForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (checkNames()) saveGift();
});

// Customize: its own page. The gift there already carries the recipient's name.
function openCustomize() {
  unlockAudio(); // inside the tap, so sliding the music strip can already play
  if (!state.nameTouched) { $('#cakeName').value = t.decorate.name(recipientOr()); scene.setName($('#cakeName').value); }
  scene.setNames?.(recipientOr());
  go('decorate');
}
$('#customizeBtn').addEventListener('click', openCustomize);
$('#saveDecorBtn').addEventListener('click', () => {
  // editing from the gift's page: save straight away. Otherwise the gift saves by itself: "Done" goes back to the steps
  if (state.created && !fromReady) { if (checkNames()) saveGift(); else history.back(); }
  else history.back();
});

// ---------- step 2 ----------
let scene;
function buildDecorate() {
  const d = t.decorate;
  const name = $('#cakeName');
  name.maxLength = d.nameMax;
  name.placeholder = d.namePlaceholder || '';
  name.value = d.name(recipientOr());
  name.style.fontSize = d.nameMax > 20 ? '14px' : '';

  const host = $('#decorCake');
  host.textContent = '';
  scene = createScene(host, { occasion: state.occasion, recipient: $('#recipient').value.trim(), cake: decor(name.value) });
  // lit items, not empty dashed spots, so the lanterns / river lights / envelopes show how they will look (asked 2026-12-01)
  scene.setCandles(candlesFor(state.family));
  scene.lightAll();
  state.sel = -1;
  scene.stage.classList.add('editing');
  scene.stickers.onRender = wireStickers;
  renderLocals();
  showKindName();
  renderTools();
  renderFonts();
  renderSwatches();
  renderDetails();
  renderStickerTray();
}

// The country shows on the gift itself: the cake's mat and garland, the print on the bouquet's wrap, what hangs
// over a wedding. Its stickers come first in the tray, its backdrop and lantern motif join the strips, and a
// money / snack bouquet uses its money and snacks. It never swaps the backdrop: that stays the organizer's pick.
function renderLocals() {
  wheel($('#locals'), Object.entries(LOCALES), state.local, (k, v) => chip(v.label), (k) => {
    state.local = k;
    scene.setLocal?.(k);
    if (BACKDROPS[state.backdrop]?.local && BACKDROPS[state.backdrop].local !== k) { state.backdrop = 'party'; scene.setBackdrop(state.backdrop); }
    if (t.decorate.patterns[state.pattern]?.local && t.decorate.patterns[state.pattern].local !== k) { state.pattern = Object.keys(t.decorate.patterns)[0]; scene.setPattern(state.pattern); }
    renderDetails();
    renderStickerTray();
    renderPeeks();
  });
}

// A sideways strip that you slide: whichever item stops in the middle is the chosen one.
function wheel(box, entries, current, draw, onPick, onTapChosen) {
  box._stop?.();
  const items = entries.map(([key, v]) => { const el = draw(key, v); el.dataset.v = key; return el; });
  box.replaceChildren(...items);
  let chosen = current, settled = false, raf = 0, aiming = 0, pickedAt = 0;
  const mark = () => items.forEach((el) => el.classList.toggle('on', el.dataset.v === chosen));
  const center = (el, behavior) => box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior });
  // while a tap slides the strip, the scroll must not pick a neighbour: wait for the slide to end (scrollend), at most 1.5 s.
  // (A fixed 650 ms was too short on a busy phone: the end item can't reach the middle, so its neighbour got picked.)
  const aim = () => {
    clearTimeout(aiming);
    aiming = setTimeout(() => (aiming = 0), 1500);
    box.addEventListener('scrollend', () => { clearTimeout(aiming); aiming = setTimeout(() => (aiming = 0), 80); }, { once: true });
  };
  // The strip has no width while its screen is hidden, so it centres itself whenever it gets one.
  const ro = new ResizeObserver(() => {
    if (!box.clientWidth) return;
    center(items.find((el) => el.dataset.v === chosen) || items[0], 'auto');
    settled = true;
  });
  ro.observe(box);
  const onScroll = () => {
    if (!settled || aiming) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const mid = box.scrollLeft + box.clientWidth / 2;
      const near = items.reduce((a, b) => (Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid) < Math.abs(a.offsetLeft + a.offsetWidth / 2 - mid) ? b : a));
      if (near.dataset.v === chosen) return;
      chosen = near.dataset.v;
      pickedAt = Date.now();
      mark();
      onPick(chosen);
    });
  };
  box.addEventListener('scroll', onScroll, { passive: true });
  items.forEach((el) => el.addEventListener('click', () => {
    // a tap on the one already in the middle (not one that just slid there) opens it (Customize)
    if (el.dataset.v === chosen && onTapChosen) { if (Date.now() - pickedAt > 450) onTapChosen(chosen); return; }
    aim(); // the slide to it
    center(el, 'smooth');
    if (el.dataset.v === chosen) return;
    chosen = el.dataset.v;
    mark();
    onPick(chosen);
  }));
  box._stop = () => { ro.disconnect(); box.removeEventListener('scroll', onScroll); clearTimeout(aiming); };
  // picked somewhere else (swiping the big gift in Customize): the strip slides to it too, without picking again
  box._to = (key) => {
    const el = items.find((x) => x.dataset.v === key);
    if (!el || key === chosen) return;
    chosen = key;
    mark();
    aim();
    center(el, 'smooth');
  };
  mark();
}
const chip = (label, style) => h('button', { type: 'button', class: 'chip', style }, label);
const swatch = (label, style, cls = '') => h('button', { type: 'button', class: `swatch ${cls}`, 'aria-label': label, title: label }, h('i', { style }));

// After the occasion, the gift or its style changed: new words, and the new look where it brings one. Another scene
// (a cake becoming a tumpeng) starts from its own colours; the same scene keeps everything picked, except what a
// style or an occasion brings with it (Imlek's red pot and dragon, the ketupat's leaf string). The name and the
// stickers always stay.
function retheme() {
  const before = t;
  t = applyTheme(state.occasion, state.shape, state.family);
  const d = t.decorate, bd = before.decorate;
  if (t.scene !== before.scene) resetDecor(d);
  else for (const k of ['flavor', 'accent', 'pattern', 'topper', 'backdrop']) {
    if (d[k] === bd[k]) continue;
    if (d[k]) state[k] = d[k];
    else if (state[k] === bd[k]) state[k] = fallback[k](d); // leaving the look a style or occasion brought
  }
  if (!d.toppers[state.topper]) state.topper = 'none'; // the age, when the years don't count
  const same = t.scene === before.scene && t.theme === before.theme && ['flavor', 'accent', 'pattern', 'topper', 'backdrop'].every((k) => d[k] === bd[k]) && Object.keys(d.toppers).join() === Object.keys(bd.toppers).join();
  if (same && scene) { // only the style or the words changed: reshape the gift, keep everything else as it is
    scene.setShape(state.shape);
    scene.lightAll(); // a new style rebuilds the items: keep them lit, as they show in Customize (money notes, not buds)
    if (!state.nameTouched) { $('#cakeName').value = d.name(recipientOr()); scene.setName($('#cakeName').value); }
    renderTools();
    renderStickerTray();
    showKindName();
    renderPeeks();
    return;
  }
  const keep = { name: $('#cakeName').value, stickers: scene.stickers.get() };
  buildDecorate();
  if (state.nameTouched) { $('#cakeName').value = keep.name; scene.setName(keep.name); }
  scene.stickers.set(keep.stickers);
  scene.setDots(state.dots);
  renderPeeks();
}

// A new gift, from the carousel on the first screen.
function setFamily(k) {
  if (k === state.family || state.locked) return;
  state.family = k;
  state.shape = styleFor(k);
  // a new gift starts Customize from its first tool, with the tool tabs scrolled back to the start (asked 2026-12-01)
  tool = 'style';
  retheme();
  $('#toolTabs').scrollLeft = 0;
}
// A new style: the Style strip, the peeks, or swiping the big gift in Customize.
function setShape(k) {
  if (k === state.shape) return;
  state.shape = k;
  retheme();
  $('#styles')._to?.(k); // the Style strip follows a swipe on the gift (asked 2026-12-04)
}
function stepShape(dir) {
  const keys = Object.keys(t.decorate.shapes);
  setShape(keys[(keys.indexOf(state.shape) + dir + keys.length) % keys.length]);
  scene.wrap.animate([{ transform: `translateX(${Math.sign(dir) * 70}px)`, opacity: 0.25 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'ease-out' });
}
$('#kindPrev').addEventListener('click', () => stepShape(-1));
$('#kindNext').addEventListener('click', () => stepShape(1));
let swipeFrom = null;
$('#decorCake').addEventListener('pointerdown', (e) => {
  swipeFrom = e.target.closest('.sticker') ? null : e.clientX;
  if (swipeFrom !== null) $('#decorCake').setPointerCapture?.(e.pointerId); // the swipe counts even if it ends outside the gift
});
$('#decorCake').addEventListener('pointerup', (e) => {
  if (swipeFrom === null) return;
  const dx = e.clientX - swipeFrom;
  swipeFrom = null;
  if (Math.abs(dx) > 36) stepShape(dx < 0 ? 1 : -1);
});
$('#decorCake').addEventListener('pointercancel', () => (swipeFrom = null));

function renderDetails() {
  const d = t.decorate;
  wheel($('#accents'), Object.entries(d.accents), state.accent, (k, v) => swatch(v.label, { background: v.color }), (k) => { state.accent = k; scene.setAccent(k); });
  wheel($('#patterns'), forLocal(d.patterns), state.pattern, (k, v) => chip(v.label), (k) => { state.pattern = k; scene.setPattern(k); });
  wheel($('#toppers'), Object.entries(d.toppers), state.topper, (k, v) => chip(v.emoji ? `${v.emoji} ${v.label}` : v.label), (k) => { state.topper = k; scene.setTopper(k, state.age); showAge(); });
  if (d.greens) wheel($('#greens'), Object.entries(d.greens), state.greens, (k, v) => chip(v.label), (k) => { state.greens = k; scene.setGreens?.(k); });
  wheel($('#backdrops'), forLocal(BACKDROPS), state.backdrop, (k, v) => chip(v.label), (k) => { state.backdrop = k; scene.setBackdrop(k); });
  wheel($('#tunes'), Object.entries(TUNES), state.music, (k, v) => chip(v.label), (k) => { state.music = k; if (tuneAc?.state === 'running') startTune(); });
  $('#ageRange').value = state.age;
  showAge();
}
function showAge() {
  $('#ageRow').hidden = !t.decorate.toppers[state.topper]?.age;
  $('#ageVal').textContent = state.age;
}
$('#ageRange').addEventListener('input', (e) => { state.age = Number(e.target.value); showAge(); scene.setTopper(state.topper, state.age); });

// Music plays as soon as it's picked, so you hear what you're choosing. Stops by itself after two rounds.
let tuneAc = null, stopTune = null, tuneTimer = 0;
function unlockAudio() { // browsers only allow sound after a tap
  tuneAc ||= new (window.AudioContext || window.webkitAudioContext)();
  tuneAc.resume().catch(() => {});
}
function stopPreview() {
  stopTune?.();
  stopTune = null;
  clearTimeout(tuneTimer);
  $('#musicPlay').innerHTML = icon.play(16);
}
function startTune() {
  stopPreview();
  const tune = TUNES[state.music];
  if (!tune?.notes) return;
  stopTune = playTune(tuneAc, state.music);
  $('#musicPlay').innerHTML = icon.pause(16);
  tuneTimer = setTimeout(stopPreview, tune.notes.length * tune.beat * 2000);
}
stopPreview();
$('[data-screen="decorate"]').addEventListener('pointerup', unlockAudio);
$('#tunes').addEventListener('click', (e) => {
  unlockAudio();
  if (e.target.closest('[data-v]')?.dataset.v === state.music) startTune(); // already in the middle, so no slide will pick it
});
$('#musicPlay').addEventListener('click', () => {
  if (stopTune) return stopPreview();
  unlockAudio();
  if (!TUNES[state.music]?.notes) return $('#tunes [data-v="party"]').click(); // "No music" has nothing to play: go to the first tune
  startTune();
});

// The tools, one at a time: a strip of icon tabs, the picked tool's row under it. No long page to scroll.
const TOOL_ICONS = { style: 'sparkle', color: 'palette', accent: 'ribbon', pattern: 'pattern', topper: 'crown', greens: 'leaf', text: 'text', stickers: 'sticker', music: 'music', backdrop: 'image', local: 'globe' };
let tool = 'style';
function renderTools() {
  const d = t.decorate;
  const tools = [
    ['style', d.shapeLabel],
    ['color', d.swatchLabel],
    d.accentLabel && ['accent', d.accentLabel],
    // a money or snack bouquet has no petals to pick
    !(t.family === 'bouquet' && isTreat(state.shape)) && ['pattern', d.patternLabel],
    ['topper', d.topperLabel],
    d.greens && ['greens', 'Greens'],
    ['text', d.nameLabel],
    ['stickers', 'Stickers'],
    ['music', 'Music'],
    !d.noBackdrop && ['backdrop', 'Backdrop'],
    !d.noLocal && ['local', 'Local']
  ].filter(Boolean);
  if (!tools.some(([k]) => k === tool)) tool = 'style';
  $('#toolTabs').replaceChildren(...tools.map(([k, label]) => h('button', {
    type: 'button', class: `tool-tab ${k === tool ? 'on' : ''}`, role: 'tab', 'data-tool': k, 'aria-selected': String(k === tool),
    onclick: () => showTool(k), html: `${icon[TOOL_ICONS[k]](22)}<span></span>`
  })));
  $$('#toolTabs .tool-tab').forEach((b, i) => (b.lastChild.textContent = tools[i][1]));
  showTool(tool);
}
function showTool(k) {
  tool = k;
  for (const b of $$('#toolTabs .tool-tab')) { const on = b.dataset.tool === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  for (const p of $$('#decorTools .tool-pane')) p.hidden = p.dataset.tool !== k;
}

// The letters of the name: each choice is written in its own font.
function renderFonts() {
  wheel($('#fonts'), Object.entries(NAME_FONTS), state.font, (k, f) => { const b = chip(f.label, f.css); b.classList.add('font-chip'); return b; },
    (k) => { state.font = k; scene.setFont(k); });
}

function renderSwatches() {
  const d = t.decorate;
  wheel($('#styles'), Object.entries(d.shapes), state.shape, (k, v) => chip(v.label), (k) => setShape(k));
  wheel($('#flavors'), Object.entries(d.swatches), state.flavor, (k, f) => swatch(f.label, d.swatch(f)), (k) => { state.flavor = k; scene.setFlavor(k); });
}

// ---------- stickers ----------
function renderStickerTray() {
  const tray = $('#stickerTray');
  tray.textContent = '';
  const own = LOCALES[localKey(state.local)].stickers;
  const all = [...own, ...t.decorate.stickers.filter((e) => !own.includes(e))];
  all.forEach((emoji, i) => {
    if (own.length && i === own.length) tray.append(h('i', { class: 'sticker-sep', 'aria-hidden': 'true' }));
    const btn = h('button', { type: 'button', class: 'sticker-btn', 'aria-label': `Add sticker ${emoji}`, onclick: () => { if (!dragged) addSticker(emoji); dragged = false; } }, emoji);
    dragFromTray(btn, emoji);
    tray.append(btn);
  });
}

// Slide a sticker up out of the tray and drop it on the gift, exactly where it should go.
let dragged = false;
function dragFromTray(btn, emoji) {
  let start = null, ghost = null;
  const place = (e) => { ghost.style.left = `${e.clientX}px`; ghost.style.top = `${e.clientY}px`; };
  btn.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; dragged = false; });
  btn.addEventListener('pointermove', (e) => {
    if (!start) return;
    const up = start.y - e.clientY;
    if (!ghost && up > 12 && up > Math.abs(e.clientX - start.x)) {
      btn.setPointerCapture?.(e.pointerId);
      ghost = h('div', { class: 'sticker-ghost' }, emoji);
      document.body.append(ghost);
      dragged = true;
    }
    if (ghost) place(e);
  });
  const end = (e) => {
    start = null;
    if (!ghost) return;
    ghost.remove();
    ghost = null;
    const r = scene.stage.getBoundingClientRect();
    if (e.type === 'pointerup' && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) {
      const p = scene.toStage(e);
      addSticker(emoji, p.x, p.y);
    }
  };
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointercancel', end);
}

function addSticker(emoji, atX, atY) {
  const list = scene.stickers.get();
  if (list.length >= MAX_STICKERS) return toast(`Up to ${MAX_STICKERS} stickers`);
  // Land near the middle of the scene, a little apart from the last one.
  const { w, h: hgt } = scene.size;
  const x = Math.round(atX ?? w / 2 + (Math.random() - 0.5) * 160);
  const y = Math.round(atY ?? hgt * 0.6 + (Math.random() - 0.5) * 90);
  list.push([emoji, x, y]);
  state.sel = list.length - 1;
  scene.stickers.set(list);
}

function selectSticker(i) {
  if (state.sel === i) return;
  state.sel = i;
  scene.stickers.render();
}

// Called after every render: drag to move, tap to select (selected shows × to remove).
function wireStickers() {
  const st = scene.stickers;
  const { w, h: hgt } = scene.size;
  const clamp = (v, max) => Math.max(24, Math.min(max - 24, Math.round(v))); // keeps the × on screen
  for (const el of st.layer.children) {
    const i = Number(el.dataset.i);
    if (i === state.sel) {
      el.classList.add('sel');
      el.append(h('button', { type: 'button', class: 'x', 'aria-label': 'Remove sticker',
        onpointerdown: (e) => e.stopPropagation(),
        onclick: (e) => { e.stopPropagation(); const l = st.get(); l.splice(i, 1); state.sel = -1; st.set(l); } }, '×'));
    }
    el.addEventListener('pointerdown', (e) => {
      if (e.target !== el) return;
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      const start = scene.toStage(e);
      const list = st.get();
      const [, x0, y0] = list[i];
      let moved = false;
      const pos = (ev) => { const p = scene.toStage(ev); return [clamp(x0 + p.x - start.x, w), clamp(y0 + p.y - start.y, hgt)]; };
      const move = (ev) => {
        const [x, y] = pos(ev);
        if (Math.abs(x - x0) + Math.abs(y - y0) > 4) moved = true;
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
      };
      const up = (ev) => {
        el.removeEventListener('pointermove', move);
        if (moved) [list[i][1], list[i][2]] = pos(ev);
        state.sel = moved || state.sel !== i ? i : -1;
        st.set(list);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up, { once: true });
      el.addEventListener('pointercancel', up, { once: true });
    });
  }
}

$('#cakeName').addEventListener('input', (e) => { state.nameTouched = true; scene.setName(e.target.value); });

// What is kept: the names, the occasion and the whole look (POST / PATCH /api/gifts). An untouched name on the gift is
// the occasion's own words for the recipient typed so far.
function giftBody() {
  const recipient = $('#recipient').value.trim();
  const name = state.nameTouched ? $('#cakeName').value.trim() : t.decorate.name(recipient);
  return {
    recipient,
    organizer: $('#organizer').value.trim(),
    occasion: state.occasion,
    customTitle: state.occasion === 'custom' ? customTitle.trim() : '',
    verifyPin: state.verifyPin,
    cake: { ...decor(name), dots: state.dots, stickers: scene.stickers.get() }
  };
}

// The gift kept in the account while it is made (2026-12-16): null until the first change is saved (see the end of
// this file). `continuing`: "Continue" was tapped, so nothing saves by itself any more. `saveRun`: a save on its way.
let made = null;
let continuing = false;
let saveRun = null;

// "Continue" (2026-12-16, was "Create gift"): the gift, kept since the first change, is made and its friends' page
// opens as "Gift ready". Back from "Gift ready" (?from=ready): Continue goes there again. "Edit design" on the gift's
// page: Save changes, then back to that page.
let saving = false;
async function saveGift() {
  if (saving) return;
  if (!state.created && !(await me())) return askAccount(); // a new gift needs an account
  const editing = Boolean(state.created); // an existing gift (?edit=): from its page, or back from "Gift ready"
  const btn = $('[data-screen="decorate"]:not([hidden])') ? $('#saveDecorBtn') : $('#createBtn');
  const label = btn.querySelector('span') || btn;
  const was = label.textContent;
  const err = $('#createError');
  saving = true;
  continuing = true;
  btn.disabled = true;
  label.textContent = 'Saving…';
  err.hidden = true;
  let leaving = false; // the gift is saved and the next page is loading: the button stays off until this page is gone
  try {
    await saveRun; // a save on its way lands first: it may be the one that makes the gift
    if (!state.nameTouched) $('#cakeName').value = t.decorate.name($('#recipient').value.trim());
    const body = giftBody();
    if (state.created) {
      await api('/api/gifts', { method: 'PATCH', json: { ...body, slug: state.created.slug, key: state.created.manageKey } });
    } else {
      preload(); // the next two pages, fetched while the gift is saved (flow.js)
      if (made) { // kept since the first change: now it is made, and its link takes the name (api/gifts.js)
        const r = await api('/api/gifts', { method: 'PATCH', json: { ...body, slug: made.slug, key: made.manageKey, done: true } });
        state.created = { slug: r.slug || made.slug, manageKey: made.manageKey };
      } else state.created = await api('/api/gifts', { method: 'POST', json: body }); // nothing was saved yet
    }
    // editing: back to the gift's page. New: the friends' page as "Gift ready" (showReady), then the gift's page.
    leaving = true; // a second tap now would save again and send them to another page (2026-12-05)
    if (editing && fromReady) { // back from "Gift ready" (2026-12-11): the changed gift, then "Gift ready" again
      try { sessionStorage.setItem(`vg-new:${state.created.slug}`, JSON.stringify({ recipient: body.recipient, organizer: body.organizer, occasion: body.occasion, customTitle: body.customTitle, cake: body.cake })); } catch { /* read from the server */ }
      return location.replace(`/g/${state.created.slug}`);
    }
    if (editing) return location.replace(`/m/${state.created.slug}?k=${state.created.manageKey}`);
    return showReady(body);
  } catch (e) {
    if (e.status === 401) { forgetMe(); return askAccount(); } // logged out in another tab
    err.textContent = e.message;
    err.hidden = false;
    if (state.created && $('[data-screen="decorate"]:not([hidden])')) toast(e.message);
  } finally {
    if (!leaving) {
      saving = false;
      continuing = false;
      btn.disabled = false;
      label.textContent = was;
    }
  }
}

// ---------- the gift is made: your voice first, or skip ----------
// One page for that (2026-12-05): the friends' page opens as "Gift ready", with the mic that records in place and
// "Skip" (record.js reads vg-new, and vg-ready: it stays "Gift ready" for this tab, also when Back comes to it from
// the gift's page). It takes this page's place in the history (replaceState, or location.replace when the hand-over
// fails), so Back or a reload never makes a second gift.
function showReady(body) {
  try { sessionStorage.removeItem(DRAFT); } catch { /* private mode */ }
  if (localDraft) removeDraft(localDraft); // a draft kept in this browser became this gift
  const { slug, manageKey } = state.created;
  const next = `/m/${slug}?k=${manageKey}`; // the gift's page (no sheet open, 2026-12-09): after the voice, or on Skip
  try {
    sessionStorage.setItem(`vg-back:${slug}`, next);
    sessionStorage.setItem(`vg-ready:${slug}`, '1');
    // what that page needs to draw at once, without asking the server for the gift we just made
    sessionStorage.setItem(`vg-new:${slug}`, JSON.stringify({ recipient: body.recipient, organizer: body.organizer, occasion: body.occasion, customTitle: body.customTitle, cake: body.cake }));
  } catch {
    return location.replace(next); // private mode: no way back from the friends' page, so straight to the gift
  }
  handOver(body, slug).catch(() => location.replace(`/g/${slug}`)); // anything going wrong: that page, loaded the plain way
}

// The same gift stays on screen (2026-12-05, flow.js): this document is not left. The picked gift's scene is lifted
// out of the carousel, the friends' page's sections take this page's place and its script lands the scene in its gift
// slot; from there the gift's page does the same (flow.onLeave, called by record.js leave()).
async function handOver(body, slug) {
  flow.on = true; // this page's own history handling is over (popstate above)
  stopPreview();
  tuneAc?.close().catch(() => {}); // Customize's music preview: no sound of this page plays from here on
  tuneAc = null;
  const sc = kindScenes.find((s) => s.kind[0] === state.family && s.wrap.isConnected);
  if (sc) {
    dressAs(sc, body.cake, body.recipient);
    sc.setCandles(0, { spots: 1 }); // the sample candles go out: this is the real gift now, with no voice yet
    lift(sc);
  } // no scene to carry: the next page draws its own in the same place
  await swapTo(`/g/${slug}`);
  flow.onLeave = async (url) => {
    try {
      await swapTo(url); // takes "Gift ready"'s place (2026-12-10): Back from the gift's page goes home, not round in a loop
      await import('/assets/manage.js');
    } catch { location.replace(url); }
  };
  await import('/assets/record.js');
}
// The carousel's copy of the picked gift becomes exactly the gift that was saved. It nearly always is already; a gift
// slid to after decorating another one shows its own defaults (miniScene) and has no stickers yet.
function dressAs(sc, cake, recipient) {
  const was = sc.cake || {};
  const set = { shape: 'setShape', flavor: 'setFlavor', accent: 'setAccent', pattern: 'setPattern', greens: 'setGreens', backdrop: 'setBackdrop', local: 'setLocal', font: 'setFont' };
  for (const [k, fn] of Object.entries(set)) if (was[k] !== cake[k]) sc[fn]?.(cake[k]);
  if (was.topper !== cake.topper || was.age !== cake.age) sc.setTopper?.(cake.topper, cake.age);
  if (JSON.stringify(was.dots || []) !== JSON.stringify(cake.dots || [])) sc.setDots?.(cake.dots);
  if (JSON.stringify(was.stickers || []) !== JSON.stringify(cake.stickers || [])) sc.stickers?.set(cake.stickers);
  sc.setName?.(cake.name);
  sc.setNames?.(recipient);
}

// ---------- account (only when logged out) ----------
// Log in (Google), then back to step 2, which creates the gift.
function askAccount() {
  $('#accountLead').textContent = 'Log in to keep it. You’ll find its dashboard on any phone you log in on.';
  $('#accountBox').replaceChildren(loginBox({
    onDone: () => {
      window.addEventListener('popstate', () => saveGift(), { once: true });
      history.back();
    }
  }));
  go('account');
}

setOccasion(state.occasion);

// /new?edit=slug&k=key: "Edit design" on the gift's page; with &from=ready: back from "Gift ready"
const editSlug = params.get('edit');
const editKey = params.get('k');
// came back from "Gift ready" (record.js): the whole Make a gift screen, not only Customize, and Continue returns there
const fromReady = params.get('from') === 'ready';
// /new?draft=<slug>&k=<key> (2026-12-16): a gift still being made, kept in the account (home's Draft row, a reload).
// /new?draft=<id> alone: a draft kept in this browser before that (drafts.js); its first change moves it to the account.
const draftParam = params.get('draft') || '';
const makingSlug = !editSlug && editKey && draftParam.includes('-') ? draftParam : '';
let localDraft = makingSlug ? '' : draftParam;
const draftUrl = () => `/new?draft=${made.slug}&k=${made.manageKey}`;

// A reload (or the phone loading the tab again) before anything was saved keeps what was chosen so far: noted for the
// tab when the page goes, and put back here. Not for an edit, not once the gift is kept, and a template link
// (?gift= / ?occasion=) wins.
const DRAFT = 'vg-draft:new';
const snapshot = () => ({ occasion: state.occasion, customTitle, family: state.family, shape: state.shape, giftPicked: state.giftPicked,
  nameTouched: state.nameTouched, recipient: $('#recipient').value, organizer: $('#organizer').value, age: state.age, local: state.local,
  cake: { ...decor($('#cakeName').value), stickers: scene.stickers.get() } });
window.addEventListener('pagehide', () => {
  if (editSlug || makingSlug || made || state.created || flow.on || !scene) return;
  try { sessionStorage.setItem(DRAFT, JSON.stringify({ ...snapshot(), draftId: localDraft })); } catch { /* private mode */ }
});

if (!editSlug && !makingSlug && !params.get('gift') && !params.get('occasion')) try {
  // a draft kept in this browser (home's list), else what this tab had before a reload
  const kept = localDraft ? getDraft(localDraft) : null;
  if (localDraft && !kept) { localDraft = ''; history.replaceState(history.state, '', '/new'); toast('That draft is gone.'); }
  const d = kept ? kept.data : JSON.parse(sessionStorage.getItem(DRAFT) || 'null');
  if (!kept && d?.draftId) localDraft = d.draftId;
  if (d && OCCASIONS[d.occasion] && GIFT_INFO[d.family]) {
    Object.assign(state, { family: d.family, shape: d.shape, giftPicked: Boolean(d.giftPicked) });
    customTitle = d.customTitle || '';
    $('#customTitle').value = customTitle;
    setOccasion(d.occasion);
    $('#recipient').value = d.recipient || '';
    if (d.organizer) $('#organizer').value = d.organizer;
    for (const k of ['flavor', 'font', 'accent', 'pattern', 'topper', 'greens', 'backdrop', 'music']) if (d.cake?.[k]) state[k] = d.cake[k];
    if (d.local) state.local = localKey(d.local);
    if (d.age) state.age = d.age;
    if (!NAME_FONTS[state.font]) state.font = DEFAULT_FONT;
    buildDecorate();
    if (d.nameTouched && d.cake?.name) { state.nameTouched = true; $('#cakeName').value = d.cake.name; scene.setName(d.cake.name); }
    if (Array.isArray(d.cake?.stickers)) scene.stickers.set(d.cake.stickers);
    renderCarousel();
    if (reloadedIn) { showScreen('decorate'); renderPeeks(); }
  } else if (reloadedIn) history.replaceState({ screen: 'who' }, '');
} catch { if (reloadedIn) history.replaceState({ screen: 'who' }, ''); }

// A gift as it is kept, put back on this page: an edit, or one still being made
function fill(gift, messages) {
  // the gift as it is now (older gifts: their kind read as gift + style); friends' voices lock the gift
  const n = normalize(gift.occasion, gift.cake?.shape, gift.cake?.family);
  Object.assign(state, { family: n.family, shape: n.shape, giftPicked: true, locked: (messages || []).some((m) => !m.demo) });
  customTitle = gift.customTitle || '';
  $('#customTitle').value = customTitle;
  setOccasion(n.occasion);
  $('#recipient').value = gift.recipient || '';
  $('#organizer').value = gift.organizer || $('#organizer').value; // one being made may have no name yet
  if (/^\d{4}$/.test(gift.verifyPin || '')) state.verifyPin = gift.verifyPin;
  if (gift.cake) {
    for (const k of ['flavor', 'font', 'accent', 'pattern', 'topper', 'greens', 'backdrop', 'music']) if (gift.cake[k]) state[k] = gift.cake[k];
    state.local = localKey(gift.cake.local); // older gifts: no country
    if (gift.cake.age) state.age = gift.cake.age;
    if (!NAME_FONTS[state.font]) state.font = DEFAULT_FONT;
    buildDecorate();
    if (gift.cake.name) {
      // only the occasion's own words for this recipient: they still follow the name typed (2026-12-16)
      state.nameTouched = gift.cake.name !== t.decorate.name(gift.recipient || '');
      $('#cakeName').value = gift.cake.name;
      scene.setName(gift.cake.name);
    }
    if (Array.isArray(gift.cake.dots)) { state.dots = gift.cake.dots; scene.setDots(state.dots); }
    if (Array.isArray(gift.cake.stickers)) scene.stickers.set(gift.cake.stickers);
  }
  renderCarousel();
}
const read = (slug) => api(`/api/manage?slug=${encodeURIComponent(slug)}&key=${encodeURIComponent(editKey)}`);
if (editSlug && editKey) {
  read(editSlug).then(({ gift, messages }) => {
    state.created = { slug: gift.slug, manageKey: editKey };
    // from "Gift ready": the second Back goes home (the gift is there, under Draft), never round to "Gift ready" again
    $('#whoBack').href = fromReady ? '/#gifts' : `/m/${gift.slug}?k=${editKey}`;
    if (fromReady) $('#whoBack').dataset.own = '1'; // its own link, not history.back() (common.js)
    fill(gift, messages);
    if (fromReady) return startSaving(); // not sent yet: it saves by itself, and Continue goes back to "Gift ready"
    $('#saveDecorBtn').textContent = 'Save changes';
    $('#createBtn span').textContent = 'Save changes';
    $('#whoPill').textContent = 'Edit gift';
    go('decorate');
  }).catch((e) => {
    // gone (deleted elsewhere, an old link) or not read: never an empty "new gift" under an edit address, where
    // Continue would make a second gift
    toast(e.status === 404 || e.status === 403 ? 'That gift is gone.' : e.message);
    setTimeout(() => location.replace('/#gifts'), 1600);
  });
} else if (makingSlug) {
  read(makingSlug).then(({ gift, messages }) => {
    if (!gift.making) return location.replace(`/m/${gift.slug}?k=${editKey}`); // made already (another tab): its page
    made = { slug: gift.slug, manageKey: editKey };
    fill(gift, messages);
    if (reloadedIn) { showScreen('decorate'); renderPeeks(); }
    startSaving();
  }).catch(() => {
    history.replaceState(history.state, '', '/new');
    toast('That gift is gone.');
    startSaving();
  });
}

// ---------- saved by itself (2026-12-16, asked by Revallo) ----------
// The gift is kept in the account from the first change: no Save button, no draft only on this device. The bar's right
// end says where it stands (Saving… / Saved / Not saved: a tap tries again). Home lists it under Draft and its row opens
// it here again (/new?draft=…) until Continue. Back from "Gift ready" saves the same way; "Edit design" from the gift's
// page does not (Save changes).
const saveEl = $('#saveState');
let loaded = false; // the gift to change is on the page (a kept one is read from the server first)
let touched = false; // nothing saves before the first tap or key: what the page fills in by itself is no change
let lastSaved = null; // the gift as last saved (JSON); null: not looked at yet
let lastFailed = ''; // a save that failed is not sent again by itself until something changes, or "Not saved" is tapped
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { touched = true; }, { capture: true, once: true });
const keptAs = () => made || (fromReady ? state.created : null);
const savesOn = () => loaded && !continuing && !flow.on && Boolean(scene);
function startSaving() {
  loaded = true;
  if (keptAs()) paintSave(saveEl, 'saved');
}
function keptNow() { // the first save made the gift: a reload, or Back and Forward, open it again
  history.replaceState(history.state, '', draftUrl());
  try { sessionStorage.removeItem(DRAFT); } catch { /* private mode */ }
  if (localDraft) { removeDraft(localDraft); localDraft = ''; } // the draft kept in this browser is in the account now
}
function autosave(force = false) {
  if (!savesOn() || saveRun) return;
  const body = giftBody(), json = JSON.stringify(body);
  if (lastSaved === null || !touched) { lastSaved = json; return; }
  if (json === lastSaved || (json === lastFailed && force !== true)) return;
  paintSave(saveEl, 'saving');
  const to = keptAs();
  saveRun = (to
    ? api('/api/gifts', { method: 'PATCH', json: { ...body, slug: to.slug, key: to.manageKey } })
    : api('/api/gifts', { method: 'POST', json: { ...body, draft: true } }).then((r) => { made = { slug: r.slug, manageKey: r.manageKey }; keptNow(); })
  ).then(() => {
    lastSaved = json;
    lastFailed = '';
    paintSave(saveEl, 'saved');
  }, (e) => {
    lastFailed = json;
    paintSave(saveEl, 'failed', e.message);
  }).finally(() => { saveRun = null; });
}
if (!editSlug && !makingSlug) startSaving();
setInterval(autosave, 900);
saveEl.addEventListener('click', () => autosave(true));
// what changed since the last save still goes when the page does (Back, closing the tab)
window.addEventListener('pagehide', () => {
  const to = keptAs();
  if (!to || !savesOn() || lastSaved === null) return;
  const body = giftBody();
  if (JSON.stringify(body) === lastSaved) return;
  fetch('/api/gifts', { method: 'PATCH', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, slug: to.slug, key: to.manageKey }) }).catch(() => {});
});
