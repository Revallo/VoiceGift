import { $, $$, h, api, icon, showScreen, slugFromPath, copyText, toast, initials, colorFor, pageBefore, paintSave } from './common.js';
import { applyTheme, itemCap } from './themes.js';
import { startRecording, micSupported, micErrorHelp, micDenied, micNeedsReload, micState, MAX_RECORDING_SEC, clock } from './recorder.js';
import { requireLogin } from './auth.js';
import { moodsFor, playVoice, moodShow } from './voicefx.js';
import { CANDLES, FLAMES, FLAME_SHAPES, miniCandle, styleCandle } from './cake.js';
import { ITEM_COLORS, FLOWER_TYPES, SNACK_TYPES, ENVELOPE_TYPES, KRATHONG_TYPES, BULB_SHAPES, FIREWORK_TYPES } from './item-options.js';
import { envelopeKey, miniEnvelope } from './lixi.js';
import { krathongKey, miniKrathong } from './krathong.js';
import { bulbKey, miniBulb } from './xmas-tree.js';
import { fireworkKey, miniFirework } from './fireworks.js';
import { DISHES, dishKey, miniDish } from './tumpeng.js';
import { miniFlower, SHAPES as WRAP_SHAPES } from './bouquet.js';
import { snacksFor, snackKey, miniSnack } from './local.js';
import { computeWordDiffs } from './word-diff.js';
import { liveAsr } from './live-asr.js';
import { langField } from './lang-pick.js';
import { browserTag } from './langs.js';
import { flow, giftScene, lift } from './flow.js';

$$('[data-logo]').forEach((el) => (el.innerHTML = icon.gift(15)));
$$('[data-icon]').forEach((el) => (el.innerHTML = icon[el.dataset.icon](18)));
$('#editBadge').innerHTML = `${icon.edit(12)} <span>Edit</span>`;

const slug = slugFromPath();
// the language they will speak (any of TWM's; asked 2026-12-08): goes with the live stream and the upload
const lang = langField();
$('#langSlot').replaceWith(lang);
let gift, t, count = 0, first = '';
let rec = null, recorded = null, sent = null, sentDone = false; // sent = { id, token, asrText, asrTypos, waveform }
let lastCorrections = [];
let speechRec = null, speechHint = '';
// Live words while recording (assets/live-asr.js): the stream (a promise, it is asked for when the mic opens), the audio
// recorded before it is there, and what it heard when the voice ended ({ text, taskId }, sent with the upload)
let liveP = null, liveBuf = null, live = null, liveWhy = '';
// The words card shows right after Stop (2026-12-08), while the voice's words are still being written down: endLive()
// then upload() run under it. `pending` is that voice until the upload has answered: { wav, name, live, why, done,
// gone (recorded again meanwhile), leaving (the page is going away), failed (the upload did not get through: the card
// stays and the button sends the same voice again) }. What lands for a voice that is gone is deleted.
let pending = null;
let tidy = Promise.resolve(); // voices being taken off the gift again: the next upload waits for them (the 3-voices limit)
let autoText = ''; // what the page itself put in the words box (nothing, or the live words so far): anything else is theirs
let liveSoFar = ''; // what the live stream has heard of this voice
// The twist the friend adds after recording (kept when they record again).
let mood = 'normal', candleStyle = { body: 'stripe', flame: 'classic', shape: 'drop' };
let flowerStyle = { type: 'round', color: 'pink' }, lanternStyle = { color: 'gold' }, dishStyle = { type: 'satay' };
// Wedding angpao tree: the envelope design; river lights: the flowers on the floating light (message.item)
let itemStyle = { type: 'red' };
const ITEM_PICKS = {
  lixi: { types: ENVELOPE_TYPES, key: envelopeKey, mini: (k) => miniEnvelope(k, 42) },
  krathong: { types: KRATHONG_TYPES, key: krathongKey, mini: (k) => miniKrathong(k, 44, gift.cake?.shape) },
  // Christmas tree: the bulb's shape here, its colour in a second row (message.item = { type, color })
  xmastree: { types: BULB_SHAPES, key: (_, i) => bulbKey({}, i).type, mini: (k) => miniBulb({ type: k, color: itemStyle.color }, 40), colored: true },
  // Fireworks: the burst here, its colour in a second row (message.item = { type, color })
  fireworks: { types: FIREWORK_TYPES, key: (_, i) => fireworkKey({}, i).type, mini: (k) => miniFirework({ type: k, color: itemStyle.color }, 44), colored: true }
};
const itemPick = () => ITEM_PICKS[t?.scene];

// Leaving with a voice that was never added to the gift: it is deleted.
let left = false; // went on to the gift's page inside this document (leave()): nothing of this page is left to tidy
function dropUnsent() {
  if (left) return;
  stopLive();
  if (pending) pending.leaving = true; // its upload may still land in a page that lives on: it is deleted then (upload())
  if (sent && !sentDone) dropMessage(sent, true);
}
// A page kept by the browser for Back (the back/forward cache) keeps its unsent voice: Back shows the card again and it
// must still work. Never restored, the voice is pruned on the server after 30 minutes (loadMessages).
window.addEventListener('pagehide', (e) => { if (e.persisted) return; dropUnsent(); });
// "Gift ready" loaded again by Back from the gift's page (create.js / manage.js reload it): the gift's page is still the
// next step of this same document, so Forward changes only the address. The page at that address is loaded then.
// (Inside the flow, create.js does it.)
window.addEventListener('popstate', () => { if (!flow.on && !location.pathname.startsWith('/g/')) location.reload(); });

// The organizer's ways out to the gift's page (Skip, the arrow, after Add to the gift). Straight from "Create gift"
// (flow.js) the gift stays on screen and only the panel changes, but only from a clean state: nothing being recorded,
// uploaded or waiting unsent. Otherwise, and on every other visit, the page is replaced as before (so pagehide runs).
function leave(url) {
  if (left) return; // a second tap while the panel fades: the first one is already on its way
  const clean = !rec && !starting && (sentDone || (!sent && block('invite').dataset.stage === 'idle'));
  if (!flow.onLeave || !clean || !topScene) {
    // Back to the gift's page (2026-12-10: this page never stays under it in the history, Back from there goes home).
    // Opened from that page ("Add your voice"), it is the entry before this one: step back to it, it reads the note.
    if (url.startsWith('/m/')) {
      if (pageBefore()?.pathname.startsWith('/m/')) {
        try { if (url.includes('added=1')) sessionStorage.setItem(`vg-added:${slug}`, '1'); } catch { /* private mode */ }
        return history.back();
      }
      return location.replace(url);
    }
    return location.assign(url);
  }
  stopOwn();
  stopLive();
  left = true;
  topScene.stage.classList.remove('interactive');
  lift(topScene);
  flow.onLeave(url);
}

function err(el, msg) { el.textContent = msg || ''; el.hidden = !msg; }

// ---------- One page (2026-12-02): the mic stays on top; the voice, its words and "done" appear under it ----------
const BLOCKS = ['record', 'caption', 'done'];
const block = (name) => $(`[data-screen="${name}"]`);
const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

