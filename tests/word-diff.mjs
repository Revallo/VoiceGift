import assert from 'node:assert/strict';
import { computeWordDiffs } from '../public/assets/word-diff.js';
import { computeCorrections } from '../lib/asr.js';
import { MOOD_KEYS, cleanMood } from '../lib/gifts.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('empty or identical strings return []', () => {
  assert.deepEqual(computeWordDiffs('', 'hello'), []);
  assert.deepEqual(computeWordDiffs('hello', ''), []);
  assert.deepEqual(computeWordDiffs('Selamat ulang tahun', 'Selamat   ulang\ntahun'), []);
});

test('mock birthday sentence fixes all 4 typos without knownTypos', () => {
  const asr = 'Selamat ulang taun, di mas! Inget nggak waktu kita di hukum lari keliling lapangan? Sukses trus ya, bro.';
  const fin = 'Selamat ulang tahun, Dimas! Inget nggak waktu kita dihukum lari keliling lapangan? Sukses terus ya, bro.';
  const expected = [
    { from: 'taun', to: 'tahun', kind: 'replace' },
    { from: 'di mas', to: 'Dimas', kind: 'replace' },
    { from: 'di hukum', to: 'dihukum', kind: 'replace' },
    { from: 'trus', to: 'terus', kind: 'replace' }
  ];
  assert.deepEqual(computeWordDiffs(asr, fin), expected);
  assert.deepEqual(computeCorrections(asr, fin, []), expected);
});

test('adjacent word fixes produce both diffs', () => {
  assert.deepEqual(
    computeWordDiffs('hepi besdey ya', 'happy birthday ya'),
    [
      { from: 'hepi', to: 'happy', kind: 'replace' },
      { from: 'besdey', to: 'birthday', kind: 'replace' }
    ]
  );
});

test('last word fix produces diff', () => {
  assert.deepEqual(
    computeWordDiffs('Semoga sehat slalu', 'Semoga sehat selalu'),
    [{ from: 'slalu', to: 'selalu', kind: 'replace' }]
  );
});

test('1-to-2 split produces accurate diff', () => {
  assert.deepEqual(
    computeWordDiffs('Selamat ulangtahun bro', 'Selamat ulang tahun bro'),
    [{ from: 'ulangtahun', to: 'ulang tahun', kind: 'replace' }]
  );
});

test('word insertion produces add diff', () => {
  assert.deepEqual(
    computeWordDiffs('Selamat tahun Dimas', 'Selamat ulang tahun Dimas'),
    [{ from: '', to: 'ulang', kind: 'add' }]
  );
});

test('word deletion produces remove diff', () => {
  assert.deepEqual(
    computeWordDiffs('Selamat ulang tahun ya bro', 'Selamat ulang tahun bro'),
    [{ from: 'ya', to: '', kind: 'remove' }]
  );
});

test('capitalization-only fix produces replace diff (prefix, middle, suffix)', () => {
  assert.deepEqual(
    computeWordDiffs('dimas sehat selalu', 'Dimas sehat selalu'),
    [{ from: 'dimas', to: 'Dimas', kind: 'replace' }]
  );
  assert.deepEqual(
    computeWordDiffs('Halo dimas semoga sukses', 'Halo Dimas semoga sukses'),
    [{ from: 'dimas', to: 'Dimas', kind: 'replace' }]
  );
  assert.deepEqual(
    computeWordDiffs('Selamat ulang tahun dimas', 'Selamat ulang tahun Dimas'),
    [{ from: 'dimas', to: 'Dimas', kind: 'replace' }]
  );
});

test('punctuation-only change emits fallback replace diff', () => {
  assert.deepEqual(
    computeWordDiffs('Selamat ulang tahun', 'Selamat ulang tahun!'),
    [{ from: 'Selamat ulang tahun', to: 'Selamat ulang tahun!', kind: 'replace' }]
  );
});

test('computeCorrections is uncapped (> 8 fixes) and attaches knownTypo reason', () => {
  const asr = 'w1 a w2 b w3 c w4 d w5 e w6 f w7 g w8 h w9 i w10';
  const fin = 'x1 a x2 b x3 c x4 d x5 e x6 f x7 g x8 h x9 i x10';
  const res = computeCorrections(asr, fin, [{ wrong: 'w1', right: 'x1', reason: 'Colloquial spelling' }]);
  assert.equal(res.length, 10);
  assert.equal(res[0].from, 'w1');
  assert.equal(res[0].to, 'x1');
  assert.equal(res[0].reason, 'Colloquial spelling');
  assert.equal(res[9].from, 'w10');
  assert.equal(res[9].to, 'x10');
});

test('cleanMood enforces the 5 allowed moods only', () => {
  assert.deepEqual(MOOD_KEYS, ['normal', 'sad', 'videoke', 'helium', 'dangdut']);
  for (const m of ['normal', 'sad', 'videoke', 'helium', 'dangdut']) {
    assert.equal(cleanMood(m), m);
  }
  for (const m of ['angry', 'bakso', 'toa', 'horror', 'alien', '', null, undefined]) {
    assert.equal(cleanMood(m), 'normal');
  }
});

console.log(`\nAll ${passed} tests passed.`);
