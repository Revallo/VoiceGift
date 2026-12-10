// Email (2026-12-08): one short email to a Gmail that has no account here yet, when it is invited to record or sent a
// gift, so they know it waits for them; and (2026-12-09) one to each friend who got a thank-you. Nothing else is ever
// emailed. No library, node only. Off until one of these is set:
//   RESEND_API_KEY + MAIL_FROM ("Voice Gift <invite@your-domain>")   the real launch: needs a domain of our own,
//                                                                     verified at resend.com (SPF + DKIM in its DNS)
//   GMAIL_USER + GMAIL_APP_PASSWORD                                   for now: a Gmail made for Voice Gift only (never a
//                                                                     person's own), 2-Step Verification on, then an App
//                                                                     password (myaccount.google.com → Security). ~500 a day.
// Resend wins when both are set. The links point at PUBLIC_URL, else Vercel's production address
// (VERCEL_PROJECT_PRODUCTION_URL, a custom domain once there is one), else the address the request came in on (local).
// Contract:
//   mailReady()                              → 'resend' | 'gmail' | null
//   siteOrigin(req)                          → 'https://…' (no trailing slash)
//   inviteMail({ from, recipient, url })     → { subject, text, html }   from = the organizer's name
//   giftMail({ from, url })                  → { subject, text, html }
//   thanksMail({ from, voice, url })         → { subject, text, html }   a friend got a thank-you (voice: true / false)
//   sendMail(to, { subject, text, html })    → true | false; never throws, done within 8 s (Vercel freezes a function once
//                                              it answered, so callers await it)
// An email never holds a key, a PIN, a voice or what anyone said: the person logs in with that Gmail and finds it there.
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';

const LIMIT_MS = 8000;
const ADDRESS = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

export function mailReady() {
  const e = process.env;
  if (e.RESEND_API_KEY && e.MAIL_FROM) return 'resend';
  if (e.GMAIL_USER && e.GMAIL_APP_PASSWORD) return 'gmail';
  return null;
}

export function siteOrigin(req) {
  const set = process.env.PUBLIC_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  if (set) return set.replace(/\/+$/, '');
  const host = String(req?.headers?.host || 'localhost:3000');
  return `${/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? 'http' : 'https'}://${host}`;
}

// ---------- the two emails ----------
const oneLine = (s, max = 80) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The page's own look: ink background, paper words, an orange button with ink text. Inline styles only (mail apps).
function layout({ lead, body, button, url, note }) {
  return `<!doctype html><html><body style="margin:0;background:#0B0A09;padding:32px 16px;font-family:Inter,Arial,sans-serif;color:#F4EFE8">
<div style="max-width:440px;margin:0 auto">
<p style="margin:0 0 28px;font-weight:900;font-size:18px;letter-spacing:.02em">Voice <span style="color:#FF5A1F">Gift</span></p>
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;font-weight:800">${esc(lead)}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.5;color:#A39C93">${esc(body)}</p>
<a href="${esc(url)}" style="display:inline-block;background:#FF5A1F;color:#0B0A09;text-decoration:none;font-weight:700;font-size:15px;padding:13px 22px;border-radius:10px">${esc(button)}</a>
<p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:#A39C93">${esc(note)}</p>
</div></body></html>`;
}

// The card look (2026-12-10, asked by Revallo; the thank-you only for now, invite and gift keep layout() above): the face of
// the person it is about (initials on solid orange in two quiet rings), a voice drawn as bars, a big title with the name in
// orange, the orange button, then the note and a faded wordmark like the home's footer. Tables + inline styles only, no
// images and no SVG (Gmail strips SVG; an image would ask "Display images"), bgcolor everywhere for dark-mode clients.
// Outlook desktop shows the circles square; everything else holds. A hidden preheader is the inbox's preview line.
const C = { ink: '#0B0A09', ink2: '#161412', ink3: '#24201C', paper: '#F4EFE8', mute: '#A39C93', orange: '#FF5A1F', amber: '#FFB020', ring: '#3A342E' };
const SANS = "Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const WIDE = "Archivo,'Arial Black','Segoe UI',Helvetica,Arial,sans-serif";
const WAVE = [6, 10, 16, 12, 22, 30, 20, 36, 26, 44, 32, 52, 40, 30, 46, 36, 24, 40, 28, 18, 30, 22, 14, 20, 12, 8, 12, 6];

const initials = (name) => {
  const w = oneLine(name, 60).split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] || '') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase() || '♥';
};

function wave() {
  const n = WAVE.length;
  const cells = WAVE.map((h, i) => {
    const mid = Math.abs(i - n / 2) < n / 5; // the middle of the voice orange, the ends amber
    return `<td valign="middle" style="padding:0 2px"><div style="width:4px;height:${h}px;border-radius:2px;background:${mid ? C.orange : C.amber};opacity:${(0.45 + (h / 52) * 0.55).toFixed(2)}"></div></td>`;
  }).join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr style="height:56px">${cells}</tr></table>`;
}

function face(name) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td style="border:1px solid ${C.ink3};border-radius:999px;padding:12px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border:1px solid ${C.ring};border-radius:999px;padding:9px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="64" height="64" align="center" valign="middle" bgcolor="${C.orange}" style="width:64px;height:64px;border-radius:999px;background:${C.orange};color:${C.ink};font:900 24px/64px ${WIDE};letter-spacing:.02em">${esc(initials(name))}</td></tr></table>
</td></tr></table></td></tr></table>`;
}