// Shows one block under the mic (never hides the invite): 'record' turns the mic into the stop button in place,
// 'caption' takes the recorder's place, 'done' makes the words above read-only.
// The frame's stage (CSS shows / hides around it): idle | rec | words | twist | done
const setStage = (s) => { block('invite').dataset.stage = s; };
function showBlock(name, { scroll = true } = {}) {
  for (const n of ['loading', 'error', 'mic']) block(n).hidden = true; // back from "Mic needed"
  block('invite').hidden = false;
  block(name).hidden = false;
  if (name === 'record') setStage('rec');
  if (name === 'caption') $('#liveWords').hidden = true; // the words are in the box now
  if (name === 'done') setStage('done');
  if (name === 'record') {
    lockForm(true); // the name and the consent sent with this voice stay as they are until Record again
    $('#startBtn').hidden = true;
    $('#micHint').hidden = true;
    $('#forPill').classList.add('recording');
  }
  if (name === 'caption') {
    block('record').hidden = true;
    $('#forPill').classList.remove('recording');
  }
  if (name === 'done') {
    $('#captionText').readOnly = true;
    $('#twist').hidden = true;
    $('#sendRow').hidden = true;
    $('#resetAsrBtn').hidden = true;
    $('#diffLine').hidden = true; // the done card repeats the message
    block('caption').classList.add('sent');
  }
  if (scroll) block(name).scrollIntoView({ behavior: smooth(), block: 'nearest' });
}

// The twist: the line under the gift ("How Dimas will see it"). The gift itself is one scene and never changes place.
function showLiveGift(on) {
  $('#sceneBox').hidden = !on;
}

// Back to the mic (Record again, a recording too short, an upload that failed): the blocks under it go.
function resetBlocks() {
  for (const n of BLOCKS) block(n).hidden = true;
  lockForm(false);
  err($('#capError'), '');
  err($('#mockNote'), '');
  block('invite').hidden = false;
  $('#forPill').classList.remove('recording');
  $('#captionText').readOnly = false;
  $('#twist').hidden = false;
  $('#sendRow').hidden = false;
  block('caption').classList.remove('sent');
  setStage('idle');
  showLiveGift(false);
  if (seenScene) stillGift(); // their item leaves the gift with the voice
  $('#liveWords').hidden = true;
  $('#startBtn').hidden = false;
  $('#micHint').hidden = false;
  $('#startBtn').scrollIntoView({ behavior: smooth(), block: 'center' });
  $('#startBtn').focus({ preventScroll: true });
}

// While a voice is being recorded or waits under the mic, the form above can't start another one or change what
// was sent with it (name, consent): idle again only after Record again.
function lockForm(on) {
  for (const el of [$('#name'), $('#consent'), $('#startBtn')]) el.disabled = on;
}
const idle = () => !rec && !starting && !sent && !$('#startBtn').hidden && !$('#startBtn').disabled;

// The Send button's words in a span, so a long name ends in "…" inside the button instead of spilling over Record again.
const sendLabel = (text) => $('#sendBtn').replaceChildren(h('span', {}, text));

let looks = []; // how the other voices' items look (their picks), in order: /api/gift
const looksOf = () => ({ styles: looks.map((l) => l.candle), flowers: looks.map((l) => l.flower), lanterns: looks.map((l) => l.lantern), dishes: looks.map((l) => l.dish), items: looks.map((l) => l.item) });
let mine = 0; // this account's saved voices on this gift (a reload or a later visit says so by the mic)
let organizerBack = ''; // came from the gift's own page: done goes straight back there
async function load() {
  const user = await requireLogin(); // friends log in, then their name is already filled in
  if (!user) return;
  // straight from "Create gift" (create.js showReady): the gift is known already, and this page is its "Gift ready".
  // The note stays until they reach the gift's page (manage.js removes it), so a reload here is still "Gift ready".
  // After that (Back from the gift's page, 2026-12-09) the gift is read from the server, and vg-ready keeps "Gift ready".
  let fresh = null, ready = false;
  try {
    fresh = JSON.parse(sessionStorage.getItem(`vg-new:${slug}`) || 'null');
    ready = Boolean(fresh) || sessionStorage.getItem(`vg-ready:${slug}`) === '1';
  } catch { /* private mode */ }
  if (fresh) gift = { ...fresh, slug };
  else try {
    const data = await api(`/api/gift?slug=${encodeURIComponent(slug)}`);
    gift = data.gift;
    count = data.count;
    looks = data.looks || [];
  } catch (e) {
    $('#errorText').textContent = e.status === 404 ? 'This gift link doesn’t exist. Check the link and try again.' : e.message;
    return showScreen('error');
  }
  t = applyTheme(gift.occasion, gift.cake?.shape, gift.cake?.family, gift.customTitle);
  const defaultColor = Object.keys(ITEM_COLORS)[count % Object.keys(ITEM_COLORS).length];
  flowerStyle = { type: FLOWER_TYPES[gift.cake?.pattern] ? gift.cake.pattern : 'round', color: defaultColor };
  if (treat() === 'snack') flowerStyle.snack = snackKey('', count, gift.cake?.local);
  lanternStyle = { color: defaultColor };
  dishStyle = { type: dishKey('', count) };
  if (itemPick()) itemStyle = t.scene === 'xmastree' ? bulbKey({}, count) : t.scene === 'fireworks' ? fireworkKey({}, count) : { type: itemPick().key('', count) };
  first = t.callName(gift.recipient);
  document.title = t.inviteTitle(first);
  // the capsule says the occasion, the eyebrow who it's for, the title what to do (each once)
  const typed = gift.occasion === 'custom' && gift.customTitle;
  $('#invitedBy').textContent = typed ? gift.customTitle : t.label;
  $('#invitedBy').style.textTransform = typed ? 'none' : '';
  $('#recEyebrow').textContent = `For ${first}`;
  setStage('idle');
  $('#startBtn').innerHTML = icon.mic(48);
  $('#name').value = user.name;
  // came from the gift's own page (its "Record yours"): back goes there, not home (manage.js)
  const back = sessionStorage.getItem(`vg-back:${slug}`);
  organizerBack = back?.startsWith('/m/') ? back : '';
  if (organizerBack) {
    $$('.top-bar a.icon-btn[href="/"]').forEach((a) => { a.href = back; a.setAttribute('aria-label', 'Back to your gift'); });
    const own = $('[data-screen="done"] a.btn[href="/new"]');
    if (own) { own.href = back; own.textContent = 'Back to your gift'; }
  }
  if (ready && organizerBack) { // "Gift ready": the tick and the mic, or skip to the gift's page
    $('#invitedBy').textContent = 'Gift ready';
    $('#invitedBy').style.textTransform = '';
    $('#inviteTitle').replaceChildren('Add your ', h('em', {}, 'voice'));
    // Their voice carries the "From" they typed a moment ago. The box is hidden only when that is their own account's
    // name; another From ("Kelas 9B", "Mama") shows in the box, so they can put their own name on their voice.
    // (Only here: on "Record yours" later the person may be a co-organizer, so the box keeps the account's name.)
    if (gift.organizer) $('#name').value = gift.organizer;
    $('#name').closest('.pill-field').hidden = $('#name').value.trim() === user.name.trim();
    $('#skipLink').href = organizerBack;
    $('#skipFold').hidden = false;
    // The arrow goes home (2026-12-10, asked by Revallo: it went to the gift's page, whose arrow came back here, round
    // in a loop). Skip goes on to the gift's page, which takes this page's place (leave()); the organizer's voice can
    // still be added from there ("Add your voice").
    // 2026-12-11 (asked by Revallo): a gift just created is still a draft, so the arrow goes back to making it
    // (/new?edit=…&from=ready: the choices as they are, still changeable; Save changes comes back here).
    const backKey = new URLSearchParams(organizerBack.split('?')[1] || '').get('k');
    const editUrl = backKey ? `/new?edit=${encodeURIComponent(slug)}&k=${encodeURIComponent(backKey)}&from=ready` : '/#gifts';
    $$('.top-bar a.icon-btn').forEach((a) => { a.href = editUrl; if (backKey) a.dataset.own = '1'; /* always its own link, never history.back() (common.js) */ a.setAttribute('aria-label', backKey ? 'Back to change the gift' : 'Back to your gifts'); });
    // Not saved yet (2026-12-11, asked by Revallo): the gift is under Your gifts only once they save it here, open
    // its page (Skip) or put a voice on it.
    let unsaved = false;
    try { unsaved = sessionStorage.getItem(`vg-unsaved:${slug}`) === '1'; } catch { /* private mode */ }
    const saveEl = $('#saveState');
    if (saveEl && backKey) {
      saveEl.hidden = false;
      if ($('#barSpare')) $('#barSpare').hidden = true;
      paintSave(saveEl, !unsaved);
      saveEl.addEventListener('click', async () => {
        await api('/api/manage', { method: 'POST', json: { slug, key: backKey, action: 'keep' } }).catch(() => {});
        try { sessionStorage.removeItem(`vg-unsaved:${slug}`); } catch { /* private mode */ }
        paintSave(saveEl, true);
        toast('Saved. It is under Your gifts.');
      });
    }
    // the editor takes this page's place in the history, so the phone's Back from there goes on home too
    if (backKey) $$('.top-bar a.icon-btn').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); location.replace(editUrl); }));
    $('#skipLink').addEventListener('click', (e) => { e.preventDefault(); leave($('#skipLink').getAttribute('href')); });
  }
  // a reload or a later visit: say their voice is there already (asked in the background, the page does not wait)
  if (!fresh) api(`/api/message?slug=${encodeURIComponent(slug)}&mine=1`).then((r) => { mine = r.mine || 0; if (mine) syncConsent(); }).catch(() => {});
  block('loading').hidden = true; // the top of the one page; the blocks under it start hidden
  block('invite').hidden = false;
  // loaded again by "Try again" after the microphone was refused (Safari): the name and the tick as they were
  try {
    const back = JSON.parse(sessionStorage.getItem(`vg-mic-retry:${slug}`) || 'null');
    sessionStorage.removeItem(`vg-mic-retry:${slug}`);
    if (back) {
      micReloaded = true;
      if (back.name) $('#name').value = back.name;
      if (back.consent) { $('#consent').checked = true; syncConsent(); }
      toast('Tap the mic to record');
    }
  } catch { /* private mode */ }
  topGift();
}

