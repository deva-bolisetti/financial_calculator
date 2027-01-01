// Monetary values stay unrounded until the view formats them. Rates are percentages.
const percent = n => n.toFixed(2) + '%';
const months = n => n + (n === 1 ? ' month' : ' months');
const sum = values => values.reduce((a, b) => a + b, 0);

function duration(input) {
  const count = input.years * 12 + input.months;
  if (!count) throw Error('Enter a duration of at least one month.');
  return count;
}

function paymentFor(balance, monthlyRate, term) {
  return monthlyRate
    ? balance * monthlyRate / -Math.expm1(-term * Math.log1p(monthlyRate))
    : balance / term;
}

export function emi(input) {
  const {loanAmount, interestRate, loanTenure, prepay, prepayMonth, prepayAmount} = input;
  const r = interestRate / 1200;
  if (!Number.isInteger(loanTenure) || loanTenure < 1 || loanTenure > 1200) {
    throw Error('Enter a loan tenure between 1 and 1200 months.');
  }
  if (prepay && (!Number.isInteger(prepayMonth) || prepayMonth < 1 || prepayMonth >= loanTenure)) {
    throw Error('Choose a prepayment month before the final EMI.');
  }
  if (prepay && !(prepayAmount > 0)) throw Error('Enter a positive prepayment.');
  const interval = {once: loanTenure, monthly: 1, yearly: 12}[input.prepayFrequency || 'once'];
  const initial = paymentFor(loanAmount, r, loanTenure);
  // With many payments, subtracting interest from the EMI loses most of the
  // first principal portion. Start with its discounted value and roll it forward.
  const firstPrincipal = (payment, term) => payment * Math.exp(-term * Math.log1p(r));
  let due = firstPrincipal(initial, loanTenure);
  let balance = loanAmount;
  let interestPaid = 0, prepaid = 0;
  const schedule = [];
  const recast = input.prepayGoal === 'payment';
  for (let month = 1; month <= loanTenure && balance > 0; month++) {
    const opening = balance;
    const interest = opening * r;
    // The last payment clears the balance, including any sub-paisa rounding residue.
    const principal = month === loanTenure || opening - due < 1e-7 ? opening : due;
    balance -= principal;
    const event = prepay && month >= prepayMonth && (month - prepayMonth) % interval === 0;
    const extra = event ? Math.min(prepayAmount, balance) : 0;
    balance -= extra;
    interestPaid += interest;
    prepaid += extra;
    schedule.push({month, opening, payment: principal + interest, principal, interest, extra, balance});
    if (extra && balance && recast) {
      const remaining = loanTenure - month;
      due = firstPrincipal(paymentFor(balance, r, remaining), remaining);
    } else {
      // The reduction in next month's interest increases the principal portion.
      due = principal + (principal + extra) * r;
    }
  }

  const extra = [];
  if (prepay) {
    const saved = Math.max(0, initial * loanTenure - loanAmount - interestPaid);
    extra.push(['Total prepaid', prepaid], ['Interest saved', saved],
               ['Time saved', months(loanTenure - schedule.length)]);
    if (recast && schedule.length > prepayMonth) {
      extra.push(['EMI after first prepayment', schedule[prepayMonth].payment]);
    }
  }
  return {
    metric: prepay && recast ? 'Initial EMI' : 'Monthly EMI',
    answer: initial, caption: 'for ' + months(schedule.length),
    title: 'Payment breakdown', parts: [['Principal', loanAmount], ['Total interest', interestPaid]],
    schedule, extra, total: ['Total payment', loanAmount + interestPaid],
    note: prepay ? 'Extra payments follow the scheduled EMI and stop at payoff. No prepayment fees are assumed.' : ''
  };
}

const dayMs = 86400000;
const daysBetween = (a, b) => (b - a) / dayMs;
const effective = monthly => Math.expm1(12 * Math.log1p(monthly));

function parseDate(value) {
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw Error('Enter a valid calendar date.');
  }
  return time;
}

