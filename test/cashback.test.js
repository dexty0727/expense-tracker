// Run: node test/cashback.test.js
require('../docs/cashback.js');
const assert = require('assert'), C = globalThis.Cashback;
let id = 0;
const P = (merchant, cat, v, x = {}) => Object.assign({ id: 't' + (++id), date: new Date(2026, 11, 1, 0, id), type: 'debit', v, cat, merchant, bank: '', account: '', mode: 'Card' }, x);
const wio = { bank: 'Wio', mode: 'Credit Card', account: '5678' }, enbd = { bank: 'Emirates NBD', mode: 'Credit Card', account: '9012' };
const eib = { bank: 'Emirates Islamic', mode: 'Credit Card', account: '3333' }, rak = { bank: 'RAKBANK', mode: 'Debit Card', account: '4444' };
const one = (t, cfg = {}) => C.compute([t], cfg)[t.id];
const tot = (t, cfg) => +one(t, cfg).total.toFixed(2);

// Noon: Minutes 5%, everything else 20%
assert.equal(tot(P('Noon Minutes', 'Groceries', 100)), 5);
assert.equal(tot(P('Noon Food', 'Food & Dining', 100)), 20);
assert.equal(tot(P('Noon', 'Shopping', 100)), 20);
assert.equal(tot(P('Noon.com', 'Groceries', 100)), 20);
assert.equal(tot(P('Noon', 'Groceries', 100, { raw: 'Purchase of AED 100.00 with Card ending 1111 at NOON MINUTES, DUBAI' })), 5);
assert.equal(tot(P('Noon', 'Shopping', 100, { raw: 'AED 100.00 spent at NOONMINUTES.COM' })), 5);
assert.equal(tot(P('Noon E-Commerce', 'Shopping', 100, { raw: 'AED 100.00 spent at NOON E-COMMERCE' })), 20);
assert.equal(tot(P('Card Purchase', 'Groceries', 100, { raw: 'AED 100.00 spent at Noon Minutes' })), 5);
assert.equal(one(P('Noon', 'Shopping', 100)).unclear, false);
assert.equal(tot(P('Afternoon Tea', 'Food & Dining', 100)), 0);

// Amazon 6% only with the Emirates Islamic card
assert.equal(tot(P('Amazon.ae', 'Shopping', 100, eib)), 6);
assert.equal(tot(P('Amzn Mktp', 'Shopping', 100, eib)), 6);
assert.equal(tot(P('Amazon.ae', 'Shopping', 100)), 0);
assert.equal(tot(P('Amazon Now', 'Groceries', 100, wio)), 2);
const ae = P('Amazon.ae', 'Shopping', 100); assert.equal(tot(ae, { tx: { [ae.id]: { b: 'bank:Emirates Islamic', p: 4 } } }), 10);

// Wio card
const W = (m, c = 'Other') => tot(P(m, c, 1000, wio));
assert.equal(W('Zara', 'Shopping'), 20);
for (const g of ['Gdrfa Dubai', 'Dubai Police', 'Ministry Of Interior', 'Dubai Municipality', 'Tasheel']) assert.equal(W(g), 5, g);
for (const g of ['Enoc 1034', 'Etisalat', 'Du', 'Dewa', 'Rta Dubai', 'Salik', 'Parkin']) assert.equal(W(g), 0, g);
assert.equal(W('Shell Station', 'Fuel'), 0); assert.equal(W('Ahmed', 'Transfers'), 0);
assert.equal(tot(P('Zara', 'Shopping', 1000, { bank: 'Wio', mode: 'Debit Card' })), 0);

// SHARE card: 8% everywhere, 1.5% at four shops, 0.15% on government, fuel, DEWA, Du, RTA
const S = (m, c = 'Shopping') => tot(P(m, c, 1000, enbd));
for (const m of ['Carrefour City', 'Zara', 'Vox Cinemas', 'Talabat']) assert.equal(S(m), 80, m);
for (const m of ['Shua Almadina Spmkt', 'Fresh Find Mini Mart L', 'Temu', 'Mark And Save Hyperma', 'Mark & Save']) assert.equal(S(m), 15, m);
for (const m of ['Dewa', 'Du', 'Rta Dubai', 'Salik', 'Gdrfa Dubai', 'Enoc 1034']) assert.equal(S(m, 'Bills & Utilities'), 1.5, m);
assert.equal(S('Shell', 'Fuel'), 1.5);
assert.equal(tot(P('Zara', 'Shopping', 1000, { account: '7777', mode: 'Credit Card' }), { cards: { share: ['#7777'] } }), 80);

// RAKBANK 0.15% on all spends, plus what you add
assert.equal(tot(P('Zara', 'Shopping', 1000, rak)), 1.5);
assert.equal(tot(P('Zara', 'Shopping', 1000), { tx: {} }), 0);
const rk = P('Lulu', 'Groceries', 1000, rak); assert.equal(tot(rk, { tx: { [rk.id]: { p: 5 } } }), 51.5);
assert.equal(tot(P('Rent', 'Transfers', 1000, rak)), 0);

// Platform and card add up; or only the best one
const nf = P('Noon Food', 'Food & Dining', 100, wio);
assert.equal(tot(nf), 22); assert.equal(tot(nf, { stack: false }), 20);
assert.equal(tot(P('Noon Minutes', 'Groceries', 100, enbd)), 13);

// Changed rates, own rules, per-payment changes
assert.equal(tot(P('Noon', 'Shopping', 100), { rules: { noon: 10 } }), 10);
assert.equal(tot(P('Talabat Order', 'Food & Dining', 200), { custom: [{ id: 'c1', n: 'Talabat', w: 'talabat, tlb', p: 10 }] }), 20);
const ov = o => { const t = P('Noon Food', 'Food & Dining', 100, wio); return tot(t, { tx: { [t.id]: o } }); };
assert.equal(ov({ x: ['noon'] }), 2); assert.equal(ov({ x: ['noon', 'wio'], p: 15 }), 15); assert.equal(ov({ a: 7.5 }), 29.5); assert.equal(ov({ k: 'o' }), 2);
const pw = (b, x = {}) => { const t = P('Zara', 'Shopping', 100, x); return tot(t, { tx: { [t.id]: { b } } }); };
assert.equal(pw('wio'), 2); assert.equal(pw('bank:ADCB', wio), 0); assert.equal(pw('cash', wio), 0); assert.equal(pw('share'), 8); assert.equal(pw('bank:RAKBANK'), 0.15);

// Gmail twin, refunds, card list
const a = P('Cafe', 'Food & Dining', 50), b = P('Cafe', 'Food & Dining', 50);
assert.equal(C.compute([a, b], { tx: { [a.id]: { p: 10 } } }, { [b.id]: a.id })[b.id].total, 5);
const buy = P('Zara', 'Shopping', 200, wio), ref = P('Zara', 'Refund', 100, { type: 'credit' }), lone = P('Zara', 'Refund', 900, { type: 'credit' });
const m = C.compute([buy, ref, lone], {}); assert.equal(m[buy.id].total, 4); assert.equal(m[ref.id].total, -2); assert.equal(m[lone.id].total, 0);
assert.deepEqual(C.cards([nf, P('x', 'Other', 1, enbd), P('y', 'Other', 1, enbd)]).map(c => [c.key, c.n]), [['#9012', 2], ['#5678', 1]]);
console.log('CASHBACK OK');
