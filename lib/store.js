// Storage, three interchangeable backends with the same five functions (putObject, getObject, putJSON/getJSON, listPaths,
// deleteObject). Every object is addressed by a pathname like "gifts/dimas-k3f9/gift.json".
//
// 1. Upstash Redis (used when its REST URL + token are set; Vercel → Storage → Upstash → Redis connects them as
//    KV_REST_API_URL / KV_REST_API_TOKEN). Chosen 2026-11-19 after Vercel Blob's Hobby quota (2,000 writes + lists a
//    month, for the whole account) ran out. Free tier: 256 MB, 500k commands a month. No library: Upstash's REST API.
//      vg:o:<pathname>  the object, base64 (WAVs are binary)
//      vg:paths         a sorted set of every pathname, so a prefix can be listed in one command (ZRANGE … BYLEX)
// 2. Vercel Blob, private store (BLOB_READ_WRITE_TOKEN / BLOB_STORE_ID), the earlier backend.
// 3. A local folder (.data/) during local development.
// Recordings (gifts/<slug>/audio|thanks-audio/<id>.wav) go to Cloudflare R2 instead (2026-12-18, lib/r2.js) when its keys
// are set and the store is Redis: Redis keeps their pathname in vg:paths, so listing and deleting a gift work as before.
// A voice not found in R2 is read from Redis (voices from before, until moveAudioToR2() has moved them), and a voice R2
// refuses to take is kept in Redis, so nothing is lost while R2 is down.

import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from './http.js';
import { r2Ready, r2Put, r2Get, r2Delete, r2List } from './r2.js';

const REDIS_URL = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const useRedis = Boolean(REDIS_URL && REDIS_TOKEN);
const useBlob = !useRedis && Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const LOCAL_DIR = path.join(process.cwd(), '.data');
// Windows (local only): replacing a file another request is reading or replacing at that moment fails with EPERM /
// EBUSY for a few ms. Tried again, it goes through (two writers at once: the last one wins, as in Redis).
async function renameRetry(from, to) {
  for (let i = 0; ; i++) {
    try { return await fs.rename(from, to); } catch (e) {
      if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 15 * (i + 1)));
    }
  }
}

export const storageKind = useRedis ? 'upstash-redis' : useBlob ? 'vercel-blob' : 'local';
export const useR2 = r2Ready && useRedis;
export const isAudio = (pathname) => /^gifts\/[^/]+\/(audio|thanks-audio)\/[^/]+\.wav$/.test(pathname);
const inR2 = (pathname) => useR2 && isAudio(pathname);

if (storageKind === 'local' && process.env.VERCEL) {
  console.warn('No storage connected. In Vercel: Storage → Upstash → Redis → Connect to this project.');
}

function assertStorage() {
  if (storageKind === 'local' && process.env.VERCEL) {
    throw new HttpError(503, 'Storage is not connected yet. In Vercel: Storage → Upstash → Redis → Connect to this project, then redeploy.');
  }
}

// ---------- Upstash Redis (REST) ----------
const KEY = (pathname) => `vg:o:${pathname}`;
const PATHS = 'vg:paths';

async function redis(body, pipeline = false) {
  const res = await fetch(pipeline ? `${REDIS_URL}/pipeline` : REDIS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).catch(() => { throw new HttpError(503, 'Storage is unreachable just now. Please try again.'); });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(`Upstash ${res.status}: ${data?.error || 'no response'}`);
  if (pipeline) {
    const failed = data.find((r) => r.error);
    if (failed) throw new Error(`Upstash: ${failed.error}`);
    return data.map((r) => r.result);
  }
  if (data.error) throw new Error(`Upstash: ${data.error}`);
  return data.result;
}

// ---------- Vercel Blob ----------
let blobSdk;
async function sdk() {
  if (!blobSdk) blobSdk = await import('@vercel/blob');
  return blobSdk;
}

async function streamToBuffer(stream) {
  return Buffer.from(await new Response(stream).arrayBuffer());
}

// ---------- the five functions ----------
// overwrite: false refuses to replace an existing object (throws), like Blob's allowOverwrite: false.
export async function putObject(pathname, data, contentType, { overwrite = false } = {}) {
  assertStorage();
  const body = typeof data === 'string' ? Buffer.from(data) : data;
  if (inR2(pathname)) {
    try {
      await r2Put(pathname, body, contentType, { overwrite });
      await redis(['ZADD', PATHS, '0', pathname]);
      return;
    } catch (e) {
      if (/already exists/.test(e.message)) throw e;
      console.error('R2 refused a recording, kept in Redis:', e.message);
    }
  }
  if (useRedis) {
    const set = ['SET', KEY(pathname), body.toString('base64')];
    if (!overwrite) set.push('NX');
    const [ok] = await redis([set, ['ZADD', PATHS, '0', pathname]], true);
    if (ok !== 'OK') throw new Error('Object already exists: ' + pathname);
    return;
  }
  if (useBlob) {
    const { put } = await sdk();
    await put(pathname, body, { access: 'private', contentType, addRandomSuffix: false, allowOverwrite: overwrite, cacheControlMaxAge: 60 });
    return;
  }
  const file = path.join(LOCAL_DIR, pathname);
  await fs.mkdir(path.dirname(file), { recursive: true });
  // Written beside it first, then put in place in one step, so a reader at the same moment never gets half a file
  // (Redis is all-or-nothing too). Create only = a hard link, which fails when the name exists (like SET NX): two
  // writers at once can't both make it (lib/social.js locks with this).
  const tmp = `${file}.${process.pid}-${Math.random().toString(36).slice(2)}.tmp`;
  await fs.writeFile(tmp, body);
  try {
    if (overwrite) await renameRetry(tmp, file);
    else await fs.link(tmp, file);
  } catch (e) {
    throw e.code === 'EEXIST' ? new Error('Object already exists: ' + pathname) : e;
  } finally {
    await fs.rm(tmp, { force: true }); // after a rename there is nothing left to remove
  }
}