// The gift: ONE scene for the whole page (2026-12-05; it used to be a small still one, then a second, bigger one for
// the twist). Lit with the voices so far and standing still; the twist puts their own item on it (showSeenScene).
// Straight from "Create gift" it is the very scene picked on /new (giftScene in flow.js), else a new one.
let topScene = null;
function topGift() {
  topScene ||= giftScene($('#topGift'), gift);
  stillGift();
}
function stillGift() {
  if (!topScene) return;
  const host = $('#topGift');
  seenScene = null;
  host.inert = true;
  host.setAttribute('aria-hidden', 'true');
  host.classList.remove('interactive');
  topScene.stage.classList.remove('interactive');
  topScene.setCandles(count, { spots: Math.max(1, count), ...looksOf() }); // nobody yet: the gift stands unlit
  if (count) topScene.lightAll();
}

// ---------- invite → record ----------
$('#inviteForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!idle()) return; // e.g. Enter in the name box while a voice is recorded or waits below
  const name = $('#name').value.trim();
  if (!name) return err($('#inviteError'), 'Please enter your name.');
  if (!$('#consent').checked) { // point at the box instead of only saying so
    const box = $('#consent').closest('.check');
    box.classList.remove('nudge');
    void box.offsetWidth;
    box.classList.add('nudge');
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return err($('#inviteError'), 'Please tick the box to continue.');
  }
  err($('#inviteError'), '');
  await beginRecording();
});

// The mic waits for the consent box: dim until it's ticked, and the line under it says what to do.
function syncConsent() {
  const ok = $('#consent').checked;
  $('#startBtn').classList.toggle('waiting', !ok);
  $('#micHint').textContent = !ok ? (mine ? 'Your voice is on the gift. Tick the box to add another' : 'Tick the box first') : mine ? `Your voice is on the gift · add another, up to ${clock(MAX_RECORDING_SEC)}` : `Up to ${clock(MAX_RECORDING_SEC)}`;
  if (ok) { err($('#inviteError'), ''); $('#consent').closest('.check').classList.remove('nudge'); }
}
$('#consent').addEventListener('change', syncConsent);
syncConsent();

// The recording screen: how much of the time is left (1:30, then seconds for the last minute).
function showLeft(s) {
  const left = Math.max(0, MAX_RECORDING_SEC - Math.floor(s));
  $('#recBar').style.width = `${Math.min(100, (s / MAX_RECORDING_SEC) * 100)}%`;
  $('#recLeft').textContent = left >= 60 ? `${clock(left)} left` : left === 1 ? '1 second left' : `${left} seconds left`;
  $('#recLeft').hidden = left > 10; // the time and the bar say it until the end is near
  $('[data-screen="record"]').classList.toggle('ending', left <= 3);
}

const bars = [];
for (let i = 0; i < 28; i++) { const b = h('i'); bars.push(b); $('#meter').append(b); }
let levelIdx = 0;

let starting = false; // between the tap and the mic being open
async function beginRecording() {
  if (rec || starting) return;
  // refused before in this page on Safari / an iPhone: asking again here is refused at once, whatever the settings
  // say now (also after the back arrow on "Mic needed"), so the page is loaded again first
  if (micRefused && micNeedsReload()) return reloadForMic();
  if (!micSupported()) return showMicHelp();
  $('#stopBtn').innerHTML = icon.stop(34);
  $('#timer').textContent = '0:00';
  showLeft(0);
  bars.forEach((b) => (b.style.height = '6px'));
  speechHint = '';
  let autoStopped = false;
  starting = true;
  try {
    // startRecording first: it makes the AudioContext inside the tap (iOS); the live stream is asked for meanwhile
    const recP = startRecording({
      maxSec: MAX_RECORDING_SEC,
      onLevel: (lv) => { bars[levelIdx++ % bars.length].style.height = `${Math.round(6 + lv * 80)}px`; $('#recStage').style.setProperty('--lvl', lv.toFixed(2)); },
      onTick: (s) => { $('#timer').textContent = clock(Math.min(MAX_RECORDING_SEC, s)); showLeft(s); },
      onAutoStop: () => { if (!autoStopped) { autoStopped = true; finishRecording(); } },
      onPcm: (pcm) => { if (live) live.send(pcm); else if (liveBuf && liveBuf.length < 600) liveBuf.push(pcm); }
    });
    openLive();
    try { rec = await recP; } catch (e) { stopLive(); throw e; }
    // Without live words (TWM not set up, or no stream): the browser's own recognition gives the mock ASR a hint
    const mine = rec;
    liveP.then((l) => { if (!l && rec === mine) speechHintStart(); });
  } catch (e) {
    return showMicHelp(e);
  } finally {
    starting = false;
  }
  showBlock('record', { scroll: false }); // in place: the stop button takes the mic's spot, the page does not move
  $('#recStage').classList.add('live');
  liveInView();
}

