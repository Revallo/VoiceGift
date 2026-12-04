// Friends (2026-12-04): people you added by @username or Gmail. Adding is instant and goes both ways.
// A friend can be invited to record, or be sent a finished gift, in one tap: it lands on their home ("For you").
// Other people are only ever a name and a username here: never their email.
import { h, api, icon, initials, colorFor, toast } from './common.js';

export const loadFriends = () => api('/api/account?friends=1').then((d) => d.friends || []);
export const addFriend = (who) => api('/api/account', { method: 'POST', json: { action: 'friend-add', who } }).then((d) => d.friend);
export const removeFriend = (username) => api('/api/account', { method: 'POST', json: { action: 'friend-remove', username } });

const face = (p, i = 0) => h('span', { class: 'avatar', style: { background: colorFor(i) }, 'aria-hidden': 'true' }, initials(p.name || p.username));

// One friend in a list: face, name, @username, and whatever `action` is (a button) at the right.
export function personRow(p, i, action) {
  return h('div', { class: 'who-row friend-row' }, face(p, i),
    h('div', { class: 'grow', style: { minWidth: 0 } }, h('b', {}, p.name), h('div', { class: 'tiny muted' }, '@' + p.username)),
    action || null);
}

// The box to type a @username or a Gmail into. `onSubmit(who)` does the work (add, invite, send) and may throw:
// its message shows under the box. What was typed is never changed (no capitals forced on it).
export function whoBox({ label = 'Add', onSubmit }) {
  const input = h('input', { class: 'input', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', inputmode: 'email',
    placeholder: 'username or Gmail', 'aria-label': 'Username or Gmail' });
  const btn = h('button', { type: 'submit', class: 'who-go' }, label);
  const err = h('p', { class: 'small err', role: 'alert', hidden: true });
  const form = h('form', { class: 'who-form', novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const who = input.value.trim();
    if (!who || btn.disabled) return;
    btn.disabled = true;
    err.hidden = true;
    try {
      await onSubmit(who);
      input.value = '';
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    } finally {
      btn.disabled = false;
    }
  } }, h('label', { class: 'pill-field who-field' }, h('span', { 'aria-hidden': 'true' }, '@'), input, btn), err);
  return form;
}

// Friends as chips to tap (in the Invite and Send sheets). `onPick(person, chip)` does the work; while it runs the
// chip waits. `done` = usernames already handled: their chip shows a tick and can't be tapped again.
export function friendChips(friends, { onPick, done = [], doneLabel = 'Invited' }) {
  const row = h('div', { class: 'friend-chips' });
  const mark = (chip, p) => {
    chip.classList.add('on');
    chip.disabled = true;
    chip.setAttribute('aria-label', `${p.name}: ${doneLabel.toLowerCase()}`);
    chip.querySelector('.chip-face').innerHTML = icon.check(14, 3);
  };
  const add = (p, i = row.children.length) => {
    const chip = h('button', { type: 'button', class: 'chip friend-chip', title: '@' + p.username },
      h('i', { class: 'chip-face', style: { background: colorFor(i) } }, initials(p.name || p.username)), h('span', {}, p.name));
    chip.onclick = async () => {
      chip.disabled = true;
      try {
        if ((await onPick(p, chip)) !== false) mark(chip, p);
        else chip.disabled = false;
      } catch (e) {
        chip.disabled = false;
        toast(e.message);
      }
    };
    if (done.includes(p.username)) mark(chip, p);
    row.append(chip);
    return chip;
  };
  friends.forEach(add);
  row.addPerson = (p, isDone) => {
    const old = [...row.children].find((c) => c.title === '@' + p.username);
    const chip = old || add(p);
    if (isDone) mark(chip, p);
    return chip;
  };
  return row;
}
