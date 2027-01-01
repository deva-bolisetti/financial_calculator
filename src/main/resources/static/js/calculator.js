import * as estimates from './estimates.js';

const byId = id => document.getElementById(id);
const form = document.querySelector('form[data-calculator]');
const calculate = estimates[form.dataset.calculator];
const fields = form.elements;
const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0,
  maximumFractionDigits: form.dataset.calculator === 'rate' ? 2 : 0
});
const decimal = new Intl.NumberFormat('en-IN', {maximumFractionDigits: 2});
const currency = input => input.type === 'text';
const raw = input => input.value.replaceAll(',', '').trim();
const formatted = value => typeof value === 'number' ? rupees.format(value) : value;
const ranges = [];

function formatAmount(input) {
  const value = raw(input);
  if (/^\d+(\.\d{0,2})?$/.test(value)) input.value = decimal.format(Number(value));
  input.classList.toggle('wide', input.value.length > 10);
}

for (const range of form.querySelectorAll('.range')) {
  const control = range.closest('.control');
  const input = control.querySelector('[name]');
  const limits = control.querySelector('.limits');
  const unit = control.querySelector('.input span').textContent;
  const label = v => currency(input) ? rupees.format(v) : v + (unit === '%' ? '%' : v === '1' ? ' month' : ' months');
  if (currency(input)) {
    range.min = input.id === 'loanAmount' ? 10000 : 100;
    range.step = input.id === 'loanAmount' ? 1000 : 100;
  }
  limits.firstElementChild.textContent = label(range.min);
  limits.lastElementChild.textContent = label(range.max);
  range.addEventListener('input', () => {
    input.value = range.value;
    if (currency(input)) formatAmount(input);
  });
  ranges.push({range, input});
}

// Keep month values through temporary edits of the length or payment type.
const contributions = [];
function updateMonths() {
  const grid = byId('payments');
  if (!grid || fields.paymentType.value !== 'variable') return;
  const count = Number(fields.totalMonths.value);
  if (!Number.isInteger(count) || count < 1 || count > 600) return;
  const winningMonth = fields.wonChit.checked ? Number(fields.winMonth.value) : 0;
  const visible = [];
  for (let index = 0; index < count; index++) {
    if (index + 1 === winningMonth) continue;
    if (!contributions[index]) {
      const label = document.createElement('label');
      label.textContent = 'Month ' + (index + 1);
      const input = document.createElement('input');
      input.type = 'number';
      input.step = 'any';
      input.min = '0';
      input.required = true;
      input.inputMode = 'decimal';
      input.className = 'input';
      input.id = input.name = 'month_' + (index + 1);
      input.defaultValue = raw(fields.monthlyPayment) || '10000';
      label.append(input);
      contributions[index] = label;
    }
    visible.push(contributions[index]);
  }
  // Keep the focused input attached during ordinary amount edits.
  if (visible.length !== grid.childElementCount || visible.some((label, i) => grid.children[i] !== label)) {
    grid.replaceChildren(...visible);
  }
}

// Auto-filled dates follow the original calendar anchor. A manually changed
// date affects just that instalment.
function updateRepaymentDates(source) {
  const grid = byId('repayments');
  if (!grid || grid.closest('[hidden]')) return;
  const count = fields.tenure.valueAsNumber;
  const start = fields.disbursedDate.value;
  const first = fields.firstEmiDate.value;
  if (!start || !first || !Number.isInteger(count) || count < 2 || count > 1200) {
    grid.textContent = count === 1 ? 'Only one EMI is scheduled.' : 'Enter the loan dates and tenure above.';
    delete grid.dataset.schedule;
    return;
  }
  const key = [start, first, count].join('/');
  if (grid.dataset.schedule === key && !grid.contains(source)) return;
  if (!grid.dataset.schedule) grid.replaceChildren();
  grid.dataset.schedule = key;
  while (grid.childElementCount > count - 1) grid.lastElementChild.remove();
  for (let index = 1; index < count; index++) {
    let label = grid.children[index - 1];
    if (!label) {
      label = document.createElement('label');
      label.textContent = 'EMI ' + (index + 1);
      const date = document.createElement('input');
      date.type = 'date';
      date.className = 'input';
      date.name = date.id = 'repayment_' + (index + 1);
      label.append(date);
      grid.append(label);
    }
    const date = label.firstElementChild;
    const expected = estimates.scheduledEmiDate(start, first, index);
    if (date === source) date.dataset.edited = String(!!date.value && date.value !== expected);
    if (date.dataset.edited !== 'true') date.value = expected;
  }
}