function speechHintStart() {
  try {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    speechRec = new SR();
    speechRec.lang = browserTag(lang.value);
    speechRec.continuous = true;
    speechRec.interimResults = true;
    speechRec.onresult = (ev) => {
      let txt = '';
      for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript + ' ';
      if (txt.trim()) speechHint = txt.trim();
    };
    speechRec.onerror = () => {};
    speechRec.start();
  } catch {}
}

// ---------- live words (assets/live-asr.js) ----------
let liveGen = 0; // a new stream (or stopLive) makes an older answer void
function openLive() {
  const gen = ++liveGen;
  liveBuf = [];
  live = null;
  liveWhy = '';
  liveSoFar = '';
  const el = $('#liveWords');
  el.hidden = true;
  el.textContent = '';
  liveP = api(`/api/message?${new URLSearchParams({ slug, live: '1', consent: '1', lang: lang.value })}`, { method: 'POST' })
    .then((r) => {
      if (!r?.url) { liveWhy = r?.error || 'no stream: TWM is not set up'; return null; }
      return liveAsr(r.url, { onText: showLiveWords }) || ((liveWhy = 'the browser could not open the socket'), null);
    })
    .catch((e) => { liveWhy = `no ticket: ${e.message}`; return null; })
    .then((l) => {
      if (gen !== liveGen) { l?.cancel(); return null; } // recorded again, or left, meanwhile
      if (l && liveBuf) { for (const b of liveBuf) l.send(b); }
      liveBuf = null;
      live = l;
      if (l && (rec || starting)) {
        el.hidden = false;
        el.classList.add('waiting');
        el.textContent = 'Listening…';
        liveInView();
      }
      return l;
    });
  return liveP;
}
// On a phone the box sits under the meter, below the fold: bring it up (the stop button stays in view).
function liveInView() {
  const el = $('#liveWords');
  if (!el.hidden && !block('record').hidden) requestAnimationFrame(() => el.scrollIntoView({ behavior: smooth(), block: 'nearest' }));
}
function showLiveWords(done, now) {
  const el = $('#liveWords');
  if (!done && !now) return;
  if (el.classList.contains('waiting')) liveInView(); // the first words
  el.classList.remove('waiting');
  el.replaceChildren(...(done ? [h('span', {}, done + ' ')] : []), ...(now ? [h('span', { class: 'now' }, now)] : []));
  el.scrollTop = el.scrollHeight;
  liveSoFar = [done, now].filter(Boolean).join(' ');
  draftWords(liveSoFar); // after Stop the sentences still coming go on into the words box
}
// The voice is over: TWM's last words (a few seconds at most) → what the upload passes on ({ text, taskId, complete, note }).
// Returned, not kept in a shared variable: a voice recorded again meanwhile must not get this one's task.
let ending = null; // the stream whose last words are being waited for (stopLive ends the wait)
async function endLive() {
  // Its own stream only: the ticket may answer after they tapped Record again, and by then `liveP` / `live` are the
  // next voice's (clearing those left that voice without live words and its stream open on TWM).
  const p = liveP;
  liveP = null;
  const l = await p;
  if (live === l) live = null;
  if (!l) return null;
  ending = l;
  // TWM sends whole sentences only, a few seconds late. Words on screen already: wait for the rest (15 s at most).
  // None yet (a short voice, or TWM is slow): 5 s, then the upload recognises the WAV, instead of 15 s of waiting first.
  const res = await l.finish(l.heard() ? 15000 : 5000).catch(() => null);
  if (ending === l) ending = null;
  return res;
}
function stopLive() {
  liveGen++;
  const p = liveP;
  liveP = null;
  live?.cancel();
  live = null;
  liveBuf = null;
  p?.then((l) => l?.cancel());
  ending?.cancel();
  ending = null;
  $('#liveWords').hidden = true;
}