export async function getObject(pathname) {
  assertStorage();
  if (inR2(pathname)) {
    const found = await r2Get(pathname).catch((e) => { console.error('R2 read failed, trying Redis:', e.message); return null; });
    if (found) return found;
  }
  if (useRedis) {
    const value = await redis(['GET', KEY(pathname)]);
    return value == null ? null : Buffer.from(value, 'base64');
  }
  if (useBlob) {
    const { get } = await sdk();
    const result = await get(pathname, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200) return null;
    return streamToBuffer(result.stream);
  }
  try {
    return await fs.readFile(path.join(LOCAL_DIR, pathname));
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

export async function putJSON(pathname, obj, opts) {
  await putObject(pathname, JSON.stringify(obj), 'application/json', opts);
}

export async function getJSON(pathname) {
  const buf = await getObject(pathname);
  return buf ? JSON.parse(buf.toString('utf8')) : null;
}

// Returns pathnames under a prefix, sorted.
export async function listPaths(prefix) {
  assertStorage();
  if (useRedis) {
    // every pathname is ASCII, so "￿" sorts after anything that starts with the prefix
    const out = await redis(['ZRANGE', PATHS, `[${prefix}`, `(${prefix}￿`, 'BYLEX']);
    return out.sort();
  }
  if (useBlob) {
    const { list } = await sdk();
    const out = [];
    let cursor;
    do {
      const page = await list({ prefix, cursor, limit: 1000 });
      out.push(...page.blobs.map((b) => b.pathname));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return out.sort();
  }
  const base = path.join(LOCAL_DIR, prefix);
  const dir = prefix.endsWith('/') ? base : path.dirname(base);
  const out = [];
  async function walk(d) {
    let entries;
    try {
      entries = await fs.readdir(d, { withFileTypes: true });
    } catch (e) {
      if (e.code === 'ENOENT') return;
      throw e;
    }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) await walk(full);
      else if (!e.name.endsWith('.tmp')) { // not a file still being written
        const rel = path.relative(LOCAL_DIR, full).split(path.sep).join('/');
        if (rel.startsWith(prefix)) out.push(rel);
      }
    }
  }
  await walk(dir);
  return out.sort();
}

export async function deleteObject(pathname) {
  assertStorage();
  if (inR2(pathname)) await r2Delete(pathname);
  if (useRedis) {
    await redis([['DEL', KEY(pathname)], ['ZREM', PATHS, pathname]], true);
    return;
  }
  if (useBlob) {
    const { del } = await sdk();
    await del(pathname);
    return;
  }
  await fs.rm(path.join(LOCAL_DIR, pathname), { force: true });
}

// A counter that many requests at the same moment can't get past (2026-12-22, the wrong PINs of lib/limits.js): Redis adds
// in one step (INCRBY) and answers the new number, so a burst of requests each gets its own; kept for ttlSec, then it is
// gone by itself (its own key, not in vg:paths). Locally and on Blob: read, add, write (one writer at a time is enough there).
export async function countUp(pathname, by = 1, ttlSec = 0) {
  assertStorage();
  if (useRedis) {
    const key = `vg:n:${pathname}`;
    const [n] = await redis([['INCRBY', key, String(by)], ...(ttlSec ? [['EXPIRE', key, String(ttlSec)]] : [])], true);
    return Number(n);
  }
  const n = ((await getJSON(pathname))?.n || 0) + by;
  await putJSON(pathname, { n }, { overwrite: true });
  return n;
}

// The recordings already in R2 → Map(pathname → bytes), or null when R2 is off or can't be reached.
export async function audioInR2() {
  return useR2 ? r2List('gifts/').catch((e) => { console.error('R2 list failed:', e.message); return null; }) : null;
}

// Moves the recordings still in Redis to R2, one by one: copied, read back from R2 and compared, and only then taken out
// of Redis (the pathname stays in vg:paths). Stops after budgetMs, so a function never runs out of time; call again
// until `left` is 0. → { moved, left, failed }
export async function moveAudioToR2({ budgetMs = 40000 } = {}) {
  if (!useR2) throw new HttpError(409, 'R2 is not set up.');
  const start = Date.now();
  const audio = (await listPaths('gifts/')).filter(isAudio);
  const left = []; // still in Redis (also one already copied, when a run stopped between the copy and the delete)
  for (let i = 0; i < audio.length; i += 100) {
    const batch = audio.slice(i, i + 100);
    const exists = await redis(batch.map((p) => ['EXISTS', KEY(p)]), true);
    batch.forEach((p, j) => { if (exists[j]) left.push(p); });
  }
  let moved = 0, failed = 0;
  for (const p of left) {
    if (Date.now() - start > budgetMs) break;
    try {
      const value = await redis(['GET', KEY(p)]);
      if (value == null) { moved++; continue; } // deleted meanwhile
      const body = Buffer.from(value, 'base64');
      await r2Put(p, body, 'audio/wav', { overwrite: true });
      const back = await r2Get(p);
      if (!back || !back.equals(body)) { failed++; continue; } // stays in Redis
      await redis(['DEL', KEY(p)]);
      moved++;
    } catch (e) {
      console.error('Moving a recording to R2 failed:', e.message);
      failed++;
    }
  }
  return { moved, left: left.length - moved, failed };
}

// Bounded batches for admin reports. Only JSON metadata, never the audio objects.
export async function* jsonRecords(paths) {
  assertStorage();
  for (let i = 0; i < paths.length;) {
    const batch = paths.slice(i, i + (useRedis ? 50 : 8));
    i += batch.length;
    const records = useRedis
      ? (await redis(['MGET', ...batch.map(KEY)])).map(v => v && JSON.parse(Buffer.from(v, 'base64').toString()))
      : await Promise.all(batch.map(getJSON));
    for (let j = 0; j < batch.length; j++) {
      if (records[j]) yield [batch[j], records[j]];
    }
  }
}

// One atomic update per page load. Only the aggregate counts persist in Redis.
// `kinds` (2026-12-16) = { page, country, device }, each optional: pages count every load, country and device count a
// browser once a day like the source. Their own hash, so the daily counts stay as they were.
const trafficKey = 'vg:{traffic}:daily';
const kindsKey = 'vg:{traffic}:kinds';
export async function addView(day, source, visitor, { page = '', country = '', device = '' } = {}) {
  assertStorage();
  if (useRedis) {
    await redis(['EVAL', `
      redis.call('HINCRBY', KEYS[1], ARGV[1] .. '/views', 1)
      if redis.call('SADD', KEYS[2], ARGV[2]) == 1 then
        redis.call('EXPIRE', KEYS[2], 90000)
        redis.call('HINCRBY', KEYS[1], ARGV[1] .. '/' .. ARGV[3], 1)
        if ARGV[5] ~= '' then redis.call('HINCRBY', KEYS[3], ARGV[1] .. '/country/' .. ARGV[5], 1) end
        if ARGV[6] ~= '' then redis.call('HINCRBY', KEYS[3], ARGV[1] .. '/device/' .. ARGV[6], 1) end
      end
      if ARGV[4] ~= '' then redis.call('HINCRBY', KEYS[3], ARGV[1] .. '/page/' .. ARGV[4], 1) end
      return 1`, 3, trafficKey, 'vg:{traffic}:seen:' + day, kindsKey, day, visitor, source, page, country, device]);
    return;
  }
  // Local / Blob fallback: independent keys avoid lost increments on concurrent writes.
  await putJSON(`traffic/${day}/${Date.now()}-${crypto.randomUUID()}/${source}/${visitor}.json`, { page, country, device });
}

// → { '<day>/page/<name>': n, '<day>/country/<XX>': n, '<day>/device/<name>': n }
export async function trafficKinds() {
  assertStorage();
  const counts = {};
  if (useRedis) {
    const entries = await redis(['HGETALL', kindsKey]);
    for (let i = 0; i < entries.length; i += 2) counts[entries[i]] = Number(entries[i + 1]);
    return counts;
  }
  const seen = new Set();
  const add = (day, kind, name) => { if (name) counts[`${day}/${kind}/${name}`] = (counts[`${day}/${kind}/${name}`] || 0) + 1; };
  for await (const [p, data] of jsonRecords(await listPaths('traffic/'))) {
    const [, day, , , visitor] = p.split('/');
    add(day, 'page', data.page);
    if (seen.has(day + visitor)) continue;
    seen.add(day + visitor);
    add(day, 'country', data.country);
    add(day, 'device', data.device);
  }
  return counts;
}

export async function trafficCounts() {
  assertStorage();
  if (useRedis) {
    const entries = await redis(['HGETALL', trafficKey]);
    const counts = {};
    for (let i = 0; i < entries.length; i += 2) counts[entries[i]] = Number(entries[i + 1]);
    return counts;
  }
  const seen = new Set(), counts = {};
  const increment = key => { counts[key] = (counts[key] || 0) + 1; };
  for (const path of await listPaths('traffic/')) {
    const [, day, , source, visitor] = path.split('/');
    increment(day + '/views');
    if (seen.has(day + visitor)) continue;
    seen.add(day + visitor);
    increment(day + '/' + source);
  }
  return counts;
}
