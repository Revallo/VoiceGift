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
  const hit = (source, agent = 'browser', page = 'Home') => fetch(url, {method:'POST', headers:{'Content-Type':'application/json','user-agent':agent,'x-vercel-ip-country':'ID'},body:JSON.stringify({id:'a'.repeat(32),source,page})});
  assert.equal((await fetch(url + '?key=' + process.env.ADMIN_KEY)).status,403);
  assert.equal((await fetch(url,{headers:{'x-admin-key':'wrong'}})).status,403);
  assert.equal((await hit('bad/path')).status,400);
  await hit('Direct','Googlebot');
  assert.equal((await get()).since,null);
  await hit('Instagram','iPhone Mobile','/g/private-slug');
  await Promise.all([hit('Direct'),hit('TikTok')]);
  const createdAt = new Date().toISOString();
  const today = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const before = new Date(Date.parse(today+'T00:00:00+08:00')-1).toISOString();
  await putJSON('users/a/user.json',{id:'a',name:'Ana',createdAt,email:'ana@example.com',googleSub:'private',gifts:['x']});
  await putJSON('users/t/user.json',{id:'t',name:'Tes',createdAt,email:'',test:true});
  await putJSON('gifts/x/gift.json',{createdAt:before,demo:{count:5}});
  await putJSON('gifts/x/msg/a.json',{createdAt:before,firstSavedAt:createdAt,finalText:'private',userId:'a',edited:true,asrProvider:'twm',asrTaskId:'1',asrSync:{ok:true},audioPath:'private',durationSec:60});
  await putJSON('gifts/x/msg/t.json',{createdAt:before,finalText:'private',test:true,edited:true});
  await putJSON('gifts/x/msg/b.json',{createdAt,finalText:null});
  await putJSON('gifts/x/msg/c.json',{createdAt,demo:true,finalText:'demo'});
  await putJSON('gifts/x/thanks/a.json',{createdAt,finalText:'private',asrProvider:'twm',asrTaskId:'2'});
  const data = await get();
  assert.deepEqual(data.days[0],{date:today,visitors:1,views:3,accounts:2,gifts:0,voices:1,replies:1});
  assert.equal(data.days[1].gifts,1);
  assert.equal(data.totals.gifts,1);
  assert.equal(data.channels.find(c=>c.name==='Instagram').today,1);
  assert.deepEqual(data.captions,{checked:2,fixed:1,twm:2,synced:1,unsynced:1,overrides:0});
  assert.deepEqual(data.accounts,[{name:'Ana',email:'ana@example.com',createdAt,lastLoginAt:null,gifts:1,voices:1}]);
  assert.deepEqual(data.kinds.country,[{name:'ID',today:1,total:1}]);
  assert.equal(data.kinds.device.length,1);
  assert.deepEqual(data.kinds.page,[{name:'Home',today:2,total:2}]); // an address is never kept as a page
  assert(data.storage.bytes > 60*32000*4/3 && data.storage.bytes < 60*32000*4/3 + 5000);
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
    assert.equal(await page.locator('#training b').nth(1).innerText(),'1');
    assert.equal(await page.locator('#accounts tbody tr').count(),1);
    assert.match(await page.locator('#countries').innerText(),/Indonesia/);
    for (const [width,height] of [[390,844],[1280,800]]) {
      await page.setViewportSize({width,height});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if (process.env.SHOTS) await page.screenshot({path:join(process.env.SHOTS,`analytics-${width}.png`),fullPage:true});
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
