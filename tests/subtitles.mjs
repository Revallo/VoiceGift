// Isolated fake BRONCI gateway and private local store. Optional --browser checks the admin controls.
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const root = process.cwd();
const dir = await mkdtemp(join(tmpdir(), 'vg-subtitles-'));
process.chdir(dir);
for (const key of ['VERCEL', 'KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL', 'BLOB_READ_WRITE_TOKEN', 'BLOB_STORE_ID']) delete process.env[key];
Object.assign(process.env, { ADMIN_KEY: randomUUID(), TWM_ASR_URL: 'https://mock.invalid/gateway', TWM_ASR_USER: 'fake', TWM_ASR_PASSWORD: 'fake' });
const { putJSON, getJSON, storageKind } = await import('../lib/store.js');
const { default: handler } = await import('../api/asr.js');
assert.equal(storageKind, 'local');
const task = '/gateway/api/v1/subtitle/tasks/123';
const base = task + '/subtitle-json';
let cached, edited = 'caption', fail = false, badLink = false;
const segment = { id: 0, speaker: 'speaker_1', startTime: '00:00:01.070', endTime: '00:00:03.849' };
globalThis.fetch = async (url, opts) => {
  const { origin, pathname, search } = new URL(url);
  assert.equal(origin, 'https://mock.invalid');
  const path = pathname + search;
  const ok = data => Response.json({ code: 200, data });
  if (path.endsWith('/login')) return Response.json({ code: 200, token: 'dummy' });
  if (path.endsWith('/health')) return ok([]);
  assert.equal(opts.headers.Authorization, 'Bearer dummy');
  if (pathname.endsWith('/streaming-record')) return ok([]);
  if (path === task) return ok([{subtitleStatus: edited ? 'edited' : 'original', lastEditTime: '2026-12-15'}]);
  if (path === task + '/subtitle-link?type=DIA') return ok({ url: badLink ? 'javascript:bad' : 'https://mock.invalid/test.dia' });
  if (opts.method === 'GET') {
    assert([base, base + '?editor=1&category=dia'].includes(path));
    return ok([{ ...segment, text: (search && cached) || edited || 'original' }]);
  }
  if (opts.method === 'PUT') {
    assert.equal(path, base);
    const body = JSON.parse(opts.body);
    assert.equal(body.category, 'dia');
    assert.deepEqual(body.subtitle, [{ ...segment, text: body.subtitle[0].text }]);
    assert(body.speakers.length);
    if (fail) return Response.json({code: 500});
    if (body.type === 'cached') cached = body.subtitle[0].text;
    else { assert.equal(body.type, 'edited'); edited = body.subtitle[0].text; }
    return Response.json({code: 200, message: 'updated', type: body.type, category: 'dia'});
  }
  assert.equal(opts.method, 'DELETE');
  if (path === base) cached = null;
  else { assert.equal(path, base + '?type=edited'); edited = null; }
  return ok(null);
};

async function request(body, key = process.env.ADMIN_KEY) {
  const response = { setHeader() {}, hasHeader() { return false; }, end(data) { this.data = JSON.parse(data); } };
  await handler({method: body ? 'POST' : 'GET', url: '/api/asr', headers: {'x-admin-key':key}, body},response);
  return response;
}
const record = { slug: 'abc-1234', id: 'abc12345', kind: 'message', taskId: '123', action: 'subtitle' };
const path = 'gifts/abc-1234/msg/abc12345.json';
async function run(operation, extra = {}, status = 200) {
  const res = await request({ ...record, operation, ...extra });
  assert.equal(res.statusCode, status, operation + ' ' + JSON.stringify(res.data));
  return res.data;
}
let browser;
try {
  const item = { id: record.id, createdAt: new Date().toISOString(), asrProvider: 'twm', asrTaskId: '123', finalText: 'caption', asrText: 'original', asrSync: {ok:true} };
  await putJSON('gifts/abc-1234/gift.json', {slug:record.slug});
  await putJSON(path, item);
  await putJSON('gifts/abc-1234/thanks/abc12345.json',{ ...item, kind:'thanks' });
  assert.equal((await request(record,'wrong')).statusCode,403);
  await run('read', {taskId:'456'},409);
  await run('reset', {},400);
  await run('draft', {text:' '},400);
  assert.equal((await run('editor',{kind:'thanks'})).text,'caption');
  await run('draft',{text:'pending'});
  assert.equal((await run('editor')).text,'pending');
  assert.equal((await run('read')).text,'caption');
  await run('discard',{confirm:true});
  assert.equal(cached,null);
  await run('publish',{confirm:true,text:'corrected'});
  assert.equal(edited,'corrected');
  assert.equal((await run('status')).subtitleStatus,'edited');
  assert.equal((await run('dia')).url,'https://mock.invalid/test.dia');
  badLink = true;
  await run('dia',{},502);
  badLink = false;
  await run('reset',{confirm:true});
  assert.equal((await run('read')).text,'original');
  assert.equal((await getJSON(path)).finalText,'caption');
  assert.equal((await request()).data.stats.overrides,1);
  await run('publish',{confirm:true,text:'caption'});
  assert.equal((await getJSON(path)).asrSync.ok,true);
  fail = true;
  await run('draft',{text:'rejected'},502);
  assert.equal(cached,null);
  fail = false;
  console.log('Subtitle API checks passed');
  if (process.argv.includes('--browser')) {
    const { chromium } = await import('playwright');
    browser = await chromium.launch();
    const page = await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(5000);
    await page.route('**/*',async route=>{
      const req = route.request();
      const {origin,pathname} = new URL(req.url());
      if (origin !== 'https://local.invalid') return route.abort();
      if (pathname === '/api/asr') {
        const res = await request(req.postDataJSON(),req.headers()['x-admin-key'] || '');
        return route.fulfill({status:res.statusCode,json:res.data});
      }
      try {
        const file = pathname === '/admin/asr' ? 'asr.html' : pathname;
        return await route.fulfill({path:join(root,'public',file)});
      } catch { return route.abort(); }
    });
    await page.goto('https://local.invalid/admin/asr');
    await page.fill('#key',process.env.ADMIN_KEY);
    await page.click('#keyForm button');
    const click = label => page.getByRole('button',{name:label,exact:true}).click();
    await click('Load published');
    const field = page.locator('textarea');
    await field.fill('my draft');
    fail = true;
    await click('Save draft');
    await page.getByText(/could not confirm/).waitFor();
    assert.equal(await field.inputValue(),'my draft');
    fail = false;
    await click('Save draft');
    await page.getByText('Draft saved on TWM.').waitFor();
    await click('Load draft');
    await page.getByText(/Draft loaded/).waitFor();
    assert.equal(await field.inputValue(),'my draft');
    page.on('dialog',d=>d.accept());
    await click('Delete draft');
    await page.getByText('Draft deleted.').waitFor();
    await click('Check version');
    await page.getByText(/Version · edited/).waitFor();
    await click('Get DIA link');
    await page.getByText(/Open published DIA/).waitFor();
    for (const width of [390,1280]) {
      await page.setViewportSize({width,height:844});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    }
    console.log('Editor browser checks passed');
  }
} finally {
  await browser?.close();
  process.chdir(root);
  await rm(dir,{recursive:true,force:true});
}
