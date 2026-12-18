const $ = selector => document.querySelector(selector);
const fieldNames = { visitors: 'Visitors', views: 'Page views', accounts: 'New accounts', logins: 'Logins', gifts: 'Gifts created', shares: 'Link shares', voices: 'Gift voices', replies: 'Voice replies', corrected: 'Captions corrected', fixes: 'ASR corrections' };
const language = $('#language');
let zh, fields, countries, shortDate, report, updated;
const translations = {
  Visitors: '訪客人數', 'Page views': '瀏覽次數', 'New accounts': '新增帳號', Logins: '登入次數',
  'Gifts created': '建立禮物數', 'Link shares': '連結分享次數', 'Gift voices': '禮物錄音數',
  'Voice replies': '語音回覆數', 'Captions corrected': '已修改字幕數', 'ASR corrections': '語音辨識修正次數',
  accounts: '個帳號', gifts: '份禮物', voices: '段錄音', replies: '則回覆', visitors: '位訪客',
  'Captions checked': '已確認字幕數', 'saved by the speaker': '由錄音者儲存', 'Speaker edits': '錄音者修改的字幕數',
  'No captions yet': '尚無字幕', 'Saved on TWM': '已同步至 TWM', 'Not on TWM yet': '尚未同步至 TWM',
  'Retry on the ASR page': '請至語音辨識頁面重試', 'No retries needed': '無需重試',
  Accounts: '帳號', Name: '姓名', Email: '電子郵件', Joined: '註冊日期', 'Last login': '上次登入', Gifts: '禮物數', Voices: '錄音數',
  Page: '頁面', Today: '今天', Views: '瀏覽次數', Country: '國家或地區', 'Visitor-days': '累計訪客人次',
  Device: '裝置', Source: '來源', Date: '日期', Phone: '手機', Tablet: '平板', Computer: '電腦',
  Home: '首頁', 'Make a gift': '製作禮物', 'Record a voice': '錄音', 'Open a gift': '開啟禮物',
  'Sample gift': '範例禮物', 'Gift dashboard': '禮物管理', 'Log in': '登入', Profile: '個人檔案',
  Privacy: '隱私權', Other: '其他', Direct: '直接造訪', 'No tracking': '尚未追蹤',
  'Account unavailable': '無帳號資料', 'Gift voice': '禮物錄音', 'Voice reply': '語音回覆',
  'Loading transcripts…': '正在載入逐字稿…', 'No confirmed captions yet.': '尚無已確認的字幕。',
  'No matches. Check the account or clear the filters.': '找不到符合的資料，請確認帳號或清除篩選條件。',
  'No word changes in these transcripts.': '這些逐字稿沒有字詞變更。', 'Recording account': '錄音帳號',
  Original: '原始逐字稿', Corrected: '修正後的逐字稿', Corrections: '修正內容', 'No ASR result': '無語音辨識結果',
  Unchanged: '未變更', 'Formatting only': '僅調整格式', 'Loading…': '載入中…',
  'Unable to load report.': '無法載入報表，請稍後再試。', 'Unable to load transcripts.': '無法載入逐字稿，請稍後再試。',
  'Invalid admin key.': '管理金鑰錯誤。', 'Moving failed.': '移動失敗。', 'Too many requests. Try again later.': '請求過於頻繁，請稍後再試。'
};
const t = label => zh && Object.hasOwn(translations, label) ? translations[label] : label;
const staticText = [...document.querySelectorAll('[data-en], [data-label-en]')].map(node => ({
  node, text: node.textContent, label: node.getAttribute('aria-label')
}));

const number = n => n.toLocaleString('en-US');

function table(selector, labels, rows) {
  labels = labels.map(t);
  const table = $(selector);
  table.replaceChildren();
  const head = table.createTHead().insertRow();
  for (const label of labels) {
    const th = document.createElement('th');
    th.textContent = label;
    head.append(th);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    values.forEach((value, index) => {
      const cell = row.insertCell();
      cell.dataset.label = labels[index];
      cell.append(typeof value === 'number' ? number(value) : value);
    });
  }
}

// What of the totals is test data (scripts/seed.mjs), so nobody reads it as people.
function testNote(test = {}) {
  const names = { accounts: 'accounts', gifts: 'gifts', voices: 'voices', replies: 'replies', visitors: 'visitors' };
  const parts = Object.entries(names).filter(([k]) => test[k]).map(([k, label]) => number(test[k]) + ' ' + t(label));
  $('#test').hidden = !parts.length;
  $('#test').textContent = parts.length ? (zh ? '測試資料 · ' : 'Test data · ') + parts.join(' · ') : '';
}

const percent = (n, of) => of ? Math.round(n / of * 100) + '%' : '–';
const day = iso => iso ? new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' }) : '–';


