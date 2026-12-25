// Run: node test/cashback.test.js
require('../docs/cashback.js');
const assert = require('assert'), C = globalThis.Cashback;
let id = 0;
const P = (merchant, cat, v, x = {}) => Object.assign({ id: 't' + (++id), date: new Date(2026, 11, 1, 0, id), type: 'debit', v, cat, merchant, bank: '', account: '', mode: 'Card' }, x);
const wio = { bank: 'Wio', mode: 'Credit Card', account: '5678' }, enbd = { bank: 'Emirates NBD', mode: 'Credit Card', account: '9012' };
const one = (t, cfg = {}) => C.compute([t], cfg)[t.id];
const tot = (t, cfg) => +one(t, cfg).total.toFixed(2);

// Platforms on a card with no cashback
assert.equal(tot(P('Noon Food', 'Shopping', 100)), 20);
assert.equal(tot(P('Noon', 'Food & Dining', 100)), 20);
assert.equal(tot(P('Noon Minutes', 'Shopping', 100)), 5);
assert.equal(tot(P('Noon.com', 'Groceries', 100)), 5);
assert.equal(tot(P('Amazon.ae', 'Shopping', 100)), 6);
assert.equal(tot(P('Amzn Mktp', 'Shopping', 100)), 6);
assert.equal(tot(P('Afternoon Tea', 'Food & Dining', 100)), 0);
let u = one(P('Noon', 'Shopping', 100)); assert.equal(u.total, 0); assert.equal(u.unclear, true);

// Wio card: 2%, government 0.5%, nothing on fuel, internet, DEWA, RTA; not the debit account or money transfers
const W = (m, c = 'Other') => tot(P(m, c, 1000, wio));
assert.equal(W('Zara', 'Shopping'), 20);
for (const g of ['Gdrfa Dubai', 'Dubai Police', 'Ministry Of Interior', 'Dubai Municipality', 'Tasheel']) assert.equal(W(g), 5, g);
for (const g of ['Enoc 1034', 'Etisalat', 'Du', 'Dewa', 'Rta Dubai', 'Salik', 'Parkin']) assert.equal(W(g), 0, g);
assert.equal(W('Shell Station', 'Fuel'), 0); assert.equal(W('Dubai Duty Free', 'Shopping'), 20);
assert.equal(W('Ahmed', 'Transfers'), 0); assert.equal(W('Card Payment', 'Credit Card Bill'), 0);
assert.equal(tot(P('Zara', 'Shopping', 1000, { bank: 'Wio', mode: 'Bank' })), 0);
assert.equal(tot(P('Zara', 'Shopping', 1000, { bank: 'Wio', mode: 'Debit Card' })), 0);

// SHARE card only at its shops
const S = m => tot(P(m, 'Shopping', 100, enbd));
for (const m of ['Carrefour City', 'MAF Carrefour', 'Vox Cinemas', 'Ski Dubai', 'Magic Planet', 'Soco', 'Explorers', "Explorer's"]) assert.equal(S(m), 8, m);
assert.equal(S('Zara'), 0); assert.equal(tot(P('Carrefour', 'Groceries', 100, wio)), 2);

// Platform and card add up; or only the best one
let nf = P('Noon Food', 'Food & Dining', 100, wio);
assert.equal(tot(nf), 22); assert.equal(tot(nf, { stack: false }), 20);

// Changed rates and a picked card
assert.equal(tot(P('Amazon', 'Shopping', 100), { rules: { amazon: 3 } }), 3);
assert.equal(tot(P('Amazon', 'Shopping', 100), { rules: { amazon: 0 } }), 0);
assert.equal(tot(P('Zara', 'Shopping', 100, { account: '4444', mode: 'Bank' }), { cards: { wio: ['#4444'] } }), 2);
assert.equal(tot(P('Zara', 'Shopping', 100, wio), { cards: { wio: ['#4444'] } }), 0);

// Own rule, and changes on one payment: switch a default off, add a %, add an amount
assert.equal(tot(P('Talabat Order', 'Food & Dining', 200), { custom: [{ id: 'c1', n: 'Talabat', w: 'talabat, tlb', p: 10 }] }), 20);
const ov = o => { const t = P('Noon Food', 'Food & Dining', 100, wio); return tot(t, { tx: { [t.id]: o } }); };
assert.equal(ov({ x: ['noonFood'] }), 2); assert.equal(ov({ x: ['noonFood', 'wio'], p: 15 }), 15); assert.equal(ov({ a: 7.5 }), 29.5);
const pl = P('Cafe', 'Food & Dining', 80); assert.equal(tot(pl, { tx: { [pl.id]: { p: 25 } } }), 20);
const nk = P('Noon', 'Shopping', 100); assert.equal(one(nk, { tx: { [nk.id]: { k: 'o' } } }).unclear, false);

// The same change counts for the Gmail copy of the payment
const a = P('Cafe', 'Food & Dining', 50), b = P('Cafe', 'Food & Dining', 50);
assert.equal(C.compute([a, b], { tx: { [a.id]: { p: 10 } } }, { [b.id]: a.id })[b.id].total, 5);

// Refunds take the cashback back, in proportion, only when the purchase is known
const buy = P('Amazon', 'Shopping', 200, wio), ref = P('Amazon', 'Refund', 100, { type: 'credit' }), lone = P('Amazon', 'Refund', 900, { type: 'credit' });
const m = C.compute([buy, ref, lone], {}); assert.equal(m[buy.id].total, 16); assert.equal(m[ref.id].total, -8); assert.equal(m[lone.id].total, 0);
assert.equal(one(P('Salary', 'Income', 9000, { type: 'credit' })), undefined);
assert.deepEqual(C.cards([nf, P('x', 'Other', 1, enbd), P('y', 'Other', 1, enbd)]).map(c => [c.key, c.n]), [['#9012', 2], ['#5678', 1]]);
// Card chosen on the payment beats what the message said
const pw = (b, x = {}) => { const t = P('Zara', 'Shopping', 100, x); return tot(t, { tx: { [t.id]: { b } } }); };
assert.equal(pw('wio'), 2); assert.equal(pw('bank:ADCB', wio), 0); assert.equal(pw('cash', wio), 0);
const sc = P('Carrefour', 'Groceries', 100, wio); assert.equal(tot(sc, { tx: { [sc.id]: { b: 'share' } } }), 8);
console.log('CASHBACK OK');
