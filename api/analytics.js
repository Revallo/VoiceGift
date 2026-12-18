// /admin/analytics, the team's one page (2026-12-16, asked by Revallo: everything behind one link).
// GET  /api/analytics (header X-Admin-Key only) → daily counts, sources, pages / countries / devices, how many captions the
//      speakers fixed and how many reached TWM, the accounts (name, email, dates), and about how full the storage is.
//      Transcript text is only returned on explicit admin request.
// POST /api/analytics { id, source, page? } → counts one page load (assets/visit.js)
// POST /api/analytics { action: "move-audio" } (header X-Admin-Key) → moves recordings from Redis to R2 for ~35 s,
//      → { moved, left, failed } (the Storage block's button calls it again until nothing is left)
import { priorLogins, priorShare } from '../lib/activity.js';
import { isTeam } from '../lib/analytics-team.js';
import { computeWordDiffs } from '../public/assets/word-diff.js';
import { createHash } from 'node:crypto';
import { HttpError, jsonBody, requireAdmin, route, send } from '../lib/http.js';
import { addView, trafficCounts, trafficKinds, jsonRecords, listPaths, audioInR2, moveAudioToR2, useR2 } from '../lib/store.js';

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
const R2_LIMIT = 10 * 1024 ** 3; // Cloudflare R2's free 10 GB (recordings, 2026-12-18)
const base64 = (bytes) => Math.ceil(bytes / 3) * 4;
const empty = () => ({ views: 0, visitors: 0, accounts: 0, logins: 0, shares: 0, gifts: 0, voices: 0, replies: 0, corrected: 0, fixes: 0 });

// Ignore changes to punctuation, spacing around punctuation and letter case.
const words = text => String(text ?? '').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ') || '';

