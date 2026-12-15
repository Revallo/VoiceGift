import { $, $$, h, api, icon, showScreen, slugFromPath, fmtAgo, copyText, colorFor, initials, toast, openSheet, closeSheet } from './common.js';
import { applyTheme } from './themes.js';
import { flow, giftScene } from './flow.js';
import { clock } from './recorder.js';
import { friendUrl, recipientUrl, shareRow, linkbox } from './share.js';
import { me } from './auth.js';
import { loadFriends, friendChips, waitingChip } from './friends.js';

$$('[data-logo]').forEach((el) => (el.innerHTML = icon.gift(14)));
$$('[data-icon]').forEach((el) => (el.innerHTML = icon[el.dataset.icon]()));

const slug = slugFromPath();
const params = new URLSearchParams(location.search);
const key = params.get('k') || '';
// ?open=invite (right after making the gift or adding your voice) opens the Invite sheet once; ?added=1 says your voice is in
const arrive = { open: params.get('open'), added: params.get('added') === '1' };
// they reached the gift's page: the friends' page is no longer its "Gift ready" (record.js reads this note)
try { sessionStorage.removeItem(`vg-new:${slug}`); } catch { /* private mode */ }
if (arrive.open || arrive.added) history.replaceState(null, '', `${location.pathname}?k=${encodeURIComponent(key)}`);

let current = null; // { gift, openKey }
let scene = null; // the gift's drawing
// The arrow goes to the home's gifts (2026-12-10, asked by Revallo): straight from "Create gift" this page took "Gift
// ready"'s place in the history, so the phone's back goes home too. The organizer's own voice: "Add your voice" below.
// That "Gift ready" step was made in the same document as this page (flow.js pushState). Reloaded, this page keeps it
// as a step of its own: Back then changes only the address, so the page at that address is loaded here.
// (Inside the flow, create.js does it.)
window.addEventListener('popstate', () => { if (!flow.on && !location.pathname.startsWith('/m/')) location.reload(); });
const voiceAct = $('#voiceAct'); // out of the page while hidden (load() lays the actions out), so kept here
let reloadOnClose = false; // the steps change once the sheet is closed

