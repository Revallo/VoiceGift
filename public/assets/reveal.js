// The recipient's page: the scene lights up (candles / flowers / lanterns) → listen to each voice
// → the finale (blow out the candles / cut the tumpeng / throw your cap / release the lanterns) → keepsake.
import { $, $$, h, api, icon, showScreen, slugFromPath, addStars, toast, colorFor, initials, tone, copyText, openSheet, closeSheet } from './common.js';
import { createScene, applyTheme } from './themes.js';
import { requireLogin } from './auth.js';
import { playTune } from './music.js';
import { ITEM_COLORS, DISH_TYPES, ENVELOPE_TYPES, KRATHONG_TYPES } from './item-options.js';
import { startRecording, micSupported, micErrorHelp, MAX_RECORDING_SEC, clock } from './recorder.js';
import { MOODS, moodOf, playVoice, moodShow } from './voicefx.js';
import { liveAsr } from './live-asr.js';
import { langField, currentLang } from './lang-pick.js';
import { browserTag } from './langs.js';

addStars($('#app'), 26, 55);
if ($('#revLogo')) $('#revLogo').innerHTML = icon.gift(16);
if ($('#verLogo')) $('#verLogo').innerHTML = icon.lock(52);
$$('[data-icon]').forEach((el) => (el.innerHTML = icon[el.dataset.icon]()));

const slug = slugFromPath();
const searchParams = new URLSearchParams(location.search);
const openKey = searchParams.get('k') || '';
// /r/sample (2026-12-05): home's "Hear a sample". Demo recordings only, so no account, key or PIN, and nobody to thank.
const sample = slug === 'sample';
let verifiedAnswer = '';
const NOTES = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];
const el = { eyebrow: $('#eyebrow'), title: $('#title'), sub: $('#sub'), panel: $('#panel'), bottom: $('#bottom') };

let gift, t, first = '', messages = [], friends = [], scene, ac, thanked = false, stopMusic = () => {};
let phase = 'loading';
const buffers = [];
const bufferJobs = [];
const played = new Set();
let current = null;
let queue = [];
let chips = [];
let timers = [];
let nextVoiceTimer = 0;

function setPhase(next) {
  phase = next;
  document.body.dataset.revealPhase = next;
}