function cards(selector, items) {
  $(selector).replaceChildren(...items.map(([label, value, note]) => {
    const card = document.createElement('article');
    const b = document.createElement('b');
    const small = document.createElement('small');
    b.textContent = value;
    small.textContent = t(note);
    card.append(t(label), b, small);
    return card;
  }));
}

function details({ captions: c, storage, accounts, kinds, kindsSince }) {
  const used = storage.bytes / storage.limit;
  cards('#training', [
    ['Captions checked', number(c.checked), 'saved by the speaker'],
    ['Speaker edits', number(c.fixed), c.checked ? (zh ? '占已確認字幕的 ' + percent(c.fixed, c.checked) : percent(c.fixed, c.checked) + ' of checked') : 'No captions yet'],
    ['Saved on TWM', number(c.synced), zh ? 'TWM 共辨識 ' + number(c.twm) + ' 筆' : 'of ' + number(c.twm) + ' recognised by TWM'],
    ['Not on TWM yet', number(c.unsynced), c.overrides ? (zh ? '另有 ' + number(c.overrides) + ' 筆由團隊修改' : number(c.overrides) + ' more edited by the team') : c.unsynced ? 'Retry on the ASR page' : 'No retries needed']
  ]);
  const mb = n => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB';
  $('#storage').textContent = (zh ? '約 ' : 'About ') + mb(storage.bytes) + (zh ? ' / ' : ' of ') + mb(storage.limit) + ' (' + Math.round(used * 100) + '%)';
  $('#meter').value = Math.min(used, 1);
  const r2 = storage.r2;
  $('#r2box').hidden = !r2;
  if (r2) {
    const gb = n => (n / 1073741824).toFixed(0) + ' GB';
    $('#r2').textContent = !r2.on ? (zh ? '目前無法連線至 Cloudflare R2，錄音暫存於 Upstash。' : 'Cloudflare R2 can’t be reached just now. Recordings are kept in Upstash meanwhile.')
      : 'Cloudflare R2: ' + mb(r2.bytes) + (zh ? ' / ' : ' of ') + gb(r2.limit) + ' · ' + number(r2.files) + (zh ? ' 段錄音' : ' recordings');
    $('#r2meter').value = Math.min(r2.bytes / r2.limit, 1);
    $('#move').hidden = !r2.on || !r2.waiting;
    $('#move').textContent = zh ? '將 ' + number(r2.waiting) + ' 段錄音移至 R2' : 'Move ' + number(r2.waiting) + ' recordings to R2';
  }
  $('#people').textContent = t('Accounts') + ' (' + number(accounts.length) + ')';
  table('#accounts', ['Name', 'Email', 'Joined', 'Last login', 'Gifts', 'Voices'],
    accounts.map(a => [a.name || '–', a.email || '–', day(a.createdAt), day(a.lastLoginAt), a.gifts, a.voices]));
  const rows = (kind, label = t) => kinds[kind].sort((a, b) => b.total - a.total).map(r => [label(r.name), r.today, r.total]);
  const country = code => { try { return countries.of(code); } catch { return code; } };
  table('#pages', ['Page', 'Today', 'Views'], rows('page'));
  table('#countries', ['Country', 'Today', 'Visitor-days'], rows('country', country));
  table('#devices', ['Device', 'Today', 'Visitor-days'], rows('device'));
  $('#kindsSince').textContent = zh
    ? (kindsSince ? '頁面、國家或地區及裝置自 ' + kindsSince + ' 起統計。' : '尚無資料，待下次造訪後更新。')
    : kindsSince ? 'Pages, countries and devices are counted since ' + kindsSince + '.' : 'Nothing counted yet. These fill with the next visits.';
}

const metric = $('#metric');
function setLanguage() {
  const locale = language.value;
  document.documentElement.lang = locale;
  zh = locale === 'zh-TW';
  countries = new Intl.DisplayNames([locale], { type: 'region' });
  shortDate = new Intl.DateTimeFormat(zh ? locale : 'en-GB', { day: 'numeric', month: zh ? 'numeric' : 'short', timeZone: 'UTC' });
  for (const { node, text, label } of staticText) {
    if (label) {
      const value = zh ? label : node.dataset.labelEn;
      node.setAttribute('aria-label', value);
      if (node.hasAttribute('placeholder')) node.placeholder = value;
    } else node.textContent = zh ? text : node.dataset.en;
  }
  const selected = metric.value || 'gifts';
  fields = Object.fromEntries(Object.entries(fieldNames).map(([key, label]) => [key, t(label)]));
  metric.replaceChildren(...Object.entries(fields).map(([key, label]) => new Option(label, key)));
  metric.value = selected;
  if (report) render(report);
  for (const node of document.querySelectorAll('[data-message]')) node.textContent = t(node.dataset.message);
  search.oninput?.();
}

