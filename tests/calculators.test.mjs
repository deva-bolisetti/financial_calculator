import test from 'node:test';
import assert from 'node:assert/strict';
import { emi, interest, fd, sip, rate, chit, scheduledEmiDate } from '../src/main/resources/static/js/estimates.js';

const loan = {loanAmount: 1e6, loanTenure: 60, interestRate: 10};
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.005, actual + ' vs ' + expected);

test('EMI uses unrounded payments and handles zero interest', () => {
  close(emi(loan).answer, 21247.04);
  close(emi(loan).total[1], 1274822.68);
  close(emi({...loan, interestRate: 0}).answer, 1e6 / 60);
});
test('duration, date range and compounding', () => {
  const input = {principal: 10000, annualRate: 10, years: 2, months: 0, weeks: 0, days: 0, interestType: 'simple'};
  close(interest(input).answer, 12000);
  close(interest({...input, interestType:'compound', compoundingFrequency:1}).answer, 12100);
  const dates = {...input, periodType:'dates', startDate:'2025-01-01', endDate:'2026-01-01'};
  close(interest(dates).answer, 11000);
  assert.throws(() => interest({...dates, endDate:'2024-02-01'}));
});
test('FD only taxes the interest', () => {
  const result = fd({principalAmount:10000, interestRate:10, years:1, months:0, compoundingFrequency:1, taxBracket:'custom', customTaxRate:20});
  close(result.answer,10800);
});
test('SIP counts contributions at the beginning of each interval', () => {
  const input = {investmentAmount:1000, investmentFrequency:1, annualRate:12, years:0, months:2, calculationType:'mutual-fund'};
  close(sip(input).answer, 1000 * (1.12 ** (2/12) + 1.12 ** (1/12)));
  close(sip({...input, months:12, investmentFrequency:12, calculationType:'traditional', compoundingFrequency:1}).answer,1120);
});
test('interest rate recovers the loan rate and includes fees in APR', () => {
  const input = {...loan, processingFee:2000, tenure:60, emiAmount:emi(loan).answer, rateMode:'irr'};
  close(rate(input).answer, 10);
  assert.ok(rate({...input, rateMode:'apr'}).answer > 10);
  assert.ok(rate({...input, differentLastEmi:true, lastEmiAmount:19000}).answer < 10);
  close(rate({...input, paymentType:'lumpsum', repaymentAmount:1010000, loanPeriod:1}).answer,12);
  assert.throws(() => rate({...input, emiAmount:100}));
});
test('bundled interest is not charged a second time', () => {
  const input = {...loan, processingFee: 0, tenure: 60, emiAmount: 21247, rateMode:'irr',
    disbursedDate: '2026-01-01', firstEmiDate: '2026-02-15', dayCountConvention: 365};
  close(rate({...input, preEmiMode:'bundled'}).total[1], 274820);
  assert.ok(rate({...input, preEmiMode:'separate'}).total[1] > 274820);
});

test('chit handles variable payments and early payout', () => {
  const input = {paymentType:'variable', payments:[100, 200], totalMonths:2, amountReceived:330};
  close(chit(input).answer,30);
  const early = chit({...input, amountReceived:290, wonChit:true, winMonth:1});
  close(early.answer,290);
  assert.deepEqual(early.total, ['Net gain', 90]);
  assert.ok(early.extra.some(([label]) => label === 'Remaining payments (1)'));
});

test('variable chit skips only the winning month and preserves later payment dates', () => {
  const input = {paymentType:'variable', payments:[100, 200, 300, 999, 550, 605],
    totalMonths:6, amountReceived:1600, wonChit:true, winMonth:4};
  const result = chit(input);
  close(result.answer, 1000);
  assert.deepEqual(result.parts, [['Before payout', 600], ['After payout', 1155]]);
  assert.deepEqual(result.total, ['Net cost', 155]);
  assert.equal(Object.fromEntries(result.extra)['Monthly rate'], '10.00%');
  assert.equal(input.payments[3], 999);
  close(chit({...input, wonChit:false}).answer, -1154);
  close(chit({...input, winMonth:6}).answer, -549);
  close(chit({...input, paymentType:'fixed', monthlyPayment:100}).answer, 1300);
});

const fixed = {paymentType:'fixed', monthlyPayment:10000, totalMonths:20,
  amountReceived:190000, wonChit:true, winMonth:4};

