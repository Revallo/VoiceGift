// Pure word-level diff between raw ASR output and speaker-edited text.
// Shared between the browser (record.js) and server (lib/asr.js).

const OUTER_PUNCT = /^[.,!?"'“”‘’()]+|[.,!?"'“”‘’()]+$/g;
const stripPunct = (w) => w.replace(OUTER_PUNCT, '');
const cleanTok = (w) => stripPunct(w) || w;
const norm = (w) => stripPunct(w).toLowerCase() || w.toLowerCase();

function emitHunk(oldSlice, newSlice, diffs) {
  if (!oldSlice.length && !newSlice.length) return;
  if (!oldSlice.length) {
    diffs.push({ from: '', to: newSlice.map(cleanTok).join(' '), kind: 'add' });
    return;
  }
  if (!newSlice.length) {
    diffs.push({ from: oldSlice.map(cleanTok).join(' '), to: '', kind: 'remove' });
    return;
  }

  const o = oldSlice.slice();
  const n = newSlice.slice();
  const tail = [];

  let progress = true;
  while (progress && o.length > 0 && n.length > 0) {
    progress = false;
    if (o.length >= 2 && (cleanTok(o[0]) + cleanTok(o[1])).toLowerCase() === cleanTok(n[0]).toLowerCase()) {
      diffs.push({ from: `${cleanTok(o[0])} ${cleanTok(o[1])}`, to: cleanTok(n[0]), kind: 'replace' });
      o.splice(0, 2);
      n.splice(0, 1);
      progress = true;
      continue;
    }
    if (n.length >= 2 && cleanTok(o[0]).toLowerCase() === (cleanTok(n[0]) + cleanTok(n[1])).toLowerCase()) {
      diffs.push({ from: cleanTok(o[0]), to: `${cleanTok(n[0])} ${cleanTok(n[1])}`, kind: 'replace' });
      o.splice(0, 1);
      n.splice(0, 2);
      progress = true;
      continue;
    }
    if (o.length >= 2 && (cleanTok(o[o.length - 2]) + cleanTok(o[o.length - 1])).toLowerCase() === cleanTok(n[n.length - 1]).toLowerCase()) {
      tail.push({ from: `${cleanTok(o[o.length - 2])} ${cleanTok(o[o.length - 1])}`, to: cleanTok(n[n.length - 1]), kind: 'replace' });
      o.splice(o.length - 2, 2);
      n.splice(n.length - 1, 1);
      progress = true;
      continue;
    }
    if (n.length >= 2 && cleanTok(o[o.length - 1]).toLowerCase() === (cleanTok(n[n.length - 2]) + cleanTok(n[n.length - 1])).toLowerCase()) {
      tail.push({ from: cleanTok(o[o.length - 1]), to: `${cleanTok(n[n.length - 2])} ${cleanTok(n[n.length - 1])}`, kind: 'replace' });
      o.splice(o.length - 1, 1);
      n.splice(n.length - 2, 2);
      progress = true;
    }
  }

  if (o.length === n.length && o.length > 0) {
    for (let k = 0; k < o.length; k++) {
      const from = cleanTok(o[k]);
      const to = cleanTok(n[k]);
      if (from !== to) diffs.push({ from, to, kind: 'replace' });
    }
  } else if (o.length > 0 && n.length > 0) {
    diffs.push({ from: o.map(cleanTok).join(' '), to: n.map(cleanTok).join(' '), kind: 'replace' });
  } else if (o.length > 0) {
    diffs.push({ from: o.map(cleanTok).join(' '), to: '', kind: 'remove' });
  } else if (n.length > 0) {
    diffs.push({ from: '', to: n.map(cleanTok).join(' '), kind: 'add' });
  }

  for (let k = tail.length - 1; k >= 0; k--) diffs.push(tail[k]);
}

export function computeWordDiffs(asrText, finalText) {
  const raw = String(asrText || '').trim().replace(/\s+/g, ' ');
  const fin = String(finalText || '').trim().replace(/\s+/g, ' ');
  if (!raw || !fin || raw === fin) return [];

  const a = raw.split(/\s+/);
  const b = fin.split(/\s+/);
  const diffs = [];

  // Trim common prefix (case-insensitive, outer-punctuation-insensitive), recording capitalization changes.
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && norm(a[prefix]) === norm(b[prefix])) {
    if (stripPunct(a[prefix]) !== stripPunct(b[prefix])) {
      diffs.push({ from: cleanTok(a[prefix]), to: cleanTok(b[prefix]), kind: 'replace' });
    }
    prefix++;
  }

  // Trim common suffix, recording capitalization changes in reverse.
  let suffix = 0;
  const suffixDiffs = [];
  while (
    prefix + suffix < a.length &&
    prefix + suffix < b.length &&
    norm(a[a.length - 1 - suffix]) === norm(b[b.length - 1 - suffix])
  ) {
    const aw = a[a.length - 1 - suffix];
    const bw = b[b.length - 1 - suffix];
    if (stripPunct(aw) !== stripPunct(bw)) {
      suffixDiffs.push({ from: cleanTok(aw), to: cleanTok(bw), kind: 'replace' });
    }
    suffix++;
  }

  const am = a.slice(prefix, a.length - suffix);
  const bm = b.slice(prefix, b.length - suffix);
  const m = am.length;
  const n = bm.length;

  if (m === 0 || n === 0 || m * n > 250000) {
    emitHunk(am, bm, diffs);
  } else {
    const aNorm = am.map(norm);
    const bNorm = bm.map(norm);
    const cols = n + 1;
    const dp = new Int32Array((m + 1) * cols);

    for (let i = m - 1; i >= 0; i--) {
      const row = i * cols;
      const nextRow = (i + 1) * cols;
      for (let j = n - 1; j >= 0; j--) {
        if (aNorm[i] === bNorm[j]) {
          dp[row + j] = dp[nextRow + j + 1] + 1;
        } else {
          const down = dp[nextRow + j];
          const right = dp[row + j + 1];
          dp[row + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    let oldSlice = [];
    let newSlice = [];

    while (i < m && j < n) {
      if (aNorm[i] === bNorm[j]) {
        if (oldSlice.length || newSlice.length) {
          emitHunk(oldSlice, newSlice, diffs);
          oldSlice = [];
          newSlice = [];
        }
        if (stripPunct(am[i]) !== stripPunct(bm[j])) {
          diffs.push({ from: cleanTok(am[i]), to: cleanTok(bm[j]), kind: 'replace' });
        }
        i++;
        j++;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        oldSlice.push(am[i++]);
      } else {
        newSlice.push(bm[j++]);
      }
    }

    while (i < m) oldSlice.push(am[i++]);
    while (j < n) newSlice.push(bm[j++]);
    if (oldSlice.length || newSlice.length) emitHunk(oldSlice, newSlice, diffs);
  }

  for (let k = suffixDiffs.length - 1; k >= 0; k--) diffs.push(suffixDiffs[k]);

  if (!diffs.length && raw !== fin) {
    diffs.push({ from: raw, to: fin, kind: 'replace' });
  }

  return diffs;
}