// who = the person it is about (their face and the orange part of the title, between titleStart and titleEnd)
function cardLayout({ preheader, tag, who, titleStart = '', titleEnd = '', body, button, url, note }) {
  const title = `${esc(titleStart)}<span style="color:${C.orange}">${esc(who)}</span>${esc(titleEnd)}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>Voice Gift</title></head>
<body style="margin:0;padding:0;background:${C.ink}" bgcolor="${C.ink}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.ink}">${esc(preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.ink}" style="background:${C.ink}"><tr><td align="center" style="padding:28px 14px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px">
<tr><td style="padding:0 6px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="font:900 19px/1 ${WIDE};color:${C.paper};letter-spacing:.01em">Voice <span style="color:${C.orange}">Gift</span></td>
<td align="right" style="font:700 11px/1 ${SANS};color:${C.mute};letter-spacing:.16em;text-transform:uppercase">${esc(tag)}</td>
</tr></table></td></tr>
<tr><td bgcolor="${C.ink2}" style="background:${C.ink2};border:1px solid ${C.ink3};border-radius:20px;padding:34px 26px 30px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center">${face(who)}</td></tr>
<tr><td align="center" style="padding:18px 0 22px">${wave()}</td></tr>
<tr><td align="center" style="font:900 28px/1.2 ${WIDE};color:${C.paper};letter-spacing:-.01em;padding:0 4px;word-break:break-word;overflow-wrap:anywhere">${title}</td></tr>
<tr><td align="center" style="font:400 15px/1.6 ${SANS};color:${C.mute};padding:12px 6px 0;word-break:break-word;overflow-wrap:anywhere">${esc(body)}</td></tr>
<tr><td align="center" style="padding:26px 0 0">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${C.orange}" style="background:${C.orange};border-radius:10px">
<a href="${esc(url)}" style="display:inline-block;padding:15px 30px;font:800 15px/1 ${SANS};color:${C.ink};text-decoration:none;letter-spacing:.01em">${esc(button)}&nbsp;&nbsp;&rarr;</a>
</td></tr></table></td></tr>
</table></td></tr>
<tr><td style="padding:30px 10px 0"><div style="height:1px;background:${C.ink3};line-height:1px;font-size:1px">&nbsp;</div></td></tr>
<tr><td style="padding:18px 10px 0;font:400 12px/1.6 ${SANS};color:${C.mute}">${esc(note)}</td></tr>
<tr><td style="padding:22px 10px 0;font:900 46px/1 ${WIDE};color:${C.ink3};letter-spacing:-.02em;white-space:nowrap">Voice Gift</td></tr>
</table></td></tr></table></body></html>`;
}

const NOTE = 'Log in with Google using this Gmail to find it. You got this email because someone typed your address on Voice Gift.';

export function inviteMail({ from, recipient, url }) {
  const who = oneLine(from, 60) || 'A friend', forName = oneLine(recipient, 60);
  const lead = `${who} asks for your voice`;
  const body = `${who} is making a Voice Gift for ${forName}: friends each record a few words, and it all opens together for ${forName}. Add yours.`;
  return {
    subject: `${who} asks for your voice for ${forName}`,
    text: `${lead}\n\n${body}\n\nRecord your voice: ${url}\n\n${NOTE}\n`,
    html: layout({ lead, body, button: 'Record your voice', url, note: NOTE })
  };
}

export function giftMail({ from, url }) {
  const who = oneLine(from, 60) || 'A friend';
  const lead = 'A gift for you';
  const body = `${who} sent you a Voice Gift: voices of the people who love you, waiting to be opened.`;
  return {
    subject: `${who} sent you a Voice Gift`,
    text: `${lead}\n\n${body}\n\nOpen it: ${url}\n\n${NOTE}\n`,
    html: layout({ lead, body, button: 'Open your gift', url, note: NOTE })
  };
}

// A friend who recorded got a thank-you (2026-12-09): they may not open Voice Gift again for days, so they are told.
// Never the voice or the note itself: it plays on their Voice Gift home (only for them, and 7 days once opened).
export function thanksMail({ from, voice, url }) {
  const who = oneLine(from, 60) || 'Your friend';
  const lead = `${who} thanked you`;
  const body = `${who} opened the Voice Gift you added your voice to, and ${voice ? 'recorded a thank-you for you' : 'wrote you a thank-you'}. It’s waiting on your Voice Gift home.`;
  const note = 'Log in with Google using this Gmail to see it. You got this email because you recorded a voice on Voice Gift.';
  const button = voice ? 'Hear it' : 'Read it';
  const preheader = voice ? `${who} recorded a thank-you for you.` : `${who} wrote you a thank-you.`;
  return {
    subject: lead,
    text: `${lead}\n\n${body}\n\n${button}: ${url}\n\n${note}\n`,
    html: cardLayout({ preheader, tag: 'Thank-you', who, titleEnd: ' thanked you', body, button, url, note })
  };
}