test('fixed chit excludes the winning month only on early payout', () => {
  const result = chit(fixed);
  close(result.answer, 160000);
  assert.deepEqual(result.parts, [['Before payout', 30000], ['After payout', 160000]]);
  assert.deepEqual(result.total, ['Net cost', 0]);
  const extra = Object.fromEntries(result.extra);
  assert.equal(extra['Total contributions'], 190000);
  assert.equal(extra['Remaining payments (16)'], 160000);
  assert.equal(extra['Monthly rate'], '0.00%');
  close(chit({...fixed, wonChit:false}).answer, -10000);
  assert.throws(() => chit({...fixed, winMonth:21}), /Winning month/);
});

test('identical schedules give the same results for both modes at every winning month', () => {
  for (let winMonth = 1; winMonth <= 20; winMonth++) {
    const input = {...fixed, winMonth, amountReceived:180000};
    const result = chit(input);
    assert.deepEqual(result, chit({...input, paymentType:'variable', payments:Array(20).fill(10000)}));
    assert.equal(result.answer, 180000 - 10000 * (winMonth - 1));
    assert.equal(result.parts[1][1], 10000 * (20 - winMonth));
    if (winMonth >= 19) assert.ok(!Object.hasOwn(Object.fromEntries(result.extra), 'Monthly rate'));
  }
});

test('monthly rates distinguish nominal from compounded annual rates', () => {
  const onePayment = {...fixed, monthlyPayment:101, totalMonths:2, winMonth:1, amountReceived:100};
  const borrowing = Object.fromEntries(chit(onePayment).extra);
  assert.equal(borrowing['Monthly rate'], '1.00%');
  assert.equal(borrowing['Nominal annual rate'], '12.00%');
  assert.equal(borrowing['Effective annual rate'], '12.68%');
  const maturity = chit({...fixed, wonChit:false, totalMonths:2, monthlyPayment:100, amountReceived:203.01});
  assert.equal(Object.fromEntries(maturity.extra)['Monthly return'], '1.00%');
  assert.equal(Object.fromEntries(maturity.extra)['Effective annual return'], '12.68%');
});

const tvm = {...fixed, amountReceived:180000, includeTvm:true, opportunityRate:8};

test('8% TVM compares equivalent borrowing rates without changing cash payments', () => {
  const base = chit({...tvm, includeTvm:false});
  const result = chit(tvm);
  assert.equal(base.comparison, undefined);
  assert.equal(result.answer, base.answer);
  assert.deepEqual(result.total, base.total);
  const amounts = Object.fromEntries(result.extra);
  close(amounts['Opportunity cost'], 387.70);
  close(amounts['Prior payments at payout'], 30387.70);
  close(amounts['Adjusted loan amount'], 149612.30);
  assert.deepEqual(result.comparison, [
    ['Monthly', '0.77%', '0.80%'],
    ['Nominal annual', '9.23%', '9.61%'],
    ['Effective annual', '9.64%', '10.05%']
  ]);
  assert.deepEqual(chit({...tvm, paymentType:'variable', payments:Array(20).fill(10000)}), result);
});

test('TVM compounds each variable payment until winning and excludes that month', () => {
  const payments = [1000, 8000, 500, 123456, ...Array(16).fill(10000)];
  const result = chit({...tvm, paymentType:'variable', payments});
  const future = 1000 * 1.08 ** (3/12) + 8000 * 1.08 ** (2/12) + 500 * 1.08 ** (1/12);
  close(Object.fromEntries(result.extra)['Prior payments at payout'], future);
  close(Object.fromEntries(result.extra)['Adjusted loan amount'], 180000 - future);
  assert.equal(payments[3], 123456);
});

test('TVM handles zero cost, first month, no later payments and insufficient payout', () => {
  for (const input of [{...tvm, opportunityRate:0}, {...tvm, winMonth:1}]) {
    const result = chit(input);
    assert.equal(Object.fromEntries(result.extra)['Opportunity cost'], 0);
    for (const [,base,adjusted] of result.comparison) assert.equal(base,adjusted);
  }
  assert.equal(chit({...tvm, wonChit:false}).comparison, undefined);
  assert.equal(chit({...tvm, winMonth:20, amountReceived:250000}).comparison[0][2], '—');
  const noLoan = chit({...tvm, amountReceived:30300});
  assert.notEqual(noLoan.comparison[0][1], '—');
  assert.equal(noLoan.comparison[0][2], '—');
  assert.throws(() => chit({...tvm, opportunityRate:-1}), /opportunity cost/i);
});

