import { createHash } from 'node:crypto';
import { HttpError, jsonBody, requireAdmin, route, send } from '../lib/http.js';
import { addView, trafficCounts, jsonRecords, listPaths } from '../lib/store.js';

const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' });
const dayOf = timestamp => calendar.format(new Date(timestamp));
const sources = ['Instagram', 'TikTok', 'Facebook', 'YouTube', 'Other', 'Direct'];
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
  const [traffic, users, gifts] = await Promise.all([trafficCounts(), listPaths('users/'), listPaths('gifts/')]);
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
  const paths = users.filter(p => /^users\/[^/]+\/user\.json$/.test(p));
  const live = new Set(gifts.filter(p => p.endsWith('/gift.json')).map(p => p.split('/')[1]));
  for (const p of gifts) {
    const slug = p.split('/')[1];
    if (slug !== 'sample' && live.has(slug) && /^gifts\/[^/]+\/(gift|(?:msg|thanks)\/[^/]+)\.json$/.test(p)) paths.push(p);
  }
  for await (const [path, data] of jsonRecords(paths)) {
    if (path.startsWith('users/')) count(dayOf(data.createdAt), 'accounts');
    else if (path.split('/')[2] === 'gift.json') count(dayOf(data.createdAt), 'gifts');
    else if (data.finalText && !data.demo) {
      count(dayOf(data.firstSavedAt || data.createdAt), path.split('/')[2] === 'thanks' ? 'replies' : 'voices');
    }
  }
  return { days, totals, channels, since };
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
    const { id, source } = (await jsonBody(req)) || {};
    if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id) || !sources.includes(source))
      throw new HttpError(400, 'Invalid event');
    const day = dayOf(Date.now());
    await addView(day, source, createHash('sha256').update(day + id).digest('hex'));
    send(res, 204);
  }
});
