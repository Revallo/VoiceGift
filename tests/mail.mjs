// Email (lib/mail.js): off until set up, the Gmail SMTP talk against a fake server, the Resend call with a fake fetch,
// the message (headers can't be injected, any language in the subject, no key or PIN in it), the 8 s limit and
// never throwing. Node only: no network, nothing is really sent.
// Run: node tests/mail.mjs  → prints "ERRORS none"
import assert from 'node:assert/strict';
import net from 'node:net';

for (const k of ['RESEND_API_KEY', 'MAIL_FROM', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'SMTP_HOST', 'SMTP_PORT', 'PUBLIC_URL', 'VERCEL_PROJECT_PRODUCTION_URL']) delete process.env[k];
const { mailReady, sendMail, siteOrigin, inviteMail, giftMail, thanksMail, buildMessage } = await import('../lib/mail.js');

const errors = [];
async function test(name, fn) {
  try {
    await fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    errors.push(`${name}: ${err.message}`);
    console.log(`FAIL  ${name}\n      ${err.message.split('\n').join('\n      ')}`);
  }
}
const env = (vars) => { for (const [k, v] of Object.entries(vars)) v == null ? delete process.env[k] : (process.env[k] = v); };
const unb64 = (part) => Buffer.from(part.replace(/\r\n/g, ''), 'base64').toString();

// A fake SMTP server: answers like Gmail, records what it was told. `fail` = the code it answers to that command.
function fakeSmtp({ fail = {}, silent = false } = {}) {
  const seen = { cmds: [], data: '' };
  const server = net.createServer((sock) => {
    if (silent) return;
    let buf = '', inData = false;
    const say = (s) => sock.write(s + '\r\n');
    say('220 fake ESMTP');
    sock.on('data', (d) => {
      buf += d;
      if (inData) {
        const end = buf.indexOf('\r\n.\r\n');
        if (end < 0) return;
        seen.data = buf.slice(0, end);
        buf = buf.slice(end + 5);
        inData = false;
        return say('250 2.0.0 OK queued');
      }
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        const verb = line.split(/[ :]/)[0].toUpperCase();
        seen.cmds.push(line);
        if (fail[verb]) { say(`${fail[verb]} no`); continue; }
        if (verb === 'EHLO') { say('250-fake'); say('250-AUTH LOGIN PLAIN'); say('250 SMTPUTF8'); }
        else if (verb === 'AUTH') say('235 2.7.0 Accepted');
        else if (verb === 'MAIL' || verb === 'RCPT') say('250 2.1.0 OK');
        else if (verb === 'DATA') { say('354 Go ahead'); inData = true; if (buf.includes('\r\n.\r\n')) sock.emit('data', ''); }
        else if (verb === 'QUIT') { say('221 bye'); sock.end(); }
      }
    });
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, seen, port: server.address().port })));
}
const plain = ({ host, port }) => net.connect({ host, port }); // the fake speaks SMTP without TLS

