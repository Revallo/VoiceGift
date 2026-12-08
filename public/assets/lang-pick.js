// "Language": which language the voice will be in (friends' page and the recipient's thank-you). A plain <select>: the
// phone's own picker, and it works inside a sheet (a second sheet would close the first). The pick is kept for next time.
import { h } from './common.js';
import { LANGS, FIRST_LANGS, cleanLang, DEFAULT_LANG } from './langs.js';

const KEY = 'vg-lang';
// browser tags that Whisper writes another way
const ALIAS = { in: 'id', jv: 'jw', fil: 'tl', nb: 'no', iw: 'he' };

// what to start with: their last pick, else the phone's language (not English: many Indonesian phones are set to it), else Indonesian
export function currentLang() {
  try { const saved = localStorage.getItem(KEY); if (saved) return cleanLang(saved); } catch { /* private mode */ }
  for (const tag of navigator.languages || []) {
    const base = String(tag).toLowerCase().split('-')[0];
    const code = ALIAS[base] || (String(tag).toLowerCase().startsWith('zh-hk') ? 'yue' : base);
    if (code !== 'en' && cleanLang(code) === code) return code;
  }
  return DEFAULT_LANG;
}

// "Bahasa Indonesia", "Basa Jawa · Javanese": the language's own name first, English after it when different
let own = null;
function label(code, english) {
  let mine = '';
  try { mine = new Intl.DisplayNames([code === 'jw' ? 'jv' : code], { type: 'language' }).of(code === 'jw' ? 'jv' : code) || ''; } catch { /* old browser */ }
  if (code === 'id') return 'Bahasa Indonesia'; // the usual pick: short, so the box shows it whole
  if (!mine || mine === code) return english;
  mine = mine.charAt(0).toLocaleUpperCase(code) + mine.slice(1);
  return mine.toLowerCase() === english.toLowerCase() ? english : `${mine} · ${english}`;
}
function options() {
  own ||= LANGS.map(([c, en]) => [c, label(c, en)]);
  const opt = ([c, text]) => h('option', { value: c }, text);
  return [h('optgroup', { label: 'Common' }, ...own.slice(0, FIRST_LANGS).map(opt)),
    h('optgroup', { label: 'All languages' }, ...own.slice(FIRST_LANGS).sort((a, b) => a[1].localeCompare(b[1])).map(opt))];
}

// → a field like the name box: "Language  Bahasa Indonesia ▾"; .value is the code
export function langField() {
  const select = h('select', { class: 'input lang-select', 'aria-label': 'The language you speak' }, ...options());
  select.value = currentLang();
  select.addEventListener('change', () => { try { localStorage.setItem(KEY, select.value); } catch { /* private mode */ } });
  const field = h('label', { class: 'pill-field lang-field' }, h('span', {}, 'Language'), select);
  Object.defineProperty(field, 'value', { get: () => cleanLang(select.value) });
  return field;
}