let micRefused = false; // the last try was refused by the site's setting: on Safari only a reload can ask again
let micReloaded = false; // this page was loaded again for the mic (vg-mic-retry)
function showMicHelp(e) {
  micRefused = micDenied(e);
  $('#micHelp').textContent = micErrorHelp(e);
  if (micRefused && micReloaded) {
    // refused again right after that reload: not this page's memory but a setting, most likely the device's (macOS
    // Privacy & Security, the phone's Settings). No more reloads; the device's steps.
    micRefused = false;
    $('#micHelp').textContent = `${micErrorHelp(e, '', 'granted')} If the site itself is not set to Allow yet, set that first.`;
  } else if (micRefused) micState().then((st) => {
    // the browser says the site is allowed, yet the mic was refused: the device blocks the browser; a reload can't help
    if (st !== 'granted') return;
    micRefused = false;
    $('#micHelp').textContent = micErrorHelp(e, '', st);
  });
  $('#pageLink').textContent = location.href.replace(/^https?:\/\//, '');
  const b = $('#copyPage');
  b.innerHTML = icon.copy(14);
  b.append(h('span', {}, 'Copy'));
  b.onclick = () => copyText(location.href);
  showScreen('mic');
}
// Try again. After a refusal on Safari / an iPhone the page is loaded again (the only way it asks again); what was
// filled in stays: the name and the tick come back from this note, and "Gift ready" keeps itself (vg-ready).
function reloadForMic() {
  try { sessionStorage.setItem(`vg-mic-retry:${slug}`, JSON.stringify({ name: $('#name').value, consent: $('#consent').checked })); } catch { /* private mode */ }
  location.reload();
}
$('#retryMic').addEventListener('click', beginRecording);
$('#micBack').addEventListener('click', () => { block('mic').hidden = true; resetBlocks(); });
$('#stopBtn').addEventListener('click', finishRecording);

async function finishRecording() {
  if (!rec) return;
  const r = rec;
  rec = null;
  if (speechRec) { try { speechRec.stop(); } catch {} speechRec = null; }
  recorded = await r.stop();
  if (recorded.durationSec < 1) {
    stopLive();
    resetBlocks();
    return err($('#inviteError'), 'That was too short. Please record again.');
  }
  $('#recStage').classList.remove('live');
  // The words card at once (2026-12-08; it used to be a "Writing it down" screen until the upload had answered):
  // they can listen and type while TWM's last words are waited for and the voice is uploaded, in that order as before.
  const job = (pending = { wav: recorded.wav, name: $('#name').value.trim(), lang: lang.value, gone: false, leaving: false });
  showWords();
  job.done = (async () => {
    job.live = await endLive();
    job.why = job.live?.note || liveWhy; // how the live words went, for /admin/asr
    if (job.gone) return; // recorded again while waiting for TWM: nothing was uploaded
    if (job.leaving) return backToMic(job);
    await tidy; // a voice they just recorded again is off the gift first
    if (job.gone) return;
    await upload(job);
  })();
  await job.done;
}

// The words card for the voice just recorded, before its words are there: the box is empty (or holds what was heard
// live) and can be typed in, the voice plays from the recording itself, and "OK, next" waits for the upload's answer.
function showWords() {
  const ta = $('#captionText');
  ta.value = autoText = '';
  ta.placeholder = 'Writing down what you said…';
  ta.classList.remove('landed');
  block('caption').dataset.words = 'writing';
  $('#seenLabel').textContent = `How ${first} will see it`;
  $('#seenHint').textContent = `Tap your ${count >= itemCap(gift) ? 'star' : t.item} to hear your wish.`;
  if (seenScene) stillGift(); // their item comes with the twist, after the words are checked
  $('#seenAvatar').textContent = initials(pending.name);
  $('#seenAvatar').style.background = itemColor();
  $('#seenName').textContent = pending.name;
  $('#mockNote').hidden = true;
  $('#ownDur').textContent = clock(Math.round(recorded.durationSec));
  $('#againBtn').innerHTML = icon.redo(15);
  $('#againBtn').append(h('span', {}, 'Record again'));
  setupPlayer();
  wordsStep(true);
  showBlock('caption');
  refreshTypoStudio();
  draftWords(liveSoFar);
}

// What the ASR has heard so far goes into the box as a first draft, as long as they have not typed anything themselves.
// (Only ever into the box: asrText is what the server stores from the ASR, never what is in this box.)
function draftWords(text) {
  const ta = $('#captionText');
  if (!pending || pending.gone || ta.value !== autoText || text === autoText) return;
  ta.value = autoText = text;
  refreshTypoStudio();
}

// The upload answered: the ASR's words drop into an untouched box; words they typed meanwhile stay as they are
// (the ASR's are on the message as asrText either way, and Reset puts them in the box).
function landWords() {
  const ta = $('#captionText');
  if (ta.value.trim() === autoText.trim() && ta.value !== sent.asrText) {
    ta.value = sent.asrText;
    if (sent.asrText) { ta.classList.remove('landed'); void ta.offsetWidth; ta.classList.add('landed'); }
  }
  autoText = '';
  ta.placeholder = 'Write exactly what you said…';
  block('caption').dataset.words = 'ready';
  if (!wordsChecked) wordsStep(true); // "OK, next" can be tapped now
  refreshTypoStudio();
  if (paused) pausedHint(); // paused before the words were there: the line under the voice now says they are
}

// The server refused this voice (no voice in it, too short, the limit, logged out): a new recording is needed, so the
// card goes, back to the mic.
function backToMic(job, msg) {
  if (pending === job) pending = null;
  stopOwn();
  resetBlocks();
  err($('#inviteError'), msg);
}

// Takes a voice that was never added off the gift again (keepalive: the page is going away). Never throws.
async function dropMessage(m, keepalive = false) {
  try {
    await fetch('/api/message', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug, id: m.id, token: m.token }), keepalive });
  } catch {}
}

// No connection, or the server failed: nothing is wrong with the voice, it is still here (job.wav) and so is what they
// typed meanwhile. The card stays, says so, and the button sends the same voice again ("Try again", the send button).
// (asrText still only ever comes from the upload's answer: nothing can be saved for this voice until it got through.)
function uploadFailed(job, why) {
  job.failed = true;
  $('#captionText').placeholder = 'Write exactly what you said…';
  block('caption').dataset.words = 'failed';
  wordsStep(true);
  err($('#capError'), `${why} Your voice and your words are still here.`);
}
function retryUpload(job) {
  if (!job.failed || job.gone) return;
  job.failed = false;
  err($('#capError'), '');
  $('#captionText').placeholder = 'Writing down what you said…';
  block('caption').dataset.words = 'writing';
  wordsStep(true);
  job.done = upload(job); // Record again meanwhile waits for it (tidy), as for the first try
}

async function upload(job) {
  let res;
  try {
    const qs = new URLSearchParams({ slug, name: job.name, consent: '1', lang: job.lang });
    if (job.live?.taskId && job.live.complete) { qs.set('liveTask', job.live.taskId); if (job.live.text) qs.set('liveText', job.live.text.slice(0, 2000)); }
    else if (speechHint) qs.set('hint', speechHint);
    if (job.why) qs.set('liveNote', job.why.slice(0, 300));
    res = await api(`/api/message?${qs}`, { method: 'POST', body: job.wav });
  } catch (e) {
    if (job.gone) return;
    if (job.leaving) return backToMic(job);
    if (e.status && e.status < 500) return backToMic(job, e.message);
    return uploadFailed(job, e.status ? 'Something went wrong.' : 'No connection.');
  }
  // Recorded again (or the page left) while it was on its way: this voice is not wanted, so it comes off the gift again.
  if (job.gone || job.leaving) {
    await dropMessage(res, job.leaving);
    if (!job.gone) backToMic(job);
    return;
  }
  sent = {
    id: res.id,
    token: res.token,
    asrText: res.asrText || '',
    asrTypos: Array.isArray(res.asrTypos) ? res.asrTypos : [],
    waveform: Array.isArray(res.waveform) && res.waveform.length ? res.waveform : null
  };
  sentDone = false;
  pending = null;
  landWords();
}

// ---------- ASR Typo Correction Studio ----------
function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasPhrase(text, phrase) {
  if (!phrase) return false;
  const re = new RegExp(`(^|[^a-zA-Z0-9])(${escapeRe(phrase)})(?=$|[^a-zA-Z0-9])`, 'i');
  return re.test(text);
}

function renderDiffList(diffs) {
  return h('ul', { class: 'diff-list' }, ...diffs.map((d) => {
    const text = d.kind === 'add' || !d.from
      ? `+ “${d.to}”`
      : d.kind === 'remove' || !d.to
        ? `− “${d.from}”`
        : `“${d.from}” → “${d.to}”`;
    return h('li', {}, text);
  }));
}

