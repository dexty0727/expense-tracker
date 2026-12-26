/* Cashback rules. Pure calculations, no screen code, so they can be tested on their own.
   A payment is { id, date: Date, type, v: amount in main currency, cat, merchant, bank, account, mode, ignored, paid }.
   paid is the card or bank chosen on the payment: 'wio', 'share', 'bank:<name>' or 'cash'.
   cfg is what the user saved: { rules: {id: %}, cards: {wio: [cardKey], share: [cardKey]}, stack, custom: [{id,n,w,p}],
                                 tx: { paymentId: { b: paid, x: [rule ids switched off], p: extra %, a: extra amount, l: label, k: 'o' } } } */
(function (root) {
  'use strict';
  var RULES = [
    { id: 'noon', label: 'Noon (everything except Minutes)', wallet: 'Noon credits', pct: 20 },
    { id: 'noonMin', label: 'Noon Minutes', wallet: 'Noon credits', pct: 5 },
    { id: 'amazon', label: 'Amazon with Emirates Islamic card', wallet: 'Emirates Islamic (Amazon)', pct: 6 },
    { id: 'wio', label: 'Wio card', wallet: 'Wio credit card', pct: 2 },
    { id: 'wioGov', label: 'Wio card, government', wallet: 'Wio credit card', pct: 0.5 },
    { id: 'wioLow', label: 'Wio card: fuel, internet, DEWA, RTA', wallet: 'Wio credit card', pct: 0 },
    { id: 'share', label: 'ENBD SHARE card', wallet: 'ENBD SHARE card', pct: 8 },
    { id: 'shareMid', label: 'SHARE card: Shua Al Madina, Fresh Find, Temu, Mark & Save', wallet: 'ENBD SHARE card', pct: 1.5 },
    { id: 'shareLow', label: 'SHARE card: government, fuel, DEWA, Du, RTA', wallet: 'ENBD SHARE card', pct: 0.15 },
    { id: 'rak', label: 'RAKBANK, all spends', wallet: 'RAKBANK', pct: 0.15 }
  ];
  var BY = {}; RULES.forEach(function (r) { BY[r.id] = r; });
  // Money that moves but isn't a purchase never earns cashback by itself
  var NOT_PURCHASE = ['Transfers', 'Own Transfer', 'Cash Withdrawal', 'Credit Card Bill', 'EMI & Loans', 'Investments', 'Income', 'Refund'];
  var SHARE_MID = /shua\s*al[\s-]*madina|fresh\s*find|\btemu\b|mark\s*(and|&|n)?\s*save/i;
  var LOW = /\benoc\b|\beppco\b|\badnoc\b|\bemarat\b|petrol|\bfuel\b|etisalat|\be& |\beand\b|\bdu\b|virgin mobile|wi-?fi|internet|broadband|\bdewa\b|\brta\b|\bsalik\b|\bnol\b|\bparkin\b|m-?parking/i;
  var GOV = /\bgov(t|ernment)?\b|ministry|municipality|\bgdrfa\b|\bicp\b|\bica\b|emirates id|\bamer\b|tas-?heel|\bmohre\b|dubai police|abu dhabi police|traffic fine|dubai courts?|dubai customs|dubai ?pay|dubai ?now|\bdld\b|land department|\bejari\b|\bkhda\b|\bdha\b|health authority|federal authority|dubai economy|\btamm\b|immigration|\bsewa\b|\baddc\b|\bfewa\b/i;

  function cardKey(t) { return t.account ? '#' + String(t.account).slice(-4) : (t.bank || '') + '|' + (t.mode || ''); }
  function isCard(t) { return /card/i.test(t.mode || '') && !/debit/i.test(t.mode || ''); }
  function onCard(t, which, cfg) {
    if (t.paid) return t.paid === which;
    var picked = cfg.cards && cfg.cards[which];
    if (picked) return picked.indexOf(cardKey(t)) >= 0;
    return isCard(t) && (which === 'wio' ? /\bwio\b/i : /emirates nbd|\benbd\b/i).test(t.bank || '');
  }
  function bankIs(t, re) { return t.paid ? t.paid.indexOf('bank:') === 0 && re.test(t.paid.slice(5)) : re.test(t.bank || ''); }
  function pctOf(id, cfg) { var v = cfg.rules && cfg.rules[id]; return v == null || isNaN(v) ? BY[id].pct : +v; }
  function isNoon(t) { return /\bnoon\b|\bnownow\b/i.test(t.merchant || '') || /\bnoon[\s._-]*minutes\b/i.test(t.raw || ''); }
  // Noon Minutes if the shop name or the bank message says so (the shop name is often just "Noon")
  function isNoonMinutes(t) { return /minutes/i.test(t.merchant || '') || /\bnoon[\s._-]*minutes\b/i.test(t.raw || ''); }
  function isUtility(t) { var m = t.merchant || ''; return t.cat === 'Fuel' || LOW.test(m) || GOV.test(m); }

  /** Which rules fit this payment on their own, before any change by the user. */
  function defaults(t, cfg, o) {
    var out = [], m = t.merchant || '', add = function (id) { var r = BY[id], p = pctOf(id, cfg); if (p > 0) out.push({ id: id, label: r.label, wallet: r.wallet, pct: p }); };
    if (t.type !== 'debit' || NOT_PURCHASE.indexOf(t.cat) >= 0) return out;
    if (isNoon(t) && !(o && o.k === 'o')) add(isNoonMinutes(t) ? 'noonMin' : 'noon');
    if (/\b(amazon|amzn)/i.test(m) && !/\baws\b|web services|prime video/i.test(m) && bankIs(t, /emirates islamic|\beib\b/i)) add('amazon');
    (cfg.custom || []).forEach(function (c) {
      var words = String(c.w || '').toLowerCase().split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      if (c.p > 0 && words.some(function (w) { return m.toLowerCase().indexOf(w) >= 0; })) out.push({ id: c.id, label: c.n || c.w, wallet: c.n || c.w, pct: +c.p });
    });
    if (onCard(t, 'share', cfg)) add(SHARE_MID.test(m) ? 'shareMid' : isUtility(t) ? 'shareLow' : 'share');
    else if (onCard(t, 'wio', cfg)) add(t.cat === 'Fuel' || LOW.test(m) ? 'wioLow' : GOV.test(m) ? 'wioGov' : 'wio');
    else if (bankIs(t, /\brak\s*bank|rakbank/i)) add('rak');
    if (cfg.stack === false && out.length > 1) out = [out.slice().sort(function (a, b) { return b.pct - a.pct; })[0]];
    return out;
  }

  /** Cashback for one payment, with the user's own changes applied. */
  function forPayment(t, cfg, o) {
    o = o || {};
    if (o.b) t = Object.assign({}, t, { paid: o.b });
    var parts = defaults(t, cfg, o).map(function (p) {
      var off = (o.x || []).indexOf(p.id) >= 0;
      return { id: p.id, label: p.label, wallet: p.wallet, pct: p.pct, off: off, amt: off ? 0 : t.v * p.pct / 100 };
    });
    var extra = (o.p > 0 ? t.v * o.p / 100 : 0) + (o.a > 0 ? +o.a : 0);
    if (extra > 0 && t.type === 'debit') parts.push({ id: 'own', label: o.l || 'Added by you', wallet: o.l || 'Other offers', pct: o.p || 0, off: false, amt: extra, own: true });
    return { parts: parts, total: parts.reduce(function (a, p) { return a + p.amt; }, 0), unclear: false, edited: !!((o.x || []).length || o.p || o.a) };
  }

  /** Every payment at once. twin links a Gmail alert and the SMS for the same payment, so a change on one counts for both.
      A refund takes back the cashback of the purchase it belongs to. */
  function compute(list, cfg, twin) {
    cfg = cfg || {}; twin = twin || {};
    var tx = cfg.tx || {}, map = {}, seen = {};
    list.slice().sort(function (a, b) { return a.date - b.date; }).forEach(function (t) {
      var o = tx[t.id] || (twin[t.id] && tx[twin[t.id]]), key = String(t.merchant || '').toLowerCase();
      if (t.type === 'debit') {
        map[t.id] = forPayment(t, cfg, o);
        if (!t.ignored) (seen[key] = seen[key] || []).push(t);
      } else if (t.cat === 'Refund') {
        var buy = (seen[key] || []).filter(function (b) { return b.v >= t.v - 0.01 && t.date - b.date <= 120 * 86400000; });
        buy = buy.filter(function (b) { return Math.abs(b.v - t.v) < 0.01; }).pop() || buy.pop();
        var parts = !buy ? [] : map[buy.id].parts.filter(function (p) { return p.amt > 0; }).map(function (p) {
          var off = !!o && (o.x || []).indexOf(p.id) >= 0;
          return { id: p.id, label: p.label + ' taken back', wallet: p.wallet, pct: p.pct, off: off, amt: off ? 0 : -p.amt * t.v / buy.v };
        });
        map[t.id] = { parts: parts, total: parts.reduce(function (a, p) { return a + p.amt; }, 0), unclear: false, edited: !!(o && (o.x || []).length), refund: true };
      }
    });
    return map;
  }

  /** Cards and accounts seen in the payments, for the "which card is this?" picker. */
  function cards(list) {
    var g = {};
    list.forEach(function (t) {
      if (t.type !== 'debit' || (!t.bank && !t.account)) return;
      var k = cardKey(t), c = g[k] = g[k] || { key: k, bank: '', mode: '', account: t.account ? String(t.account).slice(-4) : '', n: 0, sample: t };
      c.n++; if (t.bank) c.bank = t.bank; if (/card/i.test(t.mode || '')) { c.mode = t.mode; }
    });
    return Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return b.n - a.n; });
  }

  root.Cashback = { RULES: RULES, compute: compute, forPayment: forPayment, cards: cards, onCard: onCard, pctOf: pctOf, NOT_PURCHASE: NOT_PURCHASE };
})(typeof window !== 'undefined' ? window : globalThis);