const later = (fn, ms) => { const tm = setTimeout(fn, ms); timers.push(tm); return tm; };
const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
const messageColor = (i) => ITEM_COLORS[messages[i]?.flower?.color || messages[i]?.lantern?.color || messages[i]?.item?.color]?.hex || DISH_TYPES[messages[i]?.dish?.type]?.tint || (ENVELOPE_TYPES[messages[i]?.item?.type] || KRATHONG_TYPES[messages[i]?.item?.type])?.tint || colorFor(i);
const fmtDur = (s) => { s = Math.round(s); return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`; };

function header(eyebrow, title, sub, italic = false) {
  el.eyebrow.textContent = sample ? 'Sample gift' : eyebrow; // the capsule says so all the way through
  $('#birthdayEyebrow').textContent = eyebrow;
  el.title.textContent = title;
  if (t?.reveal && title === t.greeting(first)) {
    el.title.replaceChildren(document.createTextNode(t.reveal.salutation), h('em', { class: 'birthday-name' }, `${first}.`));
  }
  el.title.style.fontStyle = italic ? 'italic' : '';
  el.sub.textContent = sub || '';
  el.sub.hidden = !sub;
}
function setPanel(node) { el.panel.textContent = ''; if (node) el.panel.append(node); }
function setBottom(...nodes) { el.bottom.textContent = ''; el.bottom.append(...nodes); }
function btn(label, opts = {}) {
  const b = h('button', { type: 'button', class: 'btn' + (opts.ghost ? ' ghost' : '') + (opts.pulse ? ' pulse' : ''), onclick: opts.onclick });
  if (opts.icon) b.innerHTML = opts.icon;
  b.append(h('span', {}, label));
  return b;
}

// ---------- load: the recipient's link (key) + their 4-digit PIN ----------
async function unlockAndShow(pin = '') {
  const q = new URLSearchParams({ slug });
  if (openKey) q.set('k', openKey);
  if (pin) q.set('pin', pin);
  const data = await api(`/api/reveal?${q.toString()}`);
  gift = data.gift;
  thanked = data.thanked;
  t = applyTheme(gift.occasion, gift.cake?.shape, gift.cake?.family, gift.customTitle);
  first = t.callName(gift.recipient);
  document.title = `A voice gift for ${first}`;
  if ($('#revealAccessBadge')) $('#revealAccessBadge').textContent = sample ? 'Sample' : '✓ PIN';
  if (!scene) scene = createScene($('#cake'), gift);
  showScreen('scene');
  messages = data.messages;
  friends = data.friends || [];
  if (t.reveal) $('#birthdayDedication').textContent = t.reveal.dedication(messages.length);
  if (!messages.length) return showEmpty();
  showReady();
}

const pinBoxes = Array.from(document.querySelectorAll('.pin-digit'));
function syncPinInput() {
  const code = pinBoxes.map((b) => b.value.replace(/\D/g, '')).join('');
  if ($('#verifyPinInput')) $('#verifyPinInput').value = code;
  pinBoxes.forEach((b) => b.classList.toggle('filled', Boolean(b.value)));
  return code;
}

pinBoxes.forEach((box, idx) => {
  box.addEventListener('input', () => {
    const clean = box.value.replace(/\D/g, '').slice(-1);
    box.value = clean;
    const code = syncPinInput();
    if (clean && idx < pinBoxes.length - 1) {
      pinBoxes[idx + 1].focus();
    } else if (code.length === pinBoxes.length) {
      $('#verifyForm')?.requestSubmit();
    }
  });
  box.addEventListener('keydown', (ev) => {
    if (ev.key === 'Backspace' && !box.value && idx > 0) {
      pinBoxes[idx - 1].value = '';
      syncPinInput();
      pinBoxes[idx - 1].focus();
    }
  });
  box.addEventListener('paste', (ev) => {
    const pasted = (ev.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, pinBoxes.length);
    if (!pasted) return;
    ev.preventDefault();
    pasted.split('').forEach((ch, i) => { if (pinBoxes[i]) pinBoxes[i].value = ch; });
    const code = syncPinInput();
    if (code.length === pinBoxes.length) $('#verifyForm')?.requestSubmit();
  });
});

async function load() {
  if (sample) {
    try { return await unlockAndShow(); }
    catch (e) { $('#errorText').textContent = e.message; return showScreen('error'); }
  }
  // The recipient's link carries the key; then they type the 4-digit PIN. Without the key: the link isn't complete.
  if (!openKey) {
    $('#errorText').textContent = 'This link isn’t complete. Ask the person who sent it for the whole link.';
    return showScreen('error');
  }
  if (!(await requireLogin())) return; // the link → log in → the PIN
  let pub;
  try {
    pub = await api(`/api/gift?slug=${encodeURIComponent(slug)}`);
  } catch (e) {
    $('#errorText').textContent = e.status === 404 ? 'This gift link doesn’t exist. Check the link and try again.' : e.message;
    return showScreen('error');
  }
  gift = pub.gift;
  t = applyTheme(gift.occasion, gift.cake?.shape, gift.cake?.family, gift.customTitle);
  first = t.callName(gift.recipient);
  document.title = `Verify PIN for ${first}`;
  if ($('#verifyOrganizer')) $('#verifyOrganizer').textContent = `From ${gift.organizer}`;
  if ($('#verifyCountBadge')) $('#verifyCountBadge').textContent = `${pub.count || 0} secret voice${pub.count === 1 ? '' : 's'}`;
  if ($('#verifyHeroTitle')) $('#verifyHeroTitle').textContent = `For ${first}`;
  if ($('#verifyPinTitle')) {
    $('#verifyPinTitle').textContent = `The PIN from ${gift.organizer}`;
  }
  if ($('#verifyHelp')) $('#verifyHelp').textContent = `No PIN? Ask ${gift.organizer}.`;
  showScreen('verify');
  // A gift sent to this account in the app (home, "For you") brings its PIN along: it is typed in for them and the gift
  // opens. The server still checks the key and the PIN, exactly as when they type it.
  let sentPin = '';
  try { sentPin = sessionStorage.getItem(`vg-pin:${slug}`) || ''; sessionStorage.removeItem(`vg-pin:${slug}`); } catch { /* private mode */ }
  // A reload, a new tab or a restored tab has no copy: the account's own inbox has the PIN of a gift sent to it.
  if (!/^\d{4}$/.test(sentPin)) {
    const { inbox = [] } = await api('/api/account?inbox=1').catch(() => ({}));
    sentPin = inbox.find((n) => n.kind === 'gift' && n.slug === slug && n.k === openKey)?.pin || '';
  }
  if (/^\d{4}$/.test(sentPin)) {
    pinBoxes.forEach((b, i) => { b.value = sentPin[i]; });
    syncPinInput();
    return $('#verifyForm')?.requestSubmit();
  }
  setTimeout(() => {
    if (pinBoxes.every(b => !b.value) && !pinBoxes.includes(document.activeElement)) pinBoxes[0]?.focus();
  }, 80);
}

// The 4th digit opens the gift: there is no button to press.
let checkingPin = false;
$('#verifyForm')?.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const pin = syncPinInput();
  if (checkingPin || pin.length < 4) return;
  checkingPin = true;
  $('#verifyError').hidden = true;
  try {
    verifiedAnswer = pin;
    await unlockAndShow(pin);
  } catch (e) {
    verifiedAnswer = '';
    $('#verifyError').textContent = e.message;
    $('#verifyError').hidden = false;
    pinBoxes.forEach((b) => (b.value = ''));
    syncPinInput();
    const row = $('#pinBoxRow');
    row.classList.remove('shake');
    void row.offsetWidth;
    row.classList.add('shake');
    pinBoxes[0].focus();
  } finally {
    checkingPin = false;
  }
});

function showEmpty() {
  setPhase('empty');
  scene.setCandles(0, { spots: 12 });
  header(t.eyebrow(first), 'No messages yet', 'Nobody has recorded yet. Come back a bit later.');
  setPanel(null);
  setBottom(btn('Check again', { ghost: true, onclick: () => unlockAndShow(verifiedAnswer).catch((e) => toast(e.message)) }));
}

// ---------- it's time ----------
function showReady() {
  setPhase('ready');
  scene.setCandles(messages.length, { colors: messages.map((m, i) => messageColor(i)), styles: messages.map((m) => m.candle), flowers: messages.map((m) => m.flower), lanterns: messages.map((m) => m.lantern), dishes: messages.map((m) => m.dish), items: messages.map((m) => m.item), names: messages.map((m) => m.sender), onTap: (i) => phase === 'cake' && play(i, false) });
  messages.forEach((m, i) => { if (scene.candles[i]) scene.candles[i].dataset.mood = moodOf(m.mood); });
  scene.stage.classList.add('interactive');
  scene.setDim(0.7);
  header(t.eyebrow(first), t.reveal?.readyTitle || 'It’s time!', t.reveal?.readySub || `${t.people(messages.length)} recorded something for you. Turn your sound on.`);
  if (t.reveal) {
    const pile = h('div', { class: 'birthday-facepile', 'aria-hidden': 'true' }, messages.slice(0, 5).map((m, i) =>
      h('span', { class: 'avatar', style: { background: messageColor(i) } }, initials(m.sender))));
    if (messages.length > 5) pile.append(h('span', { class: 'avatar birthday-facepile-more' }, `+${messages.length - 5}`));
    setPanel(h('div', { class: 'birthday-ready-note' }, pile, h('p', {}, t.reveal.readyNote(messages.length))));
    setBottom(btn('Open your gift', { icon: icon.gift(18), onclick: openGift }), h('p', { class: 'birthday-open-hint' }, t.reveal.soundHint));
    return;
  }
  const pile = h('div', { class: 'facepile' });
  for (let i = 0; i < Math.min(messages.length, 12); i++) pile.append(h('i', { 'aria-hidden': 'true' }, '✦'));
  setPanel(h('div', { class: 'row' }, pile));
  setBottom(btn('Open your gift', { pulse: true, icon: icon.gift(18), onclick: openGift }));
}

async function openGift() {
  if (phase !== 'ready') return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return toast('Your browser cannot play this gift. Try Chrome or Safari.');
  setPhase('loading-audio');
  const progress = h('p', { class: 'small muted center', style: { margin: '0' } }, 'Collecting voices…');
  setBottom(h('div', { class: 'loading', style: { flex: '0' } }, h('div', { class: 'spinner' }), progress));
  let resumeTimeout;
  try {
    ac = new AC();
    await Promise.race([
      ac.resume(),
      new Promise((_, reject) => { resumeTimeout = setTimeout(() => reject(new Error('Audio did not start')), 2500); })
    ]);
    if (ac.state !== 'running') throw new Error('Audio is not running');
  } catch {
    ac?.close().catch(() => {});
    showReady();
    return toast('Sound could not start. Tap Open your gift to try again.');
  } finally {
    clearTimeout(resumeTimeout);
  }
  // A bell welcome answers the tap immediately, even while recordings are still loading.
  [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => tone(ac, f, k * 0.14, 0.65, 0.1));
  let done = 0;
  const total = Math.min(messages.length, 40);
  await runLimited(messages.slice(0, total).map((m, i) => () => loadBuffer(i).catch(() => null).finally(() => { done++; progress.textContent = `Collecting voices… ${done} of ${total}`; })), 4);
  startLighting();
}

async function runLimited(jobs, n) {
  const running = new Set();
  for (const job of jobs) {
    const p = job().finally(() => running.delete(p));
    running.add(p);
    if (running.size >= n) await Promise.race(running);
  }
  await Promise.all(running);
}

function loadBuffer(i) {
  if (!bufferJobs[i]) {
    const q = new URLSearchParams({ slug, id: messages[i].id, k: openKey });
    if (verifiedAnswer) q.set('pin', verifiedAnswer);
    bufferJobs[i] = fetch(`/api/audio?${q.toString()}`)
      .then((r) => { if (!r.ok) throw new Error('audio ' + r.status); return r.arrayBuffer(); })
      .then((ab) => new Promise((res, rej) => ac.decodeAudioData(ab, res, rej)))
      .then((b) => (buffers[i] = b));
    bufferJobs[i].catch(() => { bufferJobs[i] = null; });
  }
  return bufferJobs[i];
}

// ---------- the scene lights up, one voice at a time ----------
function startLighting() {
  setPhase('lighting');
  stopMusic();
  scene.setDim(0);
  const n = messages.length;
  const eyebrow = t.eyebrow(first);
  header(eyebrow, t.lightingTitle, t.lightingSub);
  // The room goes dark around the gift, a 3-2-1, then every item lights with its friend's name rising from it.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  scene.wrap.classList.add('cine');
  const countdown = calm ? 0 : 1900;
  if (!calm) [3, 2, 1].forEach((k, j) => later(() => {
    scene.wrap.querySelector('.cine-count')?.remove();
    scene.wrap.append(h('div', { class: 'cine-count', 'aria-hidden': 'true' }, String(k)));
    tone(ac, 659.25, 0, 0.25, 0.05);
    buzz(10);
  }, j * 600));
  later(() => scene.wrap.querySelector('.cine-count')?.remove(), countdown);
  const dots = messages.map(() => h('i', { style: { width: '10px', height: '10px', borderRadius: '50%', background: 'var(--face)', transition: 'background .3s' } }));
  const count = h('p', { class: 'small soft center', style: { margin: '0' } }, t.progress(0, n));
  setBottom(h('div', { class: 'row', style: { justifyContent: 'center', flexWrap: 'wrap', gap: '7px' } }, n <= 40 ? dots : []), count);
  // Each item lights with a chime and the friend's name. No voices yet: they play when the recipient taps an item.
  let at = 300 + countdown;
  messages.forEach((m, i) => {
    at += i === 0 ? 300 : Math.max(170, 700 * Math.pow(0.86, i));
    later(() => {
      scene.light(i);
      if (dots[i]) dots[i].style.background = messageColor(i);
      count.textContent = t.progress(i + 1, n);
      setPanel(h('div', { class: 'caller' },
        h('span', { class: 'avatar', style: { background: messageColor(i) } }, initials(m.sender)),
        h('div', { class: 'shout' }, m.sender)));
      tone(ac, NOTES[i % NOTES.length], 0, 1.1, 0.09);
      if (!calm) nameRise(i, m.sender);
      buzz(12);
    }, at);
  });
  later(() => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => tone(ac, f, k * 0.07, 1.9, 0.06));
    scene.wrap.classList.add('cine-flash');
    buzz([30, 50, 60]);
    header(eyebrow, t.greeting(first), t.gaveLine(n));
  }, at + 700);
  // Let the final lighting chime decay before the selected music begins.
  later(() => { stopMusic = playTune(ac, gift.cake?.music); }, at + 2900);
  later(() => scene.wrap.classList.remove('cine', 'cine-flash'), at + 2600);
  later(enterScene, at + 3200);
}

// A short vibration, where the phone allows it (Android; iPhones ignore it).
const buzz = (pattern) => { try { navigator.vibrate?.(pattern); } catch {} };

// The friend's first name rises out of their item as it lights, with a little burst of light.
function nameRise(i, sender) {
  const item = scene.candles[i];
  if (!item) return;
  const w = scene.wrap.getBoundingClientRect(), r = item.getBoundingClientRect();
  const x = r.left + r.width / 2 - w.left, y = Math.max(58, r.top - w.top + Math.min(r.height, 40) * 0.3); // room above it to rise into
  const burst = h('i', { class: 'cine-burst', 'aria-hidden': 'true', style: { left: `${x}px`, top: `${y}px` } });
  const name = h('span', { class: 'cine-name', 'aria-hidden': 'true', style: { left: `${Math.min(w.width - 40, Math.max(40, x))}px`, top: `${y}px` } }, String(sender || '').split(/\s+/)[0]);
  for (const e of [burst, name]) e.style.setProperty('--c', messageColor(i));
  scene.wrap.append(burst, name);
  setTimeout(() => { burst.remove(); name.remove(); }, 1800);
}

// ---------- listen ----------
function enterScene() {
  setPhase('cake');
  scene.lightAll();
  scene.setBend(0);
  updateHeader();
  setPanel(idlePanel());
  const grid = h('div', { class: 'friends' + (messages.length <= 4 ? ' few' : '') });
  chips = messages.map((m, i) => {
    const chip = h('button', { type: 'button', class: 'friend', 'aria-pressed': 'false', 'aria-label': `Play ${m.sender}'s message`, onclick: () => play(i, false) },
      h('span', { class: 'avatar', style: { background: messageColor(i) } }, initials(m.sender)),
      h('span', {}, m.sender));
    if (played.has(i)) chip.append(h('span', { class: 'tick', html: icon.check() }));
    grid.append(chip);
    return chip;
  });
  const heard = h('p', { class: 'small muted', id: 'heard', role: 'status', style: { margin: '0' } });
  const playAll = btn('Play all', { ghost: true, icon: icon.play(14), onclick: () => {
    const q = messages.map((m, i) => i).filter((i) => !played.has(i));
    queue = q.length ? q : messages.map((m, i) => i);
    play(queue.shift(), true);
  } });
  playAll.id = 'playAllBtn';
  // The sample plays by itself the first time: a guest should hear Mama, Papa and the friends without finding a button.
  if (sample && !played.size) later(() => { if (phase === 'cake' && !current) playAll.click(); }, 900);
  const finaleBtn = btn(t.finaleBtn, { onclick: startFinale });
  finaleBtn.id = 'blowBtn';
  if (t.reveal) {
    const library = h('div', { class: 'birthday-library' },
      h('div', { class: 'birthday-library-head' }, h('b', {}, t.reveal.libraryTitle), h('span', {}, messages.length)), grid);
    const heardTrack = h('div', { class: 'birthday-heard-track', 'aria-hidden': 'true' }, h('i'));
    // Keep the primary actions close to the player even when many friends have recorded.
    setBottom(h('div', { class: 'row listen-actions' }, playAll, finaleBtn), h('div', { class: 'birthday-heard' }, heard, heardTrack), library);
  } else setBottom(grid, heard, h('div', { class: 'row listen-actions' }, playAll, finaleBtn));
  updateHeard();
}

