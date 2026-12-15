// Isolated local test. Add --browser for the Playwright checks.
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const root = process.cwd();
const temp = await mkdtemp(join(tmpdir(), 'vg-analytics-'));
process.chdir(temp);
for (const name of ['VERCEL', 'KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL', 'BLOB_READ_WRITE_TOKEN', 'BLOB_STORE_ID']) delete process.env[name];
process.env.ADMIN_KEY = randomUUID();
const { putJSON, storageKind } = await import('../lib/store.js');
assert.equal(storageKind, 'local');
const { default: analytics } = await import('../api/analytics.js');
const server = createServer(async (req,res) => {
  const path = req.url.split('?')[0];
  if (path === '/api/analytics') return analytics(req,res);
  const file = path === '/admin/analytics' ? '/analytics.html' : path === '/' ? '/index.html' : path;
  if (!/^\/[a-zA-Z0-9/_.-]+$/.test(file) || file.includes('..')) return res.end();
  try {
    const data = await readFile(join(root, 'public', file));
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'text/html');
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
let browser;
try {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const url = base + '/api/analytics';
  const get = () => fetch(url, {headers:{'x-admin-key':process.env.ADMIN_KEY}}).then(r=>r.json());
  const hit = (source, agent = 'browser') => fetch(url, {method:'POST', headers:{'Content-Type':'application/json','user-agent':agent},body:JSON.stringify({id:'a'.repeat(32),source})});
  assert.equal((await fetch(url + '?key=' + process.env.ADMIN_KEY)).status,403);
  assert.equal((await fetch(url,{headers:{'x-admin-key':'wrong'}})).status,403);
  assert.equal((await hit('bad/path')).status,400);
  await hit('Direct','Googlebot');
  assert.equal((await get()).since,null);
  await hit('Instagram');
  await Promise.all([hit('Direct'),hit('TikTok')]);
  const createdAt = new Date().toISOString();
  const today = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const before = new Date(Date.parse(today+'T00:00:00+08:00')-1).toISOString();
  await putJSON('users/a/user.json',{createdAt,email:'private@example.com'});
  await putJSON('gifts/x/gift.json',{createdAt:before,demo:{count:5}});
  await putJSON('gifts/x/msg/a.json',{createdAt:before,firstSavedAt:createdAt,finalText:'private'});
  await putJSON('gifts/x/msg/b.json',{createdAt,finalText:null});
  await putJSON('gifts/x/msg/c.json',{createdAt,demo:true,finalText:'demo'});
  await putJSON('gifts/x/thanks/a.json',{createdAt,finalText:'private'});
  const data = await get();
  assert.deepEqual(data.days[0],{date:today,visitors:1,views:3,accounts:1,gifts:0,voices:1,replies:1});
  assert.equal(data.days[1].gifts,1);
  assert.equal(data.totals.gifts,1);
  assert.equal(data.channels.find(c=>c.name==='Instagram').today,1);
  assert(!JSON.stringify(data).includes('private'));
  console.log('Analytics API passed');
  if (process.argv.includes('--browser')) {
    const { chromium } = await import('playwright');
    browser = await chromium.launch();
    const page = await browser.newPage();
    await page.route('**/*',route=>route.request().url().startsWith(base+'/') ? route.continue() : route.abort());
    page.setDefaultTimeout(5000);
    for (const suffix of ['?utm_source=tt','']) {
      const event = page.waitForResponse(url);
      await page.goto(base+'/'+suffix,{waitUntil:'domcontentloaded'});
      assert.equal((await event).status(),204);
    }
    assert.equal((await get()).totals.visitors,2);
    assert.equal((await get()).channels.find(c=>c.name==='TikTok').today,1);
    await page.goto(base+'/admin/analytics');
    await page.fill('input', process.env.ADMIN_KEY);
    await page.click('form button');
    await page.waitForSelector('article');
    assert.equal(await page.locator('article b').first().innerText(),'2');
    for (const [width,height] of [[390,844],[1280,800]]) {
      await page.setViewportSize({width,height});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.click('#lock');
    await page.waitForSelector('input');
    console.log('Browser passed');
  }
} finally {
  await browser?.close();
  server.close();
  process.chdir(root);
  await rm(temp,{recursive:true,force:true});
}
