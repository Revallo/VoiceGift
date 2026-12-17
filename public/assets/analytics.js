const $ = selector => document.querySelector(selector);
const fields = { visitors: 'Visitors', views: 'Page views', accounts: 'New accounts', logins: 'Logins', gifts: 'Gifts created', shares: 'Link shares', voices: 'Gift voices', replies: 'Voice replies', corrected: 'Captions corrected', fixes: 'ASR corrections' };
const number = n => n.toLocaleString('en-US');

function table(selector, labels, rows) {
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
  const parts = Object.entries(names).filter(([k]) => test[k]).map(([k, label]) => number(test[k]) + ' ' + label);
  $('#test').hidden = !parts.length;
  $('#test').textContent = parts.length ? 'Test data · ' + parts.join(' · ') : '';
}

const percent = (n, of) => of ? Math.round(n / of * 100) + '%' : '–';
const day = iso => iso ? new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' }) : '–';
const countries = new Intl.DisplayNames(['en'], { type: 'region' });

function cards(selector, items) {
  $(selector).replaceChildren(...items.map(([label, value, note]) => {
    const card = document.createElement('article');
    const b = document.createElement('b');
    const small = document.createElement('small');
    b.textContent = value;
    small.textContent = note;
    card.append(label, b, small);
    return card;
  }));
}

function details({ captions: c, storage, accounts, kinds, kindsSince }) {
  const used = storage.bytes / storage.limit;
  cards('#training', [
    ['Captions checked', number(c.checked), 'saved by the speaker'],
    ['Speaker edits', number(c.fixed), c.checked ? percent(c.fixed, c.checked) + ' of checked' : 'No captions yet'],
    ['Saved on TWM', number(c.synced), 'of ' + number(c.twm) + ' recognised by TWM'],
    ['Not on TWM yet', number(c.unsynced), c.overrides ? number(c.overrides) + ' more edited by the team' : c.unsynced ? 'Retry on the ASR page' : 'No retries needed']
  ]);
  const mb = n => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB';
  $('#storage').textContent = 'About ' + mb(storage.bytes) + ' of ' + mb(storage.limit) + ' (' + Math.round(used * 100) + '%)';
  $('#meter').value = Math.min(used, 1);
  $('#people').textContent = 'Accounts (' + number(accounts.length) + ')';
  table('#accounts', ['Name', 'Email', 'Joined', 'Last login', 'Gifts', 'Voices'],
    accounts.map(a => [a.name || '–', a.email || '–', day(a.createdAt), day(a.lastLoginAt), a.gifts, a.voices]));
  const rows = (kind, label = n => n) => kinds[kind].sort((a, b) => b.total - a.total).map(r => [label(r.name), r.today, r.total]);
  const country = code => { try { return countries.of(code); } catch { return code; } };
  table('#pages', ['Page', 'Today', 'Views'], rows('page'));
  table('#countries', ['Country', 'Today', 'Visitor-days'], rows('country', country));
  table('#devices', ['Device', 'Today', 'Visitor-days'], rows('device'));
  $('#kindsSince').textContent = kindsSince ? 'Pages, countries and devices are counted since ' + kindsSince + '.' : 'Nothing counted yet. These fill with the next visits.';
}

const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const metric = $('#metric');
for (const [key, label] of Object.entries(fields)) metric.add(new Option(label, key));
metric.value = 'gifts';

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
    column.title = date.textContent + ' · ' + (missing ? 'No tracking' : value);
    column.setAttribute('aria-label', column.title);
    column.append(value, track, date);
    chart.append(column);
  }
}