function readValues() {
  const values = {payments: []};
  for (const input of form.querySelectorAll('[name]')) {
    if (input.closest('[hidden]')) continue;
    const key = input.name;
    if (input.type === 'checkbox') values[key] = input.checked;
    else if (key.startsWith('repayment_')) (values.repaymentDates ??= []).push(input.value);
    else if (input.type === 'date') values[key] = input.value;
    else if (input.tagName === 'SELECT') values[key] = /^\d+$/.test(input.value) ? Number(input.value) : input.value;
    else {
      const value = Number(raw(input));
      const optional = !input.required || key === 'processingFee';
      const min = Number(input.dataset.min ?? input.min);
      const max = input.max ? Number(input.max) : ['tenure','loanTenure','loanPeriod'].includes(key) ? 1200 :
        key === 'totalMonths' ? 600 : key === 'years' ? 1000 : Number.MAX_SAFE_INTEGER;
      if ((!optional && !raw(input)) || input.validity.badInput || !Number.isFinite(value) ||
          (currency(input) && raw(input) && !/^\d+(\.\d{0,2})?$/.test(raw(input))) ||
          value < min || value > max || input.validity.stepMismatch) {
        input.setAttribute('aria-invalid', 'true');
        const label = input.labels[0]?.textContent.trim() || key;
        if (value > max) throw Error(label + ' must be at most ' + max + '.');
        if (value < min) throw Error(label + ' must be at least ' + min + '.');
        throw Error('Check the value for ' + label.toLowerCase() + '.');
      }
      if (key.startsWith('month_')) values.payments[Number(key.slice(6)) - 1] = value;
      else values[key] = value;
    }
  }
  return values;
}

function row([name, value], share) {
  const line = document.createElement('div');
  const term = document.createElement('dt');
  const amount = document.createElement('dd');
  term.textContent = name;
  amount.textContent = formatted(value);
  if (share !== undefined) {
    const badge = document.createElement('span');
    badge.className = 'badge badge-sm';
    badge.textContent = share;
    term.append(badge);
  }
  line.append(term, amount);
  return line;
}

function showComparison(rows, error) {
  const table = byId('rateComparison');
  if (!table) return;
  table.hidden = !rows;
  const message = byId('tvmMessage');
  message.textContent = error || (rows?.[0].includes('—')
    ? 'A rate requires a positive loan amount and at least one later payment.' : '');
  message.hidden = !message.textContent;
  table.tBodies[0].replaceChildren();
  for (const [period, base, adjusted] of rows ?? []) {
    const row = table.tBodies[0].insertRow();
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = period;
    row.append(heading);
    row.insertCell().textContent = base;
    row.insertCell().textContent = adjusted;
  }
}

const ledger = byId('schedule');
const period = byId('periodPage');
const pageSize = 12;
const schedules = {
  emi: {
    title: 'Amortization schedule', unit: 'Month',
    columns: {opening: 'Opening', payment: 'EMI', principal: 'Principal', interest: 'Interest', extra: 'Extra', balance: 'Balance'},
    note: 'Principal is the portion of the EMI applied to the loan. Extra payments reduce the balance separately.'
  },
  fd: {
    title: 'Deposit by year', unit: 'Year',
    columns: {interest: 'Interest', tax: 'Tax deducted', balance: 'Closing balance'},
    note: 'Each year starts on the deposit anniversary. The final row includes only the months remaining.'
  },
  sip: {
    title: 'Investment by year', unit: 'Year',
    columns: {contribution: 'Per payment', deposits: 'Invested', growth: 'Growth', balance: 'Closing balance'},
    note: 'Each row shows the contributions and growth during that year, before inflation.'
  }
};
const scheduleConfig = schedules[form.dataset.calculator];
const ledgerCurrency = new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'});
let entries = [];

function drawPage() {
  const start = Number(period.value);
  const body = byId('ledgerTable').tBodies[0];
  body.replaceChildren();
  const {unit, columns} = scheduleConfig;
  for (const entry of entries.slice(start, start + pageSize)) {
    const row = body.insertRow();
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = unit + ' ' + (entry.month ?? entry.year);
    if (entry.months < 12) heading.textContent += ' (' + entry.months + ' mo)';
    row.append(heading);
    for (const [key, label] of Object.entries(columns)) {
      const cell = row.insertCell();
      cell.dataset.label = label;
      cell.textContent = ledgerCurrency.format(entry[key]);
      if (key === 'extra' && entry.extra > 0) cell.className = 'applied';
    }
  }
  byId('previousPage').disabled = start === 0;
  byId('nextPage').disabled = start + pageSize >= entries.length;
}

function showSchedule(rows) {
  ledger.hidden = !rows;
  if (!rows) return;
  const previous = Number(period.value);
  entries = rows;
  const {title, unit, columns, note} = scheduleConfig;
  byId('scheduleTitle').textContent = title;
  byId('scheduleNote').textContent = note + ' Values are rounded for display.';
  const head = byId('ledgerTable').tHead;
  head.replaceChildren();
  const header = head.insertRow();
  for (const label of [unit, ...Object.values(columns)]) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = label;
    header.append(th);
  }
  period.replaceChildren();
  for (let start = 0; start < entries.length; start += pageSize) {
    const last = Math.min(start + pageSize, entries.length);
    const label = last === start + 1 ? unit + ' ' + last : unit + 's ' + (start + 1) + '–' + last;
    period.add(new Option(label, String(start)));
  }
  period.value = previous < entries.length ? String(previous) : '0';
  period.closest('.pager').hidden = entries.length <= pageSize;
  drawPage();
}