function message(node, text) {
  node.dataset.message = text;
  node.textContent = t(text);
}
function failure(status, fallback) {
  if (status === 401 || status === 403) return 'Invalid admin key.';
  if (status === 429) return 'Too many requests. Try again later.';
  return fallback;
}

function drawChart(days, since) {
  const field = metric.value;
  // The narrow table follows the same metric as the chart.
  const activeColumn = Object.keys(fields).indexOf(field) + 1;
  for (const row of $('#daily').rows) {
    for (const cell of row.cells) cell.classList.toggle('active', cell.cellIndex === activeColumn);
  }
  const maximum = Math.max(1, ...days.map(day => day[field]));
  const chart = $('#chart');
  chart.setAttribute('aria-label', fields[field]);
  chart.replaceChildren();
  for (const day of [...days].reverse()) {
    const missing = ['visitors','views'].includes(field) && (!since || day.date < since);
    const column = document.createElement('div');
    column.className = 'column';
    column.setAttribute('role','listitem');
    const date = document.createElement('time');
    date.dateTime = day.date;
    date.textContent = shortDate.format(new Date(day.date));
    const track = document.createElement('div');
    track.className = 'track';
    const bar = document.createElement('i');
    bar.style.height = (100 * day[field] / maximum) + '%';
    track.append(bar);
    const value = missing ? '—' : number(day[field]);
    column.title = date.textContent + ' · ' + (missing ? t('No tracking') : value);
    column.setAttribute('aria-label', column.title);
    column.append(value, track, date);
    chart.append(column);
  }
}

function render(data) {
  const { days, totals, channels, since, test, history } = data;
  $('#history').textContent = zh
    ? '登入次數包含首次註冊。連結分享次數包含複製邀請或禮物連結、點選分享應用程式，以及完成裝置分享。無法確認對方是否收到。已納入過去的 ' + number(history.logins) + ' 次登入與 ' + number(history.shares) + ' 次分享，早期重複操作可能未完整記錄。'
    : 'Logins include sign-up. Link shares count invite and gift link copies, app taps and completed device shares. Delivery is unconfirmed. '
    + 'Totals include ' + number(history.logins) + ' historical logins and ' + number(history.shares) + ' historical shares. Older repeats may be missing.';
  details(data);
  $('#scope').textContent = zh
    ? number(totals.accounts) + ' 個自然用戶帳號 · 已排除 ' + number(data.teamExcluded) + ' 個團隊帳號'
    : number(totals.accounts) + ' organic account' + (totals.accounts === 1 ? '' : 's')
    + ' · ' + number(data.teamExcluded) + ' team accounts excluded';
  testNote(test);
  const today = days[0];
  const time = updated.toLocaleTimeString('en-GB', { timeZone: 'Asia/Taipei' });
  $('#date').textContent = shortDate.format(new Date(today.date)) + (zh ? ' · 台北時間 ' + time + ' 更新' : ' · Updated ' + time + ' Taipei');
  metric.onchange = () => drawChart(days, since);
  $('#cards').replaceChildren();
  const keys = Object.keys(fields);
  for (const key of keys) {
    const card = document.createElement('article');
    const value = document.createElement('b');
    const total = document.createElement('small');
    value.textContent = !since && ['visitors', 'views'].includes(key) ? '—' : number(today[key]);
    total.textContent = zh ? '累計 ' + number(totals[key]) + (key === 'visitors' ? ' 人次' : '') : number(totals[key]) + (key === 'visitors' ? ' visitor-days' : ' total');
    card.append(fields[key], value, total);
    $('#cards').append(card);
  }
  table('#daily', ['Date', ...Object.values(fields)], days.map(day => [
    shortDate.format(new Date(day.date)), ...keys.map(k => (!since || day.date < since) && ['visitors', 'views'].includes(k) ? '—' : day[k])
  ]));
  drawChart(days, since);
  table('#channels', ['Source', 'Today', 'Visitor-days'], channels.sort((a,b) => b.today - a.today || b.total - a.total)
    .map(c => [t(c.name), c.today, c.total]));
  $('#since').textContent = zh ? (since ? '首次造訪日期為 ' + since + '。' : '尚無造訪紀錄。')
    : since ? 'First recorded visit on ' + since + '.' : 'No visits recorded yet.';
  $('form').hidden = true;
  $('nav').hidden = $('section').hidden = false;
}

let key;
let pending;
const transcripts = $('#transcripts');
const changesOnly = $('#changesOnly');
const search = $('#speakerSearch');

function speakerCell(row) {
  const cell = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = row.account?.name || row.account?.email || t('Account unavailable');
  cell.append(name);
  if (row.account?.name && row.account.email) {
    const email = document.createElement('small');
    email.textContent = row.account.email;
    cell.append(email);
  }
  const note = document.createElement('small');
  note.textContent = t(row.type) + ' · ' + row.date;
  cell.append(note);
  return cell;
}