const details = result => Object.fromEntries(result.extra);
const regular = {loanAmount:1000000, tenure:60, emiAmount:21247, processingFee:0, rateMode:'apr',
  disbursedDate:'2026-04-01', firstEmiDate:'2026-05-01', dayCountConvention:365};

test('normal first month never creates an extra charge, including end of month', () => {
  for (const preEmiMode of ['separate','bundled']) {
    for (const dates of [{},{disbursedDate:'2024-01-31',firstEmiDate:'2024-02-29'}]) {
      const result = rate({...regular,...dates,preEmiMode});
      close(result.answer,10);
      close(result.total[1],274820);
      assert.equal(details(result)['Effective annual rate'],'10.47%');
      assert.ok(details(result)['XIRR (actual dates)']);
    }
  }
});

test('pre-EMI interest covers only the extra days and is charged once', () => {
  const late = {...regular, firstEmiDate:'2026-05-11', preEmiMode:'separate'};
  const charge = 1e6 * rate(regular).answer / 100 * 10 / 365;
  close(rate(late).total[1],274820 + charge);
  close(rate({...late, dayCountConvention:360}).total[1],274820 + charge * 365/360);
  close(rate({...late, preEmiMode:'custom', preEmiAmount:500}).total[1],275320);
  close(rate({...late, preEmiMode:'bundled'}).total[1],274820);
  const early = rate({...regular, firstEmiDate:'2026-04-16'});
  close(early.total[1],274820);
  assert.ok(early.answer > rate(regular).answer);
  assert.throws(() => rate({...regular, firstEmiDate:'2026-04-01'}));
  assert.throws(() => rate({...regular, firstEmiDate:''}));
});

test('paise comparisons accept exact repayment and reject a one-paisa shortfall', () => {
  const input = {loanAmount:30000.15, tenure:3, emiAmount:10000.05, processingFee:0, rateMode:'irr'};
  close(rate(input).answer,0);
  assert.equal(rate(input).total[1],0);
  assert.throws(() => rate({...input,loanAmount:30000.16}));
  close(rate({...input,emiAmount:10000.04,differentLastEmi:true,lastEmiAmount:10000.07}).answer,0);
});

test('APR matches the RBI illustration using unrounded EMI and fees', () => {
  const result = rate({loanAmount:20000, tenure:24, processingFee:400, emiAmount:969.73, rateMode:'apr'});
  close(result.answer,17.07);
  assert.equal(details(result)['Effective annual rate'],'18.47%');
});

test('XIRR uses actual days, net proceeds and the final payment', () => {
  const loan = {loanAmount:10000, processingFee:1000, rateMode:'apr', paymentType:'lumpsum',
    repaymentAmount:11000, loanPeriod:12, disbursedDate:'2024-01-01', repaymentDate:'2025-01-01'};
  assert.equal(details(rate(loan))['XIRR (actual dates)'], ((11000/9000)**(365/366)*100-100).toFixed(2)+'%');
  assert.equal(details(rate({...loan,rateMode:'irr'}))['XIRR (actual dates)'],'9.97%');
  const input = {...regular, loanAmount:10000, tenure:2, emiAmount:5000,
    differentLastEmi:true,lastEmiAmount:5200, repaymentDates:['2026-06-10']};
  const xirr = parseFloat(details(rate(input))['XIRR (actual dates)'])/100;
  const pv = 5000/(1+xirr)**(30/365) + 5200/(1+xirr)**(70/365);
  assert.ok(Math.abs(pv-10000) < 0.10);
  assert.throws(() => rate({...input,repaymentDates:['2026-04-30']}));
});

test('interest uses exact months, actual days and the selected compounding frequency', () => {
  const input = {principal:1e6, annualRate:12, interestType:'simple', years:0,months:6,weeks:0,days:0};
  close(interest(input).answer,1060000);
  close(interest({...input,weeks:1,days:1}).answer,1060000+120000*8/365);
  const q = interest({...input,interestType:'compound',compoundingFrequency:4});
  close(q.answer,1060900);
  assert.equal(details(q)['Effective annual rate'],'12.55%');
  const dates = {...input,periodType:'dates',startDate:'2024-01-01',endDate:'2025-01-01'};
  close(interest(dates).answer,1e6+120000*366/365);
  close(interest({...dates,dayCountConvention:360}).answer,1122000);
});