period.onchange = drawPage;
byId('previousPage').onclick = () => { period.selectedIndex--; drawPage(); };
byId('nextPage').onclick = () => { period.selectedIndex++; drawPage(); };

function render(result) {
  const {answer, metric, caption, parts, total, title, extra = [], unit, note} = result;
  if (![answer, ...[...parts, ...extra, total].map(pair => pair[1])].every(v =>
      typeof v === 'string' ? !/NaN|Infinity/.test(v) : Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER)) {
    throw Error('This estimate is too large. Reduce the amount, duration or rate.');
  }
  showSchedule(result.schedule);
  showComparison(result.comparison);
  byId('metric').textContent = metric;
  byId('answer').textContent = unit ? answer.toFixed(2) + unit : formatted(answer);
  const length = byId('answer').textContent.length;
  byId('answer').classList.toggle('medium', length >= 8 && length <= 9);
  byId('answer').classList.toggle('long', length > 9);
  byId('caption').textContent = caption;
  byId('resultTitle').textContent = title;
  const share = 100 * parts[0][1] / (parts[0][1] + parts[1][1]);
  const chart = document.querySelector('.chart');
  chart.style.setProperty('--share', share + '%');
  chart.firstElementChild.textContent = share.toFixed(1) + '%';
  chart.lastElementChild.textContent = parts[0][0];
  byId('parts').replaceChildren(...parts.map((part, i) => row(part, (i ? 100 - share : share).toFixed(1) + '%')));
  byId('extra').replaceChildren(...extra.map(part => row(part)));
  byId('total').replaceChildren(row(total));
  byId('note').textContent = note || '';
  byId('breakdown').hidden = false;
  byId('issue').hidden = true;
}

function update(source) {
  for (const group of form.querySelectorAll('[data-when], [data-unless]')) {
    const [id, match] = (group.dataset.when || group.dataset.unless).split('=');
    const control = fields[id];
    const matches = (control.type === 'checkbox' ? String(control.checked) : control.value) === match;
    group.hidden = group.dataset.unless ? matches : !matches;
  }
  updateMonths();
  if (fields.repaymentDate) {
    const dated = fields.paymentType.value === 'lumpsum' && fields.repaymentDate.value && fields.disbursedDate.value;
    fields.loanPeriod.closest('.control').hidden = !!dated;
  }
  if (source && currency(source)) source.classList.toggle('wide', raw(source).length > 10);
  if (fields.monthlyRate) {
    const monthly = source === fields.monthlyRate;
    const from = monthly ? fields.monthlyRate : fields.annualRate;
    const to = monthly ? fields.annualRate : fields.monthlyRate;
    if (!source || monthly || source === from || source === from.closest('.control').querySelector('.range')) {
      to.value = from.value ? Number((Number(from.value) * (monthly ? 12 : 1 / 12)).toFixed(6)) : '';
    }
  }
  for (const {range, input} of ranges) {
    range.value = raw(input);
    const ratio = (range.valueAsNumber - range.min) / (range.max - range.min);
    range.style.setProperty('--position', 'calc(' + (ratio * 100) + '% + ' + (12 - 24 * ratio) + 'px)');
  }
  form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  try {
    updateRepaymentDates(source);
    render(calculate(readValues()));
  } catch (error) {
    showSchedule(null);
    showComparison(null, error.message);
    byId('issue').hidden = false;
    byId('issue').textContent = error.message;
    byId('metric').textContent = 'Check your inputs';
    byId('answer').textContent = '—';
    byId('answer').className = '';
    byId('caption').textContent = '';
    byId('breakdown').hidden = true;
  }
}

function initialise() {
  form.querySelectorAll('input[type=text]').forEach(formatAmount);
  update();
}
form.addEventListener('focusin', e => {
  if (currency(e.target)) {
    e.target.value = raw(e.target);
    e.target.select();
  }
});
form.addEventListener('focusout', e => {
  if (currency(e.target)) formatAmount(e.target);
});
form.addEventListener('input', e => update(e.target));
form.addEventListener('submit', e => e.preventDefault());
form.addEventListener('reset', () => {
  ledger.open = false;
  period.selectedIndex = 0;
  contributions.length = 0;
  byId('payments')?.replaceChildren();
  if (byId('repayments')) {
    byId('repayments').replaceChildren();
    delete byId('repayments').dataset.schedule;
  }
  setTimeout(initialise, 0);
});
initialise();