// ---------- sending ----------
export async function sendMail(to, msg, { connect = tls.connect, fetchFn = fetch } = {}) {
  const how = mailReady();
  if (!how || !ADDRESS.test(String(to)) || String(to).length > 254) return false;
  const mail = { to: String(to), subject: oneLine(msg.subject, 200), text: String(msg.text || ''), html: String(msg.html || '') };
  try {
    return await within(how === 'resend' ? viaResend(mail, fetchFn) : viaGmail(mail, connect), LIMIT_MS);
  } catch (e) {
    console.error(`mail (${how}) failed:`, e.message); // never the address: the logs are not the place for it
    return false;
  }
}

function within(p, ms) {
  let timer;
  return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(new Error('timed out')), ms); })]).finally(() => clearTimeout(timer));
}

async function viaResend(mail, fetchFn) {
  const r = await fetchFn('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html })
  });
  if (!r.ok) throw new Error(`Resend answered ${r.status}`);
  return true;
}

// RFC 5322 with a text and an HTML part. Words in headers are RFC 2047 encoded (names may be any language).
const word = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`);
const b64lines = (s) => Buffer.from(s).toString('base64').replace(/.{76}/g, '$&\r\n');

export function buildMessage({ from, to, subject, text, html }) {
  const cut = `vg-${randomBytes(12).toString('hex')}`;
  return [
    `From: ${word('Voice Gift')} <${from}>`,
    `To: <${to}>`,
    `Subject: ${word(subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomBytes(16).toString('hex')}@${from.split('@')[1]}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${cut}"`,
    '',
    `--${cut}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64lines(text),
    `--${cut}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64lines(html),
    `--${cut}--`, ''
  ].join('\r\n');
}

// SMTP over TLS (smtp.gmail.com:465): EHLO, AUTH PLAIN with the app password, one MAIL / RCPT / DATA, QUIT.
// The body is base64, so no line starts with a dot. SMTP_HOST / SMTP_PORT only for the test.
async function viaGmail(mail, connect) {
  const user = process.env.GMAIL_USER, pass = String(process.env.GMAIL_APP_PASSWORD).replace(/\s+/g, '');
  const host = process.env.SMTP_HOST || 'smtp.gmail.com', port = Number(process.env.SMTP_PORT) || 465;
  const sock = connect({ host, port, servername: host });
  const replies = reader(sock);
  try {
    await replies.expect(220);
    sock.write('EHLO voicegift\r\n'); await replies.expect(250);
    sock.write(`AUTH PLAIN ${Buffer.from(`\0${user}\0${pass}`).toString('base64')}\r\n`); await replies.expect(235);
    sock.write(`MAIL FROM:<${user}>\r\n`); await replies.expect(250);
    sock.write(`RCPT TO:<${mail.to}>\r\n`); await replies.expect(250);
    sock.write('DATA\r\n'); await replies.expect(354);
    sock.write(`${buildMessage({ ...mail, from: user })}\r\n.\r\n`); await replies.expect(250);
    sock.write('QUIT\r\n'); await replies.expect(221).catch(() => {}); // sent already: a lost goodbye changes nothing
    return true;
  } finally {
    sock.end();
    setTimeout(() => sock.destroy(), 500).unref?.();
  }
}

// Whole SMTP replies, one at a time ("250-…" lines go on, "250 …" ends one).
function reader(sock) {
  let buf = '', lines = [], waiting = null, failed = null;
  const settle = () => {
    if (!waiting) return;
    if (failed) { const w = waiting; waiting = null; return w.no(failed); }
    const end = lines.findIndex((l) => /^\d{3}(?: |$)/.test(l));
    if (end < 0) return;
    const reply = lines.slice(0, end + 1);
    lines = lines.slice(end + 1);
    const w = waiting; waiting = null;
    w.ok(reply);
  };
  sock.setEncoding?.('utf8');
  sock.on('data', (d) => {
    buf += d;
    const parts = buf.split('\r\n');
    buf = parts.pop();
    lines.push(...parts);
    settle();
  });
  sock.on('error', (e) => { failed = e; settle(); });
  sock.on('close', () => { failed ||= new Error('connection closed'); settle(); });
  return {
    async expect(code) {
      const reply = await new Promise((ok, no) => { waiting = { ok, no }; settle(); });
      const got = Number(reply.at(-1).slice(0, 3));
      if (got !== code) throw new Error(`SMTP answered ${got}, wanted ${code}`); // the reply text may hold the address: not logged
      return reply;
    }
  };
}