function refreshTypoStudio() {
  // before the upload has answered (`sent`) there are no ASR words to compare with yet: the box and the words to
  // light up are kept in step all the same, so the voice can be played over what they typed
  const cur = $('#captionText').value;
  const typos = sent?.asrTypos || [];
  $('#resetAsrBtn').hidden = !sent || cur.trim() === sent.asrText.trim();
  // the box grows with the words up to about half the screen; a longer text (up to 90 s) scrolls inside it,
  // so the play button stays in view while fixing words
  const ta = $('#captionText');
  const cap = Math.min(Math.round(innerHeight * 0.45), 380);
  ta.style.height = 'auto';
  ta.style.height = `${Math.min(ta.scrollHeight + 2, cap)}px`;
  ta.style.overflowY = ta.scrollHeight + 2 > cap ? 'auto' : 'hidden';

  // The recipient's view: the words as they will light up. Words the ASR probably got wrong are marked; tap to fix.
  const suspectMap = new Map();
  for (const tp of typos) for (const w of tp.wrong.toLowerCase().split(/\s+/)) suspectMap.set(w, tp);
  const box = $('#seenCaption');
  box.textContent = '';
  box.classList.toggle('long', cur.trim().split(/\s+/).length > 40); // a long text scrolls in its own box
  seenWords = cur.trim().split(/\s+/).filter(Boolean).map((word, i) => {
    const clean = word.replace(/^[.,!?""''()]+|[.,!?""''()]+$/g, '').toLowerCase();
    const tp = suspectMap.get(clean) && hasPhrase(cur, suspectMap.get(clean).wrong) ? suspectMap.get(clean) : null;
    const edit = () => editAt(i, tp?.wrong);
    // every word can be tapped: playback pauses there and the box opens with that word picked (2026-11-30)
    const span = h('span', { class: tp ? 'suspect' : 'tap', role: 'button', tabindex: '0', title: 'Fix this word', onclick: edit, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); edit(); } } }, word);
    box.append(span, ' ');
    return span;
  });
  paintSeen(-1);

  // Update live diff feedback line
  const diffs = sent ? computeWordDiffs(sent.asrText, cur) : [];
  lastCorrections = diffs;
  const diffEl = $('#diffLine');
  diffEl.textContent = '';
  diffEl.hidden = !diffs.length;
  if (diffs.length > 0) {
    diffEl.append(
      h('span', { class: 'diff-check', html: icon.check(10, 3.5) }),
      h('div', { class: 'grow' },
        h('span', {}, `Fixed ${diffs.length}:`),
        renderDiffList(diffs)
      )
    );
  }
}

$('#resetAsrBtn').addEventListener('click', () => {
  if (!sent) return;
  $('#captionText').value = sent.asrText;
  refreshTypoStudio();
});

$('#captionText').addEventListener('input', refreshTypoStudio);

// ---------- Play it the way the recipient will hear it ----------
// The words light up while the voice plays (spread evenly over the recording, like the reveal page does).
// Played with Web Audio, so the picked mood is heard exactly as the recipient will hear it.
let ac = null, buffer = null, playing = null, raf = 0, seenWords = [], seenScene = null;
const isCake = () => typeof seenScene?.setCandleStyle === 'function';

// The colour of this friend's item (their avatar wears it).
const itemColor = () => t.scene === 'bouquet' ? ITEM_COLORS[flowerStyle.color].hex : t.scene === 'lanterns' ? ITEM_COLORS[lanternStyle.color].hex : t.scene === 'tumpeng' ? DISHES[dishStyle.type].tint : itemPick()?.colored ? ITEM_COLORS[itemStyle.color].hex : itemPick() ? itemPick().types[itemStyle.type].tint : colorFor(count);

// The gift as the recipient will find it, with this friend's item ready to be tapped: the same scene, now live.
function showSeenScene() {
  const n = count + 1, host = $('#topGift');
  seenScene = topScene;
  host.inert = false;
  host.removeAttribute('aria-hidden');
  host.classList.add('interactive');
  const { styles, flowers, lanterns, dishes, items } = looksOf(), names = [];
  styles[count] = candleStyle;
  flowers[count] = flowerStyle; lanterns[count] = lanternStyle; dishes[count] = dishStyle; items[count] = itemStyle; names[count] = $('#name').value.trim();
  seenScene.setCandles(n, { spots: n, styles, flowers, lanterns, dishes, items, names, onTap: (i) => { if (i === count) $('#playOwn').click(); } });
  seenScene.stage.classList.add('interactive');
  seenScene.lightAll();
  seenScene.setActive(count);
  if (seenScene.candles[count]) seenScene.candles[count].dataset.mood = mood;
}

function paintSeen(k) {
  // k = -1: all shown (not playing); -2: the intro is playing, no word yet
  seenWords.forEach((w, i) => w.classList.toggle('done', k === -1 || (k >= 0 && i < k)));
  seenWords.forEach((w, i) => w.classList.toggle('now', i === k));
  // a long text: keep the word being said in view inside the box
  const box = $('#seenCaption'), w = seenWords[k];
  if (k >= 0 && w && k !== paintSeen.k && box.scrollHeight > box.clientHeight + 4) {
    box.scrollTo({ top: Math.max(0, w.offsetTop - box.clientHeight / 3), behavior: 'smooth' });
  }
  paintSeen.k = k;
  if (k === -1) box.scrollTop = 0;
}

// Pausing keeps the words as they were (the word reached stays marked, a long text stays scrolled there); tapping a
// word opens the box with it picked, and play goes on from where it stopped (asked 2026-11-30).
let paused = null; // { at: seconds into the recording } while paused
function haltAudio() {
  if (!playing) return null;
  const at = playing.pos();
  playing.stop();
  playing.endShow?.();
  playing = null;
  cancelAnimationFrame(raf);
  seenScene?.setActive(count, false);
  return at;
}
function showPlayButton(resume) {
  $('#playOwn').innerHTML = icon.play(16);
  $('#playOwn').setAttribute('aria-label', resume ? 'Go on listening' : 'Listen and check your words');
}
function stopOwn() {
  haltAudio();
  paused = null;
  paintSeen(-1);
  showPlayButton(false);
  $('#captionEditor').hidden = false;
  $('#seenCaption').hidden = true;
  $('#editHint').textContent = '';
  $('#editHint').hidden = true;
}
function pauseOwn() {
  const at = haltAudio();
  if (at == null) return;
  paused = { at };
  showPlayButton(true);
  pausedHint();
}
// The line under a paused voice says what is on screen: the words to tap, or the box (it stays when the voice was
// played before its words were there), with or without words in it.
function pausedHint() {
  $('#editHint').hidden = false;
  $('#editHint').textContent = !$('#seenCaption').hidden ? 'Paused · tap a word to fix it, or play to go on.'
    : $('#captionText').value.trim() ? 'Paused · fix the words, or play to go on.' : 'Paused · play to go on.';
}
function editAt(i, phrase) {
  if (wordsChecked) wordsStep(true); // back to the words
  const at = haltAudio();
  if (at != null) paused = { at };
  showPlayButton(Boolean(paused));
  $('#captionEditor').hidden = false;
  $('#seenCaption').hidden = true;
  if (paused) {
    $('#editHint').hidden = false;
    $('#editHint').textContent = 'Fix the words, then play to go on from where you stopped.';
  } else {
    $('#editHint').textContent = '';
    $('#editHint').hidden = true;
  }
  const ta = $('#captionText');
  const words = [...ta.value.matchAll(/\S+/g)];
  let from = words[i]?.index ?? -1, len = words[i]?.[0].length || 0;
  if (phrase) { const p = ta.value.toLowerCase().indexOf(phrase.toLowerCase()); if (p >= 0) { from = p; len = phrase.length; } }
  ta.focus();
  if (from >= 0) {
    ta.setSelectionRange(from, from + len);
    // a long text scrolls inside the box: bring the picked word into view
    const line = parseFloat(getComputedStyle(ta).lineHeight) || 24;
    ta.scrollTop = Math.max(0, (ta.value.slice(0, from).length / Math.max(1, ta.value.length)) * ta.scrollHeight - line * 2);
  }
}