async function report(includeTraining) {
  const now = Date.now();
  const days = Array.from({ length: 14 }, (_, i) => ({ date: dayOf(now - i * 86400000), ...empty() }));
  const recent = new Map(days.map(row => [row.date, row]));
  const totals = empty();
  const channels = sources.map(name => ({ name, today: 0, total: 0 }));
  function count(date, field, n = 1) {
    totals[field] += n;
    if (recent.has(date)) recent.get(date)[field] += n;
  }
  // Keep seed counts separate from actual activity.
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
  const captions = { checked: 0, fixed: 0, twm: 0, synced: 0, unsynced: 0, overrides: 0 };
  const training = [];
  const history = { logins: 0, shares: 0 };
  const accounts = new Map();
  const owners = new Map();
  const excluded = new Set();
  let bytes = 0, waiting = 0;
  const r2 = includeTraining ? null : await audioInR2(); // the recordings already in R2 are not in Redis any more
  function size(data) {
    bytes += base64(Buffer.byteLength(JSON.stringify(data)));
    if (data.audioPath && !r2?.has(data.audioPath)) {
      bytes += base64(44 + (data.durationSec || 0) * 32000);
      waiting++;
    }
  }
  // Resolve ownership before counting any messages, including old gift indexes.
  for (const p of users) {
    const match = p.match(/^users\/([^/]+)\/gifts\/([^/]+)\.json$/);
    if (match) owners.set(match[2], match[1]);
  }
  const profiles = users.filter(p => /^users\/[^/]+\/user\.json$/.test(p));
  for await (const [path, data] of jsonRecords([...profiles, ...runs.filter(p => p.endsWith('.json'))])) {
    size(data);
    if (path.startsWith('seed/')) {
      test.visitors += data.visits?.visitors?.length || 0;
      continue;
    }
    const id = data.id || path.split('/')[1];
    for (const slug of data.gifts || []) owners.set(slug, id);
    if (data.test) test.accounts++;
    if (data.test || isTeam(id)) {
      excluded.add(id);
      continue;
    }
    count(dayOf(data.createdAt), 'accounts');
    for (const time of priorLogins(data)) {
      count(dayOf(time), 'logins');
      history.logins++;
    }
    accounts.set(id, { name: data.name || '', email: data.email || '', createdAt: data.createdAt,
      lastLoginAt: data.lastLoginAt || null, gifts: 0, voices: 0 });
  }
  const live = new Set();
  const skip = id => excluded.has(id) || isTeam(id);
  const giftPaths = gifts.filter(p => /^gifts\/[^/]+\/gift\.json$/.test(p) && p !== 'gifts/sample/gift.json');
  for await (const [path, gift] of jsonRecords(giftPaths)) {
    size(gift);
    const slug = path.split('/')[1];
    const owner = gift.ownerId || owners.get(slug);
    if (gift.test) test.gifts++;
    if (gift.test || skip(owner)) continue;
    live.add(slug);
    count(dayOf(gift.createdAt), 'gifts');
    const previous = priorShare(gift);
    if (previous) {
      count(dayOf(previous), 'shares');
      history.shares++;
    }
    if (accounts.has(owner)) accounts.get(owner).gifts++;
  }
  for (const path of [...users, ...gifts]) {
    const event = path.match(/^(users|gifts)\/([^/]+)\/activity\/(login|invite|recipient)\/(\d{13})-[a-f0-9-]+\.json$/);
    if (!event) continue;
    const [, group, id, kind, timestamp] = event;
    if (group === 'users' && kind === 'login' && accounts.has(id)) count(dayOf(Number(timestamp)), 'logins');
    if (group === 'gifts' && kind !== 'login' && live.has(id)) count(dayOf(Number(timestamp)), 'shares');
  }
  const recordings = gifts.filter(p => /^gifts\/[^/]+\/(msg|thanks)\/[^/]+\.json$/.test(p) && p.split('/')[1] !== 'sample');
  for await (const [path, data] of jsonRecords(recordings)) {
    size(data);
    if (!data.finalText || data.demo) continue;
    const [, slug, folder] = path.split('/');
    const field = folder === 'thanks' ? 'replies' : 'voices';
    if (data.test) test[field]++;
    if (data.test || !live.has(slug) || skip(data.userId)) continue;
    const date = dayOf(data.firstSavedAt || data.createdAt);
    count(date, field);
    if (accounts.has(data.userId)) accounts.get(data.userId).voices++;
    captions.checked++;
    if (data.edited) captions.fixed++;
    if (data.asrProvider === 'twm' && data.asrTaskId) {
      captions.twm++;
      captions[data.asrSync?.ok ? 'synced' : data.asrSync?.override ? 'overrides' : 'unsynced']++;
    }
    const original = data.asrText || '';
    const corrected = data.finalText;
    const changes = !original.trim() ? [] : Array.isArray(data.corrections) && data.corrections.length
      ? data.corrections : computeWordDiffs(original, corrected);
    const corrections = changes.filter(c => words(c?.from) !== words(c?.to))
      .map(c => ({ from: c.from || '', to: c.to || '' }));
    if (corrections.length) {
      count(date, 'corrected');
      count(date, 'fixes', corrections.length);
    }
    if (includeTraining) {
      // A guest on somebody else's gift is never the owner by default.
      const speaker = accounts.get(data.userId);
      training.push({
        date, original, corrected, corrections,
        account: speaker ? { name: speaker.name, email: speaker.email } : null,
        type: folder === 'thanks' ? 'Voice reply' : 'Gift voice'
      });
    }
  }
  if (includeTraining) return { training: training.sort((a,b) => b.date.localeCompare(a.date)) };
  const people = [...accounts.values()].sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const listed = Object.fromEntries(Object.entries(kinds).map(([k, rows]) => [k, Object.values(rows)]));
  return { days, totals, history, channels, since, test, kinds: listed, kindsSince, captions, accounts: people,
    teamExcluded: [...excluded].filter(isTeam).length, storage: { bytes, limit: STORAGE_LIMIT,
      r2: useR2 ? { on: Boolean(r2), bytes: r2 ? [...r2.values()].reduce((a, b) => a + b, 0) : 0, files: r2?.size || 0, limit: R2_LIMIT, waiting } : null } };
}

export default route({
  async GET(req, res) {
    if (!req.headers['x-admin-key']) throw new HttpError(403, 'Admin key required.');
    requireAdmin(req, 'Analytics');
    send(res, 200, await report(req.headers['x-include-training'] === '1'));
  },
  async POST(req, res) {
    if (req.headers['x-admin-key']) {
      requireAdmin(req, 'Analytics');
      const { action } = (await jsonBody(req)) || {};
      if (action !== 'move-audio') throw new HttpError(400, 'Unknown action');
      return send(res, 200, await moveAudioToR2({ budgetMs: 35000 }));
    }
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
