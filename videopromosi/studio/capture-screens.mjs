// Real screens of Voice Gift for the tutorial video, at 3x (390×844 → 1170×2532), plus where each tapped button is.
// The home and the login come from the live site (Google's real button); the rest from a local dev server with DEV_LOGIN=1:
//   DEV_LOGIN=1 node dev.mjs   (no TWM keys), then  node videopromosi/studio/capture-screens.mjs
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('./shots/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const LIVE = process.env.LIVE || 'https://voicegift.site';
const SITE = process.env.SITE || 'myvoicegift.com'; // the address the invite sheet shows in the video
const BASE = process.env.BASE || 'http://localhost:3000';
const meta = {};
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctxOpts = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, permissions: ['microphone'], reducedMotion: 'no-preference' };
const wait = (p, ms) => p.waitForTimeout(ms);
const box = async (p, sel) => { const r = await p.locator(sel).first().boundingBox(); return r && { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) }; };
const shot = async (p, name, taps = {}) => {
  await p.screenshot({ path: OUT + name + '.png' });
  meta[name] = {};
  for (const [k, sel] of Object.entries(taps)) meta[name][k] = await box(p, sel).catch(() => null);
  console.log('shot', name, JSON.stringify(meta[name]));
};

// ---- the live site, as a guest
{
  const ctx = await b.newContext(ctxOpts);
  const p = await ctx.newPage();
  await p.goto(LIVE + '/', { waitUntil: 'networkidle' });
  await wait(p, 4500);
  await shot(p, 'home', { make: '#heroMake, a[href="/new"], .hero a.btn' });
  await p.goto(LIVE + '/login?next=%2Fnew', { waitUntil: 'networkidle' });
  await p.waitForSelector('iframe[src*="accounts.google.com"]', { timeout: 20000 }).catch(() => console.log('no Google button'));
  await wait(p, 2500);
  await shot(p, 'login', { google: 'iframe[src*="accounts.google.com"]' });
  await ctx.close();
}

// ---- the local app, logged in as Sari
const ctx = await b.newContext(ctxOpts);
const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(BASE + '/login');
await p.evaluate(() => fetch('/api/account', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'dev-login', email: `promo.${Date.now()}@example.com`, name: 'Sari' }) }));
await p.goto(BASE + '/new?occasion=christmas&gift=tree');
await p.waitForSelector('[data-screen="who"]:not([hidden])');
await wait(p, 5000);
await shot(p, 'new-top', { tile: '#occasions [aria-checked="true"]', gift: '#kinds [aria-checked="true"]' });
await p.locator('#recipient').scrollIntoViewIfNeeded();
await p.evaluate(() => document.querySelector('#recipient').scrollIntoView({ block: 'end' }));
await p.evaluate(() => window.scrollBy(0, 40));
await p.fill('#organizer', 'Sari');
await p.fill('#recipient', '');
await wait(p, 800);
await shot(p, 'new-name-0', { name: '#recipient', create: '#createBtn' });
for (const [i, s] of ['R', 'Ri', 'Rin', 'Rina'].entries()) { await p.fill('#recipient', s); await wait(p, 250); await shot(p, `new-name-${i + 1}`, { create: '#createBtn' }); }
await p.click('#createBtn');
await p.waitForSelector('[data-screen="invite"]:not([hidden]) #startBtn', { timeout: 20000 });
await wait(p, 4500);
await p.evaluate(() => window.scrollTo(0, 0));
await shot(p, 'ready', { mic: '#startBtn', consent: '#consent' });
await p.check('#consent');
await wait(p, 300);
await shot(p, 'ready-tick', { mic: '#startBtn' });
await p.click('#startBtn');
await p.waitForSelector('[data-screen="record"]:not([hidden]), [data-stage="rec"]', { timeout: 10000 }).catch(() => {});
await wait(p, 1200);
const words = 'Selamat Natal, Rina! Semoga damai selalu.'.split(' ');
for (let i = 0; i <= words.length; i++) {
  await p.evaluate((txt) => { const e = document.querySelector('#liveWords'); e.hidden = !txt; e.textContent = txt; }, words.slice(0, i).join(' '));
  await wait(p, 420);
  await shot(p, `rec-${i}`, { stop: '#stopBtn' });
}
await p.click('#stopBtn');
await p.waitForSelector('[data-screen="caption"]:not([hidden]), #captionText', { timeout: 15000 }).catch(() => {});
await p.waitForSelector('[data-words="ready"]', { timeout: 20000 }).catch(() => {});
await p.fill('#captionText', 'Selamat Natal, Rina! Semoga damai selalu.');
await wait(p, 600);
await p.evaluate(() => { document.querySelector('#diffLine').hidden = true; document.querySelector('#sendBtn').scrollIntoView({ block: 'center' }); });
await wait(p, 400);
await shot(p, 'words', { next: '#sendBtn' });
await p.click('#sendBtn');
await p.waitForSelector('#twist:not([hidden])', { timeout: 10000 }).catch(() => {});
await wait(p, 3500);
await p.evaluate(() => document.querySelector('#sendBtn').scrollIntoView({ block: 'end' }));
await wait(p, 600);
await shot(p, 'twist', { add: '#sendBtn', helium: '#moodRow button:nth-child(4)' });
// the funny cut taps Helium before adding (PICK_MOODS: normal, sad, videoke, helium, dangdut)
await p.locator('#moodRow button').nth(3).click().catch((e) => console.log('no Helium button', e.message));
await wait(p, 1600);
await shot(p, 'twist-helium', { add: '#sendBtn' });
await p.click('#sendBtn');
await p.waitForSelector('[data-screen="main"]:not([hidden]) #stats .stat', { timeout: 20000 });
await wait(p, 4000);
await p.evaluate(() => window.scrollTo(0, 0));
await shot(p, 'board', { invite: '#inviteAct' });
await p.click('#inviteAct');
await p.waitForSelector('.bottom-sheet #invitePanel:not([hidden])');
await wait(p, 1200);
// the real address the live site shows, not the laptop's
await p.evaluate((site) => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) w.currentNode.nodeValue = w.currentNode.nodeValue.replace(/(https?:\/\/)?localhost:3000/g, site); document.querySelectorAll('input').forEach((i) => { i.value = i.value.replace(/https?:\/\/localhost:3000/g, site); }); }, SITE);
await shot(p, 'invite', { wa: '.bottom-sheet .whatsapp' });
meta.friendUrl = await p.evaluate(() => document.querySelector('.bottom-sheet input, .bottom-sheet .linkbox')?.value || document.querySelector('.bottom-sheet .linkbox, .bottom-sheet [class*="link"]')?.textContent || '');
writeFileSync(OUT + 'meta.json', JSON.stringify(meta, null, 1));
await b.close();