function updateHeader() {
  const all = played.size >= messages.length;
  header(t.reveal?.eyebrow || t.eyebrow(first), t.greeting(first), current?.chain ? 'Playing every voice, one by one.' : all ? t.allHeard : scene.candlePages > 1 ? t.reveal.pagedHint : t.tapHint);
}
function updateHeard() {
  const heard = $('#heard');
  const more = messages.length > 18 ? ' · scroll for everyone' : '';
  if (heard) heard.textContent = (played.size >= messages.length ? `You heard all ${messages.length} voices` : `${played.size} of ${messages.length} voices heard`) + more;
  const track = $('.birthday-heard-track i');
  if (track) track.style.width = `${100 * played.size / Math.max(1, messages.length)}%`;
  const all = played.size >= messages.length;
  $('#blowBtn')?.classList.toggle('pulse', all);
  $('#blowBtn')?.classList.toggle('ghost', !all);
  $('#playAllBtn')?.classList.toggle('ghost', all);
  const label = $('#playAllBtn span');
  if (label) label.textContent = all ? 'Play all again' : played.size ? 'Play the rest' : 'Play all';
}

function idlePanel() {
  if (t.reveal) return h('div', { class: 'panel birthday-idle' },
    h('span', { class: 'birthday-idle-icon', html: icon.wave(24), 'aria-hidden': 'true' }),
    h('div', {}, h('b', {}, t.reveal.idleTitle), h('p', {}, t.reveal.idleSub)));
  const p = h('div', { class: 'panel row' });
  const circle = h('span', { class: 'avatar', style: { background: 'var(--gold-soft)', color: 'var(--gold)' }, html: icon.wave(18) });
  p.append(circle, h('div', {}, h('b', {}, t.idleTitle), h('div', { class: 'small muted' }, 'Their words appear as they speak.')));
  return p;
}

function stopCurrent() {
  clearTimeout(nextVoiceTimer);
  if (!current) return;
  cancelAnimationFrame(current.raf);
  if (current.src) current.src.stop();
  current.endShow?.();
  endRing(current);
  scene.setActive(current.i, false);
  chips[current.i]?.classList.remove('on');
  chips[current.i]?.setAttribute('aria-pressed', 'false');
  current = null;
  document.body.classList.remove('birthday-paused');
  // Birthday pause suspends this page's audio clock so the effect and caption stay in sync.
  if (ac?.state === 'suspended') ac.resume().catch(() => {});
}

// Two rings around the speaking item that grow with the voice (--lvl, set on the item while it plays).
function voiceRing(i) {
  const item = scene.candles[i];
  if (!item) return null;
  const ring = h('i', { class: 'vring', 'aria-hidden': 'true' }, h('i'), h('i'));
  ring.style.setProperty('--c', messageColor(i));
  item.append(ring);
  return ring;
}
function endRing(me) {
  me.ring?.remove();
  me.ring = null;
  scene.candles[me.i]?.style.removeProperty('--lvl');
  try { me.meter?.disconnect(); } catch {}
}