function clearExamples() {
  pending?.abort();
  search.value = '';
  search.oninput = null;
  changesOnly.onchange = null;
  changesOnly.checked = false;
  $('#comparisonFilter').hidden = true;
  $('#examples').replaceChildren();
  message($('#comparisonStatus'), '');
}
transcripts.ontoggle = async () => {
  clearExamples();
  if (!transcripts.open) return;
  const request = pending = new AbortController();
  const status = $('#comparisonStatus');
  message(status, 'Loading transcripts…');
  try {
    const response = await fetch('/api/analytics', {
      headers: { 'X-Admin-Key': key, 'X-Include-Training': '1' },
      signal: request.signal, cache: 'no-store'
    });
    const { training } = await response.json();
    if (request.signal.aborted) return;
    if (!response.ok || !training) return message(status, failure(response.status, 'Unable to load transcripts.'));
    const changed = training.filter(row => row.corrections.length);
    $('#comparisonFilter').hidden = !training.length;
    function display() {
      const query = search.value.trim().toLowerCase();
      const rows = (changesOnly.checked ? changed : training).filter(({ account }) =>
        !query || [account?.name, account?.email].some(text => text?.toLowerCase().includes(query)));
      if (!rows.length) {
        message(status, !training.length ? 'No confirmed captions yet.'
          : query ? 'No matches. Check the account or clear the filters.' : 'No word changes in these transcripts.');
        return $('#examples').replaceChildren();
      }
      delete status.dataset.message;
      status.textContent = zh ? '顯示 ' + rows.length + ' 筆，共 ' + training.length + ' 筆逐字稿 · 最新在前'
        : 'Showing ' + rows.length + ' of ' + training.length + ' transcripts · Newest first';
      table('#examples', ['Recording account', 'Original', 'Corrected', 'Corrections'], rows.map(row => [
        speakerCell(row),
        row.original || t('No ASR result'), row.corrected,
        row.corrections.map(c => !c.from ? (zh ? '新增「' + c.to + '」' : 'Added “' + c.to + '”')
          : !c.to ? (zh ? '刪除「' + c.from + '」' : 'Removed “' + c.from + '”') : c.from + ' → ' + c.to).join('\n')
          || t(!row.original.trim() ? 'No ASR result' : row.original === row.corrected ? 'Unchanged' : 'Formatting only')
      ]));
    }
    search.oninput = display;
    changesOnly.onchange = display;
    display();
  } catch {
    if (!request.signal.aborted) message(status, 'Unable to load transcripts.');
  }
};
async function refresh(event) {
  event.preventDefault();
  transcripts.open = false;
  clearExamples();
  message($('#status'), 'Loading…');
  $('form button').disabled = $('#refresh').disabled = true;
  try {
    const response = await fetch('/api/analytics', { headers: { 'X-Admin-Key': key }, cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) return message($('#status'), failure(response.status, 'Unable to load report.'));
    report = data;
    updated = new Date();
    render(data);
    message($('#status'), '');
  } catch {
    message($('#status'), 'Unable to load report.');
  } finally {
    $('form button').disabled = $('#refresh').disabled = false;
  }
}
$('form').onsubmit = event => {
  key = $('#admin').value;
  $('#admin').value = '';
  refresh(event);
};
$('#refresh').onclick = refresh;
// Copies, checks and only then removes from Upstash, ~35 s a call, until nothing is left (or a call moves nothing).
$('#move').onclick = async event => {
  const button = $('#move'), note = $('#moved');
  button.disabled = true;
  let total = 0;
  try {
    for (;;) {
      note.textContent = (zh ? '移動中… 已完成 ' : 'Moving… done ') + number(total);
      const response = await fetch('/api/analytics', { method: 'POST', headers: { 'X-Admin-Key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'move-audio' }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(t(failure(response.status, 'Moving failed.')));
      total += data.moved;
      if (!data.left || !data.moved) {
        note.textContent = zh ? '已移動 ' + number(total) + ' 段' + (data.left ? '，' + number(data.left) + ' 段無法移動，仍留在 Upstash' : '')
          : number(total) + ' moved' + (data.left ? ', ' + number(data.left) + ' could not be moved and stay in Upstash' : '');
        break;
      }
    }
  } catch (error) {
    note.textContent = error.message;
  }
  button.disabled = false;
  await refresh(event);
};
$('#lock').onclick = () => location.reload();

try {
  language.value = localStorage.getItem('analytics-language') === 'en' ? 'en' : 'zh-TW';
} catch { language.value = 'zh-TW'; }
language.onchange = () => {
  try { localStorage.setItem('analytics-language', language.value); } catch {}
  setLanguage();
};
setLanguage();