test('SIP pays at the start of each interval and uses CAGR for mutual funds', () => {
  const input = {investmentAmount:5000,investmentFrequency:1,annualRate:12,years:5,months:0,calculationType:'mutual-fund'};
  close(sip(input).answer,405518.06);
  close(sip({...input,calculationType:'traditional',compoundingFrequency:12}).answer,412431.83);
  for (let interval=1; interval<=12; interval++) {
    let balance=0;
    for(let term=1;term<=60;term++) {
      if ((term-1)%interval === 0) balance += 5000;
      balance *= 1.12 ** (1/12);
      const result=sip({...input,investmentFrequency:interval,years:Math.floor(term/12),months:term%12});
      close(result.answer,balance);
      assert.equal(result.parts[0][1],Math.ceil(term/interval)*5000);
    }
  }
  const short = {...input,investmentFrequency:3,years:0,months:10};
  close(sip({...short,calculationType:'traditional',compoundingFrequency:12}).answer,21136.81);
  close(sip({...short,annualRate:0}).answer,20000);
});

test('bank FD compounds whole quarters then applies actual/365 to the remaining days', () => {
  const input={principalAmount:1e6, interestRate:7.5, compoundingFrequency:4, taxBracket:0,
    years:0,months:1,fdMethod:'bank',openingDate:'2026-01-01'};
  close(fd(input).answer,1006369.86);
  close(fd({...input,openingDate:'2024-02-01'}).answer,1e6*(1+.075*29/365));
  close(fd({...input,months:4}).answer,1e6*(1+.075/4)*(1+.075*30/365));
  close(fd({...input,months:3}).answer,1018750);
  close(fd({...input,openingDate:''}).answer,1006250);
  close(fd({...input,fdMethod:'fractional'}).answer,1006211.34);
  close(fd({...input,compoundingFrequency:365}).answer,1e6*(1+.075/365)**31);
});

test('monthly dates recover the original day after a short month', () => {
  assert.equal(scheduledEmiDate('2024-01-31','2024-02-29',1), '2024-03-31');
  assert.equal(scheduledEmiDate('2026-01-31','2026-03-07',1), '2026-04-07');
  const regularDates = rate({...regular, disbursedDate:'2026-01-31', firstEmiDate:'2026-02-28'});
  close(regularDates.answer,10);
});

test('XIRR accounts for fees and pre-EMI interest once on the first repayment date', () => {
  const input = {...regular, loanAmount:10000, processingFee:500, tenure:1, emiAmount:11000,
    preEmiMode:'custom', preEmiAmount:200, firstEmiDate:'2027-04-01'};
  const apr = rate(input);
  assert.equal(details(apr)['XIRR (actual dates)'],'17.89%');
  assert.equal(details(rate({...input,rateMode:'irr'}))['XIRR (actual dates)'],'12.00%');
  close(apr.total[1],1700);
});

test('EMI amortization balances principal, interest and the final instalment', () => {
  for (const interestRate of [0, 7.25, 10, 24]) {
    const result = emi({...loan, interestRate});
    assert.equal(result.schedule.length, 60);
    let balance = loan.loanAmount, paid = 0;
    for (const entry of result.schedule) {
      close(entry.interest, balance * interestRate / 1200);
      close(entry.payment, entry.principal + entry.interest);
      close(entry.opening, balance);
      balance -= entry.principal;
      close(entry.balance, balance);
      paid += entry.payment;
    }
    close(paid, result.total[1]);
    assert.equal(result.schedule.at(-1).balance, 0);
  }
});

const prepaid = {...loan, prepay:true, prepayMonth:12, prepayAmount:100000,
  prepayFrequency:'once', prepayGoal:'tenure'};

test('prepayment reduces the balance after EMI and saves interest or lowers subsequent EMIs', () => {
  const base = emi(loan);
  const early = emi(prepaid);
  close(early.schedule[11].balance, base.schedule[11].balance - 100000);
  close(early.schedule[12].interest, early.schedule[11].balance / 120);
  assert.ok(early.schedule.length < 60);
  close(early.schedule[12].payment, base.answer);
  close(details(early)['Interest saved'], base.total[1] - early.total[1]);
  const recast = emi({...prepaid, prepayGoal:'payment'});
  assert.equal(recast.schedule.length,60);
  close(recast.schedule[12].payment,emi({...loan,loanTenure:48,loanAmount:early.schedule[11].balance}).answer);
  assert.ok(recast.schedule[12].payment < base.answer);
  assert.ok(recast.total[1] > early.total[1]);
});

