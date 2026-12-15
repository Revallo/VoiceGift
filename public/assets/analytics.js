const $ = selector => document.querySelector(selector);
const fields = { visitors: 'Visitors', views: 'Page views', accounts: 'New accounts', gifts: 'Gifts created', voices: 'Gift voices', replies: 'Voice replies' };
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
    for (const value of values) row.insertCell().textContent = typeof value === 'number' ? number(value) : value;
  }
}

// What of the totals is test data (scripts/seed.mjs), so nobody reads it as people.
function testNote(test = {}) {
  const names = { accounts: 'accounts', gifts: 'gifts', voices: 'voices', replies: 'replies', visitors: 'visitors' };
  const parts = Object.entries(names).filter(([k]) => test[k]).map(([k, label]) => number(test[k]) + ' ' + label);
  $('#test').hidden = !parts.length;
  $('#test').textContent = parts.length ? 'Includes test data: ' + parts.join(' · ') + '. Remove it with scripts/seed.mjs --clean.' : '';
}

function render({ days, totals, channels, since, test }) {
  testNote(test);
  const today = days[0];
  const time = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Taipei' });
  $('#date').textContent = 'Today · ' + today.date + ' · Updated ' + time + ' Taipei';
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
    day.date.slice(5), ...keys.map(k => (!since || day.date < since) && ['visitors', 'views'].includes(k) ? '—' : day[k])
  ]));
  table('#channels', ['Source', 'Today', 'Visitor-days'], channels.sort((a,b) => b.today - a.today || b.total - a.total)
    .map(c => [c.name, c.today, c.total]));
  $('#since').textContent = since ? 'First recorded visit on ' + since + '.' : 'No visits recorded yet.';
  $('form').hidden = true;
  $('nav').hidden = $('section').hidden = false;
}

let key;
async function refresh(event) {
  event.preventDefault();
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
  key = $('input').value;
  $('input').value = '';
  refresh(event);
};
$('#refresh').onclick = refresh;
$('#lock').onclick = () => location.reload();
