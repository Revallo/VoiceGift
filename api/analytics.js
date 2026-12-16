// /admin/analytics, the team's one page (2026-12-16, asked by Revallo: everything behind one link).
// GET  /api/analytics (header X-Admin-Key only) → daily counts, sources, pages / countries / devices, how many captions the
//      speakers fixed and how many reached TWM, the accounts (name, email, dates), and about how full the storage is.
//      Never a recording, a caption or a gift's link.
// POST /api/analytics { id, source, page? } → counts one page load (assets/visit.js)
import { createHash } from 'node:crypto';
import { HttpError, jsonBody, requireAdmin, route, send } from '../lib/http.js';
import { addView, trafficCounts, trafficKinds, jsonRecords, listPaths } from '../lib/store.js';

const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' });
const dayOf = timestamp => calendar.format(new Date(timestamp));
const sources = ['Instagram', 'TikTok', 'Facebook', 'YouTube', 'Other', 'Direct'];
// The kind of page, never its address: a gift's link must not end up in a report.
const pages = ['Home', 'Make a gift', 'Record a voice', 'Open a gift', 'Sample gift', 'Gift dashboard', 'Log in', 'Profile', 'Privacy', 'Other'];
function deviceOf(agent) {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(agent)) return 'Tablet';
  return /Mobi|iPhone|Android/i.test(agent) ? 'Phone' : 'Computer';
}
// What one stored file takes: storage keeps it as base64 (lib/store.js), and a voice is 16 kHz mono 16-bit WAV.
const STORAGE_LIMIT = 256 * 1024 * 1024; // Upstash's free plan
const base64 = (bytes) => Math.ceil(bytes / 3) * 4;
const empty = () => ({ views: 0, visitors: 0, accounts: 0, gifts: 0, voices: 0, replies: 0 });

async function report() {
  const now = Date.now();
  const days = Array.from({ length: 14 }, (_, i) => ({ date: dayOf(now - i * 86400000), ...empty() }));
  const recent = new Map(days.map(row => [row.date, row]));
  const totals = empty();
  const channels = sources.map(name => ({ name, today: 0, total: 0 }));
  function count(date, field, n = 1) {
    totals[field] += n;
    if (recent.has(date)) recent.get(date)[field] += n;
  }
  // test data (scripts/seed.mjs, marked test: true): counted like the rest, and named, so nobody reads it as people
  const test = { accounts: 0, gifts: 0, voices: 0, replies: 0, visitors: 0 };
  const [traffic, kindCounts, users, gifts, runs] = await Promise.all([trafficCounts(), trafficKinds(), listPaths('users/'), listPaths('gifts/'), listPaths('seed/runs/')]);
  let since = null;
  for (const [key, value] of Object.entries(traffic)) {
    const [date, source] = key.split('/');
    if (!since || date < since) since = date;
    if (source === 'views') count(date, 'views', value);
    else {
      const channel = channels.find(c => c.name === source);
      if (!channel) continue;
      channel.total += value;
      if (date === days[0].date) channel.today += value;
      count(date, 'visitors', value);
    }
  }
  const kinds = { page: {}, country: {}, device: {} };
  let kindsSince = null;
  for (const [key, value] of Object.entries(kindCounts)) {
    const [date, kind, name] = key.split('/');
    if (!kinds[kind]) continue;
    if (!kindsSince || date < kindsSince) kindsSince = date;
    const row = kinds[kind][name] ||= { name, today: 0, total: 0 };
    row.total += value;
    if (date === days[0].date) row.today += value;
  }
  // Same rules as /admin/asr, so the two pages say the same: demo voices and test data are left out.
  const captions = { checked: 0, fixed: 0, twm: 0, synced: 0, unsynced: 0, overrides: 0 };
  const accounts = [];
  const voicesOf = {};
  let bytes = 0;
  const paths = users.filter(p => /^users\/[^/]+\/user\.json$/.test(p));
  const live = new Set(gifts.filter(p => p.endsWith('/gift.json')).map(p => p.split('/')[1]));
  for (const p of gifts) {
    const slug = p.split('/')[1];
    if (slug !== 'sample' && live.has(slug) && /^gifts\/[^/]+\/(gift|(?:msg|thanks)\/[^/]+)\.json$/.test(p)) paths.push(p);
  }
  for await (const [path, data] of jsonRecords([...paths, ...runs.filter(p => p.endsWith('.json'))])) {
    let field = null;
    bytes += base64(Buffer.byteLength(JSON.stringify(data)));
    if (data.audioPath) bytes += base64(44 + (data.durationSec || 0) * 32000);
    if (path.startsWith('seed/')) test.visitors += data.visits?.visitors?.length || 0;
    else if (path.startsWith('users/')) {
      count(dayOf(data.createdAt), field = 'accounts');
      if (!data.test) accounts.push({ id: data.id, name: data.name || '', email: data.email || '', createdAt: data.createdAt,
        lastLoginAt: data.lastLoginAt || null, gifts: Array.isArray(data.gifts) ? data.gifts.length : 0 });
    }
    else if (path.split('/')[2] === 'gift.json') count(dayOf(data.createdAt), field = 'gifts');
    else if (data.finalText && !data.demo) {
      count(dayOf(data.firstSavedAt || data.createdAt), field = path.split('/')[2] === 'thanks' ? 'replies' : 'voices');
      if (!data.test) {
        if (data.userId) voicesOf[data.userId] = (voicesOf[data.userId] || 0) + 1;
        captions.checked++;
        if (data.edited) captions.fixed++;
        if (data.asrProvider === 'twm' && data.asrTaskId) {
          captions.twm++;
          captions[data.asrSync?.ok ? 'synced' : data.asrSync?.override ? 'overrides' : 'unsynced']++;
        }
      }
    }
    if (field && data.test) test[field]++;
  }
  // older accounts keep their gifts as files, not as a list in user.json
  const giftFiles = {};
  for (const p of users) if (p.split('/')[2] === 'gifts') giftFiles[p.split('/')[1]] = (giftFiles[p.split('/')[1]] || 0) + 1;
  const people = accounts.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map(({ id, ...a }) => ({ ...a, gifts: a.gifts || giftFiles[id] || 0, voices: voicesOf[id] || 0 }));
  const listed = Object.fromEntries(Object.entries(kinds).map(([k, rows]) => [k, Object.values(rows)]));
  return { days, totals, channels, since, test, kinds: listed, kindsSince, captions, accounts: people, storage: { bytes, limit: STORAGE_LIMIT } };
}

export default route({
  async GET(req, res) {
    if (!req.headers['x-admin-key']) throw new HttpError(403, 'Admin key required.');
    requireAdmin(req, 'Analytics');
    send(res, 200, await report());
  },
  async POST(req, res) {
    if (!req.headers['content-type']?.startsWith('application/json') || Number(req.headers['content-length']) > 512)
      throw new HttpError(400, 'Invalid event');
    if (/bot|spider|crawler|facebookexternalhit|preview|lighthouse/i.test(req.headers['user-agent'] || '')) return send(res, 204);
    const { id, source, page } = (await jsonBody(req)) || {};
    if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id) || !sources.includes(source))
      throw new HttpError(400, 'Invalid event');
    const day = dayOf(Date.now());
    await addView(day, source, createHash('sha256').update(day + id).digest('hex'), {
      page: pages.includes(page) ? page : '', // a script from before 2026-12-16 sends none
      country: /^[A-Z]{2}$/.test(req.headers['x-vercel-ip-country'] || '') ? req.headers['x-vercel-ip-country'] : '',
      device: deviceOf(req.headers['user-agent'] || '')
    });
    send(res, 204);
  }
});
