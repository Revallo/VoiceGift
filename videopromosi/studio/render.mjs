// Renders one promo video frame by frame, builds its soundtrack and puts both in an MP4 (1080×1920, 30 fps).
//   node videopromosi/studio/render.mjs natal noir            → videopromosi/<name>.mp4
//   node videopromosi/studio/render.mjs natal noir --stills 1,4.5,14   → stills/natal-noir-<t>.png only (quick look)
// Needs: the studio server (started here if it is not running), ffmpeg on PATH, Python with numpy (mix.py).
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUTDIR = process.env.OUT || join(HERE, '..'); // OUT=<folder> puts the film there (e.g. a dated folder)
const [vid = 'natal', look = 'noir', ...rest] = process.argv.slice(2);
const stillsArg = rest.indexOf('--stills') >= 0 ? rest[rest.indexOf('--stills') + 1] : null;
const stills = stillsArg ? stillsArg.split(',').map(Number) : null;
const PORT = 4600, BASE = `http://localhost:${PORT}`;
const NAMES = { rating: 'Rating-Kado-Natal', cover: 'Cover-Kaos-Kaki-Lagi', lucu: 'Lucu-Kaos-Kaki-Lagi', tutorial: 'Tutorial-3-Langkah', natal: 'Natal-Satu-Lampu-Satu-Suara', ibu: 'Hari-Ibu-Diam-Diam', ultah: 'Ulang-Tahun-Tiap-Lilin-Satu-Suara', town: 'In-This-Town-Ultah-20s', town45: 'In-This-Town-Ultah-45s' };
const PY = process.env.PY || (process.platform === 'win32' ? 'C:/Users/User/AppData/Local/Programs/Python/Python313/python.exe' : 'python3');

// the studio server
let server = null;
if (!(await fetch(BASE + '/compose.html').then((r) => r.ok).catch(() => false))) {
  server = spawn(process.execPath, [join(HERE, 'server.mjs')], { stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await fetch(BASE + '/compose.html').then((r) => r.ok).catch(() => false)); i++) await new Promise((r) => setTimeout(r, 100));
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--font-render-hinting=none'] });
const ctx = await browser.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.clock.install({ time: new Date('2026-12-24T23:59:00') });
await page.goto(`${BASE}/compose.html?v=${vid}&look=${look}`);
// let the page build with time running (models, fonts, voices), then wait for the 3D gift
await page.waitForFunction(() => window.STUDIO_READY === true, null, { timeout: 90000 });
for (let i = 0; i < 80; i++) { const gl = await page.evaluate(() => STUDIO.gl()); if (gl.length && gl.every(Boolean)) break; await page.waitForTimeout(250); }
await page.waitForTimeout(1500);
const info = await page.evaluate(() => ({ duration: STUDIO.duration, fps: STUDIO.fps, gl: STUDIO.gl() }));
console.log(`${vid}/${look}: ${info.duration}s at ${info.fps} fps, 3D: ${info.gl}`);
await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));

const total = Math.round(info.duration * info.fps);
const name = `${NAMES[vid] || vid}-${look === 'noir' ? 'Noir' : 'Ivory'}`;
let ff = null;
const silent = join(HERE, 'build', `${name}.video.mp4`);
mkdirSync(join(HERE, 'build'), { recursive: true });
mkdirSync(join(HERE, 'stills'), { recursive: true });
if (!stills) {
  ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(info.fps), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', look === 'ivory' ? '20' : '16', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', silent], { stdio: ['pipe', 'inherit', 'inherit'] });
}
const t0 = Date.now();
let clockMs = 0;
for (let f = 0; f < total; f++) {
  const t = f / info.fps;
  const target = Math.round(t * 1000);
  if (target > clockMs) { await page.clock.runFor(target - clockMs); clockMs = target; }
  await page.evaluate((t) => STUDIO.seek(t), t);
  if (stills) {
    const hit = stills.find((s) => Math.abs(s - t) < 0.5 / info.fps);
    if (hit != null) { await page.screenshot({ path: join(HERE, 'stills', `${vid}-${look}-${hit}.png`) }); console.log('still', hit); }
    if (t > Math.max(...stills)) break;
    continue;
  }
  const buf = await page.screenshot({ type: 'jpeg', quality: 94 });
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  if (f % 60 === 0) process.stdout.write(`\r  frame ${f}/${total}  ${((Date.now() - t0) / 1000).toFixed(0)}s `);
}
const cues = await page.evaluate(() => STUDIO.cues());
await browser.close();
server?.kill();
if (errors.length) console.log('\npage errors:', [...new Set(errors)].slice(0, 8));
const cuesPath = join(HERE, 'build', `${name}.cues.json`);
writeFileSync(cuesPath, JSON.stringify(cues, null, 1));
if (stills) process.exit(0);

ff.stdin.end();
await new Promise((r) => ff.on('close', r));
console.log(`\n  picture done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
// the sound: music, effects and voices from the cues
const wav = join(HERE, 'build', `${name}.wav`);
const mix = spawnSync(PY, [join(HERE, 'mix.py'), cuesPath, wav], { stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
if (mix.status) process.exit(1);
mkdirSync(OUTDIR, { recursive: true });
const out = join(OUTDIR, `${name}.mp4`);
spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', silent, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
  '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
console.log('  →', out);
