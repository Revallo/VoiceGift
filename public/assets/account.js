// /signup and /login: "Continue with Google". /account: your profile: name, @username, your numbers and your friends.
import { $, $$, h, api, icon, showScreen, toast, openSheet, closeSheet, copyText, initials } from './common.js';
import { me, logOut, loginBox, remember } from './auth.js';
import { loadFriends, addFriend, removeFriend, personRow, whoBox } from './friends.js';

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
  $('#acctAvatar').textContent = initials(user.name || user.email || '?');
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

// Friends: add by @username or Gmail (instant, both ways), remove with the ×.
let friends = [];
function drawFriends() {
  $('#friendCount').textContent = friends.length || '';
  $('#friendList').replaceChildren(...(friends.length
    ? friends.map((p, i) => personRow(p, i, h('button', { type: 'button', class: 'del', 'aria-label': `Remove ${p.name}`, html: icon.x(12), onclick: () => unfriend(p) })))
    : [h('p', { class: 'small muted empty' }, 'No friends yet.')]));
}
async function unfriend(p) {
  if (!confirm(`Remove ${p.name} from your friends?`)) return;
  try {
    await removeFriend(p.username);
    friends = friends.filter((f) => f.username !== p.username);
    drawFriends();
  } catch (e) {
    toast(e.message);
  }
}
$('#friendAdd').append(whoBox({ label: 'Add', onSubmit: async (who) => {
  const p = await addFriend(who);
  friends = [p, ...friends.filter((f) => f.username !== p.username)];
  drawFriends();
  toast(`${p.name} is your friend now`);
} }));

// /account = Profile. Your gifts and thank-yous live on home (/#gifts).
function showAccount(user) {
  document.title = 'Your profile · Voice Gift';
  populateUserUI(user);
  drawFriends();
  showScreen('me');
  if (location.hash === '#settings') openEditProfileSheet();
  // the server's copy has the username even when this tab remembered an account from before usernames
  api('/api/account').then((d) => { if (d.user) { populateUserUI(d.user); remember(d.user); } }).catch(() => {});
  loadFriends().then((list) => { friends = list; drawFriends(); }).catch(() => {});
  api('/api/account?gifts=1').then(({ gifts = [], stats = {} }) => {
    $('#acctHeroVal').textContent = stats.totalRecordings ?? 0;
    $('#acctGiftCount').textContent = gifts.length;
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

// Once logged in, go to ?next= (same site only) or to the home page.
function goOn(next = new URLSearchParams(location.search).get('next') || '') {
  location.replace(/^\/(?![/\\])/.test(next) ? next : '/');
}
