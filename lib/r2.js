// Cloudflare R2 (2026-12-18, asked by Revallo: Upstash's free 256 MB filled up with audio). The recordings live in a
// private R2 bucket; everything else stays in Redis. No library: R2 speaks the S3 API, signed here with AWS Signature V4
// (node:crypto). Env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET (a token with Object Read & Write
// on that bucket only). The bucket is never public: a voice still only leaves through api/ after its checks.
import { createHash, createHmac } from 'node:crypto';

const env = (k) => (process.env[k] || '').trim();
const ACCOUNT = env('R2_ACCOUNT_ID');
const KEY_ID = env('R2_ACCESS_KEY_ID');
const SECRET = env('R2_SECRET_ACCESS_KEY');
const BUCKET = env('R2_BUCKET');
export const r2Ready = Boolean(ACCOUNT && KEY_ID && SECRET && BUCKET);
const HOST = `${ACCOUNT}.r2.cloudflarestorage.com`;
const ORIGIN = env('R2_ENDPOINT') || `https://${HOST}`; // R2_ENDPOINT only for tests (tests/r2.mjs runs a fake one)

const sha = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

async function call(method, key, { body, query = {}, headers = {}, timeout = 20000 } = {}) {
  const amzDate = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const date = amzDate.slice(0, 8);
  const uri = `/${BUCKET}${key ? '/' + key.split('/').map(enc).join('/') : ''}`;
  const qs = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(String(query[k]))}`).join('&');
  const payload = body ? sha(body) : sha('');
  const signed = { host: HOST, 'x-amz-content-sha256': payload, 'x-amz-date': amzDate };
  for (const [k, v] of Object.entries(headers)) signed[k.toLowerCase()] = String(v);
  const names = Object.keys(signed).sort();
  const canonical = [method, uri, qs, names.map((n) => `${n}:${signed[n]}\n`).join(''), names.join(';'), payload].join('\n');
  const scope = `${date}/auto/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha(canonical)].join('\n');
  const kSign = hmac(hmac(hmac(hmac('AWS4' + SECRET, date), 'auto'), 's3'), 'aws4_request');
  const auth = `AWS4-HMAC-SHA256 Credential=${KEY_ID}/${scope}, SignedHeaders=${names.join(';')}, Signature=${hmac(kSign, toSign).toString('hex')}`;
  const { host, ...sent } = signed;
  return fetch(`${ORIGIN}${uri}${qs ? '?' + qs : ''}`, {
    method, body, headers: { ...sent, Authorization: auth }, signal: AbortSignal.timeout(timeout)
  });
}

async function fail(res, what) {
  const text = await res.text().catch(() => '');
  const code = text.match(/<Code>([^<]+)<\/Code>/)?.[1] || '';
  return new Error(`R2 ${what} ${res.status}${code ? ' ' + code : ''}`);
}

// overwrite: false = only when nothing is there yet (If-None-Match: *), like Redis SET NX.
export async function r2Put(key, body, contentType, { overwrite = false } = {}) {
  const headers = { 'content-type': contentType || 'application/octet-stream' };
  if (!overwrite) headers['if-none-match'] = '*';
  const res = await call('PUT', key, { body, headers, timeout: 30000 });
  if (res.status === 412) throw new Error('Object already exists: ' + key);
  if (!res.ok) throw await fail(res, 'put');
}

export async function r2Get(key) {
  const res = await call('GET', key);
  if (res.status === 404) { await res.body?.cancel(); return null; }
  if (!res.ok) throw await fail(res, 'get');
  return Buffer.from(await res.arrayBuffer());
}

export async function r2Delete(key) {
  const res = await call('DELETE', key);
  if (!res.ok && res.status !== 404) throw await fail(res, 'delete');
}

// → Map(key → bytes) under a prefix (one call per 1,000 objects).
export async function r2List(prefix = '') {
  const out = new Map();
  let token;
  do {
    const query = { 'list-type': 2, prefix, ...(token ? { 'continuation-token': token } : {}) };
    const res = await call('GET', '', { query });
    if (!res.ok) throw await fail(res, 'list');
    const xml = await res.text();
    for (const [, item] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = item.match(/<Key>([^<]*)<\/Key>/)?.[1];
      if (key) out.set(key.replace(/&amp;/g, '&'), Number(item.match(/<Size>(\d+)<\/Size>/)?.[1] || 0));
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? xml.match(/<NextContinuationToken>([^<]+)</)?.[1] : null;
  } while (token);
  return out;
}
