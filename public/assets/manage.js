import { $, $$, h, api, icon, showScreen, slugFromPath, fmtAgo, copyText, colorFor, initials, toast, openSheet, closeSheet } from './common.js';
import { applyTheme, itemCap } from './themes.js';
import { flow, giftScene } from './flow.js';
import { clock } from './recorder.js';
import { friendUrl, recipientUrl, shareRow, linkbox } from './share.js';
import { me } from './auth.js';
import { loadFriends, friendChips, whoBox, waitingChip } from './friends.js';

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
// "Record yours" leaves the page once the organizer has a voice (load() below), so it is kept here: looked up again,
// the next load() (Refresh, a deleted voice, a new PIN) found nothing and stopped with an error (fixed 2026-12-05)
const recordAct = $('#recordAct');
// now, 5m, 3h, 2d, then the date
const shortAgo = (iso) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  return s < 60 ? 'Now' : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : s < 7 * 86400 ? `${Math.round(s / 86400)}d` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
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

  // where the gift stands: collecting → sent → opened → thanked
  const steps = [['Collecting', true], ['Sent', Boolean(status.sentAt)], ['Opened', Boolean(status.openedAt)], ['Thanked', Boolean(status.thankedAt)]];
  const at = steps.findIndex(([, done], i) => i > 0 && !done);
  const now = at === -1 ? steps.length - 1 : at - 1; // the last step reached
  $('#steps').replaceChildren(...steps.map(([label], i) => h('li', { class: i < now ? 'done' : i === now ? 'now' : '' },
    h('i', { html: i < now ? icon.check(10, 3.4) : '' }), h('span', {}, label))));
  $('#boardEyebrow').textContent = ['Collecting voices', `Sent to ${name}`, `${name} opened it`, `${name} said thank you`][now];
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
  recordAct.href = new URL(friend).pathname; // the friends' page: the organizer records like everyone else
  // …and its back button comes back here, not to home (record.js reads it; the key stays in this tab only)
  recordAct.onclick = () => sessionStorage.setItem(`vg-back:${slug}`, location.pathname + location.search);
  const b = $('#copyFriend');
  b.innerHTML = icon.copy(14);
  b.append(h('span', {}, 'Copy'));
  b.onclick = () => copyText(friend);
  $('#waBtn').replaceWith(Object.assign(shareRow(t.waFriends(name), friend), { id: 'waBtn' }));

  // 2. the numbers: voices (of how many fit on the gift), how long altogether, the latest
  const cap = itemCap(gift);
  const n = sentMsgs.length;
  const total = sentMsgs.reduce((s, m) => s + (Number(m.durationSec) || 0), 0);
  const last = sentMsgs.map((m) => m.createdAt).sort().pop();
  const stat = (value, label, extra) => h('div', { class: 'stat' }, h('b', { class: 't-num' }, value), h('span', {}, label), extra || null);
  $('#stats').replaceChildren(
    stat(n > cap ? `${cap}+${n - cap}` : `${n}/${cap}`, n > cap ? `${t.items} + stars` : t.items,
      h('i', { class: 'stat-bar' }, h('i', { style: { width: `${Math.min(100, (n / cap) * 100)}%` } }))),
    stat(clock(total), 'Length'),
    stat(last ? shortAgo(last) : '–', 'Last voice'));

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

  // what to do next: invite first; once there are voices, sending is the main thing. Record yours until you have.
  const acts = $('#actions');
  const primary = n ? $('#sendAct') : $('#inviteAct');
  for (const b of [recordAct, $('#inviteAct'), $('#sendAct')]) b.classList.toggle('ghost', b !== primary);
  const others = [$('#inviteAct'), recordAct, $('#sendAct')].filter((b) => b !== primary && !(data.mine && b.id === 'recordAct'));
  acts.replaceChildren(primary, ...others);
  // the main button says who it goes to; as a side button a single word is enough
  $('#sendActLabel').textContent = primary.id !== 'sendAct' ? 'Send' : status.sentAt ? `Send ${name} again` : `Send to ${name}`;
  // the Invite sheet goes on to Send once there is a voice (it was a dead end: close it, then find Send)
  $('#inviteToSend').hidden = !n;
  $('#inviteToSendLabel').textContent = status.sentAt ? `Send ${name} again` : `Send to ${name}`;

  // Demo messages: the server says how many there are; "more" brings back ones deleted one by one.
  const demos = messages.filter((m) => m.demo).length;
  // 5 or 15 demo voices (2026-12-04), to see how the gift looks with a few or with many
  const [few, many] = data.demoCounts || [5, 15];
  const demoBtn = $('#demoBtn');
  demoBtn.hidden = !demos && data.demoAvailable === false; // no recordings yet for this occasion
  demoBtn.textContent = demos ? `Remove demos` : `+ ${few} demo voices`;
  demoBtn.onclick = () => demoAction(demos ? 'remove-demo' : 'add-demo', demoBtn, few);
  const moreDemos = $('#demoMoreBtn');
  moreDemos.hidden = demos >= many || (!demos && data.demoAvailable === false);
  moreDemos.textContent = demos ? `+ ${many - demos} more demos` : `+ ${many} demo voices`;
  moreDemos.onclick = () => demoAction('add-demo', moreDemos, many);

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
  const apps = shareRow(words, url, { only: ['whatsapp', 'line', 'instagram'], compact: true });
  apps.addEventListener('click', (ev) => { if (ev.target.closest('a, button')) markSent(); });
  $('#sendApps').replaceChildren(apps);
  drawInApp(name, status, n, data);
  showScreen('main');
  if (arrive.added) { arrive.added = false; toast('Your voice is on the gift'); }
  if (arrive.open === 'invite') { arrive.open = null; sheetFor($('#invitePanel'), 'Invite'); }
}