await test('off until set up: nothing is sent, no error', async () => {
  assert.equal(mailReady(), null);
  assert.equal(await sendMail('budi@gmail.com', inviteMail({ from: 'Rev', recipient: 'Dimas', url: 'https://x/g/a' })), false);
  env({ GMAIL_USER: 'vg@gmail.com' });
  assert.equal(mailReady(), null, 'a user without a password is not set up');
  env({ GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' });
  assert.equal(mailReady(), 'gmail');
  env({ RESEND_API_KEY: 're_x' });
  assert.equal(mailReady(), 'gmail', 'Resend needs MAIL_FROM too');
  env({ MAIL_FROM: 'Voice Gift <invite@example.com>' });
  assert.equal(mailReady(), 'resend', 'Resend wins when both are set');
  env({ RESEND_API_KEY: null, MAIL_FROM: null, GMAIL_USER: null, GMAIL_APP_PASSWORD: null });
});

await test('links: PUBLIC_URL, then Vercel production, then the request (local)', () => {
  assert.equal(siteOrigin({ headers: { host: 'localhost:3000' } }), 'http://localhost:3000');
  env({ VERCEL_PROJECT_PRODUCTION_URL: 'voicegift-one.vercel.app' });
  assert.equal(siteOrigin({ headers: { host: 'evil.example' } }), 'https://voicegift-one.vercel.app', 'never a Host header on Vercel');
  env({ PUBLIC_URL: 'https://voicegift.example.com/' });
  assert.equal(siteOrigin({}), 'https://voicegift.example.com');
  env({ PUBLIC_URL: null, VERCEL_PROJECT_PRODUCTION_URL: null });
});

await test('the emails: names in any language, escaped, no header injection, no key or PIN', () => {
  const m = inviteMail({ from: 'Rev <b>\r\nBcc: x@y.z', recipient: 'Dimas & 陈', url: 'https://vg.example/g/dimas-ab12' });
  assert.ok(!/[\r\n]/.test(m.subject), 'one line');
  assert.match(m.subject, /^Rev <b> Bcc: x@y\.z asks for your voice for Dimas & 陈$/);
  assert.ok(m.html.includes('Rev &lt;b&gt;') && !m.html.includes('<b>'), 'html escaped');
  assert.ok(m.html.includes('href="https://vg.example/g/dimas-ab12"') && m.text.includes('https://vg.example/g/dimas-ab12'));
  const g = giftMail({ from: 'Revallo', url: 'https://vg.example/login' });
  assert.equal(g.subject, 'Revallo sent you a Voice Gift');
  assert.ok(!/k=|pin|PIN/.test(g.text + g.html), 'no key or PIN');
  const tv = thanksMail({ from: 'Dimas', voice: true, url: 'https://vg.example/' });
  assert.equal(tv.subject, 'Dimas thanked you');
  assert.ok(tv.text.includes('Hear it: https://vg.example/') && tv.html.includes('recorded a thank-you'));
  const tn = thanksMail({ from: 'Dimas', voice: false, url: 'https://vg.example/' });
  assert.ok(tn.text.includes('Read it: https://vg.example/') && tn.text.includes('wrote you a thank-you'));
  const te = thanksMail({ from: 'Rev <b>', voice: true, url: 'https://vg.example/' }); // the card look: escaped name, initials, preheader
  assert.ok(!te.html.includes('<b>') && te.html.includes('Rev &lt;b&gt;') && te.html.includes('>R&lt;</td>') && te.html.includes('recorded a thank-you for you.&#8199;') && (te.html.match(/overflow-wrap:anywhere/g) || []).length === 2); // a long name wraps, never wider than a phone
  const raw = buildMessage({ from: 'vg@gmail.com', to: 'budi@gmail.com', subject: 'Untuk 陈 🎂', text: 'hi', html: '<p>hi</p>' });
  assert.match(raw, /^Subject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/m);
  assert.equal(raw.match(/^Subject: =\?UTF-8\?B\?(.+)\?=$/m)[1] && unb64(raw.match(/^Subject: =\?UTF-8\?B\?(.+)\?=$/m)[1]), 'Untuk 陈 🎂');
  assert.ok(raw.split('\r\n').every((l) => l.length <= 998), 'line length');
  assert.ok(!raw.split('\r\n').some((l) => l.startsWith('.')), 'no line starts with a dot');
});

await test('Gmail: EHLO, AUTH PLAIN with the app password, one MAIL / RCPT / DATA, QUIT', async () => {
  const { server, seen, port } = await fakeSmtp();
  env({ GMAIL_USER: 'vg@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port) });
  const ok = await sendMail('budi@gmail.com', inviteMail({ from: 'Revallo', recipient: 'Dimas', url: 'https://vg.example/g/dimas-ab12' }), { connect: plain });
  server.close();
  assert.equal(ok, true);
  assert.deepEqual(seen.cmds.map((c) => c.split(/[ :]/)[0]), ['EHLO', 'AUTH', 'MAIL', 'RCPT', 'DATA', 'QUIT']);
  assert.equal(Buffer.from(seen.cmds[1].split(' ')[2], 'base64').toString(), '\0vg@gmail.com\0abcdefghijklmnop', 'spaces of the app password dropped');
  assert.equal(seen.cmds[2], 'MAIL FROM:<vg@gmail.com>');
  assert.equal(seen.cmds[3], 'RCPT TO:<budi@gmail.com>');
  assert.match(seen.data, /^From: Voice Gift <vg@gmail\.com>$/m);
  assert.match(seen.data, /^To: <budi@gmail\.com>$/m);
  const parts = seen.data.split(/\r\n--vg-[0-9a-f]+/);
  assert.ok(parts.some((p) => p.includes('text/plain') && unb64(p.split('\r\n\r\n')[1]).includes('Record your voice: https://vg.example/g/dimas-ab12')));
  assert.ok(parts.some((p) => p.includes('text/html') && unb64(p.split('\r\n\r\n')[1]).includes('Record your voice</a>')));
});

await test('Gmail refuses (wrong password, a bad address) or never answers: false, no throw, ≤ 8 s', async () => {
  for (const fail of [{ AUTH: 535 }, { RCPT: 550 }]) {
    const { server, port } = await fakeSmtp({ fail });
    env({ SMTP_PORT: String(port) });
    assert.equal(await sendMail('budi@gmail.com', giftMail({ from: 'R', url: 'https://x/login' }), { connect: plain }), false, JSON.stringify(fail));
    server.close();
  }
  const { server, port } = await fakeSmtp({ silent: true });
  env({ SMTP_PORT: String(port) });
  const t = Date.now();
  assert.equal(await sendMail('budi@gmail.com', giftMail({ from: 'R', url: 'https://x/login' }), { connect: plain }), false);
  assert.ok(Date.now() - t < 9000, 'gave up in time');
  server.close();
  assert.equal(await sendMail('bad\r\nRCPT TO:<x@y.z>', giftMail({ from: 'R', url: 'https://x/login' }), { connect: plain }), false, 'an address with a line break is never sent');
  env({ GMAIL_USER: null, GMAIL_APP_PASSWORD: null, SMTP_HOST: null, SMTP_PORT: null });
});

await test('Resend: one POST with the key, MAIL_FROM and both parts; an error answer = false', async () => {
  env({ RESEND_API_KEY: 're_test', MAIL_FROM: 'Voice Gift <invite@example.com>' });
  const calls = [];
  const fetchFn = async (url, init) => { calls.push({ url, init }); return { ok: calls.length === 1, status: calls.length === 1 ? 200 : 422 }; };
  const mail = giftMail({ from: 'Revallo', url: 'https://vg.example/login' });
  assert.equal(await sendMail('budi@gmail.com', mail, { fetchFn }), true);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.headers.authorization, 'Bearer re_test');
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.to, ['budi@gmail.com']);
  assert.equal(body.from, 'Voice Gift <invite@example.com>');
  assert.ok(body.text.includes('https://vg.example/login') && body.html.includes('Open your gift'));
  assert.equal(await sendMail('budi@gmail.com', mail, { fetchFn }), false);
  env({ RESEND_API_KEY: null, MAIL_FROM: null });
});

console.log(errors.length ? `ERRORS ${errors.length}\n${errors.join('\n')}` : 'ERRORS none');
process.exit(errors.length ? 1 : 0);