function render(data) {
  const { days, totals, channels, since, test, history } = data;
  $('#history').textContent = 'Logins include sign-up. Link shares count invite and gift link copies, app taps and completed device shares. Delivery is unconfirmed. '
    + 'Totals include ' + number(history.logins) + ' historical logins and ' + number(history.shares) + ' historical shares. Older repeats may be missing.';
  details(data);
  $('#scope').textContent = number(totals.accounts) + ' organic account' + (totals.accounts === 1 ? '' : 's')
    + ' · ' + number(data.teamExcluded) + ' team accounts excluded';
  testNote(test);
  const today = days[0];
  const time = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Taipei' });
  $('#date').textContent = shortDate.format(new Date(today.date)) + ' · Updated ' + time + ' Taipei';
  metric.onchange = () => drawChart(days, since);
  $('#cards').replaceChildren();
  const keys = Object.keys(fields);
  for (const key of keys) {
    const card = document.createElement('article');
    const value = document.createElement('b');
    const total = document.createElement('small');
    value.textContent = !since && ['visitors', 'views'].includes(key) ? '—' : number(today[key]);
    total.textContent = number(totals[key]) + (key === 'visitors' ? ' visitor-days' : ' total');
    card.append(fields[key], value, total);
    $('#cards').append(card);
  }
  table('#daily', ['Date', ...Object.values(fields)], days.map(day => [
    shortDate.format(new Date(day.date)), ...keys.map(k => (!since || day.date < since) && ['visitors', 'views'].includes(k) ? '—' : day[k])
  ]));
  drawChart(days, since);
  table('#channels', ['Source', 'Today', 'Visitor-days'], channels.sort((a,b) => b.today - a.today || b.total - a.total)
    .map(c => [c.name, c.today, c.total]));
  $('#since').textContent = since ? 'First recorded visit on ' + since + '.' : 'No visits recorded yet.';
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
  name.textContent = row.account?.name || row.account?.email || 'Account unavailable';
  cell.append(name);
  if (row.account?.name && row.account.email) {
    const email = document.createElement('small');
    email.textContent = row.account.email;
    cell.append(email);
  }
  const note = document.createElement('small');
  note.textContent = row.type + ' · ' + row.date;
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
  $('#comparisonStatus').textContent = '';
}
transcripts.ontoggle = async () => {
  clearExamples();
  if (!transcripts.open) return;
  const request = pending = new AbortController();
  const status = $('#comparisonStatus');
  status.textContent = 'Loading transcripts…';
  try {
    const response = await fetch('/api/analytics', {
      headers: { 'X-Admin-Key': key, 'X-Include-Training': '1' },
      signal: request.signal, cache: 'no-store'
    });
    const { training, error } = await response.json();
    if (request.signal.aborted) return;
    if (!response.ok || !training) throw new Error(error || 'Unable to load transcripts.');
    const changed = training.filter(row => row.corrections.length);
    $('#comparisonFilter').hidden = !training.length;
    function display() {
      const query = search.value.trim().toLowerCase();
      const rows = (changesOnly.checked ? changed : training).filter(({ account }) =>
        !query || [account?.name, account?.email].some(text => text?.toLowerCase().includes(query)));
      if (!rows.length) {
        status.textContent = !training.length ? 'No confirmed captions yet.'
          : query ? 'No matches. Check the account or clear the filters.' : 'No word changes in these transcripts.';
        return $('#examples').replaceChildren();
      }
      status.textContent = 'Showing ' + rows.length + ' of ' + training.length + ' transcripts · Newest first';
      table('#examples', ['Recording account', 'Original', 'Corrected', 'Corrections'], rows.map(row => [
        speakerCell(row),
        row.original || 'No ASR result', row.corrected,
        row.corrections.map(c => !c.from ? 'Added “' + c.to + '”' : !c.to ? 'Removed “' + c.from + '”' : c.from + ' → ' + c.to).join('\n')
          || (!row.original.trim() ? 'No ASR result' : row.original === row.corrected ? 'Unchanged' : 'Formatting only')
      ]));
    }
    search.oninput = display;
    changesOnly.onchange = display;
    display();
  } catch (error) {
    if (!request.signal.aborted) status.textContent = error.message;
  }
};
async function refresh(event) {
  event.preventDefault();
  transcripts.open = false;
  clearExamples();
  $('#status').textContent = 'Loading…';
  $('form button').disabled = $('#refresh').disabled = true;
  try {
    const response = await fetch('/api/analytics', { headers: { 'X-Admin-Key': key }, cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load report.');
    render(data);
    $('#status').textContent = '';
  } catch (error) {
    $('#status').textContent = error.message;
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
$('#lock').onclick = () => location.reload();
