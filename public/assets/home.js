// Home v3 (2026-12-04): open to guests. Parts of one screen each: hero → How it works (guests) → Quick start (flip cards)
// → Your gifts + thank-yous (logged in) → footer. Logging in is a pop-up, asked when it is needed; the page redraws in place.
import { $, $$, h, icon, showScreen, initials, openSheet, closeSheet, toast } from './common.js';
import { noteCard, markRead, stopNoteVoice } from './thanksnote.js';
import { me, logOut, openLoginSheet } from './auth.js';
import { renderGifts, renderThanks } from './mine.js';
import { firstName } from './themes.js';
import { heroGift3d } from './hero-gift.js';
import { drawCards, startFlips } from './home-cards.js';

const GUEST_NAME = 'Dimas';
let user = await me();
let stopFlips = () => {};

$('#openIco').innerHTML = icon.gift(20); // static icon markup
$('.chip-ico').innerHTML = icon.user(16);
$$('.how-step .ic').forEach((i) => { i.innerHTML = icon[i.dataset.ico](26); });
$('#howBars').append(...Array.from({ length: 96 }, (_, i) => h('i', { style: { height: Math.round(14 + 70 * Math.abs(Math.sin(i * 0.37) * Math.cos(i * 0.11))) + '%' } })));

// The gift's picture at tap time (its 2D canvas), so /new can show it before its own 3D gift has drawn.
function stillOf(card) {
  const c = [...card.querySelectorAll('.flip-front canvas')].find((cv) => cv.width > 40 && cv.getClientRects().length);
  try { return c ? c.toDataURL('image/webp', 0.85) : null; } catch { return null; }
}
const centreOf = (el) => { const r = el.getBoundingClientRect(); return { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight }; };

// Go somewhere that needs an account: logged in → go now; a guest → the pop-up first, then on (with the transition).
function go(href, { from, why, card } = {}) {
  const leave = (afterLogin) => {
    const flying = card && !card.classList.contains('flipped');
    window.vgLeave?.({ ...(afterLogin && from ? centreOf(from) : {}), ...(flying ? { gift: card.dataset.tpl, still: stillOf(card) } : {}) });
    location.href = href;
  };
  if (user) return leave(false);
  openLoginSheet({ why, onDone: () => leave(true) });
}

function drawQuick(name) {
  stopFlips();
  drawCards($('#giftCarousel'), $('#giftDots'), { name, onOpen: (href, card) => go(href, { from: card, card, why: `Log in to start the ${card.querySelector('.flip-label').textContent.toLowerCase()}.` }) });
  for (const a of $$('#giftCarousel .flip-card')) a.toggleAttribute('data-login', !user);
  stopFlips = startFlips($('#giftCarousel'));
}

// Guest or logged in: the chips, the eyebrow, the cards' name, Your gifts and thank-yous.
async function renderAuth(u) {
  user = u;
  document.body.dataset.auth = u ? 'in' : 'out';
  $('#makeGift').toggleAttribute('data-login', !u);
  if (u) {
    $('.chip-ava').textContent = initials(u.name || u.email || '?');
    $('#meChip .me-name').textContent = firstName(u.name || '');
    $('#heroEyebrow').textContent = `Hi ${firstName(u.name || '')} 👋`;
  } else {
    $('#heroEyebrow').replaceChildren('Birthdays · ', h('span', { class: 'wide-only' }, 'Graduations · '), 'Weddings · Lebaran');
  }
  drawQuick(u ? firstName(u.name) : GUEST_NAME);
  placeAccents();
  if (!u) return;
  // One request at a time: the first read of a new account fills in its lists in user.json, and two at once could clash.
  const thanks = await renderThanks($('#thanksArchive'), $('#thanksSec'), { hideUnread: true });
  await renderGifts($('#gifts'));
  if (location.hash === '#gifts') $('#giftsSec').scrollIntoView({ block: 'start' });
  showThanks(thanks);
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
heroGift3d($('#heroGift'));
await renderAuth(user);
addEventListener('resize', placeAccents);
if (!user && location.hash === '#gifts') {
  openLoginSheet({ why: 'Log in to see your gifts.', onDone: async (u) => { await renderAuth(u); $('#giftsSec').scrollIntoView({ block: 'start' }); } });
}

$('#loginChip').addEventListener('click', () => openLoginSheet({ onDone: (u) => renderAuth(u) }));
$('#makeGift').addEventListener('click', (e) => { e.preventDefault(); go('/new', { from: e.currentTarget, why: 'Log in to make your gift.' }); });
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
    const burst = h('div', { class: 'thanks-burst', 'aria-hidden': 'true' },
      ...['💛', '✨', '🎉', '💌', '✨', '🎊', '💛', '✨'].map((e, i) => h('i', { style: `--a: ${i * 45}deg; animation-delay: ${i * 0.03}s` }, e)));
    const ok = h('button', { type: 'button', class: 'btn', onclick: closeSheet }, fresh.length ? 'Next' : 'Close');
    openSheet({
      title: '', content: [burst, noteCard(n, { big: true }), h('p', { class: 'small muted center', style: { margin: '0' } }, 'Saved below for 7 days.'), ok],
      onClose: () => { stopNoteVoice(); markRead(n.slug); $('#thanksArchive').prepend(noteCard(n)); $('#thanksSec').hidden = false; setTimeout(next, 350); }
    });
  };
  next();
}
