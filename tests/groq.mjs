// ASR_PROVIDER=groq picks Groq even while TWM's login is set (node only, a fake Groq, no network, a second or two):
//   node tests/groq.mjs   → prints "ERRORS none"
import { execFileSync } from 'node:child_process';
const errors = [];
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) errors.push(what); };
const TWM = { TWM_ASR_USER: 'u', TWM_ASR_PASSWORD: 'p' };
const provider = (env) => execFileSync(process.execPath, ['--input-type=module', '-e', "console.log((await import('./lib/asr.js')).asrProvider)"],
  { env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, ...env }, encoding: 'utf8' }).trim();
check(provider(TWM) === 'twm', 'TWM login only → TWM');
check(provider({ ...TWM, GROQ_API_KEY: 'k' }) === 'twm', 'a Groq key alone changes nothing');
check(provider({ ...TWM, GROQ_API_KEY: 'k', ASR_PROVIDER: 'groq' }) === 'groq:whisper-large-v3', 'ASR_PROVIDER=groq → Groq');
check(provider({ ...TWM, ASR_PROVIDER: 'groq' }) === 'twm', 'ASR_PROVIDER=groq without a key → still TWM');

Object.assign(process.env, TWM, { GROQ_API_KEY: ' secret ', ASR_PROVIDER: 'groq' });
const { transcribe, syncCorrection } = await import('../lib/asr.js');
let sent, answer;
globalThis.fetch = async (url, opts) => { sent = { url: String(url), ...opts }; return answer(); };
const wav = Buffer.alloc(32044), say = (o = {}) => transcribe({ wav, durationSec: 1, ...o });
answer = () => Response.json({ text: ' Halo, Dimas! ', words: [{ word: 'Halo', start: 0.1, end: 0.4 }, { word: 'Dimas', start: 0.5, end: 0.9 }] });
const r = await say({ lang: 'id' });
check(sent.url === 'https://api.groq.com/openai/v1/audio/transcriptions' && sent.headers.Authorization === 'Bearer secret', 'only Groq is called, with the key');
check(sent.body.get('language') === 'id' && sent.body.get('model') === 'whisper-large-v3', 'language and model go along');
check(r.text === 'Halo, Dimas!' && r.words.map((w) => `${w.w}@${w.start}`).join(' ') === 'Halo,@0.1 Dimas!@0.5', 'words keep their commas and their times');
check(!r.taskId, 'no TWM task');
answer = () => new Response('{"error":"rate limit"}', { status: 429 });
check(await say().then(() => false, (e) => /429/.test(e.message)), 'both models used up → an error api/message.js catches (the voice is kept, the box is empty)');
answer = () => (sent.body.get('model') === 'whisper-large-v3' ? new Response('{}', { status: 429 }) : Response.json({ text: 'Halo', words: [] }));
check((await say()).text === 'Halo' && sent.body.get('model') === 'whisper-large-v3-turbo', 'the first model used up → the turbo one writes the words');
sent = null;
check((await syncCorrection({ asrProvider: 'twm', asrTaskId: '12', asrSync: null }, 'Halo')) === null && !sent, 'an older TWM voice: its correction stays with us too');
check((await syncCorrection({ asrProvider: 'groq:whisper-large-v3' }, 'Halo')) === null && !sent, 'a Groq voice\'s correction goes nowhere');
console.log('ERRORS', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
