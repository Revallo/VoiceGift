// /signup and /login: "Continue with Google". /account: your profile: name, @username, your numbers and your friends.
import { $, $$, h, api, icon, showScreen, toast, openSheet, closeSheet, copyText, initials, avatar } from './common.js';
import { me, logOut, loginBox, remember } from './auth.js';
import { addFriend, removeFriend, blockFriend, unblockFriend, personRow, whoBox } from './friends.js';
import { pushRow } from './push.js';

$$('[data-icon]').forEach((el) => (el.innerHTML = icon[el.dataset.icon]()));

// What is waiting behind the login, said in a few words above the title.
const nextPath = new URLSearchParams(location.search).get('next') || '';
const waiting = nextPath.startsWith('/r/') ? 'To open your gift'
  : nextPath.startsWith('/g/') ? 'To record your voice'
  : nextPath.startsWith('/new') ? 'To make your gift'
  : 'Your account';

let currentUser = null;

// The same page for /signup and /login: Google's one button makes the account or logs in.
function showAuth(mode) {
  history.replaceState(null, '', (mode === 'signup' ? '/signup' : '/login') + location.search); // keeps ?next=
  document.title = 'Log in · Voice Gift';
  $('#authLead').textContent = waiting;
  $('#authBox').replaceChildren(loginBox({ onDone: () => goOn() }));
  showScreen('auth');
}

function populateUserUI(user) {
  currentUser = user;
  avatar($('#acctAvatar'), user);
  $('#hello').textContent = user.name || 'You';
  $('#meUsername').textContent = '@' + (user.username || '');
  $('#meHandle').hidden = !user.username;
  $('#meEmail').textContent = user.email;
}

// Edit profile: the name friends see, and the username they add you by.
function openEditProfileSheet() {
  if (!currentUser) return;
  const nameIn = h('input', { class: 'input', value: currentUser.name || '', maxlength: 40, required: true, autocomplete: 'name', placeholder: 'Your name' });
  const userIn = h('input', { class: 'input', value: currentUser.username || '', maxlength: 20, required: true, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'username',
    oninput: () => { userIn.value = userIn.value.toLowerCase().replace(/[^a-z0-9_]/g, ''); } });
  const err = h('p', { class: 'small err', role: 'alert', hidden: true });
  const saveBtn = h('button', { type: 'submit', class: 'btn' }, 'Save');
  const form = h('form', { class: 'stack', style: { gap: '12px' }, onsubmit: async (ev) => {
    ev.preventDefault();
    saveBtn.disabled = true;
    err.hidden = true;
    try {
      const { user } = await api('/api/account', { method: 'PATCH', json: { name: nameIn.value.trim(), username: userIn.value.trim() } });
      populateUserUI(user);
      remember(user);
      closeSheet();
      toast('Profile saved');
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
    } finally {
      saveBtn.disabled = false;
    }
  } },
    h('label', { class: 'pill-field' }, h('span', {}, 'Name'), nameIn),
    h('label', { class: 'pill-field' }, h('span', {}, 'User'), userIn),
    h('p', { class: 'small muted', style: { margin: '0 4px' } }, '3-20 letters, numbers or _. Friends add you with it.'),
    err, saveBtn);
  openSheet({ title: 'Edit profile', content: form });
}
$('#rowEditProfile').addEventListener('click', openEditProfileSheet);
$('#meHandle').addEventListener('click', () => copyText('@' + currentUser.username, 'Username copied'));

// Friends: add by @username or Gmail (instant, both ways). The × offers Remove or Block; who you blocked is listed
// under your friends, each with Unblock.
let friends = [];
let blocked = [];
let peopleLoaded = false; // "No friends yet." only once the server has said so
// what Profile showed last is remembered for the tab (like vg-me), so a reload or Back draws it at once
const keep = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const kept = (k) => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } };
function drawFriends() {
  $('#friendCount').textContent = friends.length || '';
  $('#friendList').replaceChildren(...(friends.length
    ? friends.map((p, i) => personRow(p, i, h('button', { type: 'button', class: 'del', 'aria-label': `Invite, remove or block ${p.name}`, html: icon.x(12), onclick: () => friendSheet(p) })))
    : peopleLoaded ? [h('p', { class: 'small muted empty' }, 'No friends yet.')] : []));
  $('#blockedBox').hidden = !blocked.length;
  $('#blockedList').replaceChildren(...blocked.map((p, i) => personRow(p, i,
    h('button', { type: 'button', class: 'unblock-btn', onclick: (ev) => act(ev.currentTarget, () => unblockFriend(p.username), () => {
      blocked = blocked.filter((b) => b.username !== p.username);
      toast(`${p.name} is unblocked`);
    }) }, 'Unblock'))));
}
// Runs `call` (the server) from a button, then `done` (this page); a failure is shown and changes nothing.
async function act(btn, call, done) {
  btn.disabled = true;
  try {
    await call();
    done();
    drawFriends();
  } catch (e) {
    toast(e.message);
    btn.disabled = false;
  }
}
const sheetRow = (iconName, title, note, cls, onclick) => h('button', { type: 'button', class: `nav-row ${cls}`, onclick },
  h('span', { class: 'nav-ico', html: icon[iconName]() }), h('div', { class: 'nav-info' }, h('b', {}, title), h('small', {}, note)));