// original: play the recording as it was spoken, without the friend's mood (a mood can make words hard to follow).
async function play(i, chain, { original = false } = {}) {
  if (phase !== 'cake' || i === undefined) return;
  stopCurrent();
  stopMusic(); // A friend's words always have the room to themselves.
  if (!chain) queue = [];
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  const m = messages[i];
  const hasMood = moodOf(m.mood) !== 'normal';
  const mood = original ? 'normal' : m.mood;
  const me = { i, chain, raf: 0, src: null };
  current = me;
  chips.forEach((c, k) => { c.classList.toggle('on', k === i); c.setAttribute('aria-pressed', String(k === i)); });
  scene.setActive(i, true);

  const words = m.words.map((w) => h('span', {}, w.w + ' '));
  const bars = h('div', { class: 'bars' }, ...[0, 1, 2, 3, 4].map(() => h('i', { style: { background: messageColor(i) } })));
  const card = h('div', { class: 'panel' + (t.reveal ? ' birthday-player' : '') },
    h('div', { class: 'who' }, h('span', { class: 'avatar', style: { background: messageColor(i) } }, initials(m.sender)),
      h('div', {}, h('div', { class: 'name' }, m.sender), h('div', { class: 'meta' }, fmtDur(m.durationSec),
        hasMood && !original ? h('span', { class: 'mood-tag', style: { marginLeft: '6px' } }, `${MOODS[moodOf(m.mood)].emoji} ${MOODS[moodOf(m.mood)].label}`) : '',
        hasMood && original ? h('span', { class: 'mood-tag', style: { marginLeft: '6px' } }, '🔊 Original') : '')), bars),
    h('div', { class: 'caption' + (words.length > 40 ? ' long' : '') }, words)); // up to 90 s: a long text scrolls in its own box
  // switch between the friend's mood and their plain voice; starts this voice again from the beginning
  const moodSwitch = hasMood && h('button', {
    type: 'button', class: 'btn ghost sm mood-switch', id: 'moodSwitch',
    'aria-label': original ? `Play ${m.sender}'s message with the ${MOODS[moodOf(m.mood)].label} effect` : `Play ${m.sender}'s original voice, without the effect`,
    onclick: () => play(i, false, { original: !original })
  }, original ? `${MOODS[moodOf(m.mood)].emoji} With ${MOODS[moodOf(m.mood)].label} effect` : '🔊 Original voice');
  let control, progressFill, elapsed, syncControl;
  if (t.reveal) {
    card.prepend(h('div', { class: 'birthday-letter-label' }, t.reveal.letterLabel));
    const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
    progressFill = h('i');
    elapsed = h('span', {}, '0:00');
    control = h('button', { type: 'button', class: 'birthday-play', disabled: true });
    syncControl = (state) => {
      card.dataset.playerState = state;
      const label = { loading: 'Loading', playing: 'Pause', paused: 'Resume', ended: 'Play again', error: 'Try again' }[state];
      control.replaceChildren(h('span', { html: state === 'playing' ? icon.pause(18) : state === 'ended' ? icon.redo(18) : icon.play(18), 'aria-hidden': 'true' }), h('span', {}, label));
      control.setAttribute('aria-label', `${label} ${m.sender}'s message`);
      control.disabled = state === 'loading';
    };
    control.onclick = async () => {
      if (current !== me) return play(i, false, { original });
      const pause = !me.paused;
      control.disabled = true;
      try {
        await (pause ? ac.suspend() : ac.resume());
        if (current !== me) return;
        me.paused = pause;
        if (pause) me.endShow?.pause?.();
        else me.endShow?.resume?.();
        document.body.classList.toggle('birthday-paused', pause);
        syncControl(pause ? 'paused' : 'playing');
      } catch {
        if (current === me) { control.disabled = false; toast('Could not change playback. Try again.'); }
      }
    };
    const transport = h('div', { class: 'birthday-transport' }, control,
      h('div', { class: 'birthday-track' },
        h('div', { class: 'birthday-progress', 'aria-hidden': 'true' }, progressFill),
        h('div', { class: 'birthday-times' }, elapsed, h('span', {}, clock(m.durationSec)))));
    if (messages.length > 1) transport.append(h('button', { type: 'button', class: 'birthday-next', 'aria-label': 'Play next voice', onclick: () => play((i + 1) % messages.length, false) }, h('span', { html: icon.chevronRight(18), 'aria-hidden': 'true' })));
    card.append(transport);
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', `A wish from ${m.sender}`);
    syncControl('loading');
    me.clock = clock;
  }
  if (moodSwitch) card.append(moodSwitch);
  setPanel(card);
  if (t.reveal) card.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  updateHeader();

  let buf = buffers[i];
  if (!buf) {
    try { buf = await loadBuffer(i); } catch { buf = null; }
    if (current !== me) return;
  }
  const finish = () => {
    if (current !== me) return;
    cancelAnimationFrame(me.raf);
    endRing(me);
    words.forEach((w) => { w.className = 'done'; });
    bars.remove();
    me.endShow?.();
    document.body.classList.remove('birthday-paused');
    syncControl?.('ended');
    if (progressFill) { progressFill.style.width = '100%'; elapsed.textContent = me.clock(m.durationSec); }
    played.add(i);
    if (!chips[i].querySelector('.tick')) chips[i].append(h('span', { class: 'tick', html: icon.check() }));
    chips[i].setAttribute('aria-label', `Play ${m.sender}'s message, heard`);
    chips[i].setAttribute('aria-pressed', 'false');
    scene.setActive(i, false);
    scene.candles[i]?.classList.add('active');
    current = null;
    updateHeard();
    if (chain && queue.length) nextVoiceTimer = setTimeout(() => { if (phase === 'cake' && !current) play(queue.shift(), true); }, 600);
    else updateHeader();
  };
  let rate = 1, lead = 0;
  let dur = m.durationSec;
  const startAt = ac.currentTime;
  if (buf) {
    // a meter on the way out: the speaking item pulses with how loud the voice is right now
    me.meter = ac.createAnalyser();
    me.meter.fftSize = 512;
    me.meter.connect(ac.destination);
    me.ring = voiceRing(i);
    // the friend's mood is added here, while playing; the recording itself is unchanged
    me.src = playVoice(ac, buf, mood, { dest: me.meter, onended: finish });
    rate = me.src.rate;
    lead = me.src.lead;
    dur = me.src.duration;
    me.endShow = moodShow(scene.wrap, mood, me.src);
    syncControl?.('playing');
  } else {
    toast('This voice could not be loaded. Showing the words only.');
    if (t.reveal) {
      words.forEach((w) => { w.className = 'done'; });
      bars.remove();
      card.querySelector('.meta').textContent = 'Audio unavailable. You can read the wish or try again.';
      scene.setActive(i, false);
      chips[i].setAttribute('aria-pressed', 'false');
      syncControl('error');
      current = null;
      queue = [];
      updateHeader();
      return; // Reading the text alone does not count as hearing this voice.
    }
    later(finish, dur * 1000);
  }
  const paint = () => {
    const el = (ac.currentTime - startAt - lead) * rate; // seconds into the recording (after the mood's intro)
    if (progressFill) {
      progressFill.style.width = `${100 * Math.max(0, Math.min(1, el / Math.max(0.1, buf.duration)))}%`;
      elapsed.textContent = me.clock(Math.min(buf.duration, el));
    }
    if (me.meter) {
      const d = (me.wave ||= new Float32Array(me.meter.fftSize));
      me.meter.getFloatTimeDomainData(d);
      let sum = 0;
      for (let j = 0; j < d.length; j += 4) sum += d[j] * d[j];
      me.lvl = (me.lvl || 0) * 0.6 + Math.min(1, Math.sqrt(sum / (d.length / 4)) * 5) * 0.4;
      scene.candles[i]?.style.setProperty('--lvl', me.lvl.toFixed(3));
    }
    let k = -1;
    m.words.forEach((w, idx) => { if (w.start <= el) k = idx; });
    words.forEach((w, idx) => { w.className = idx < k ? 'done' : idx === k ? 'now' : ''; });
    // a long text: keep the word being said in view, inside the caption's own box (the page stays where it is)
    if (k !== me.k && words[k]) {
      me.k = k;
      const box = words[k].parentElement;
      if (box.scrollHeight > box.clientHeight + 4) box.scrollTo({ top: Math.max(0, words[k].offsetTop - box.offsetTop - box.clientHeight / 3), behavior: 'smooth' });
    }
    if (el < dur * rate + 3 && current === me) me.raf = requestAnimationFrame(paint);
  };
  me.raf = requestAnimationFrame(paint);
}

// ---------- the finale ----------
function startFinale() {
  stopCurrent();
  stopMusic();
  queue = [];
  clearTimers();
  setPhase('blow');
  setPanel(null);
  header('Last step', t.finaleTitle, t.finaleSub(messages.length), true);
  if (t.scene === 'cake') startBlow();
  else startTap();
}