// In the app (2026-12-04): friends are invited with a tap, and the finished gift can go straight to the recipient's
// account, by @username or Gmail. Both land on that person's home ("For you"); a Gmail with no account yet waits for
// their first login. Only for a logged-in organizer: a dashboard opened with the key alone keeps the links.
const post = (json) => api('/api/manage', { method: 'POST', json: { slug, key, ...json } });
async function drawInApp(name, status, voices, data) {
  const user = await me();
  $('#inviteApp').hidden = $('#sendApp').hidden = !user;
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
  $('#inviteWho').replaceChildren(whoBox({ label: 'Invite', onSubmit: async (who) => {
    const p = await invite(who);
    if (p) inviteChips.addPerson(p, true);
  } }));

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
  $('#sendWho').replaceChildren(whoBox({ label: 'Send', onSubmit: async (who) => Boolean(await send(who, who)) })); // false (they said Cancel) keeps what was typed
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
      closeSheet();
      toast('PIN saved');
      await load();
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

async function demoAction(action, btn, count) {
  if (action === 'remove-demo' && !confirm('Take the demo voices out of this gift?')) return;
  btn.disabled = true;
  btn.textContent = action === 'add-demo' ? 'Adding demo voices…' : 'Removing…';
  try {
    const r = await api('/api/manage', { method: 'POST', json: { slug, key, action, count } });
    toast(action === 'add-demo' ? `${r.added} demo voices added` : 'Demo voices removed');
  } catch (e) {
    toast(e.message);
  } finally {
    btn.disabled = false;
    await load();
  }
}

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
  openSheet({ title, content: panel, onClose: () => {
    panel.hidden = true; home.insertBefore(panel, next);
    if (reloadOnClose) { reloadOnClose = false; load(); }
  } });
}
$('#inviteAct').addEventListener('click', () => sheetFor($('#invitePanel'), 'Invite'));
const openSend = () => sheetFor($('#sendPanel'), `Send to ${current.name}`);
$('#sendAct').addEventListener('click', openSend);
$('#inviteToSend').addEventListener('click', openSend); // a sheet over a sheet: the Invite one closes properly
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
load();
