// Home v3 (2026-12-04): open to guests. Parts of one screen each: hero → How it works (guests) → Quick start (flip cards)
// → Your gifts + thank-yous (logged in) → footer. Logging in is a pop-up, asked when it is needed; the page redraws in place.
import { $, $$, h, icon, showScreen, initials, avatar, openSheet, closeSheet, toast } from './common.js';
import { noteCard, markRead, stopNoteVoice } from './thanksnote.js';
import { me, logOut, openLoginSheet } from './auth.js';
import { renderGifts, renderThanks, renderInbox } from './mine.js';
import { firstName } from './themes.js';
import { heroGift3d } from './hero-gift.js';
import { heroSample } from './hero-sample.js';
import { howItWorks } from './home-how.js';
import { addFriend } from './friends.js';
import { season } from './season.js';
import { drawCards, startFlips } from './home-cards.js';

const GUEST_NAME = 'Dimas';
let user = await me();
let stopFlips = () => {};
let banner = null; // the New Year banner, for guests

$('#openIco').innerHTML = icon.gift(20); // static icon markup
$('.chip-ico').innerHTML = icon.user(16);
howItWorks();
$('#howBars').append(...Array.from({ length: 96 }, (_, i) => h('i', { style: { height: Math.round(14 + 70 * Math.abs(Math.sin(i * 0.37) * Math.cos(i * 0.11))) + '%' } })));

// Go somewhere that needs an account: logged in → go now; a guest → the pop-up first, then on.
function go(href, { why } = {}) {
  if (user) { location.href = href; return; }
  heard.stop();
  openLoginSheet({ why, onDone: () => { location.href = href; } });
}

function drawQuick(name) {
  stopFlips();
  drawCards($('#giftCarousel'), $('#giftDots'), { name, onOpen: (href, card) => go(href, { why: `Log in to start the ${card.querySelector('.flip-label').textContent.toLowerCase()}.` }) });
  for (const a of $$('#giftCarousel .flip-card')) a.toggleAttribute('data-login', !user);
  stopFlips = startFlips($('#giftCarousel'));
}

// Guest or logged in: the chips, the eyebrow, the cards' name, Your gifts and thank-yous.
async function renderAuth(u) {
  user = u;
  document.body.dataset.auth = u ? 'in' : 'out';
  if (u && banner) { banner.remove(); banner = null; document.body.classList.remove('has-ny', 'ny-past'); }
  $('#makeGift').toggleAttribute('data-login', !u);
  if (u) {
    avatar($('.chip-ava'), u);
    $('#meChip .me-name').textContent = firstName(u.name || '');
    $('#heroEyebrow').textContent = `Hi ${firstName(u.name || '')}`;
  } else {
    $('#heroEyebrow').replaceChildren('Birthdays · ', h('span', { class: 'wide-only' }, 'Graduations · '), 'Weddings · Lebaran');
  }
  drawQuick(u ? firstName(u.name) : GUEST_NAME);
  placeAccents();
  if (!u) return;
  // One request at a time: the first read of a new account fills in its lists in user.json, and two at once could clash.
  const thanks = await renderThanks($('#thanksArchive'), $('#thanksSec'), { hideUnread: true });
  const inbox = await renderInbox($('#inbox'), $('#forYouSec'));
  forYouCount(inbox.length);
  await renderGifts($('#gifts'), u.username);
  if (location.hash === '#gifts') $('#giftsSec').scrollIntoView({ block: 'start' });
  // what arrived since the last visit pops up once; a thank-you waits for the next visit then
  if (!showArrived(inbox)) showThanks(thanks);
}