// Always anchor to the original date so a February clamp does not drift into March.
function addMonths(start, count) {
  const date = new Date(start);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + count + 1, 0);
  date.setUTCDate(Math.min(day, date.getUTCDate()));
  return date.getTime();
}

export function interest(input) {
  const {principal, annualRate, compoundingFrequency: n} = input;
  const dates = input.periodType === 'dates';
  const basis = input.dayCountConvention || 365;
  const t = dates
    ? daysBetween(parseDate(input.startDate), parseDate(input.endDate)) / basis
    : input.years + input.months / 12 + ((input.weeks || 0) * 7 + (input.days || 0)) / 365;
  if (!(t > 0)) throw Error(dates
    ? 'Choose a start date and a later end date.' : 'Enter a duration of at least one day.');
  const r = annualRate / 100;
  const simple = input.interestType === 'simple';
  const earned = principal * (simple ? r * t : Math.expm1(n * t * Math.log1p(r / n)));
  const extra = [['Nominal annual rate', percent(annualRate)]];
  if (!simple) extra.push(['Effective annual rate', percent(Math.expm1(n * Math.log1p(r / n)) * 100)]);
  return {
    metric: 'Total amount', answer: principal + earned, caption: simple ? 'With simple interest' : 'With compound interest',
    title: 'Interest breakdown', parts: [['Principal', principal], ['Interest earned', earned]],
    extra, total: ['Total amount', principal + earned],
    note: dates ? 'Uses actual elapsed days divided by ' + basis + '.'
      : 'Each month counts as 1/12 of a year. Additional weeks and days use a 365-day year.'
  };
}

function depositGrowth(input, term) {
  const {compoundingFrequency: n, openingDate} = input;
  const r = input.interestRate / 100;
  if (input.fdMethod === 'fractional') {
    return {factor: (1 + r / n) ** (n * term / 12), note: 'Partial periods use fractional compounding.'};
  }
  const start = openingDate ? parseDate(openingDate) : null;
  const end = start === null ? null : addMonths(start, term);
  if (n === 365) {
    const days = start === null ? term * 365 / 12 : daysBetween(start, end);
    return {factor: (1 + r / 365) ** days, note: start === null
      ? 'Daily compounding estimates each month as 1/12 of a year.' : 'Daily compounding over ' + days + ' days.'};
  }
  const period = 12 / n;
  const full = Math.floor(term / period);
  const remainder = term % period;
  const days = start === null ? null : daysBetween(addMonths(start, term - remainder), end);
  const fraction = days === null ? remainder / 12 : days / 365;
  const note = !remainder ? 'Only complete compounding periods are included.'
    : days === null ? 'Simple interest on the remaining months uses 1/12 of a year per month.'
    : 'Simple interest on the final ' + days + ' days uses a 365-day year.';
  return {factor: (1 + r / n) ** full * (1 + r * fraction), note};
}

function inflationProjection(input, term) {
  if (!input.includeInflation) return null;
  if (!(input.inflationRate >= 0)) throw Error('Enter a valid inflation rate.');
  const annual = Math.log1p(input.inflationRate / 100);
  const today = (amount, month) => amount * Math.exp(-annual * month / 12);
  return {
    today,
    rows(maturity, investedToday, annualGrowthLog) {
      const value = today(maturity, term);
      return [['Value today', value], ['Real gain', value - investedToday],
              ['Real annual return', percent(100 * Math.expm1(annualGrowthLog - annual))]];
    }
  };
}