function friendSheet(p) {
  const gone = () => { friends = friends.filter((f) => f.username !== p.username); closeSheet(); };
  openSheet({ title: p.name, subtitle: '@' + p.username, content: h('div', { class: 'stack friend-acts' },
    // the next step with a friend: home's Your gifts, where each gift's page has Invite (their name is a chip there)
    sheetRow('gift', 'Invite to a gift', 'Pick a gift, then tap their name.', '', () => location.replace('/#gifts')),
    sheetRow('user', 'Remove', 'They can add you again.', '', (ev) => act(ev.currentTarget, () => removeFriend(p.username), () => {
      gone();
      toast(`${p.name} is removed`);
    })),
    sheetRow('shield', 'Block', 'They can’t find you or send you anything. They aren’t told.', 'danger', (ev) => act(ev.currentTarget, () => blockFriend(p.username), () => {
      gone();
      blocked = [...blocked, p].sort((a, b) => a.name.localeCompare(b.name));
      toast(`${p.name} is blocked`);
    }))) });
}
$('#friendAdd').append(whoBox({ label: 'Add', onSubmit: async (who) => {
  const { friend: p } = await addFriend(who);
  if (!p) return void toast('Waits for their first login'); // a Gmail with no account yet: no row, friends when they log in
  friends = [p, ...friends.filter((f) => f.username !== p.username)];
  drawFriends();
  toast(`${p.name} is your friend now`);
} }));

// Read again whenever Profile is really shown: it may have been drawn ahead of time (home prerenders it) or kept by the
// browser for Back, and a friend added elsewhere since then would be missing.
const loadPeople = () => api('/api/account?friends=1').then((d) => { friends = d.friends || []; blocked = d.blocked || []; peopleLoaded = true; keep('vg-people', { friends, blocked }); drawFriends(); }).catch(() => {});
addEventListener('pageshow', (e) => { if (e.persisted && location.pathname === '/account') loadPeople(); });

// /account = Profile. Your gifts and thank-yous live on home (/#gifts).
function showAccount(user) {
  document.title = 'Your profile · Voice Gift';
  populateUserUI(user);
  const people = kept('vg-people'), stats = kept('vg-stats');
  if (people) { friends = people.friends || []; blocked = people.blocked || []; peopleLoaded = true; }
  if (stats) { $('#acctHeroVal').textContent = stats.voices; $('#acctGiftCount').textContent = stats.gifts; }
  drawFriends();
  showScreen('me');
  if (location.hash === '#settings') openEditProfileSheet();
  // the server's copy has the username even when this tab remembered an account from before usernames
  api('/api/account').then((d) => { if (d.user) { populateUserUI(d.user); remember(d.user); } }).catch(() => {});
  loadPeople();
  if (document.prerendering) document.addEventListener('prerenderingchange', loadPeople, { once: true });
  // notifications on this browser (assets/push.js): only where Web Push works and the server has a key
  pushRow().then((row) => {
    if (!row) return;
    row.classList.add('me-push');
    $('#logout').before(row);
  }).catch(() => {});
  api('/api/account?gifts=1').then(({ gifts = [], stats = {} }) => {
    $('#acctHeroVal').textContent = stats.totalRecordings ?? 0;
    $('#acctGiftCount').textContent = gifts.length;
    keep('vg-stats', { voices: stats.totalRecordings ?? 0, gifts: gifts.length });
  }).catch(() => {});
}

$('#logout').addEventListener('click', async () => {
  try {
    await logOut();
  } catch (e) {
    return toast(e.message);
  }
  toast('Logged out');
  showAuth('login');
});

if (location.pathname === '/account' && location.hash === '#gifts') location.replace('/#gifts'); // old links: your gifts are on home
else me().then((user) => {
  const page = location.pathname === '/account';
  if (!user) {
    if (page) history.replaceState(null, '', `/login?next=${location.pathname}`);
    return showAuth(location.pathname === '/signup' ? 'signup' : 'login');
  }
  return page ? showAccount(user) : goOn();
});

// Once logged in, go to ?next= (same site only) or to the home page. The address is read the way the browser will read
// it (2026-12-22): a pattern on the text let "/<tab>/evil.com" through, which the browser opens as //evil.com.
function goOn(next = new URLSearchParams(location.search).get('next') || '') {
  let to = '/';
  try {
    const u = new URL(next, location.origin);
    if (next.startsWith('/') && u.origin === location.origin) to = u.href;
  } catch { /* not an address: home */ }
  location.replace(to);
}