// "Hi Sari · 2 for you": the hero says something is waiting, a tap goes down to it. Drawn again when the list is.
function forYouCount(n) {
  $('#heroEyebrow .for-you-n')?.remove();
  if (!n) return;
  $('#heroEyebrow').append(h('span', { class: 'for-you-n' }, ' · ', h('a', { href: '#forYouSec', class: 'eyebrow-link', onclick: (e) => { e.preventDefault(); $('#giftsSec').scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, `${n} for you`)));
}
// Back to a home the browser kept (after recording for an invite, say): "For you" is read again. No pop-up then.
addEventListener('pageshow', async (e) => {
  if (!e.persisted || !user) return;
  forYouCount((await renderInbox($('#inbox'), $('#forYouSec'))).length);
  await renderGifts($('#gifts'), user.username); // a draft saved on /new, a gift deleted on its page
});

// Something sent to this account since the last visit (a gift, an invite to record, or someone who added them): one
// pop-up, a gift first, then an invite. What was seen is remembered on this device only.
const SEEN = 'vg-seen-inbox';
function showArrived(inbox) {
  const id = (n) => `${n.kind}:${n.slug || n.from.username}:${n.at}`;
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch { /* private mode */ }
  const fresh = inbox.filter((n) => !seen.includes(id(n)));
  try { localStorage.setItem(SEEN, JSON.stringify(inbox.map(id))); } catch { /* private mode */ }
  const n = fresh.find((x) => x.kind === 'gift') || fresh.find((x) => x.kind === 'invite') || fresh[0];
  if (!n) return false;
  if (n.kind === 'friend') {
    openSheet({
      title: `${n.from.name} added you`,
      subtitle: `@${n.from.username} · friends now`,
      content: h('div', { class: 'stack arrived', style: { gap: '10px' } },
        h('a', { class: 'btn', href: '/new' }, 'Make a gift'),
        h('button', { type: 'button', class: 'btn ghost', onclick: closeSheet }, 'OK'))
    });
    return true;
  }
  const isGift = n.kind === 'gift';
  const go = h('button', { type: 'button', class: 'btn', onclick: () => { closeSheet(); $(`#inbox a[href*="/${n.slug}"]`)?.click(); } }, isGift ? 'Open it' : 'Record now');
  const later = h('button', { type: 'button', class: 'btn ghost', onclick: closeSheet }, 'Later');
  openSheet({
    title: isGift ? 'A gift for you' : `${n.from.name} asks for your voice`,
    subtitle: isGift ? `From ${n.from.name}` : `A gift for ${n.recipient}. They won’t know.`,
    content: h('div', { class: 'stack arrived', style: { gap: '10px' } }, go, later)
  });
  return true;
}

// The hero's glow and sound-wave rings sit around the 3D box, wherever the layout puts it.
function placeAccents() {
  const art = $('.hero-art').getBoundingClientRect(), sec = $('#heroSec').getBoundingClientRect();
  const cx = art.left + art.width / 2 - sec.left, cy = art.top + art.height * 0.55 - sec.top;
  const g = Math.min(Math.max(art.height * 2.2, 560), 980), r = Math.min(Math.max(art.height * 1.9, 480), 860);
  Object.assign($('#heroGlow').style, { width: g + 'px', height: g + 'px', left: cx - g / 2 + 'px', top: cy - g / 2 + 'px' });
  Object.assign($('#heroRings').style, { width: r + 'px', left: cx - r / 2 + 'px', top: cy - r / 2 + 'px' });
  $$('#heroRings b').forEach((b, i) => { b.style.inset = `${(1 - [0.6, 0.8, 1][i]) * 50}%`; });
  Object.assign($('#heroWord').style, innerWidth >= 900 ? { left: '-1vw', bottom: '-3vw', fontSize: '21vw' } : { left: '-2vw', bottom: '-2vw', fontSize: '30vw' });
}

showScreen('home');
// a tap on the box or on "Hear a sample" plays the sample gift right here
const box = heroGift3d($('#heroGift'), { onTap: () => heard.toggle() });
const heard = heroSample({ box });
// New Year (season.js): the banner over a guest's home goes straight to a wish jar; logging in takes it away
if (!user && season() === 'newyear') {
  import('./newyear-banner.js').then(({ newYearBanner }) => {
    if (user) return; // logged in meanwhile
    banner = newYearBanner({ href: '/new?occasion=newyear&gift=jar', onOpen: (href) => go(href, { why: 'Log in to make your wish jar.' }) });
    $('#siteBar').before(banner.el);
    document.body.classList.add('has-ny');
    // the header stands under the banner, and is fixed again once that has scrolled away
    const past = () => document.body.classList.toggle('ny-past', scrollY >= banner?.el.offsetTop + banner?.el.offsetHeight);
    past();
    addEventListener('scroll', past, { passive: true });
    addEventListener('resize', past);
    placeAccents();
  }).catch(() => {}); // the usual home
}
renderAuth(user); // not waited for: the buttons below work at once, the lists fill in as they arrive
addEventListener('resize', placeAccents);
if (!user && location.hash === '#gifts') {
  openLoginSheet({ why: 'Log in to see your gifts.', onDone: async (u) => { await renderAuth(u); $('#giftsSec').scrollIntoView({ block: 'start' }); } });
}

$('#loginChip').addEventListener('click', () => { heard.stop(); openLoginSheet({ onDone: (u) => renderAuth(u) }); });
for (const id of ['#makeGift', '#footMake']) $(id).addEventListener('click', (e) => { e.preventDefault(); go('/new', { why: 'Log in to make your gift.' }); });
// Add a friend from the header (2026-12-05): the icon left of the profile opens a box to its left; Enter (or the
// button again) adds them. Empty + the button, Escape or a tap elsewhere closes it. What was typed is never changed.
{
  const form = $('#barFriend'), input = $('#barFriendIn'), btn = $('#barFriendBtn');
  btn.innerHTML = icon.userPlus(20); // static icon markup
  let busy = false;
  const setOpen = (on) => {
    form.classList.toggle('open', on);
    btn.setAttribute('aria-expanded', String(on));
    btn.setAttribute('aria-label', on ? 'Add this friend' : 'Add a friend');
    input.tabIndex = on ? 0 : -1;
    if (on) input.focus(); else { input.value = ''; input.blur(); }
  };
  const submit = async () => {
    const who = input.value.trim();
    if (!who) return setOpen(false);
    if (busy) return;
    busy = true;
    form.classList.add('busy');
    try {
      const { friend } = await addFriend(who);
      setOpen(false);
      toast(friend ? `${friend.name} is your friend now` : 'Waits for their first login'); // a Gmail with no account yet
    } catch (e) {
      toast(e.message);
      input.focus();
    } finally {
      busy = false;
      form.classList.remove('busy');
    }
  };
  btn.addEventListener('click', () => (form.classList.contains('open') ? submit() : setOpen(true)));
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setOpen(false); btn.focus(); } });
  document.addEventListener('pointerdown', (e) => { if (form.classList.contains('open') && !busy && !input.value.trim() && !form.contains(e.target)) setOpen(false); });
}
// the footer's wordmark fills with orange, left to right, the first time it comes on screen
new IntersectionObserver(([en], io) => { if (en.isIntersecting) { en.target.classList.add('seen'); io.disconnect(); } }, { threshold: 0.4 }).observe($('.site-foot .word'));
// each hint brings up the next part you can see
$$('.scroll-hint').forEach((b) => b.addEventListener('click', () => {
  const parts = $$('.part').filter((s) => s.getClientRects().length);
  const next = parts[parts.indexOf(b.closest('.part')) + 1] || $('.site-foot');
  next.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}));