async function load() {
  let data;
  try {
    data = await api(`/api/manage?slug=${encodeURIComponent(slug)}&key=${encodeURIComponent(key)}`);
  } catch (e) {
    flow.scene?.wrap.remove(); // a gift carried here from "Create gift" (flow.js) has no page to land on
    $('#errorText').textContent = e.message;
    return showScreen('error');
  }
  const { gift, openKey, messages, status = {} } = data;
  // reaching the gift's page saves it (2026-12-11): from here friends are invited, so it must be under Your gifts
  if (status.unsaved) {
    status.unsaved = false;
    api('/api/manage', { method: 'POST', json: { slug, key, action: 'keep' } }).catch(() => {});
    try { sessionStorage.removeItem(`vg-unsaved:${slug}`); } catch { /* private mode */ }
  }
  current = { gift, openKey };
  const t = applyTheme(gift.occasion, gift.cake?.shape, gift.cake?.family, gift.customTitle);
  const name = t.callName(gift.recipient);
  current.name = name;
  const sentMsgs = messages.filter((m) => m.sent);
  document.title = `For ${gift.recipient} · Voice Gift`;
  $('#title').replaceChildren('For ', h('em', {}, gift.recipient));
  const typed = gift.occasion === 'custom' && gift.customTitle;
  $('#occasionPill').textContent = typed ? gift.customTitle : t.label;
  $('#occasionPill').style.textTransform = typed ? 'none' : ''; // what the organizer typed keeps its case

  // where the gift stands (2026-12-11: no four-step line). One line over the title: Draft until it is sent, then the
  // latest news (sent, opened, thanked).
  $('#steps').hidden = true;
  $('#boardEyebrow').textContent = status.thankedAt ? `${name} thanked everyone`
    : status.openedAt ? `${name} opened it · ${fmtAgo(status.openedAt)}`
    : status.sentAt ? `Sent · waiting for ${name} to open` : 'Draft';
  $('#editDesignLink').href = `/new?edit=${encodeURIComponent(slug)}&k=${encodeURIComponent(key)}`;

  // the gift: one item per voice so far. One scene for as long as the page lives (2026-12-05): a refresh, a deleted
  // voice or demo voices only change its items. Straight from "Create gift" it is the very scene picked on /new (flow.js).
  scene ||= giftScene($('#cake'), gift);
  // each voice's item as its friend picked it (the flower's colour, the lantern, the dish…), as the recipient will see it
  scene.setCandles(sentMsgs.length, { spots: sentMsgs.length || 12, styles: sentMsgs.map((m) => m.candle), flowers: sentMsgs.map((m) => m.flower),
    lanterns: sentMsgs.map((m) => m.lantern), dishes: sentMsgs.map((m) => m.dish), items: sentMsgs.map((m) => m.item) });
  scene.lightAll();

  // 1. invite friends
  const friends = t.who.many; // friends, or guests at a wedding
  const friend = friendUrl(gift);
  $('#inviteLead').textContent = `Share it with ${friends}. ${name} won’t see it.`;
  $('#friendLink').textContent = friend.replace(/^https?:\/\//, '');
  const b = $('#copyFriend');
  b.innerHTML = icon.copy(14);
  b.append(h('span', {}, 'Copy'));
  b.onclick = () => copyText(friend);
  $('#waBtn').replaceWith(Object.assign(shareRow(t.waFriends(name), friend, { only: ['whatsapp', 'messenger', 'instagram', 'line'], compact: true }), { id: 'waBtn' }));

  // 2. the numbers (2026-12-09, asked by Revallo): how many voices (no "of 12": any number fits, the ones past the
  // gift's items become stars) and how long they are all together. "Last voice" is gone.
  const n = sentMsgs.length;
  const total = sentMsgs.reduce((s, m) => s + (Number(m.durationSec) || 0), 0);
  const stat = (value, label) => h('div', { class: 'stat' }, h('b', { class: 't-num' }, value), h('span', {}, label));
  $('#stats').hidden = !n; // nothing to count yet
  $('#stats').replaceChildren(stat(String(n), n === 1 ? 'Voice' : 'Voices'), stat(clock(total), 'Total length'));

  // who recorded (names only: what they said is for the recipient), newest first
  const list = $('#list');
  list.textContent = '';
  if (!messages.length) list.append(h('p', { class: 'small muted empty' }, `No voices yet. Invite your ${friends}.`));
  [...messages].reverse().forEach((m) => {
    const i = messages.indexOf(m);
    list.append(h('div', { class: 'who-row' },
      h('span', { class: 'avatar', style: { background: colorFor(i) } }, initials(m.sender)),
      h('div', { class: 'grow', style: { minWidth: 0 } },
        h('b', {}, m.sender),
        h('div', { class: 'tiny muted' }, [m.demo ? 'Demo' : '', fmtAgo(m.createdAt), clock(m.durationSec || 0), m.sent ? '' : 'Not sent yet'].filter(Boolean).join(' · '))),
      h('button', { type: 'button', class: 'del', 'aria-label': `Delete ${m.sender}'s voice`, html: icon.trashLine(18), onclick: () => remove(m) })));
  });

  // every voice at once: only while the gift is still collecting (the server refuses it once it is sent)
  $('#clearAll').hidden = messages.length < 2 || Boolean(status.sentAt);
  $('#clearAll').onclick = () => clearAll(messages.length, name);

  // what to do next: invite first; once there are voices, sending is the main thing. Invite only invites and Send only
  // sends. The organizer's own voice (2026-12-10): "Add your voice", while they have none on the gift and it is not opened.
  const acts = $('#actions');
  const primary = n ? $('#sendAct') : $('#inviteAct');
  for (const b of [$('#inviteAct'), $('#sendAct')]) b.classList.toggle('ghost', b !== primary);
  voiceAct.hidden = Boolean(data.mine || status.openedAt);
  // no voices, nothing to send: Send shows from the first voice
  $('#sendAct').hidden = !n;
  acts.replaceChildren(primary, primary.id === 'sendAct' ? $('#inviteAct') : $('#sendAct'), ...(voiceAct.hidden ? [] : [voiceAct]));
  // the main button says who it goes to; as a side button a single word is enough
  $('#sendActLabel').textContent = primary.id !== 'sendAct' ? 'Send' : status.sentAt ? `Send ${name} again` : `Send to ${name}`;


  // 3. send it to the recipient: their link + the PIN
  const pin = gift.verifyPin || '1234';
  const url = recipientUrl(gift, openKey);
  const words = `${t.waRecipient(name)}
PIN: ${pin}`;
  $('#pinVal').textContent = pin;
  $('#recipientBox').replaceChildren(h('div', { class: 'linkbox' }, h('span', {}, url.replace(/^https?:\/\//, ''))));
  // the first copy or share marks the gift as sent (the dashboard's steps)
  const markSent = () => {
    if (status.sentAt) return;
    status.sentAt = new Date().toISOString();
    api('/api/manage', { method: 'POST', json: { slug, key, action: 'mark-sent' } }).then(() => { reloadOnClose = true; }).catch(() => {});
  };
  $('#sendCopy').onclick = () => { copyText(url, 'Link copied'); markSent(); };
  const apps = shareRow(words, url, { only: ['whatsapp', 'messenger', 'instagram', 'line'], compact: true });
  apps.addEventListener('click', (ev) => { if (ev.target.closest('a, button')) markSent(); });
  $('#sendApps').replaceChildren(apps);
  drawInApp(name, status, n, data);
  if ($('[data-screen="main"]').hidden) showScreen('main'); // a reload after an action keeps the page where it is scrolled
  if (arrive.added) { arrive.added = false; toast('Your voice is on the gift'); }
  if (arrive.open === 'invite') { arrive.open = null; sheetFor($('#invitePanel'), 'Invite'); }
}

// In the app (2026-12-04): friends are invited with a tap, and the finished gift can go straight to the recipient's
// account, by @username or Gmail. Both land on that person's home ("For you"); a Gmail with no account yet waits for
// their first login. Only for a logged-in organizer: a dashboard opened with the key alone keeps the links.
const post = (json) => api('/api/manage', { method: 'POST', json: { slug, key, ...json } });
// No typing a username or Gmail here since 2026-12-09 (asked by Revallo): only the friends' chips. Friends come by
// themselves: someone invited, someone who recorded on your gift, the person you gave a gift to (lib/social.js connect()).
async function drawInApp(name, status, voices, data) {
  const user = await me();
  $('#inviteApp').hidden = $('#sendApp').hidden = true;
  if (!user) return;
  const friends = await loadFriends().catch(() => []);

  // invite: a chip per friend and per person invited (the server remembers who), or type someone new (they become a
  // friend). A tick = invited; tapping it offers a reminder until they recorded. Gmails with no account: quiet chips.
  const invited = data.invited || [];
  const waiting = new Set(data.invitedPending || []);
  const people = [...friends, ...invited.filter((p) => !friends.some((f) => f.username === p.username))];
  const inviteChips = friendChips(people, { done: invited.map((p) => p.username), doneLabel: 'Invited',
    onPick: (p) => invite('@' + p.username), onTicked: remind });
  const drawWaiting = () => {
    inviteChips.querySelectorAll('.waiting').forEach((c) => c.remove());
    inviteChips.append(...[...waiting].map(waitingChip));
  };
  async function invite(who) {
    const r = await post({ action: 'invite', to: [who] });
    if (r.waiting?.length) {
      waiting.add(r.waiting[0]);
      drawWaiting();
      toast(r.emailed?.length ? 'Email sent. It waits for their first login' : 'It waits for their first login');
      return false;
    }
    if (!r.invited?.length) throw new Error(r.failed?.[0]?.error || 'Could not invite them.');
    const p = r.invited[0];
    if (!invited.some((i) => i.username === p.username)) invited.push({ name: p.name, username: p.username, recorded: Boolean(p.recorded), remindedAt: null });
    // inviting makes them a friend: they get a chip in the Send sheet too, without a reload
    if (!friends.some((f) => f.username === p.username)) { friends.push({ name: p.name, username: p.username }); drawSendChips(); }
    toast(`${p.name} is invited`);
    return p;
  }
  async function remind(p) {
    const info = invited.find((i) => i.username === p.username);
    if (info?.recorded) return toast(`${p.name} recorded already`);
    if (!confirm(`Remind ${p.name} to record?`)) return;
    await post({ action: 'remind', to: p.username });
    toast(`${p.name} is reminded`);
  }
  drawWaiting();
  $('#inviteChips').replaceChildren(inviteChips);
  $('#inviteApp').hidden = !people.length && !waiting.size; // nobody to tap yet: the link above is the way

  // send: the gift goes to one account (or waits for a Gmail's first login). Asked first: they can open it straight away.
  const showSent = (s) => {
    // the folded row says where it went; before that, what it offers
    $('#sendMore').classList.toggle('sent', Boolean(s));
    $('#sentTo').textContent = !s ? 'Send to their Voice Gift account' : s.pending ? `Waits for ${s.email} to log in` : `Sent to ${s.name} (@${s.username})`;
  };
  const send = async (who, label) => {
    if (!confirm(voices ? `Send this gift to ${label}? They can open it right away.` : `Nobody has recorded yet. Send the empty gift to ${label} anyway?`)) return false;
    const { sentTo, pinChanged, emailed } = await post({ action: 'send-to', to: who });
    status.sentAt ||= new Date().toISOString();
    status.sentTo = sentTo;
    reloadOnClose = true;
    showSent(sentTo);
    drawSendChips();
    // sent to someone else after a first person: the server made a new PIN, so the one told before no longer opens it
    toast(sentTo.pending ? (emailed ? 'Email sent. It waits for their first login' : 'It waits for their first login') : pinChanged ? `Sent to ${sentTo.name}. The PIN is new.` : `Sent to ${sentTo.name}`, pinChanged ? 4200 : undefined);
    // …and this sheet must show and copy the new one right away, not the PIN it was drawn with
    if (pinChanged) { reloadOnClose = false; await load(); }
    return sentTo;
  };
  const drawSendChips = () => {
    const to = status.sentTo?.pending ? null : status.sentTo;
    const list = to && !friends.some((f) => f.username === to.username) ? [to, ...friends] : friends;
    $('#sendChips').replaceChildren(friendChips(list, { done: to ? [to.username] : [], doneLabel: 'Sent',
      onPick: async (p) => ((await send('@' + p.username, `${p.name} (@${p.username})`)) ? undefined : false) }));
  };
  showSent(status.sentTo);
  drawSendChips();
  $('#sendApp').hidden = !friends.length && !status.sentTo;
}

// "To their account" stays folded until asked for
$('#sendMore').querySelector('i').innerHTML = icon.chevronRight(16); // static icon markup
$('#sendMore').addEventListener('click', () => {
  const open = $('#sendMoreBody').hidden;
  $('#sendMoreBody').hidden = !open;
  $('#sendMore').setAttribute('aria-expanded', String(open));
});

// Change the PIN: exactly 4 digits.
$('#pinRow').addEventListener('click', () => {
  const pinIn = h('input', { class: 'input pin-input', type: 'text', inputmode: 'numeric', pattern: '[0-9]{4}', maxlength: 4, autocomplete: 'off', value: current.gift.verifyPin || '1234', placeholder: '1234',
    oninput: () => { pinIn.value = pinIn.value.replace(/\D/g, '').slice(0, 4); } });
  const saveBtn = h('button', { type: 'submit', class: 'btn' }, 'Save PIN');
  const form = h('form', { class: 'stack', style: { gap: '12px' }, onsubmit: async (ev) => {
    ev.preventDefault();
    const pin = pinIn.value.replace(/\D/g, '');
    if (pin.length !== 4) return toast('The PIN needs 4 digits.');
    saveBtn.disabled = true;
    try {
      await api('/api/manage', { method: 'POST', json: { slug, key, action: 'update-delivery', verifyPin: pin } });
      await load();
      sheetFor($('#sendPanel'), `Send to ${current.name}`); // back to Send, where the ticket now shows the new PIN
      toast('PIN saved');
    } catch (e) {
      toast(e.message);
    } finally {
      saveBtn.disabled = false;
    }
  } },
    pinIn, saveBtn);
  openSheet({ title: 'PIN', subtitle: `${current.gift.recipient} types it to open the gift`, content: form });
  setTimeout(() => pinIn.focus(), 60);
});

// Every voice at once (2026-12-10, asked by Revallo). Asked in a sheet, since it can't be undone.
function clearAll(count, name) {
  const yes = h('button', { type: 'button', class: 'btn danger' }, `Delete all ${count}`);
  const no = h('button', { type: 'button', class: 'btn ghost', onclick: () => closeSheet() }, 'Keep them');
  yes.onclick = async () => {
    yes.disabled = no.disabled = true;
    yes.textContent = 'Deleting…';
    try {
      await api('/api/manage', { method: 'POST', json: { slug, key, action: 'delete-all' } });
      toast('All voices deleted');
    } catch (e) {
      toast(e.message);
    }
    closeSheet();
    await load();
  };
  openSheet({ title: 'Delete all voices?', subtitle: `${count} voices and their recordings leave the gift for ${name}. This can’t be undone.`,
    content: h('div', { class: 'stack' }, yes, no) });
}

// The organizer's own voice: the friends' page, which comes back here (record.js leave(): Back, or after Add to the gift).
voiceAct.addEventListener('click', () => {
  try {
    sessionStorage.setItem(`vg-back:${slug}`, `/m/${slug}?k=${encodeURIComponent(key)}`);
    sessionStorage.removeItem(`vg-ready:${slug}`); // a plain "Your voice" page, not "Gift ready" again
  } catch { /* private mode: that page's arrow goes home */ }
  location.assign(`/g/${slug}`);
});
// Back here from that page: the browser may show this page as it was kept, so it is read again; "added" says a voice came.
function voiceAdded() {
  try {
    if (sessionStorage.getItem(`vg-added:${slug}`) !== '1') return;
    sessionStorage.removeItem(`vg-added:${slug}`);
    toast('Your voice is on the gift');
  } catch { /* private mode */ }
}
window.addEventListener('pageshow', (e) => { if (e.persisted) { voiceAdded(); load(); } });

// Gone for good: the server deletes the message and its recording.
async function remove(m) {
  if (!confirm(`Delete ${m.sender}'s voice? This can't be undone.`)) return;
  try {
    await api('/api/manage', { method: 'POST', json: { slug, key, action: 'delete', id: m.id } });
    toast('Voice deleted');
    await load();
  } catch (e) {
    toast(e.message);
  }
}

$('#refresh').addEventListener('click', load);

// The three actions: each opens its panel in a sheet. The panel goes back into the page when the sheet closes.
function sheetFor(panel, title) {
  const home = panel.parentElement, next = panel.nextSibling;
  panel.hidden = false;
  // the panel goes back into the page once the sheet has faded out (220 ms, closeSheet), not while it is still on screen;
  // opened again before that, it is in the new sheet and stays there
  let sheet = null;
  openSheet({ title, content: panel, onClose: () => setTimeout(() => {
    if (panel.closest('.sheet-backdrop') === sheet) { panel.hidden = true; home.insertBefore(panel, next); }
    if (reloadOnClose) { reloadOnClose = false; load(); }
  }, 220) });
  sheet = panel.closest('.sheet-backdrop');
}
$('#inviteAct').addEventListener('click', () => sheetFor($('#invitePanel'), 'Invite'));
$('#sendAct').addEventListener('click', () => sheetFor($('#sendPanel'), `Send to ${current.name}`));
$('#deleteGift').addEventListener('click', async () => {
  if (!confirm("Delete this whole gift, with every message and recording? This can't be undone.")) return;
  try {
    await api('/api/manage', { method: 'POST', json: { slug, key, action: 'delete-gift' } });
    try { localStorage.setItem('vg-mine', JSON.stringify(JSON.parse(localStorage.getItem('vg-mine') || '[]').filter((g) => g.slug !== slug))); } catch {}
    location.href = (await me()) ? '/#gifts' : '/';
  } catch (e) {
    toast(e.message);
  }
});
voiceAdded();
load();