// Birthday: press and hold, or blow into the phone. Candles go out left to right.
let mic = null;
function startBlow() {
  const order = scene.finaleOrder(messages.length);
  const th = [];
  order.forEach((ci, r) => (th[ci] = 0.1 + (0.85 * r) / Math.max(1, order.length - 1)));

  const ring = h('button', { type: 'button', class: 'holdbtn', 'aria-label': 'Press and hold to blow out the candles' });
  const inner = h('span', { html: icon.wind(30) });
  inner.append(h('span', {}, 'Hold to blow'));
  ring.append(inner);
  const micLine = h('p', { class: 'small muted center', style: { margin: '0' } }, 'Press and hold, or blow into your phone.');
  setBottom(ring, micLine);

  let holding = false, progress = 0, last = performance.now(), out = 0, analyser = null, buf = null;
  const breath = breathSound();
  let breathing = false, lastPuff = 0;
  const down = (e) => { e.preventDefault(); ac.resume().catch(() => {}); holding = true; ring.classList.add('down'); if (e.pointerId !== undefined) ring.setPointerCapture?.(e.pointerId); };
  const up = () => { holding = false; ring.classList.remove('down'); };
  ring.addEventListener('pointerdown', down);
  ring.addEventListener('pointerup', up);
  ring.addEventListener('pointercancel', up);
  ring.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) down(e); });
  ring.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); up(); } });
  ring.addEventListener('blur', up);
  ring.addEventListener('contextmenu', (e) => e.preventDefault());

  if (navigator.mediaDevices?.getUserMedia) {
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then((stream) => {
      if (phase !== 'blow') { stream.getTracks().forEach((tr) => tr.stop()); return; }
      mic = stream;
      const src = ac.createMediaStreamSource(stream);
      analyser = ac.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      buf = new Float32Array(analyser.fftSize);
      micLine.textContent = 'Mic is on. Blow into your phone.';
    }).catch(() => {});
  }

  const step = (ts) => {
    if (phase !== 'blow') return;
    const dt = Math.min(0.12, (ts - last) / 1000); // up to 0.12 s a frame: a slow phone (or a busy 3D cake) still blows out in time
    last = ts;
    let blowing = holding;
    if (analyser) {
      analyser.getFloatTimeDomainData(buf);
      let s = 0;
      for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      if (Math.sqrt(s / buf.length) > (breathing ? 0.2 : 0.12)) blowing = true; // higher while our own breath sound plays, so the mic can't hear itself
    }
    if (blowing) progress = Math.min(1, progress + dt / 1.4);
    scene.setBend(blowing ? 1 : 0.15);
    if (blowing !== breathing) { breathing = blowing; breath.set(blowing); }
    const deg = Math.round(progress * 360);
    ring.style.background = `conic-gradient(var(--gold) ${deg}deg, var(--line) ${deg}deg)`;
    const nowOut = th.filter((x) => progress >= x).length;
    if (nowOut > out) {
      th.forEach((x, ci) => { if (progress >= x) scene.finaleOut(ci); });
      if (ts - lastPuff > 80) { lastPuff = ts; puff(); }
      out = nowOut;
    }
    if (progress >= 1) {
      breath.stop();
      if (!scene.finaleCut) return finishFinale();
      scene.setBend(0);
      header('Last step', t.cutTitle, t.cutSub(messages.length), true);
      setBottom();
      later(() => { scene.finaleCut(); noise(0.25, 1200, 0.35, 300); buzz(25); }, 500);
      return later(finishFinale, 2300);
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Every scene but the cake: one tap, everyone together.
function startTap() {
  const ring = h('button', { type: 'button', class: 'holdbtn', 'aria-label': t.finaleAction, style: { background: 'rgba(255,255,255,0.14)' } });
  const inner = h('span', { html: t.scene === 'bouquet' ? (t.caps ? icon.cap(32) : icon.flower(30)) : t.scene === 'tumpeng' ? KNIFE : t.scene === 'lixi' ? ENVELOPE : t.scene === 'giftbox' ? icon.gift(30) : t.scene === 'xmastree' ? icon.tree(30) : icon.sparkle(30) });
  inner.append(h('span', {}, t.finaleAction));
  ring.append(inner);
  setBottom(ring, h('p', { class: 'small muted center', style: { margin: '0' } }, t.finaleHint));
  ring.addEventListener('click', () => {
    if (phase !== 'blow') return;
    setPhase('finale');
    ring.classList.add('down');
    ring.disabled = true;
    if (t.scene === 'bouquet') {
      throwCaps(t.caps);
      later(finishFinale, 2300);
    } else {
      // tumpeng: the top comes off first (a soft knock), then the dishes hop
      if (scene.finaleStart) { scene.finaleStart(); noise(0.12, 900, 0.5, 200); }
      const first = scene.finaleStart ? 1000 : 150;
      const order = scene.finaleOrder(messages.length);
      const stepMs = Math.min(220, 2600 / Math.max(1, order.length));
      order.forEach((ci, r) => later(() => { scene.finaleOut(ci); tone(ac, NOTES[(r * 2) % NOTES.length], 0, 1.6, 0.035); }, first + r * stepMs));
      later(finishFinale, first + order.length * stepMs + 1800);
    }
  });
}

const ENVELOPE = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M5 7.5q7 5 14 0"/><circle cx="12" cy="14" r="2.5"/></svg>';
const KNIFE = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21l9-9"/><path d="M12 12l7.5-7.5a2.1 2.1 0 0 1 3 3L15 15z"/></svg>';

// The sound of blowing: a soft loop of breath that follows the blowing, and a small puff for each flame.
function breathSound() {
  try {
    const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = b.getChannelData(0);
    for (let j = 0; j < d.length; j++) d[j] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = b;
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 700;
    f.Q.value = 0.6;
    const g = ac.createGain();
    g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(ac.destination);
    src.start();
    return {
      set(on) {
        g.gain.setTargetAtTime(on ? 0.28 : 0, ac.currentTime, on ? 0.06 : 0.14);
        f.frequency.setTargetAtTime(on ? 1300 : 700, ac.currentTime, 0.2);
      },
      stop() {
        g.gain.setTargetAtTime(0, ac.currentTime, 0.08);
        src.stop(ac.currentTime + 0.5);
      }
    };
  } catch {
    return { set() {}, stop() {} };
  }
}
const puff = () => noise(0.18, 2600, 0.45, 300);

function noise(dur, freq, vol, endFreq) {
  try {
    const len = Math.floor(ac.sampleRate * dur);
    const b = ac.createBuffer(1, len, ac.sampleRate);
    const d = b.getChannelData(0);
    for (let j = 0; j < len; j++) d[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / len, 2);
    const s = ac.createBufferSource();
    s.buffer = b;
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, ac.currentTime + dur);
    const g = ac.createGain();
    g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(ac.destination);
    s.start();
  } catch {}
}

function finishFinale() {
  if (mic) { mic.getTracks().forEach((tr) => tr.stop()); mic = null; }
  scene.setBend(0);
  setPhase('done');
  [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => tone(ac, f, k * 0.07, 1.9, 0.07));
  [1046.5, 1318.51, 1567.98, 2093].forEach((f, k) => tone(ac, f, 0.3 + k * 0.09, 0.9, 0.04));
  stopMusic();
  stopMusic = playTune(ac, gift.cake?.music, { loop: false });
  confetti();
  if (t.scene === 'lanterns' && !scene.onRiver?.()) { skyLanterns(); later(() => scene.constellation?.(messages.map((m) => m.sender)), 1600); } // Hội An lanterns stay on the river
  showKeepsake();
}

// ---------- keepsake ----------
const NAMES_SHOWN = 24;
function showKeepsake() {
  const n = messages.length;
  const total = messages.reduce((s, m) => s + (m.durationSec || 0), 0);
  header(t.eyebrow(first), t.greeting(first), t.keepSub(n));
  const card = h('div', { class: 'panel row' + (t.reveal ? ' birthday-keepsake' : ''), style: t.reveal ? {} : { borderStyle: 'dashed', borderColor: 'rgba(246,185,59,0.5)' } },
    h('span', { class: 'avatar', style: { background: 'var(--gold-soft)', color: 'var(--gold)' }, html: icon.gift(18) }),
    h('div', {}, t.reveal ? h('b', { class: 'birthday-keep-title' }, t.reveal.keepTitle) : null,
      h(t.reveal ? 'p' : 'b', {}, `${n} ${n === 1 ? 'voice' : 'voices'} · ${fmtDur(total)}`),
      h('div', { class: 'small muted' }, t.reveal?.keepSub || 'Kept here. Open this link again any time.')));
  setPanel(card);
  const nameChip = (m, i) => h('span', {}, h('i', { style: { background: messageColor(i) } }), m.sender);
  const names = h('div', { class: 'names' }, messages.slice(0, NAMES_SHOWN).map(nameChip));
  if (n > NAMES_SHOWN) {
    const more = h('button', { type: 'button', class: 'more', onclick: () => { more.replaceWith(...messages.slice(NAMES_SHOWN).map((m, k) => nameChip(m, NAMES_SHOWN + k))); } },
      `+${n - NAMES_SHOWN} more ${t.people(2).split(' ')[1]}`);
    names.append(more);
  }
  const save = btn('Save video', { icon: icon.download(16), onclick: () => exportKeepsakeVideo(save) });
  const share = btn('Share', { ghost: true, icon: icon.share(16), onclick: async () => {
    if (navigator.share) { try { await navigator.share({ title: 'My voice gift', url: location.href }); } catch {} }
    else copyText(location.href);
  } });
  const again = btn('Listen again', { ghost: true, icon: icon.redo(15), onclick: () => { scene.reset(); enterScene(); } });
  const thank = btn(thanked ? 'Thank-you sent' : 'Thank everyone', { icon: icon.send(16), onclick: () => openThanks(thank) });
  thank.disabled = thanked;
  save.classList.add('ghost');
  if (thanked) thank.classList.add('ghost');
  if (sample) { // nobody real to thank and nothing of theirs to keep: the way on is their own gift
    const make = h('a', { class: 'btn', href: '/new', id: 'sampleMake' }, h('span', {}, 'Make a gift like this'));
    return setBottom(h('div', { class: 'eyebrow' }, 'With love from'), names, make, again);
  }
  setBottom(h('div', { class: 'eyebrow' }, 'With love from'), names, thank, h('div', { class: 'row even' }, save, share), again);
}

// ---------- thank everyone (2026-12-05): tick friends, give them a voice or a note, send it all once ----------
// The friends with an account in a list; at first everyone without a thank-you yet is ticked. The ticked ones get what is
// made next: a voice (recorded like a friend's voice: the stop button, the time, the level and TWM's live words as they
// speak, then the words checked and fixed) or a written note. Then tick others and give them something else: one voice for
// three of them, another for two, a note for the rest. Send sends what is ready; the others can get theirs later
// (2026-12-07): a friend who has one shows "Sent" and can't be picked again (the server sends each friend one, once).
// What was made stays when the sheet is closed or the page reloads (sessionStorage vg-thanks:<slug>), so a friend marked
// "Voice" stays that way and nothing asks to be recorded or sent again. Voices are training data too (ASR + the corrected words).
const draftKey = () => `vg-thanks:${slug}`;
function loadDraft() {
  try { const d = JSON.parse(sessionStorage.getItem(draftKey()) || 'null'); if (d && d.give && typeof d.give === 'object') return d; } catch {}
  return { give: {}, consent: false };
}
const saveDraft = (d) => { try { sessionStorage.setItem(draftKey(), JSON.stringify(d)); } catch {} };
const dropDraft = () => { try { sessionStorage.removeItem(draftKey()); } catch {} };
const nameList = (list) => (list.length <= 2 ? list.join(' & ') : `${list.slice(0, 2).join(', ')} +${list.length - 2}`);

function openThanks(thankBtn) {
  const box = h('div', { class: 'stack thanks-flow', style: { gap: '12px' } });
  const d = loadDraft();
  const open = () => friends.filter((f) => !f.sent); // still without a thank-you
  const known = new Set(open().map((f) => f.key));
  for (const k of Object.keys(d.give)) if (!known.has(k)) delete d.give[k];
  const st = { sel: new Set(), for: [], rec: null, take: null, audio: null, filter: '', words: null, closed: false, starting: false, lang: currentLang() };
  const lv = { gen: 0, p: null, buf: null, live: null, result: null, why: '', hint: '', sr: null }; // live words (assets/live-asr.js)
  const err = h('p', { class: 'small err', hidden: true });
  const fail = (e) => { err.textContent = e?.message || String(e); err.hidden = false; };
  const q = () => ({ slug, k: openKey, pin: verifiedAnswer });
  const stopAudio = () => { if (st.audio) { st.audio.pause(); URL.revokeObjectURL(st.audio.src); st.audio = null; } };
  const render = (...nodes) => { err.hidden = true; box.replaceChildren(...nodes, err); };
  const nameOf = (k) => friends.find((f) => f.key === k)?.name || '';
  const colorOf = (k) => messageColor(Math.max(0, messages.findIndex((m) => m.id === k)));
  const tickRest = () => { st.sel = new Set(open().filter((f) => !d.give[f.key]).map((f) => f.key)); };
  const back = () => h('button', { type: 'button', class: 'linkbtn small', onclick: () => { stopAudio(); listStep(); } }, '← Back');
  const forLine = () => h('b', { class: 'thanks-for' }, `For ${nameList(st.for.map(nameOf))}`);
  tickRest();

  // after a send: who has one now (r.to = { friendKey: kind }); everyone = the button says so, else the rest can get theirs later
  const after = (r) => {
    for (const f of friends) if (r.to?.[f.key]) f.sent = r.to[f.key];
    for (const k of Object.keys(d.give)) if (r.to?.[k]) delete d.give[k];
    const left = open().length;
    if (r.thanked || !left) {
      dropDraft();
      thanked = true;
      thankBtn.disabled = true;
      thankBtn.classList.add('ghost');
      thankBtn.querySelector('span').textContent = 'Thank-you sent';
    } else saveDraft(d);
    closeSheet();
    const sent = r.sent || 0;
    toast(!sent ? 'Your thank-you is saved' : left ? `Sent to ${sent}. ${left} more can get one later.` : `Your thank-you is on its way to ${sent} ${sent === 1 ? 'friend' : 'friends'}`, 3200);
  };
  const sendIt = async (body, b) => {
    b.disabled = true;
    try { after(await api('/api/reveal', { method: 'POST', json: { ...q(), ...body } })); }
    catch (e) {
      if (e?.status === 409) { // sent from another tab meanwhile: show who has one now
        const r = await api(`/api/reveal?${new URLSearchParams(q())}`).catch(() => null);
        if (r) return after({ sent: 0, thanked: r.thanked, to: Object.fromEntries((r.friends || []).filter((f) => f.sent).map((f) => [f.key, f.sent])) });
      }
      fail(e);
      b.disabled = false;
    }
  };

  // nobody who recorded has an account: a note is all there is (kept on the gift)
  function noFriends() {
    const text = h('textarea', { class: 'input', maxlength: '200', 'aria-label': 'Your thank-you', id: 'thanksText' }, t.thanksText);
    const b = btn('Send', { icon: icon.send(16), onclick: () => sendIt({ text: text.value }, b) });
    b.id = 'thanksSend';
    render(h('p', { class: 'small muted', style: { margin: '0' } }, 'The friends here recorded without an account, so a thank-you can’t reach them. You can still write one.'), text, b);
  }

  // the list: tick friends, then Record or Write for the ticked ones; Send when everyone you want has something
  function listStep() {
    stopAudio();
    if (!friends.length) return noFriends();
    const n = open().length; // the ones a thank-you can still go to
    const rows = h('div', { class: 'thanks-list', role: 'group', 'aria-label': 'Friends' });
    const acts = h('div', { class: 'stack thanks-acts', style: { gap: '8px' } });
    const toggle = h('button', { type: 'button', class: 'linkbtn small', id: 'thanksAll' });
    const row = (fr) => {
      if (fr.sent) { // has one already: shown, never picked again
        return h('div', { class: 'thanks-friend sent', 'aria-disabled': 'true' },
          h('span', { class: 'thanks-tick', html: icon.check(14) }),
          h('span', { class: 'avatar', style: { background: colorOf(fr.key) } }, initials(fr.name)),
          h('span', { class: 'grow' }, fr.name),
          h('span', { class: 'thanks-friend-state' }, h('span', { html: icon.send(13) }), 'Sent'));
      }
      const g = d.give[fr.key], on = st.sel.has(fr.key);
      const b = h('button', { type: 'button', class: 'thanks-friend' + (on ? ' on' : '') + (g ? ' done' : ''), 'aria-pressed': String(on) },
        h('span', { class: 'thanks-tick', html: icon.check(14) }),
        h('span', { class: 'avatar', style: { background: colorOf(fr.key) } }, initials(fr.name)),
        h('span', { class: 'grow' }, fr.name),
        g ? h('span', { class: 'thanks-friend-state' }, h('span', { html: (g.voice ? icon.mic : icon.pen)(13) }), g.voice ? 'Voice' : 'Note') : '');
      b.onclick = () => {
        if (st.sel.has(fr.key)) st.sel.delete(fr.key); else st.sel.add(fr.key);
        b.classList.toggle('on', st.sel.has(fr.key));
        b.setAttribute('aria-pressed', String(st.sel.has(fr.key)));
        drawActs();
      };
      return b;
    };
    // the ones still open first, then the ones that have theirs
    const drawRows = () => rows.replaceChildren(...[...open(), ...friends.filter((f) => f.sent)].filter((fr) => fr.name.toLowerCase().includes(st.filter.trim().toLowerCase())).map(row));
    function drawActs() {
      const sel = st.sel.size, given = Object.keys(d.give).length;
      toggle.textContent = sel === n ? 'Clear' : 'Select all';
      toggle.onclick = () => { st.sel = sel === n ? new Set() : new Set(open().map((f) => f.key)); drawRows(); drawActs(); };
      const rec = btn(sel ? `Record for ${sel}` : 'Record', { icon: icon.mic(16), onclick: recordStep });
      const write = btn('Write', { ghost: true, icon: icon.pen(15), onclick: writeStep });
      rec.id = 'thanksRecord';
      write.id = 'thanksWrite';
      rec.classList.add('grow');
      write.classList.add('grow');
      rec.disabled = write.disabled = !sel;
      const send = btn(given ? `Send to ${given} ${given === 1 ? 'friend' : 'friends'}` : 'Send', { ghost: Boolean(sel) || !given, icon: icon.send(16) });
      send.id = 'thanksSend';
      send.disabled = !given;
      send.onclick = () => {
        const each = {}, notes = {};
        for (const [k, g] of Object.entries(d.give)) { if (g.voice) each[k] = g.voice.id; else if (g.text) notes[k] = g.text; }
        sendIt({ voices: { each }, notes, to: Object.keys(d.give) }, send);
      };
      acts.replaceChildren(h('div', { class: 'row' }, rec, write), send,
        given && given < n && !sel ? h('p', { class: 'small muted center', style: { margin: '0' } }, `${n - given} more can get one later.`) : '');
    }
    drawRows();
    drawActs();
    const search = friends.length > 6 ? h('input', { class: 'input', placeholder: `Find a friend (${friends.length})`, 'aria-label': 'Find a friend', value: st.filter, oninput: (e) => { st.filter = e.target.value; drawRows(); } }) : '';
    const given = Object.keys(d.give).length;
    render(h('div', { class: 'thanks-top' }, h('b', {}, given ? `${given} of ${n} ready` : 'Tick who it’s for'), n > 1 ? toggle : ''),
      search, rows, acts,
      n < new Set(messages.map((m) => m.sender)).size ? h('p', { class: 'small muted', style: { margin: '0' } }, 'Friends who recorded without an account won’t get it.') : '');
  }

  function writeStep() {
    st.for = [...st.sel];
    if (!st.for.length) return;
    const text = h('textarea', { class: 'input', maxlength: '200', 'aria-label': 'Your thank-you', id: 'thanksText' }, t.thanksText);
    const save = btn('Save', { onclick: () => {
      const v = text.value.trim();
      if (!v) return fail(new Error('Write a few words first.'));
      for (const k of st.for) d.give[k] = { text: v };
      saveDraft(d);
      tickRest();
      listStep();
    } });
    save.id = 'thanksSaveNote';
    render(forLine(), text, save, back());
  }

  // ---- record: like a friend's voice (the stop button, the time, the level, the live words) ----
  function recordStep() {
    stopAudio();
    st.for = [...st.sel];
    if (!st.for.length) return listStep();
    st.langEl = langField(); // the language they will speak (any of TWM's, 2026-12-08)
    const consent = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: d.consent }), h('span', {}, 'Save my voice & caption for this thank-you and to improve speech recognition.'));
    const mic = h('button', { type: 'button', class: 'mic-big', id: 'thanksMic', 'aria-label': 'Start recording', html: icon.mic(44) });
    mic.onclick = () => begin(consent.querySelector('input'));
    render(forLine(), st.langEl, consent, mic, h('p', { class: 'center small muted', style: { margin: '0' } }, `Tap to record · up to ${clock(MAX_RECORDING_SEC)}`), back());
  }

  async function begin(tick) {
    if (st.rec || st.starting) return;
    d.consent = tick.checked;
    st.lang = st.langEl?.value || currentLang();
    saveDraft(d);
    if (!d.consent) return fail(new Error('Please tick the box to continue.'));
    if (!micSupported()) return fail(new Error(micErrorHelp()));
    const timer = h('div', { class: 'timer' }, '0:00');
    const bars = Array.from({ length: 28 }, () => h('i'));
    const meter = h('div', { class: 'meter', 'aria-hidden': 'true' }, bars);
    st.words = h('p', { class: 'live-words', 'aria-live': 'polite', hidden: true });
    let bi = 0;
    st.starting = true;
    try {
      // startRecording first: it makes the AudioContext inside the tap (iOS); the live stream is asked for meanwhile
      const recP = startRecording({
        maxSec: MAX_RECORDING_SEC,
        onLevel: (x) => { bars[bi++ % bars.length].style.height = `${Math.round(6 + x * 46)}px`; },
        onTick: (s) => { timer.textContent = clock(Math.min(MAX_RECORDING_SEC, s)); },
        onAutoStop: () => finish(),
        onPcm: (pcm) => { if (lv.live) lv.live.send(pcm); else if (lv.buf && lv.buf.length < 600) lv.buf.push(pcm); }
      });
      openLive();
      try { st.rec = await recP; } catch (e) { stopLive(); throw e; }
      const mine = st.rec;
      lv.p?.then((l) => { if (!l && st.rec === mine) hintStart(); }); // no live words: the browser's own recognition gives the ASR a hint
    } catch (e) {
      return fail(new Error(micErrorHelp(e)));
    } finally {
      st.starting = false;
    }
    if (st.closed) { const r = st.rec; st.rec = null; stopLive(); r?.stop().catch(() => {}); return; }
    const stop = h('button', { type: 'button', class: 'recbtn', id: 'thanksStop', 'aria-label': 'Stop recording', html: icon.stop(34), onclick: () => finish() });
    render(forLine(), h('div', { class: 'rec-inline' }, stop, timer, meter), st.words);
  }

  function openLive() {
    const gen = ++lv.gen;
    Object.assign(lv, { buf: [], live: null, result: null, why: '', hint: '' });
    lv.p = api(`/api/thanks?${new URLSearchParams({ ...q(), consent: '1', live: '1', lang: st.lang })}`, { method: 'POST' })
      .then((r) => {
        if (!r?.url) { lv.why = r?.error || 'no stream: TWM is not set up'; return null; }
        return liveAsr(r.url, { onText: showWords }) || ((lv.why = 'the browser could not open the socket'), null);
      })
      .catch((e) => { lv.why = `no ticket: ${e.message}`; return null; })
      .then((l) => {
        if (gen !== lv.gen) { l?.cancel(); return null; } // recorded again, or closed, meanwhile
        if (l && lv.buf) for (const b of lv.buf) l.send(b);
        lv.buf = null;
        lv.live = l;
        if (l && (st.rec || st.starting) && st.words) {
          st.words.hidden = false;
          st.words.classList.add('waiting');
          st.words.textContent = 'Listening…';
        }
        return l;
      });
  }
  function showWords(saidDone, saying) {
    const el = st.words;
    if (!el || (!saidDone && !saying)) return;
    el.hidden = false;
    el.classList.remove('waiting');
    el.replaceChildren(...(saidDone ? [h('span', {}, saidDone + ' ')] : []), ...(saying ? [h('span', { class: 'now' }, saying)] : []));
    el.scrollTop = el.scrollHeight;
  }
  // the voice is over: TWM's last words, 12 s at most. Not the friends' 5 s when no words showed yet: a short thank-you
  // has no words before Stop (TWM sends a sentence only after it), and giving up then meant TWM recognised the WAV all
  // over again, slower (2026-12-07: over a minute, then nothing). Not done in 12 s: the words so far, the same task.
  async function endLive() {
    const l = await (lv.p || null);
    lv.p = null;
    lv.live = null;
    lv.result = l ? await l.finish(12000).catch(() => null) : null;
  }
  function stopLive() {
    lv.gen++;
    const p = lv.p;
    lv.p = null;
    lv.live?.cancel();
    lv.live = null;
    lv.buf = null;
    p?.then((l) => l?.cancel());
  }
  function hintStart() {
    try {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) return;
      lv.sr = new SR();
      lv.sr.lang = browserTag(st.lang);
      lv.sr.continuous = true;
      lv.sr.interimResults = true;
      lv.sr.onresult = (ev) => {
        let txt = '';
        for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript + ' ';
        if (txt.trim()) lv.hint = txt.trim();
      };
      lv.sr.onerror = () => {};
      lv.sr.start();
    } catch {}
  }

  async function finish() {
    if (!st.rec) return;
    const r = st.rec;
    st.rec = null;
    if (lv.sr) { try { lv.sr.stop(); } catch {} lv.sr = null; }
    const take = await r.stop();
    if (take.durationSec < 1) { stopLive(); recordStep(); return fail(new Error('That was too short. Please record again.')); }
    // the words stay on screen under the loader while TWM finishes them
    render(forLine(), h('div', { class: 'rec-wait' }, h('div', { class: 'spinner' }), h('p', {}, 'Writing it down')), st.words || '');
    await endLive();
    if (st.closed) return;
    try {
      const qs = new URLSearchParams({ ...q(), consent: '1', lang: st.lang });
      if (lv.result?.taskId) {
        qs.set('liveTask', lv.result.taskId);
        if (lv.result.text) qs.set('liveText', lv.result.text.slice(0, 2000));
        if (!lv.result.complete) qs.set('livePart', '1');
      }
      else if (lv.hint) qs.set('hint', lv.hint.slice(0, 300));
      const why = lv.result?.note || lv.why; // how the live words went, for /admin/asr
      if (why) qs.set('liveNote', why.slice(0, 300));
      const res = await api(`/api/thanks?${qs}`, { method: 'POST', body: take.wav });
      st.take = { ...res, wav: take.wav };
      checkStep();
    } catch (e) { recordStep(); fail(e); }
  }

  // right after: listen, fix the words, then Save gives this voice to the ticked friends
  function checkStep() {
    const text = h('textarea', { class: 'input', maxlength: '2000', 'aria-label': 'Your words', id: 'thanksWords', placeholder: 'Type what you said' }, st.take.asrText || '');
    const play = h('button', { type: 'button', class: 'seen-play', 'aria-label': 'Play', html: icon.play(16) });
    play.onclick = () => {
      if (st.audio && !st.audio.paused) { st.audio.pause(); return; }
      stopAudio();
      st.audio = new Audio(URL.createObjectURL(st.take.wav));
      st.audio.onplay = () => (play.innerHTML = icon.pause(16));
      st.audio.onpause = st.audio.onended = () => (play.innerHTML = icon.play(16));
      st.audio.play();
    };
    const again = btn('Record again', { ghost: true, icon: icon.redo(15), onclick: () => {
      api('/api/thanks', { method: 'DELETE', json: { ...q(), id: st.take.id, token: st.take.token } }).catch(() => {});
      st.take = null;
      recordStep();
    } });
    again.classList.add('grow');
    const save = btn('Save', { icon: icon.check(16) });
    save.id = 'thanksSave';
    save.classList.add('grow');
    save.onclick = async () => {
      if (!text.value.trim()) return fail(new Error('Please write what you said.'));
      save.disabled = true;
      try {
        await api('/api/thanks', { method: 'PATCH', json: { ...q(), id: st.take.id, token: st.take.token, text: text.value } });
        for (const k of st.for) d.give[k] = { voice: { id: st.take.id, text: text.value.trim() } };
        saveDraft(d);
        st.take = null;
        stopAudio();
        tickRest();
        listStep();
      } catch (e) { fail(e); save.disabled = false; }
    };
    render(forLine(), h('div', { class: 'row' }, play, h('span', { class: 'small muted' }, 'Check your words, fix any that are wrong')),
      text, h('div', { class: 'row' }, again, save));
  }

  listStep();
  openSheet({ title: 'Thank everyone', subtitle: 'They’ll find it when they next open Voice Gift.', content: box, onClose: () => {
    st.closed = true;
    stopAudio();
    const r = st.rec;
    st.rec = null;
    stopLive();
    if (lv.sr) { try { lv.sr.stop(); } catch {} lv.sr = null; }
    if (r) r.stop().catch(() => {});
  } });
}

