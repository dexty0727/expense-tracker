// Hand-checked numbers for the Analytics tab. Run: node test/analytics.test.js
require('../docs/analytics.js');
const assert = require('assert'), I = globalThis.Insights;
let id = 0;
const D = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const T = (date, v, cat, merchant, x = {}) => Object.assign({ id: ++id, date, v, cat, merchant, type: 'debit', source: 'SMS', bank: 'Mashreq', account: '1111' }, x);
const base = { now: D(2026, 12, 24, 20), budgetCats: ['Food & Dining', 'Groceries', 'Entertainment', 'Shopping'], weekday: 100, weekend: 250, only: null };
const C = (l, o) => I.compute(l, Object.assign({}, base, o));

// Period edges and comparison: 30 days = 25 Nov..24 Dec, before = 26 Oct..24 Nov
let l = [T(D(2026, 10, 26, 0), 100, 'Food & Dining', 'A'), T(D(2026, 11, 24, 23), 50, 'Food & Dining', 'A'), T(D(2026, 11, 25, 0), 300, 'Food & Dining', 'A'), T(D(2026, 12, 24, 19), 60, 'Shopping', 'B'),
  T(D(2026, 12, 25), 999, 'Shopping', 'future')];
let a = C(l, { days: 30 });
assert.equal(a.days, 30); assert.equal(a.spent, 360); assert.equal(a.hasPrev, true); assert.equal(a.prevSpent, 150); assert.equal(a.avgDay, 12); assert.equal(a.noSpend, 28);
assert.equal(a.cats[0].cat, 'Food & Dining'); assert.equal(a.cats[0].diff, 150); assert.equal(a.cats[1].pct, null);
assert.deepEqual(a.cats[0].months, [0, 0, 0, 100, 350, 0]);
// Daily budget: 25 Nov 2026 is a Wednesday (limit 100), so 300 is 200 over
assert.equal(a.budget.within, 29); assert.equal(a.budget.overBy, 200); assert.equal(a.budget.best, 29);

// Short history: averages use only the days covered, and there is no comparison
a = C([T(D(2026, 12, 15), 100, 'Food & Dining', 'A')], { days: 90 });
assert.equal(a.days, 10); assert.equal(a.avgDay, 10); assert.equal(a.hasPrev, false); assert.equal(a.prevSpent, null); assert.equal(a.cats[0].diff, null);

// Day of week: weekend is Fri-Sun. 30 days from Wed 25 Nov: 13 weekend... count directly
a = C([T(D(2026, 11, 20), 0, 'Other', 'x'), T(D(2026, 12, 18), 260, 'Food & Dining', 'A'), T(D(2026, 12, 21), 34, 'Food & Dining', 'A')], { days: 30 });
let we = 0; for (let i = 0; i < 30; i++) if ([5, 6, 0].includes(new Date(2026, 10, 25 + i).getDay())) we++;
assert.equal(a.wkndAvg, 260 / we); assert.equal(a.wkAvg, 34 / (30 - we)); assert.equal(a.weekdays[4].total, 260); assert.equal(a.budget.overBy, 10);

// Time of day: 1 am counts as Late; typed-in entries are left out
a = C([T(D(2026, 12, 18, 1), 10, 'Other', 'x'), T(D(2026, 12, 18, 12), 20, 'Other', 'x'), T(D(2026, 12, 18, 12), 99, 'Other', 'x', { source: 'Manual' })], { days: 30 });
assert.equal(a.heat[4].total, 10); assert.equal(a.heat[1].total, 20); assert.equal(a.timedN, 2);

// Refunds reduce the total, income does not
a = C([T(D(2026, 12, 2), 500, 'Shopping', 'S'), T(D(2026, 12, 3), 120, 'Refund', 'S', { type: 'credit' }), T(D(2026, 12, 1), 1000, 'Income', 'Salary', { type: 'credit' })], { days: 30 });
assert.equal(a.spent, 380); assert.equal(a.received, 1000);

// Monthly payments: rent and a subscription are found; groceries and a stopped one are not
l = [9, 10, 11, 12].map(m => T(D(2026, m, 1), 5000, 'Rent & Housing', 'Landlord')).concat([10, 11].map(m => T(D(2026, m, 28), 56, 'Entertainment', 'StreamCo')),
  [[10, 3], [10, 9], [11, 14], [12, 2]].map(([m, d], i) => T(D(2026, m, d), 80 + i * 37, 'Groceries', 'Mart')), [6, 7, 8].map(m => T(D(2026, m, 5), 200, 'Health', 'Gym')));
a = C(l, { days: 90 });
assert.deepEqual(a.recurring.map(r => r.merchant), ['Landlord', 'StreamCo']);
assert.equal(a.recurring[0].next.getMonth(), 0); assert.equal(a.recurring[1].next.getDate(), 28);

// Two equal shops a month apart are a coincidence when you shop there at other prices too; rent stays out of day patterns
a = C([[11, 5, 90], [11, 12, 40], [11, 20, 130], [12, 6, 90], [12, 11, 61]].map(([m, d, v]) => T(D(2026, m, d), v, 'Groceries', 'Mart')).concat(T(D(2026, 12, 1), 5000, 'Rent & Housing', 'Landlord')), { days: 90 });
assert.equal(a.recurring.length, 0); assert.equal(a.weekdays.reduce((x, w) => x + w.total, 0), 411); assert.equal(a.spent, 5411);

// Forecast: so far + days left * usual non-bill day + bills still due
l = [T(D(2026, 10, 27), 900, 'EMI & Loans', 'Loan'), T(D(2026, 11, 27), 900, 'EMI & Loans', 'Loan'), T(D(2026, 12, 1), 5000, 'Rent & Housing', 'Landlord'), T(D(2026, 12, 10), 300, 'Food & Dining', 'A')];
a = C(l, { days: 30 });
assert.equal(a.month.soFar, 5300); assert.equal(a.month.typical, 10); assert.equal(a.month.left, 7); assert.equal(a.month.forecast, 5300 + 70 + 900);
assert.equal(a.month.lastTotal, 900);

// Unusual, sizes, scope
l = [1, 2, 3, 4, 5, 6].map(d => T(D(2026, 12, d), 40, 'Food & Dining', 'Cafe')).concat([T(D(2026, 12, 8), 400, 'Food & Dining', 'Steak'), T(D(2026, 12, 8), 70, 'Fuel', 'Enoc')]);
a = C(l, { days: 30 });
assert.equal(a.unusual.length, 1); assert.equal(a.unusual[0].times, 10); assert.deepEqual(a.sizes.map(s => s.n), [0, 6, 1, 0, 1, 0]);
assert.equal(a.habits[0].merchant, 'Cafe'); assert.equal(a.habits[0].n, 6);
assert.equal(C(l, { days: 30, only: ['Fuel'] }).spent, 70);
assert.equal(C([], { days: 30 }).empty, true);
// Names from messages can't inject HTML into the findings
a = C([1, 2, 3].map(d => T(D(2026, 12, d), 40, 'Food & Dining', '<img src=x>')), { days: 30 });
assert.ok(!I.findings(a, String).some(f => f.text.includes('<img')));
console.log('ANALYTICS OK');