// Must be called inside a tap (iOS creates the AudioContext only then).
async function playOwn(resume = false) {
  const from = resume && paused ? paused.at : 0;
  haltAudio();
  paused = null;
  const AC = window.AudioContext || window.webkitAudioContext;
  ac ||= new AC();
  ac.resume().catch(() => {});
  const wav = recorded.wav;
  if (!buffer) {
    try { buffer = await ac.decodeAudioData(await wav.arrayBuffer()); } catch { return toast('Could not play the recording.'); }
    if (recorded.wav !== wav) return; // recorded again meanwhile
  }
  const startAt = ac.currentTime;
  const me = playVoice(ac, buffer, mood, { offset: from, onended: () => { if (playing === me) stopOwn(); } });
  me.pos = () => from + Math.max(0, ac.currentTime - startAt - me.lead) * me.rate; // seconds into the recording
  playing = me;
  me.endShow = moodShow(seenScene?.wrap, mood, me);
  $('#playOwn').innerHTML = icon.pause(16);
  $('#playOwn').setAttribute('aria-label', 'Pause');
  // the words light up in place of the box; with no words yet (still being written down) the box stays
  const has = seenWords.length > 0;
  $('#captionEditor').hidden = has;
  $('#seenCaption').hidden = !has;
  $('#editHint').hidden = !has;
  $('#editHint').textContent = has ? 'Listening · tap a word to fix it.' : '';
  seenScene?.setActive(count, true);
  const paint = () => {
    if (playing !== me) return;
    const n = seenWords.length;
    const pos = ac.currentTime - startAt - me.lead < 0 ? -1 : me.pos() / buffer.duration;
    paintSeen(pos < 0 ? -2 : Math.min(n - 1, Math.floor(pos * n)));
    raf = requestAnimationFrame(paint);
  };
  raf = requestAnimationFrame(paint);
}

function setupPlayer() {
  stopOwn();
  buffer = null;
  $('#playOwn').innerHTML = icon.play(16);
  paused = null;
  $('#playOwn').onclick = () => (playing ? pauseOwn() : playOwn(true));
}