async function exportKeepsakeVideo(saveBtn) {
  const cv = document.createElement('canvas');
  cv.width = 720;
  cv.height = 900;
  const ctx = cv.getContext('2d');

  const drawFrame = (activeIdx, wordText, progressRatio) => {
    ctx.fillStyle = '#1B1024';
    ctx.fillRect(0, 0, cv.width, cv.height);

    // Party hero card at top
    ctx.fillStyle = '#E0B766';
    ctx.beginPath();
    ctx.roundRect?.(40, 40, cv.width - 80, 140, 28) || ctx.rect(40, 40, cv.width - 80, 140);
    ctx.fill();

    ctx.fillStyle = 'rgba(26,18,8,0.7)';
    ctx.font = '600 15px -apple-system, sans-serif';
    ctx.fillText(t.eyebrow(first).toLowerCase(), 72, 86);

    ctx.fillStyle = '#1A1208';
    ctx.font = '700 40px -apple-system, sans-serif';
    ctx.fillText(t.greeting(first), 72, 138);

    // Stage well preview card
    ctx.fillStyle = '#2A1A35';
    ctx.beginPath();
    ctx.roundRect?.(40, 204, cv.width - 80, 310, 24) || ctx.rect(40, 204, cv.width - 80, 310);
    ctx.fill();

    // Draw glowing voice orbs inside stage well
    const total = Math.min(messages.length, 16);
    for (let i = 0; i < total; i++) {
      const angle = (i / total) * Math.PI * 2;
      const cx = cv.width / 2 + Math.cos(angle) * 140;
      const cy = 360 + Math.sin(angle) * 85;
      ctx.fillStyle = messageColor(i);
      ctx.beginPath();
      ctx.arc(cx, cy, i === activeIdx ? 18 : 10, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active speaker & caption box
    const msg = messages[activeIdx] || messages[0];
    if (msg) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 24px -apple-system, sans-serif';
      ctx.fillText(msg.sender, 56, 575);

      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '400 23px -apple-system, sans-serif';
      const words = String(wordText || msg.text || '').split(/\s+/);
      let line = '', y = 625;
      for (const w of words) {
        if ((line + w).length > 38) {
          ctx.fillText(line.trim(), 56, y);
          line = w + ' ';
          y += 36;
        } else line += w + ' ';
      }
      if (line.trim()) ctx.fillText(line.trim(), 56, y);
    }

    // Progress bar
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(56, 820, cv.width - 112, 6);
    ctx.fillStyle = '#E0B766';
    ctx.fillRect(56, 820, (cv.width - 112) * Math.min(1, Math.max(0, progressRatio)), 6);
  };

  if (typeof MediaRecorder === 'undefined' || !cv.captureStream || !ac) {
    drawFrame(0, messages[0]?.text || '', 1);
    const url = cv.toDataURL('image/png');
    const a = h('a', { href: url, download: `voice-gift-${slug}.png` });
    a.click();
    toast('Saved keepsake card');
    return;
  }

  saveBtn.disabled = true;
  const span = saveBtn.querySelector('span');
  if (span) span.textContent = 'Rendering…';
  try {
    const dest = ac.createMediaStreamDestination();
    const vStream = cv.captureStream(24);
    const combined = new MediaStream([...vStream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '';
    const rec = new MediaRecorder(combined, mime ? { mimeType: mime } : {});
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    const stopped = new Promise((res) => (rec.onstop = res));
    rec.start();

    const clipCount = Math.min(messages.length, 4);
    for (let i = 0; i < clipCount; i++) {
      const buf = buffers[i] || (await loadBuffer(i).catch(() => null));
      const v = buf ? playVoice(ac, buf, messages[i].mood, { dest }) : null;
      const dur = v ? v.lead + Math.min(2.2, v.duration) : 1.5;
      if (v) setTimeout(() => v.stop(), dur * 1000);
      const steps = Math.max(6, Math.round(dur * 15));
      for (let s = 0; s < steps; s++) {
        drawFrame(i, messages[i].text, (i + s / steps) / clipCount);
        await new Promise((r) => setTimeout(r, (dur * 1000) / steps));
      }
    }
    rec.stop();
    await stopped;
    const blob = new Blob(chunks, { type: mime || 'video/webm' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: `voice-gift-${slug}.webm` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Video saved');
  } catch {
    drawFrame(0, messages[0]?.text || '', 1);
    const url = cv.toDataURL('image/png');
    const a = h('a', { href: url, download: `voice-gift-${slug}.png` });
    a.click();
    toast('Saved keepsake card');
  } finally {
    saveBtn.disabled = false;
    if (span) span.textContent = 'Save video';
  }
}

// ---------- effects (confetti, caps, sky lanterns) ----------
let fxTimer;
function effects(nodes, ms) {
  const box = $('#confetti');
  box.hidden = false;
  box.append(...nodes);
  clearTimeout(fxTimer);
  fxTimer = setTimeout(() => { box.hidden = true; box.textContent = ''; }, ms);
}

function confetti() {
  const cols = messages.map((m, i) => messageColor(i)).concat(['#FFFFFF', '#FFFFFF', '#F6B93B']);
  const bits = [];
  for (let j = 0; j < 46; j++) {
    const round = Math.random() < 0.3;
    const dur = 3.2 + Math.random() * 2.6;
    bits.push(h('i', { style: {
      left: `${Math.random() * 100}%`, width: `${round ? 8 : 5 + Math.random() * 4}px`, height: `${round ? 8 : 9 + Math.random() * 7}px`,
      borderRadius: round ? '50%' : '2px', background: cols[j % cols.length],
      animationDuration: `${dur.toFixed(2)}s`, animationDelay: `${(Math.random() * 1.1).toFixed(2)}s`, animationIterationCount: '2'
    } }));
  }
  effects(bits, 13000);
}

// A mortarboard; the tassel takes the friend's colour (palette colours only, never user text).
const capSvg = (c) => `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 22v9c6 5 18 5 24 0v-9l-12 6z" fill="#20264A"/><path d="M24 8 46 18 24 28 2 18z" fill="#2B3263" stroke="#4E5796" stroke-width="1.2"/><path d="M24 18 39 24v10" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/><circle cx="39" cy="36" r="3.2" fill="${c}"/><circle cx="24" cy="18" r="2.2" fill="${c}"/></svg>`;

// A graduation throws caps with the petals; any other bouquet only showers its petals (more of them).
function throwCaps(withCaps = true) {
  $('#confetti').textContent = '';
  noise(0.6, 2400, 0.12);
  const n = Math.min(Math.max(messages.length + 1, 10), 30); // yours + your friends' (a few extra when there are only a few)
  const caps = [];
  for (let j = 0; withCaps && j < n; j++) {
    const cap = h('i', { class: 'cap', html: capSvg(j === 0 ? '#F6B93B' : colorFor(j - 1)), style: {
      left: `${8 + Math.random() * 76}%`, animationDelay: `${(j * 0.035 + Math.random() * 0.12).toFixed(2)}s`,
      width: j === 0 ? '60px' : '46px', height: j === 0 ? '60px' : '46px'
    } });
    cap.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 180)}px`);
    cap.style.setProperty('--up', `${Math.round(window.innerHeight * (0.62 + Math.random() * 0.3))}px`);
    cap.style.setProperty('--spin', `${Math.round((Math.random() - 0.5) * 1000)}deg`);
    caps.push(cap);
  }
  for (let j = 0; j < (withCaps ? 34 : 60); j++) {
    const petal = h('i', { class: 'petal', style: {
      left: `${Math.random() * 100}%`, background: messageColor(j % messages.length),
      animationDelay: `${(0.5 + Math.random() * 1.6).toFixed(2)}s`, animationDuration: `${(3.2 + Math.random() * 2).toFixed(2)}s`
    } });
    petal.style.setProperty('--sway', `${Math.round((Math.random() - 0.5) * 120)}px`);
    caps.push(petal);
  }
  effects(caps, 6500);
}

// Wedding keepsake: the released lanterns keep rising across the whole screen.
function skyLanterns() {
  const lights = [];
  for (let j = 0; j < Math.min(18, messages.length + 6); j++) {
    const c = colorFor(j);
    const s = 0.7 + Math.random() * 0.6;
    const l = h('i', { class: 'sky', style: {
      left: `${4 + Math.random() * 90}%`, width: `${Math.round(16 * s)}px`, height: `${Math.round(22 * s)}px`,
      background: `radial-gradient(ellipse at 50% 60%, rgba(255,255,255,0.8), rgba(255,255,255,0) 65%), ${c}`,
      boxShadow: `0 0 14px 4px ${c}88`, animationDuration: `${(9 + Math.random() * 6).toFixed(1)}s`, animationDelay: `${(Math.random() * 4).toFixed(1)}s`
    } });
    l.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 120)}px`);
    lights.push(l);
  }
  effects(lights, 20000);
}

load();