export function fd(input) {
  const principal = input.principalAmount;
  const term = duration(input);
  const taxRate = input.taxBracket === 'custom' ? input.customTaxRate : input.taxBracket;
  if (!(taxRate >= 0 && taxRate <= 100)) throw Error('Enter a tax rate between 0% and 100%.');
  if (input.includeTds && !(input.tdsRate >= 0 && input.tdsRate <= 100)) {
    throw Error('Enter a TDS rate between 0% and 100%.');
  }
  const annual = input.taxTiming === 'annual';
  const schedule = [];
  let balance = principal, earned = 0, tax = 0;
  let previousFactor = 1, note;
  for (let start = 0; start < term; start += 12) {
    const end = Math.min(start + 12, term);
    // Ratios keep the original date anchor through leap years and short months.
    const growth = depositGrowth(input, end);
    note = growth.note;
    const interest = balance * (growth.factor / previousFactor - 1);
    previousFactor = growth.factor;
    earned += interest;
    const deduction = annual ? interest * taxRate / 100 : end === term ? earned * taxRate / 100 : 0;
    tax += deduction;
    balance += interest - deduction;
    schedule.push({year: schedule.length + 1, months: end - start, interest, tax: deduction, balance});
  }
  const annualLog = Math.log(balance / principal) * 12 / term;
  const extra = [[annual && taxRate ? 'Principal + gross interest' : 'Before tax', principal + earned], ['Tax on interest (' + taxRate + '%)', tax],
                 ['Annual return after tax', percent(Math.expm1(annualLog) * 100)]];
  if (taxRate) note += annual ? ' Tax is deducted on each anniversary and at maturity.' : ' Tax is deducted at maturity.';
  if (input.includeTds) {
    // TDS is a credit against the estimated tax, never a second tax on the deposit.
    const withheld = earned * input.tdsRate / 100;
    extra.push(['Estimated TDS', withheld],
               [withheld > tax ? 'Excess withheld' : 'Tax still due', Math.abs(tax - withheld)]);
    note += ' TDS is credited against the estimated tax. Its timing is not modelled separately.';
  }
  const inflation = inflationProjection(input, term);
  if (inflation) extra.push(...inflation.rows(balance, principal, annualLog));
  return {
    metric: 'Post-tax maturity', answer: balance, caption: 'after ' + months(term),
    title: 'Deposit breakdown', parts: [['Principal', principal], ['Gross interest', earned]],
    extra, schedule, total: ['Post-tax maturity', balance], note
  };
}

export function sip(input) {
  const {investmentFrequency: interval, investmentAmount, annualRate} = input;
  const term = duration(input);
  if (!Number.isInteger(interval) || interval < 1) throw Error('Choose a contribution frequency.');
  const mutual = input.calculationType === 'mutual-fund';
  const n = input.compoundingFrequency;
  const annualLog = mutual ? Math.log1p(annualRate / 100) : n * Math.log1p(annualRate / (100 * n));
  const inflation = inflationProjection(input, term);
  const fixed = input.stepType === 'fixed';
  const step = input.stepUp ? (fixed ? input.stepAmount : input.stepPercent) : 0;
  if (!(step >= 0)) throw Error('Enter a non-negative annual increase.');
  const schedule = [];
  let count = 0, invested = 0, investedToday = 0, balance = 0;
  let nextMonth = 0, lastContribution = 0;
  for (let start = 0; start < term; start += 12) {
    const year = start / 12;
    const end = Math.min(start + 12, term);
    const contribution = fixed ? investmentAmount + year * step : investmentAmount * (1 + step / 100) ** year;
    let growth = balance * Math.expm1(annualLog * (end - start) / 12);
    let deposits = 0;
    // Keep the original cadence across anniversaries, even for 5- or 7-month intervals.
    while (nextMonth < end) {
      deposits += contribution;
      if (inflation) investedToday += inflation.today(contribution, nextMonth);
      lastContribution = contribution;
      growth += contribution * Math.expm1(annualLog * (end - nextMonth) / 12);
      count++;
      nextMonth += interval;
    }
    invested += deposits;
    balance += deposits + growth;
    schedule.push({year: year + 1, months: end - start, contribution: deposits ? contribution : 0,
                   deposits, growth, balance});
  }
  const extra = [['Contributions', String(count)], ['Effective annual return', percent(100 * Math.expm1(annualLog))]];
  if (input.stepUp) extra.push(['Final contribution', lastContribution]);
  if (inflation) {
    extra.push(['Contributions today', investedToday], ...inflation.rows(balance, investedToday, annualLog));
  }
  return {
    metric: 'Estimated maturity', answer: balance, caption: 'after ' + months(term),
    title: 'Investment breakdown', parts: [['Invested', invested], ['Returns', balance - invested]],
    extra, schedule, total: ['Maturity amount', balance],
    note: 'Contributions start in month 1 and repeat ' + (interval === 1 ? 'monthly' : 'every ' + months(interval)) + '. ' +
      (mutual ? 'This projection assumes a constant annual growth rate.' : 'The nominal rate uses the selected compounding frequency.')
  };
}