// ---------- the twist: a mood for the voice, and their own item (candle: stick, flame colour, flame shape; flower; lantern; dish) ----------
function pickRow(row, items, isOn, onPick) {
  row.textContent = '';
  for (const [key, make] of items) {
    const b = h('button', { type: 'button', class: 'pick' + (isOn(key) ? ' on' : ''), 'aria-pressed': String(isOn(key)) });
    b.dataset.key = key;
    make(b);
    b.addEventListener('click', () => {
      [...row.children].forEach((c) => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', String(c === b)); });
      onPick(key, b);
    });
    row.append(b);
  }
}

// Each pick shows only its own thing: the stick alone, the flame colour alone, the flame shape alone.
function putMini(b, style, only) {
  b.querySelector('.mini-candle')?.remove();
  b.prepend(miniCandle(style, colorFor(count), { h: 40, only }));
}
const igniteMini = (b) => { const c = b.querySelector('.candle'); if (c) styleCandle(c, c._style, { ignite: true }); };

// The twist (2026-12-04): one card, two rows: the mood of the voice, and the friend's own item on the gift.

function buildTwist() {
  // the second tab is this gift's own item: a candle, a flower, a dish, an envelope…
  let item = isCake() ? ['candle', 'Candle'] : t.scene === 'tumpeng' ? ['bowl', 'Dish'] : t.scene === 'lanterns' ? ['lantern', 'Lantern']
    : t.scene === 'lixi' ? ['envelope', 'Envelope'] : t.scene === 'krathong' ? ['flower', 'Light'] : t.scene === 'xmastree' ? ['tree', 'Bulb'] : t.scene === 'fireworks' ? ['firework', 'Firework']
    : t.scene === 'bouquet' && treat() === 'snack' ? ['gift', 'Snack'] : t.scene === 'bouquet' && !treat() ? ['flower', 'Flower'] : null;
  // the gift is full (2026-12-04): this voice is a little star round it, so there is no candle / flower… to pick
  const full = count >= itemCap(gift);
  $('#fullNote').hidden = !full;
  $('#fullNote').textContent = full ? `The ${t.items} are full. Your voice becomes a little star by the gift.` : '';
  if (full) item = null;
  $('#itemGroup').hidden = !item;
  pickRow($('#moodRow'), moodsFor().map(([k, m]) => [k, (b) => b.append(h('span', { class: 'pick-ico', html: icon[m.icon] ? icon[m.icon](26) : '' }), h('span', {}, m.label))]),
    (k) => k === mood,
    (k) => {
      mood = k;
      if (seenScene?.candles[count]) seenScene.candles[count].dataset.mood = k;
      if (innerWidth < 900) $('#recStage').scrollIntoView({ behavior: smooth(), block: 'start' }); // see it on the gift
      playOwn();
    });

  $('#candlePicks').hidden = !isCake();
  // money bouquet: every note is the same, nothing to pick; snack bouquet: pick your snack instead of a flower
  $('#flowerPicks').hidden = t.scene !== 'bouquet' || Boolean(treat());
  $('#snackPicks').hidden = treat() !== 'snack';
  if (treat() === 'snack') pickRow($('#snackRow'), snacksFor(gift.cake?.local).map((k) => [k, (b) => b.append(miniSnack(k, 38), h('span', {}, SNACK_TYPES[k].label))]), (k) => k === flowerStyle.snack, (k) => {
    flowerStyle.snack = k; seenScene.setFlowerStyle(count, flowerStyle); seenScene.light(count); seenScene.setActive(count);
  });
  $('#lanternPicks').hidden = t.scene !== 'lanterns';
  $('#dishPicks').hidden = t.scene !== 'tumpeng';
  $('#itemPicks').hidden = !itemPick();
  if (itemPick()) {
    $('#itemPickLabel').textContent = t.pickLabel;
    const p = itemPick();
    const tree = Boolean(p.colored); // a shape and a colour (the tree's bulb, a firework)
    const shapeRow = () => pickRow($('#itemRow'), Object.entries(p.types).map(([k, v]) => [k, (b) => b.append(p.mini(k), h('span', {}, v.label))]), (k) => k === itemStyle.type, (k) => {
      itemStyle = tree ? { ...itemStyle, type: k } : { type: k }; seenScene.setItemStyle(count, itemStyle); seenScene.light(count); seenScene.setActive(count); $('#seenAvatar').style.background = itemColor();
    });
    shapeRow();
    // the tree's bulb also has a colour; a new colour repaints the shapes above in it
    $('#bulbColorRow').hidden = !tree;
    if (tree) pickRow($('#bulbColorRow'), Object.entries(ITEM_COLORS).map(([k, c]) => [k, (b) => b.append(h('i', { class: 'item-color', style: { background: c.hex } }), h('span', {}, c.label))]), (k) => k === itemStyle.color, (k) => {
      itemStyle = { ...itemStyle, color: k }; seenScene.setItemStyle(count, itemStyle); seenScene.light(count); seenScene.setActive(count); $('#seenAvatar').style.background = itemColor(); shapeRow();
    });
  }
  if (t.scene === 'tumpeng') pickRow($('#dishRow'), Object.entries(DISHES).map(([k, d]) => [k, (b) => b.append(miniDish(k, 40), h('span', {}, d.label))]), (k) => k === dishStyle.type, (k) => {
    dishStyle = { type: k }; seenScene.setDishStyle(count, dishStyle); seenScene.light(count); seenScene.setActive(count); $('#seenAvatar').style.background = itemColor();
  });
  const colors = Object.entries(ITEM_COLORS).map(([k, c]) => [k, (b) => b.append(h('i', { class: 'item-color' + (t.scene === 'lanterns' ? ' lantern-color-sample' : ''), style: { background: c.hex } }, t.scene === 'lanterns' ? initials($('#name').value.trim()) : ''), h('span', {}, c.label))]);
  if (t.scene === 'bouquet') {
    pickRow($('#flowerTypeRow'), Object.entries(FLOWER_TYPES).map(([k, v]) => [k, b => b.append(miniFlower({ type: k, color: flowerStyle.color }), h('span', {}, v.label))]), k => k === flowerStyle.type, k => { flowerStyle.type = k; seenScene.setFlowerStyle(count, flowerStyle); });
    pickRow($('#flowerColorRow'), colors, k => k === flowerStyle.color, k => {
      flowerStyle.color = k; seenScene.setFlowerStyle(count, flowerStyle); $('#seenAvatar').style.background = ITEM_COLORS[k].hex;
      $$('#flowerTypeRow .mini-flower').forEach(el => el.style.setProperty('--c', ITEM_COLORS[k].hex));
    });
  }
  if (t.scene === 'lanterns') pickRow($('#lanternColorRow'), colors, k => k === lanternStyle.color, k => { lanternStyle.color = k; seenScene.setLanternStyle(count, lanternStyle); $('#seenAvatar').style.background = ITEM_COLORS[k].hex; });
  if (!isCake()) return;
  const changed = (b) => { seenScene.setCandleStyle(count, candleStyle); igniteMini(b); };
  pickRow($('#candleRow'), Object.entries(CANDLES).map(([k, c]) => [k, (b) => { b.append(h('span', {}, c.label)); putMini(b, { body: k }, 'stick'); }]),
    (k) => k === candleStyle.body,
    (k, b) => { candleStyle = { ...candleStyle, body: k }; changed(b); });
  pickRow($('#flameRow'), Object.entries(FLAMES).map(([k, f]) => [k, (b) => { b.append(h('span', {}, f.label)); putMini(b, { flame: k, shape: 'drop' }, 'flame'); }]),
    (k) => k === candleStyle.flame,
    (k, b) => {
      candleStyle = { ...candleStyle, flame: k };
      // the shapes show the picked colour
      [...$('#shapeRow').children].forEach((s) => putMini(s, { flame: k, shape: s.dataset.key }, 'flame'));
      changed(b);
    });
  pickRow($('#shapeRow'), Object.entries(FLAME_SHAPES).map(([k, f]) => [k, (b) => { b.append(h('span', {}, f.label)); putMini(b, { flame: candleStyle.flame, shape: k }, 'flame'); }]),
    (k) => k === candleStyle.shape,
    (k, b) => { candleStyle = { ...candleStyle, shape: k }; changed(b); });
}

$('#againBtn').addEventListener('click', async () => {
  stopOwn();
  if (pending) {
    // its words are still being written down: the wait for TWM ends here, and an upload already on its way is
    // deleted when it lands (upload()), before the next voice goes up
    const job = pending;
    pending = null;
    job.gone = true;
    stopLive();
    tidy = tidy.then(() => job.done).catch(() => {});
  }
  if (sent) {
    const old = sent;
    sent = null;
    tidy = tidy.then(() => dropMessage(old));
  }
  resetBlocks(); // back to the mic: they tap it when they're ready
});

// Two steps under the mic (2026-12-04): first the words right under the voice (check them, OK), then the gift with
// the twist (mood, their own candle / flower / dish…) and Send. A word tapped in the second step goes back to the first.
let wordsChecked = false;
function wordsStep(on) {
  wordsChecked = !on;
  block('caption').classList.toggle('words-step', on);
  block('caption').classList.toggle('twist-step', !on);
  $('#twist').hidden = on;
  // nothing to go on with until the voice is on the server with its ASR words; an upload that failed is sent again here
  $('#sendBtn').disabled = Boolean(pending) && !pending.failed;
  sendLabel(pending ? (pending.failed ? 'Try again' : 'Still writing…') : on ? 'OK, next' : 'Add to the gift');
  setStage(on ? 'words' : 'twist');
  showLiveGift(!on);
}

$('#sendBtn').addEventListener('click', async () => {
  if (pending) return retryUpload(pending); // the upload did not get through: the same voice again (else: still on its way)
  if (!sent) return;
  const text = $('#captionText').value.trim();
  if (!text) return err($('#capError'), 'Please write what you said.');
  err($('#capError'), '');
  if (!wordsChecked) {
    stopOwn();
    refreshTypoStudio();
    wordsStep(false);
    if (!seenScene) showSeenScene();
    buildTwist();
    (innerWidth < 900 ? $('#recStage') : block('caption')).scrollIntoView({ behavior: smooth(), block: 'start' });
    return;
  }
  refreshTypoStudio();
  const btn = $('#sendBtn');
  btn.disabled = true;
  sendLabel('Sending…');
  try {
    const res = await api('/api/message', { method: 'PATCH', json: { slug, id: sent.id, token: sent.token, text, mood, candle: isCake() ? candleStyle : null, flower: t.scene === 'bouquet' ? flowerStyle : null, lantern: t.scene === 'lanterns' ? lanternStyle : null, dish: t.scene === 'tumpeng' ? dishStyle : null, item: itemPick() ? itemStyle : null } });
    sentDone = true;
    if (Array.isArray(res.corrections) && res.corrections.length) lastCorrections = res.corrections;
    stopOwn();
    // the organizer's own voice: straight back to the gift's page, which says it's in (no done card to back out of)
    if (organizerBack) return leave(organizerBack + (organizerBack.includes('?') ? '&' : '?') + 'added=1');
    await showDone();
  } catch (e) {
    err($('#capError'), e.message);
  } finally {
    btn.disabled = false;
    if (!sentDone) sendLabel('Add to the gift');
  }
});

async function showDone() {
  let n = count + 1;
  // the count may be up to 30 s old (/api/gift is cached), so never show fewer than before plus this one
  try { n = Math.max(n, (await api(`/api/gift?slug=${encodeURIComponent(slug)}`)).count); } catch {}
  const full = count >= itemCap(gift); // a full gift: their voice is a little star, not a candle
  $('#doneTitle').textContent = full ? 'Your star is by the gift' : t.doneTitle; // no scene of its own: the live one above shows their item, circled
  seenScene?.mark(count);
  $('#doneCount').textContent = full ? `${n} voices · yours is the one circled` : t.doneCount(n);
  const card = $('#asrThanksCard');
  if (card) {
    if (lastCorrections.length > 0) {
      card.hidden = false;
      $('#doneCheckIco').innerHTML = icon.check(10, 3.5);
      $('#asrThanksText').replaceChildren(
        h('span', {}, `Thanks for fixing ${lastCorrections.length === 1 ? '1 thing' : `${lastCorrections.length} things`}. ${first} will read it right.`),
        renderDiffList(lastCorrections)
      );
    } else {
      card.hidden = true;
    }
  }
  showBlock('done');
}

load();

// A money or snack bouquet instead of flowers (bouquet.js SHAPES)
function treat() { return t?.family === 'bouquet' ? WRAP_SHAPES[gift?.cake?.shape]?.treat || '' : ''; }
