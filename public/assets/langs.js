// The languages a voice can be in (2026-12-08, asked by Revallo: "every language, not only Indonesian and English").
// TWM's ASR takes Whisper's language codes (tested 2026-12-08: an unknown code answers 503, `jw` works and `jv` does
// not, `yue` works) and has no automatic detection (`auto` = 503; no `lang` at all = Chinese, so Indonesian came back
// as Chinese characters). So the speaker says which language they speak; the code goes to TWM as lang + targetLang and is
// kept on the voice as `lang` (in the export: the training label's language). Plain data: lib/gifts.js reads it too.

// [code, English name]. The first ones are listed first on the page; the rest follow by name.
export const LANGS = [
  ['id', 'Indonesian'], ['en', 'English'], ['jw', 'Javanese'], ['su', 'Sundanese'], ['ms', 'Malay'], ['zh', 'Chinese (Mandarin)'],
  ['yue', 'Cantonese'], ['tl', 'Tagalog'], ['th', 'Thai'], ['vi', 'Vietnamese'], ['ko', 'Korean'], ['ja', 'Japanese'],
  ['af', 'Afrikaans'], ['sq', 'Albanian'], ['am', 'Amharic'], ['ar', 'Arabic'], ['hy', 'Armenian'], ['as', 'Assamese'],
  ['az', 'Azerbaijani'], ['ba', 'Bashkir'], ['eu', 'Basque'], ['be', 'Belarusian'], ['bn', 'Bengali'], ['bs', 'Bosnian'],
  ['br', 'Breton'], ['bg', 'Bulgarian'], ['my', 'Burmese'], ['ca', 'Catalan'], ['hr', 'Croatian'], ['cs', 'Czech'],
  ['da', 'Danish'], ['nl', 'Dutch'], ['et', 'Estonian'], ['fo', 'Faroese'], ['fi', 'Finnish'], ['fr', 'French'],
  ['gl', 'Galician'], ['ka', 'Georgian'], ['de', 'German'], ['el', 'Greek'], ['gu', 'Gujarati'], ['ht', 'Haitian Creole'],
  ['ha', 'Hausa'], ['haw', 'Hawaiian'], ['he', 'Hebrew'], ['hi', 'Hindi'], ['hu', 'Hungarian'], ['is', 'Icelandic'],
  ['it', 'Italian'], ['kn', 'Kannada'], ['kk', 'Kazakh'], ['km', 'Khmer'], ['lo', 'Lao'], ['la', 'Latin'],
  ['lv', 'Latvian'], ['ln', 'Lingala'], ['lt', 'Lithuanian'], ['lb', 'Luxembourgish'], ['mk', 'Macedonian'], ['mg', 'Malagasy'],
  ['ml', 'Malayalam'], ['mt', 'Maltese'], ['mi', 'Maori'], ['mr', 'Marathi'], ['mn', 'Mongolian'], ['ne', 'Nepali'],
  ['no', 'Norwegian'], ['nn', 'Norwegian Nynorsk'], ['oc', 'Occitan'], ['ps', 'Pashto'], ['fa', 'Persian'], ['pl', 'Polish'],
  ['pt', 'Portuguese'], ['pa', 'Punjabi'], ['ro', 'Romanian'], ['ru', 'Russian'], ['sa', 'Sanskrit'], ['sr', 'Serbian'],
  ['sn', 'Shona'], ['sd', 'Sindhi'], ['si', 'Sinhala'], ['sk', 'Slovak'], ['sl', 'Slovenian'], ['so', 'Somali'],
  ['es', 'Spanish'], ['sw', 'Swahili'], ['sv', 'Swedish'], ['tg', 'Tajik'], ['ta', 'Tamil'], ['tt', 'Tatar'],
  ['te', 'Telugu'], ['bo', 'Tibetan'], ['tr', 'Turkish'], ['tk', 'Turkmen'], ['uk', 'Ukrainian'], ['ur', 'Urdu'],
  ['uz', 'Uzbek'], ['cy', 'Welsh'], ['yi', 'Yiddish'], ['yo', 'Yoruba']
];
export const FIRST_LANGS = 12; // how many of LANGS are the "first" group
export const DEFAULT_LANG = 'id';
const CODES = new Set(LANGS.map(([c]) => c));

// a code we can send to TWM, else the default
export const cleanLang = (code) => (CODES.has(String(code || '')) ? String(code) : DEFAULT_LANG);

// the same language as a browser tag (the browser's own speech recognition, a hint only)
export const browserTag = (code) => ({ id: 'id-ID', jw: 'jv-ID', su: 'su-ID', zh: 'zh-CN', yue: 'yue-Hant-HK', tl: 'fil-PH' })[code] || code;