// Solve a monotone balance equation using a bracket, including negative chit returns.
function solve(balance) {
  let low = -1, high = 1;
  while (balance(high) < 0 && high < 1e15) high *= 2;
  if (balance(high) < 0) throw Error('The rate is outside the supported range.');
  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    const value = balance(mid);
    if (value === 0) return mid;
    if (value < 0) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

function loanRate(cash, payments, shift = 0) {
  if (cash <= 0) throw Error('Upfront costs must be less than the loan amount.');
  return solve(r => {
    let pv = 0;
    for (let i = payments.length - 1; i >= 0; i--) pv = (payments[i] + pv) / (1 + r);
    return cash - pv / (1 + r) ** shift;
  });
}

function paise(amount) {
  const value = Math.round(amount * 100);
  if (!Number.isSafeInteger(value)) throw Error('Enter a smaller monetary amount.');
  return value;
}

// For a loan there is one initial advance and only outgoing payments thereafter.
// This makes the present-value equation monotone for both monthly IRR and dated XIRR.
function timedRate(advance, payments, periods) {
  return solve(r => {
    const logRate = Math.log1p(r);
    let balance = advance;
    for (let i = 0; i < payments.length; i++) {
      balance -= payments[i] * Math.exp(-periods[i] * logRate);
    }
    return balance;
  });
}

// Measure offsets between consecutive monthly anniversaries. Regular first
// payments are one period away even across February and 30/31-day months.
function calendarMonths(start, due) {
  const a = new Date(start), b = new Date(due);
  let whole = 12 * (b.getUTCFullYear() - a.getUTCFullYear()) + b.getUTCMonth() - a.getUTCMonth();
  if (due < addMonths(start, whole)) whole--;
  const anchor = addMonths(start, whole);
  return whole + (due - anchor) / (addMonths(start, whole + 1) - anchor);
}

function scheduledDate(start, first, index) {
  return first === addMonths(start, 1) ? addMonths(start, index + 1) : addMonths(first, index);
}

export function scheduledEmiDate(start, first, index) {
  return new Date(scheduledDate(parseDate(start), parseDate(first), index)).toISOString().slice(0, 10);
}

function schedule(input, count, lump) {
  const firstDate = lump ? input.repaymentDate : input.firstEmiDate;
  const overrides = lump ? [] : input.repaymentDates || [];
  if (!firstDate && !input.disbursedDate && !overrides.some(Boolean)) return null;
  if (!firstDate || !input.disbursedDate) throw Error('Enter both loan dates or leave them blank.');
  const start = parseDate(input.disbursedDate);
  const first = parseDate(firstDate);
  if (first <= start) throw Error('The first repayment must be after disbursement.');
  const regular = addMonths(start, 1);
  const dates = [first];
  for (let i = 1; i < count; i++) {
    const due = overrides[i - 1] ? parseDate(overrides[i - 1])
      : scheduledDate(start, first, i);
    if (due <= dates[i - 1]) throw Error('EMI ' + (i + 1) + ' must follow the previous payment.');
    dates.push(due);
  }
  return {start, dates, extraDays: Math.max(0, daysBetween(regular, first))};
}

export function rate(input) {
  const lump = input.paymentType === 'lumpsum';
  const apr = input.rateMode === 'apr';
  const principal = paise(input.loanAmount);
  const fee = paise(input.processingFee || 0);
  if (fee < 0 || fee >= principal) throw Error('Processing fee must be less than the loan amount.');
  const advance = apr ? principal - fee : principal;
  const count = lump ? 1 : input.tenure;
  const term = lump && !input.repaymentDate ? input.loanPeriod : count;
  if (!Number.isInteger(term) || term < 1 || term > 1200) throw Error('Enter a loan duration of 1 to 1200 months.');
  const payments = Array(count).fill(paise(lump ? input.repaymentAmount : input.emiAmount));
  if (!lump && input.differentLastEmi) payments[count - 1] = paise(input.lastEmiAmount);
  const scheduled = sum(payments);
  if (!Number.isSafeInteger(scheduled)) throw Error('Enter smaller payment amounts.');
  if (scheduled < principal) throw Error('Total repayments must cover the loan amount.');
  const timeline = schedule(input, count, lump);
  const extra = [];
  const notes = [];
  let pre = 0;
  if (!lump) {
    const {emiAmount, preEmiMode, dayCountConvention = 365} = input;
    if (preEmiMode === 'custom') {
      pre = paise(input.preEmiAmount);
      if (pre < 0) throw Error('Pre-EMI interest cannot be negative.');
    } else if (timeline?.extraDays && preEmiMode !== 'bundled') {
      const contractRate = loanRate(principal, payments) * 12;
      pre = Math.round(principal * contractRate * timeline.extraDays / dayCountConvention);
    }
    if (timeline) extra.push(['Extra days', String(timeline.extraDays)]);
    if (preEmiMode === 'bundled') extra.push(['Pre-EMI interest', 'Included']);
    else if (timeline || pre) extra.push(['Pre-EMI interest', pre / 100]);
    if (pre) notes.push('Separate pre-EMI interest is paid with the first EMI.');
    extra.push(['Monthly EMI', emiAmount], ['Tenure', months(count)]);
    if (input.differentLastEmi) {
      const last = input.lastEmiAmount;
      extra.push(['Last EMI', last]);
      if (Math.abs(last - emiAmount / 2) < 1) notes.push('The final payment is about half a regular EMI.');
      else if (last < emiAmount && last > 0.9 * emiAmount) notes.push('The lower final payment may reflect rounding.');
    }
    if (emiAmount > 1000 && emiAmount % 100 === 0) notes.push('Rounded payments can affect the estimated rate.');
  }

  payments[0] += pre;
  const paid = scheduled + pre;
  if (!Number.isSafeInteger(paid)) throw Error('Enter smaller payment amounts.');
  const periods = timeline ? timeline.dates.map(d => calendarMonths(timeline.start, d))
    : payments.map((_, i) => lump ? term : i + 1);
  const monthly = timedRate(advance, payments, periods);
  extra.push(['Monthly rate', percent(monthly * 100)],
             ['Effective annual rate', percent(100 * effective(monthly))]);
  if (timeline) {
    const years = timeline.dates.map(d => daysBetween(timeline.start, d) / 365);
    extra.push(['XIRR (actual dates)', percent(100 * timedRate(advance, payments, years))]);
    notes.push('XIRR uses actual days over 365. The nominal rate uses calendar months.');
  }
  if (fee) extra.push(['Processing fee', fee / 100], ['Net disbursed', (principal - fee) / 100]);
  extra.push(['Total repayment', paid / 100]);
  return {
    metric: apr ? 'Nominal APR' : 'Nominal annual rate', answer: monthly * 1200, unit: '%',
    caption: apr ? 'Includes processing fees' : 'Excludes processing fees',
    title: 'Repayment breakdown', parts: [['Principal', principal / 100], ['Interest', (paid - principal) / 100]],
    extra, total: [apr ? 'Interest and fees' : 'Total interest', (paid - advance) / 100],
    note: notes.join(' ')
  };
}

function chitRates(r, label) {
  return [
    ['Monthly ' + label, percent(r * 100)],
    ['Nominal annual ' + label, percent(r * 1200)],
    ['Effective annual ' + label, percent(effective(r) * 100)]
  ];
}

// Earlier payments grow until the winning date. Accumulate only the foregone
// earnings, so a 0% assumption leaves the original payment amounts intact.
function chitOpportunityCost(prior, annualRate) {
  if (!Number.isFinite(annualRate) || annualRate < 0) {
    throw Error('Enter a non-negative annual opportunity cost.');
  }
  const monthlyLog = Math.log1p(annualRate / 100) / 12;
  return prior.reduce((cost, payment, i) =>
    cost + payment * Math.expm1(monthlyLog * (prior.length - i)), 0);
}

function borrowingRates(cash, remaining) {
  if (cash <= 0 || !remaining.some(payment => payment > 0)) return null;
  return chitRates(loanRate(cash, remaining), 'rate');
}

export function chit(input) {
  const {amountReceived, totalMonths, winMonth, wonChit} = input;
  if (wonChit && (!Number.isInteger(winMonth) || winMonth < 1 || winMonth > totalMonths)) {
    throw Error('Winning month must be within the chit duration.');
  }
  // Keep month indices aligned with the calendar, even when the winning month has no input.
  const payments = Array.from({length: totalMonths}, (_, i) => {
    if (wonChit && i + 1 === winMonth) return 0;
    return input.paymentType === 'fixed' ? input.monthlyPayment : input.payments[i];
  });
  if (payments.some(p => !Number.isFinite(p) || p < 0)) {
    throw Error('Enter a valid contribution for every payable month.');
  }
  const pool = sum(payments);
  if (!pool) throw Error('Enter at least one positive contribution.');
  const difference = amountReceived - pool;
  if (!wonChit) {
    const r = solve(r => payments.reduce((v, p) => (v + p) * (1 + r), 0) - amountReceived);
    const positive = difference >= 0;
    return {
      metric: 'Net return', answer: difference, caption: percent(100 * difference / pool) + ' over ' + months(totalMonths),
      title: 'Payout breakdown',
      parts: [[positive ? 'Contributions' : 'Payout', Math.min(pool, amountReceived)],
              [positive ? 'Net gain' : 'Net loss', Math.abs(difference)]],
      extra: chitRates(r, 'return'),
      total: positive ? ['Payout', amountReceived] : ['Total contributed', pool],
      note: 'Assumes payments at the start of each month and a payout one month after the last contribution.'
    };
  }
  const prior = payments.slice(0, winMonth - 1);
  const before = sum(prior);
  const remaining = payments.slice(winMonth);
  const cash = amountReceived - before;
  const after = sum(remaining);
  const extra = [['Total contributions', pool], ['Payout', amountReceived], ['Remaining payments (' + remaining.length + ')', after]];
  let note = 'Month ' + winMonth + ' is excluded. Enter the payout actually received after any deductions. ';
  const rates = borrowingRates(cash, remaining);
  let comparison;
  if (input.includeTvm) {
    const cost = chitOpportunityCost(prior, input.opportunityRate);
    const adjustedCash = cash - cost;
    if (!Number.isFinite(cost) || cost > Number.MAX_SAFE_INTEGER) {
      throw Error('Reduce the opportunity cost or chit duration.');
    }
    extra.push(['Opportunity cost', cost], ['Prior payments at payout', before + cost],
               ['Adjusted loan amount', adjustedCash]);
    const adjusted = borrowingRates(adjustedCash, remaining);
    comparison = ['Monthly', 'Nominal annual', 'Effective annual'].map((period, i) =>
      [period, rates?.[i][1] ?? '—', adjusted?.[i][1] ?? '—']);
    note += 'Opportunity cost is an estimate, not an extra payment.';
  } else if (rates) {
    extra.push(...rates);
    note += 'Rates compare the payout less earlier contributions with future payments. Earlier contributions are counted at face value.';
  } else {
    note += 'A borrowing rate requires a positive net payout and at least one later payment.';
  }
  return {
    metric: 'Net payout', answer: cash, caption: 'Less prior payments',
    title: 'Contribution breakdown', parts: [['Before payout', before], ['After payout', after]],
    comparison, extra, total: [difference > 0 ? 'Net gain' : 'Net cost', Math.abs(difference)], note
  };
}