test('extra payments cap at the remaining balance and never extend a zero-rate loan', () => {
  const zero = {...prepaid,loanAmount:12000,interestRate:0,loanTenure:12,prepayMonth:2};
  const payoff = emi(zero);
  assert.equal(payoff.schedule.length,2);
  close(payoff.schedule[1].extra,10000);
  close(payoff.total[1],12000);
  const repeated = emi({...zero,prepayAmount:500,prepayFrequency:'monthly'});
  assert.equal(repeated.schedule.length,9);
  close(repeated.schedule.at(-1).balance,0);
  const annual = emi({...prepaid,prepayAmount:1000,prepayFrequency:'yearly'});
  assert.deepEqual(annual.schedule.filter(r => r.extra).map(r => r.month),[12,24,36,48]);
  assert.throws(() => emi({...zero,prepayMonth:13}), /month/i);
});

const deposit = {principalAmount:10000, interestRate:10, years:2, months:0, compoundingFrequency:1, taxBracket:20};
test('FD tax at maturity versus annual deductions, including a partial final year', () => {
  close(fd(deposit).answer,11680);
  close(fd({...deposit,taxBracket:0}).answer,12100);
  const result=fd({...deposit,taxTiming:'annual'});
  close(result.answer,11664);
  close(result.schedule[1].interest,1080);
  close(result.schedule[1].tax,216);
  const partial=fd({...deposit,taxTiming:'annual',years:1,months:6});
  close(partial.answer,11232);
  close(partial.schedule[1].tax,108);
  assert.equal(partial.schedule[1].months,6);
});

test('TDS offsets estimated liability once, even when withholding exceeds tax', () => {
  const result=fd({...deposit,includeTds:true,tdsRate:10});
  close(details(result)['Estimated TDS'],210);
  close(details(result)['Tax still due'],210);
  close(result.answer,11680);
  const excess=fd({...deposit,includeTds:true,tdsRate:25,taxTiming:'annual'});
  close(details(excess)['Excess withheld'],104);
  close(excess.answer,11664);
  assert.throws(() => fd({...deposit,includeTds:true,tdsRate:101}), /TDS/);
});

const plan = {investmentAmount:1000,investmentFrequency:1,annualRate:0,years:3,months:0,
  calculationType:'mutual-fund',stepUp:true,stepType:'percent',stepPercent:10};
test('SIP percentage and fixed step-ups begin on anniversaries without changing payment dates', () => {
  const result=sip(plan);
  close(result.answer,39720);
  assert.deepEqual(result.schedule.map(row => Math.round(row.contribution)),[1000,1100,1210]);
  close(sip({...plan,stepType:'fixed',stepAmount:100}).answer,39600);
  close(sip({...plan,years:1,months:4,investmentFrequency:5}).answer,4100);
  close(sip({...plan,stepUp:false}).answer,36000);
  const traditional=sip({...plan,investmentFrequency:12,calculationType:'traditional',compoundingFrequency:1,annualRate:10});
  close(traditional.answer,3993);
});

test('inflation adjusts post-tax FD value and discounts each SIP payment at its own date', () => {
  const adjust = {includeInflation:true,inflationRate:5};
  const result=fd({...deposit,...adjust});
  close(details(result)['Value today'],11680/1.05**2);
  close(details(result)['Real gain'],11680/1.05**2 - 10000);
  const saving=sip({...plan,...adjust,years:2,investmentFrequency:12});
  close(details(saving)['Value today'],2100/1.05**2);
  close(details(saving)['Real gain'],2100/1.05**2 - 1000 - 1100/1.05);
  close(details(sip({...plan,...adjust,inflationRate:0}))['Real gain'],0);
  assert.equal(details(fd(deposit))['Value today'],undefined);
});

test('a partial SIP year without a payment keeps the last actual contribution', () => {
  const result = sip({...plan, years:1, months:1, investmentFrequency:5, annualRate:12});
  close(result.answer, 1000 * (1.12**(13/12) + 1.12**(8/12) + 1.12**(3/12)));
  close(details(result)['Final contribution'], 1000);
  assert.equal(result.schedule[1].deposits, 0);
  assert.equal(result.schedule[1].contribution, 0);
  assert.ok(result.schedule[1].growth > 0);
});

test('long amortization schedules preserve the level EMI through the final payment', () => {
  const result = emi({...loan, loanTenure:1200, interestRate:30});
  assert.equal(result.schedule.length, 1200);
  close(result.schedule.at(-1).payment, result.answer);
  close(result.total[1], result.answer * 1200);
});