$('#footLogout').addEventListener('click', async () => {
  try { await logOut(); } catch (e) { return toast(e.message); }
  await renderAuth(null);
  scrollTo({ top: 0 });
  toast('Logged out');
});

// "Open a gift": paste the link in a sheet, not another page.
$('#openToggle').addEventListener('click', () => {
  const form = $('#openForm');
  form.hidden = false;
  openSheet({ title: 'Open a gift', subtitle: 'Paste the link you got.', content: form,
    onClose: () => { form.hidden = true; $('[data-screen="home"]').append(form); } });
  setTimeout(() => $('#openLink').focus(), 60);
});
$('#openForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const m = /\/r\/([a-z0-9-]{3,40})\/?\?(?:.*&)?k=([\w-]+)/.exec($('#openLink').value.trim());
  $('#openError').hidden = Boolean(m);
  if (!m) {
    $('#openError').textContent = 'That doesn’t look like a gift link. Copy the whole link and try again.';
    return;
  }
  location.href = `/r/${m[1]}?k=${m[2]}`;
});

// A new thank-you pops up once, here. After it's closed it waits under Thank-you on this page for 7 days, then it's gone.
function showThanks(thanks) {
  const fresh = thanks.filter((n) => !n.read).reverse(); // oldest first
  const next = () => {
    const n = fresh.shift();
    if (!n) return;
    const ok = h('button', { type: 'button', class: 'btn', onclick: closeSheet }, fresh.length ? 'Next' : 'Close');
    openSheet({
      title: '', content: [noteCard(n, { big: true }), ok],
      onClose: () => { stopNoteVoice(); markRead(n.slug); $('#thanksArchive').prepend(noteCard(n)); $('#thanksSec').hidden = false; setTimeout(next, 350); }
    });
  };
  next();
}
