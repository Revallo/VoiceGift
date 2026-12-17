// Sharing pieces used by the gift's page (/m/…): the friends' link and the recipient's link, with share buttons.
import { h, icon, copyText, waShare } from './common.js';

const bare = (url) => url.replace(/^https?:\/\//, '');
const MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
// Links we hand out always use the public address, even when this page was opened from a
// per-deployment or preview address (those ask for a Vercel login) or the older domain. Locally they stay on this computer.
const PUBLIC_ORIGIN = 'https://myvoicegift.com'; // since 2026-12-11 (before: voicegift.site, voicegift-one.vercel.app; both still open the site)
const LOCAL = /^(localhost|127\.|10\.|192\.168\.)/.test(location.hostname);
const shareOrigin = LOCAL ? location.origin : PUBLIC_ORIGIN;
export const friendUrl = (gift) => `${shareOrigin}/g/${gift.slug}`;
export const recipientUrl = (gift, openKey) => `${shareOrigin}/r/${gift.slug}?k=${openKey}`;

export function linkbox(url) {
  const copy = h('button', { type: 'button', html: icon.copy(14), onclick: () => copyText(url) }, h('span', {}, 'Copy'));
  return h('div', { class: 'linkbox' }, h('span', {}, bare(url)), copy);
}

// Simple app glyphs for the share buttons (white on the app's colour).
const GLYPH = {
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2a8.8 8.8 0 0 0-7.6 13.2L3.2 20.8l4.5-1.2A8.8 8.8 0 1 0 12 3.2z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.2 7.6c.3 0 .6 0 .8.5l.8 1.8c.1.3 0 .5-.1.7l-.6.7c.6 1.2 1.6 2.2 2.9 2.8l.7-.8c.2-.2.4-.3.7-.1l1.8.8c.4.2.5.4.4.8-.2 1-1.1 1.7-2.1 1.7-3.3-.2-6.4-3.2-6.6-6.6 0-1 .6-1.9 1.3-2.3z" fill="#fff"/></svg>',
  messenger: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3C6.9 3 3 6.7 3 11.7c0 2.6 1.1 4.9 2.9 6.5v3.1l2.8-1.6c1 .3 2.1.4 3.3.4 5.1 0 9-3.7 9-8.4S17.1 3 12 3z" fill="#fff"/><path d="M6.6 14.3l2.9-4.6 2.6 2.1 3.3-2.1-2.9 4.6-2.6-2.1z" fill="#0084FF"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4.6" fill="none" stroke="#fff" stroke-width="1.9"/><circle cx="12" cy="12" r="3.7" fill="none" stroke="#fff" stroke-width="1.9"/><circle cx="16.6" cy="7.4" r="1.2" fill="#fff"/></svg>',
  line: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4C6.9 4 2.8 7.3 2.8 11.3c0 3.6 3.2 6.6 7.6 7.2l-.4 2c-.1.5.4.8.8.5l3.4-2.6c4.4-.6 7-3.6 7-7.1C21.2 7.3 17.1 4 12 4z" fill="#fff"/><text x="12" y="13.4" text-anchor="middle" font-family="Arial, sans-serif" font-size="5" font-weight="800" fill="#06C755">LINE</text></svg>'
};

// Share buttons: WhatsApp, Messenger, Instagram, LINE (+ the phone's own share sheet when there is one).
// Messenger (2026-12-09, was Facebook, which posts a link rather than sending it to someone): it has no web link that
// carries a text without a Facebook app id, so the message is copied first; a phone then opens the Messenger app with the
// link (fb-messenger://share), a computer opens messenger.com, and they paste it.
// `message` is the text, `url` the link it is about.
// `only` = which apps (their class names) to show; `compact` = icons only, the names kept for screen readers.
export function shareRow(message, url, { only, compact, onShare } = {}) {
  const text = `${message}\n${url}`;
  const app = (name, cls, href, onclick) => (only && !only.includes(cls) ? null : h('a', { class: `share-app ${cls}`, href, target: '_blank', rel: 'noopener', onclick: ev => { onclick?.(ev); onShare?.(); }, 'aria-label': name, title: name },
    h('span', { class: 'share-ico', html: GLYPH[cls] || icon.share(20) }), h('span', {}, name)));
  const row = h('div', { class: 'sharerow' + (compact ? ' compact' : '') },
    app('WhatsApp', 'whatsapp', waShare(text)),
    app('Messenger', 'messenger', MOBILE ? `fb-messenger://share/?link=${encodeURIComponent(url)}` : 'https://www.messenger.com/',
      () => copyText(text, 'Copied. Paste it in your Messenger chat.')),
    // Instagram has no web share link: copy the message, then open the DMs to paste it
    app('Instagram', 'instagram', 'https://www.instagram.com/direct/inbox/', () => copyText(text, 'Copied. Paste it in your Instagram message.')),
    app('LINE', 'line', `https://line.me/R/share?text=${encodeURIComponent(text)}`));
  if (navigator.share) {
    row.append(h('button', { type: 'button', class: 'share-app more', 'aria-label': 'More', title: 'More', onclick: () => navigator.share({ text: message, url }).then(() => onShare?.()).catch(() => {}) },
      h('span', { class: 'share-ico', html: icon.share(20) }), h('span', {}, 'More')));
  }
  return row;
}
