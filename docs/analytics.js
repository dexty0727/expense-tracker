/* Spending analytics. Pure calculations, no screen code, so they can be tested on their own.
   Insights.compute(list, opts)
     list: [{ id, date: Date, type: 'debit'|'credit', v: amount in main currency, cat, merchant, source, bank, account }]
     opts: { now, days, only: [categories]|null, budgetCats: [...], weekday: 100, weekend: 250, scale: 1 }            */
(function (root) {
  'use strict';
  var DAY = 86400000;
  // Bills that arrive on a schedule. They are left out of the "typical day" used for the forecast.
  var FIXED = ['Rent & Housing', 'EMI & Loans', 'Bills & Utilities', 'Insurance', 'Education', 'Investments', 'Transfers', 'Credit Card Bill'];
  var BLOCKS = [
    { name: 'Morning', hint: '6–11 am', from: 6, to: 11 }, { name: 'Midday', hint: '11 am–3 pm', from: 11, to: 15 },
    { name: 'Afternoon', hint: '3–6 pm', from: 15, to: 18 }, { name: 'Evening', hint: '6–10 pm', from: 18, to: 22 },
    { name: 'Late', hint: '10 pm–6 am', from: 22, to: 30 }
  ];
  var WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  function sod(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function daysBetween(a, b) { return Math.round((sod(b) - sod(a)) / DAY); }
  function dkey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function wd(d) { return (d.getDay() + 6) % 7; }           // Monday = 0
  function sum(a) { return a.reduce(function (x, t) { return x + t.v; }, 0); }
  function median(a) {
    if (!a.length) return 0;
    var s = a.slice().sort(function (x, y) { return x - y; }), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function groupBy(a, f) { var o = {}; a.forEach(function (t) { var k = f(t); (o[k] = o[k] || []).push(t); }); return o; }
  function named(m) { return !!m && !/^(unknown|other|bank|card payment|atm|atm withdrawal|cash|credit|auto-debit|transaction)$/i.test(String(m).trim()); }
  function byTime(a, b) { return a.date - b.date; }

  /** Payments of about the same amount to the same place, roughly a month apart. Uses the whole history. */
  function findRecurring(debits, now) {
    var out = [], g = groupBy(debits.filter(function (t) { return named(t.merchant); }), function (t) { return t.merchant; });
    Object.keys(g).forEach(function (m) {
      var pool = g[m].slice().sort(byTime);
      while (pool.length > 1) {
        var base = pool[pool.length - 1], tol = Math.max(1, base.v * 0.05);
        var same = pool.filter(function (t) { return Math.abs(t.v - base.v) <= tol; });
        pool = pool.filter(function (t) { return same.indexOf(t) < 0; });
        if (same.length < 2) continue;
        // Places you also pay other amounts (a supermarket, a taxi app) are habits, not subscriptions
        var span = g[m].filter(function (t) { return t.date >= same[0].date; }).length;
        if (same.length / span < 0.6) continue;
        var gaps = [];
        for (var i = 1; i < same.length; i++) gaps.push(daysBetween(same[i - 1].date, same[i].date));
        if (!gaps.every(function (x) { return x >= 25 && x <= 36; })) continue;
        var last = same[same.length - 1];
        if (daysBetween(last.date, now) > 40) continue;     // stopped
        var next = new Date(last.date.getFullYear(), last.date.getMonth() + 1, 1);
        var dim = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        next.setDate(Math.min(last.date.getDate(), dim));
        out.push({ merchant: m, cat: last.cat, v: last.v, times: same.length, next: next, last: last.date, list: same });
      }
    });
    return out.sort(function (a, b) { return b.v - a.v; });
  }

  function compute(list, o) {
    var now = o.now || new Date(), today = sod(now), N = o.days;
    var inScope = function (t) { return !o.only || o.only.indexOf(t.cat) >= 0; };
    var past = list.filter(function (t) { return t.date <= now; });
    var allDeb = past.filter(function (t) { return t.type === 'debit' && inScope(t); });
    var first = past.reduce(function (m, t) { return !m || t.date < m ? t.date : m; }, null);
    if (!first) return { empty: true };
    first = sod(first);
    var wanted = addDays(today, -(N - 1));
    var start = first > wanted ? first : wanted;            // don't average over days before the data begins
    var days = daysBetween(start, today) + 1;
    var pStart = addDays(wanted, -N);
    var hasPrev = first <= addDays(pStart, 3);              // compare only when the earlier period is covered
    var cur = allDeb.filter(function (t) { return t.date >= start; });
    var prev = hasPrev ? allDeb.filter(function (t) { return t.date >= pStart && t.date < wanted; }) : [];
    var credits = past.filter(function (t) { return t.type === 'credit' && t.date >= start; });
    var refunds = o.only ? 0 : sum(credits.filter(function (t) { return t.cat === 'Refund'; }));
    var prevRefunds = o.only || !hasPrev ? 0 : sum(past.filter(function (t) { return t.type === 'credit' && t.cat === 'Refund' && t.date >= pStart && t.date < wanted; }));
    var received = sum(credits.filter(function (t) { return t.cat !== 'Refund'; }));
    var gross = sum(cur), spent = Math.max(0, gross - refunds), prevSpent = hasPrev ? Math.max(0, sum(prev) - prevRefunds) : null;

    // --- every day of the period
    var perDay = groupBy(cur, function (t) { return dkey(t.date); });
    var budgetDay = groupBy(past.filter(function (t) { return t.type === 'debit' && t.date >= start && o.budgetCats.indexOf(t.cat) >= 0 && !t.fixed; }), function (t) { return dkey(t.date); });
    var noSpend = 0, within = 0, streak = 0, best = 0, wdDays = [0, 0, 0, 0, 0, 0, 0], overBy = 0, overList = [];
    for (var i = 0; i < days; i++) {
      var d = addDays(start, i), k = dkey(d), w = wd(d);
      wdDays[w]++;
      if (!perDay[k]) noSpend++;
      var bs = budgetDay[k] ? sum(budgetDay[k]) : 0, lim = w >= 4 ? o.weekend : o.weekday;
      if (bs <= lim) { within++; streak++; if (streak > best) best = streak; }
      else { streak = 0; overBy += bs - lim; overList.push({ date: d, spent: bs, limit: lim }); }
    }

    // --- day of week. Rent, loans and other scheduled bills say nothing about habits, so patterns leave them out.
    var pat = cur.filter(function (t) { return FIXED.indexOf(t.cat) < 0; });
    var weekdays = WD.map(function (n, i) {
      var l = pat.filter(function (t) { return wd(t.date) === i; });
      return { name: n, days: wdDays[i], total: sum(l), avg: wdDays[i] ? sum(l) / wdDays[i] : 0, list: l, weekend: i >= 4 };
    });
    var weTot = 0, weDays = 0, wkTot = 0, wkDays = 0;
    weekdays.forEach(function (x) { if (x.weekend) { weTot += x.total; weDays += x.days; } else { wkTot += x.total; wkDays += x.days; } });
    var wkndAvg = weDays ? weTot / weDays : 0, wkAvg = wkDays ? wkTot / wkDays : 0;

    // --- time of day (manual entries have no real time, so they are left out)
    var timed = pat.filter(function (t) { return t.source !== 'Manual'; });
    var heat = BLOCKS.map(function (b) {
      return { name: b.name, hint: b.hint, cells: WD.map(function (n, i) {
        var l = timed.filter(function (t) { var h = t.date.getHours(); if (h < 6) h += 24; return h >= b.from && h < b.to && wd(t.date) === i; });
        return { total: sum(l), n: l.length, list: l };
      }) };
    });
    var heatMax = 0;
    heat.forEach(function (r) { r.total = r.cells.reduce(function (a, c) { if (c.total > heatMax) heatMax = c.total; return a + c.total; }, 0); r.n = r.cells.reduce(function (a, c) { return a + c.n; }, 0); });

    // --- categories, with the last 6 calendar months
    var months = [];
    for (i = 5; i >= 0; i--) months.push(new Date(now.getFullYear(), now.getMonth() - i, 1));
    var gc = groupBy(cur, function (t) { return t.cat; }), gp = groupBy(prev, function (t) { return t.cat; });
    var names = Object.keys(gc); Object.keys(gp).forEach(function (c) { if (names.indexOf(c) < 0) names.push(c); });
    var cats = names.map(function (c) {
      var l = gc[c] || [], v = sum(l), p = hasPrev ? sum(gp[c] || []) : null;
      return { cat: c, v: v, prev: p, diff: p == null ? null : v - p, pct: p ? (v - p) / p * 100 : null, n: l.length, avg: l.length ? v / l.length : 0,
        share: gross ? v / gross * 100 : 0, list: l,
        months: months.map(function (m) { return sum(allDeb.filter(function (t) { return t.cat === c && t.date.getFullYear() === m.getFullYear() && t.date.getMonth() === m.getMonth(); })); }) };
    }).sort(function (a, b) { return b.v - a.v; });

    // --- places you keep going back to
    var gm = groupBy(cur.filter(function (t) { return named(t.merchant); }), function (t) { return t.merchant; });
    var merchants = Object.keys(gm).map(function (m) {
      var l = gm[m]; return { merchant: m, cat: l[l.length - 1].cat, n: l.length, v: sum(l), avg: sum(l) / l.length, every: days / l.length, list: l };
    });
    var habits = merchants.filter(function (m) { return m.n >= 3; }).sort(function (a, b) { return b.n - a.n || b.v - a.v; });
    var topMerchant = merchants.slice().sort(function (a, b) { return b.v - a.v; })[0] || null;

    // --- size of each payment
    var S = o.scale || 1, edges = [25, 50, 100, 250, 500].map(function (x) { return x * S; });
    var sizes = edges.concat([Infinity]).map(function (hi, i) {
      var lo = i ? edges[i - 1] : 0, l = cur.filter(function (t) { return t.v >= lo && t.v < hi; });
      return { lo: lo, hi: hi, n: l.length, total: sum(l), list: l };
    });
    var small = cur.filter(function (t) { return t.v < edges[1]; });

    // --- much bigger than usual for its category
    var hist = groupBy(allDeb, function (t) { return t.cat; }), unusual = [];
    cur.forEach(function (t) {
      var h = hist[t.cat]; if (h.length < 6 || FIXED.indexOf(t.cat) >= 0) return;
      var med = median(h.map(function (x) { return x.v; }));
      if (t.v >= med * 3 && t.v >= 100 * S) unusual.push({ tx: t, times: t.v / med, usual: med });
    });
    unusual.sort(function (a, b) { return b.tx.v - a.tx.v; });

    // --- how you pay
    var gb = groupBy(cur, function (t) { return (t.bank || 'Unknown bank') + (t.account ? ' ••' + String(t.account).slice(-4) : ''); });
    var banks = Object.keys(gb).map(function (b) { return { name: b === 'Unknown bank' ? 'Cash / not known' : b, v: sum(gb[b]), n: gb[b].length, list: gb[b] }; }).sort(function (a, b) { return b.v - a.v; });

    // --- this month against last month, and where it is heading
    var recurring = findRecurring(allDeb, now);
    var mStart = new Date(now.getFullYear(), now.getMonth(), 1), pmStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    var dimM = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), dimP = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    function cumul(from, n) {
      var arr = [], run = 0;
      for (var x = 1; x <= n; x++) {
        allDeb.forEach(function (t) { if (t.date.getFullYear() === from.getFullYear() && t.date.getMonth() === from.getMonth() && t.date.getDate() === x) run += t.v; });
        arr.push(run);
      }
      return arr;
    }
    var hasLast = first <= addDays(pmStart, 3);
    var thisCum = cumul(mStart, now.getDate()), lastCum = hasLast ? cumul(pmStart, dimP) : null;
    var back = Math.min(30, daysBetween(first, today) + 1), from30 = addDays(today, -(back - 1));
    var typical = sum(allDeb.filter(function (t) { return t.date >= from30 && FIXED.indexOf(t.cat) < 0; })) / Math.max(1, back);
    var monthEnd = new Date(now.getFullYear(), now.getMonth(), dimM);
    var due = recurring.filter(function (r) { return FIXED.indexOf(r.cat) >= 0 && r.last < mStart && r.next >= addDays(today, -5) && r.next <= monthEnd; });
    var soFar = thisCum[thisCum.length - 1] || 0, left = dimM - now.getDate();
    var month = { cum: thisCum, last: lastCum, dim: dimM, dimLast: dimP, soFar: soFar, left: left, typical: typical, due: due,
      forecast: back >= 7 ? soFar + left * typical + sum(due) : null, lastTotal: lastCum ? lastCum[dimP - 1] : null };

    return { empty: false, start: start, end: today, days: days, shortHistory: start > wanted, hasPrev: hasPrev, list: cur, spent: spent, gross: gross, refunds: refunds, prevSpent: prevSpent, received: received,
      n: cur.length, avgDay: spent / days, typicalPayment: median(cur.map(function (t) { return t.v; })), noSpend: noSpend,
      budget: { within: within, days: days, best: best, streak: streak, overBy: overBy, over: overList },
      weekdays: weekdays, wkndAvg: wkndAvg, wkAvg: wkAvg,
      heat: heat, heatMax: heatMax, timedN: timed.length, cats: cats, months: months, habits: habits, topMerchant: topMerchant, sizes: sizes, small: small, smallEdge: edges[1],
      unusual: unusual, banks: banks, recurring: recurring, month: month };
  }

  /** Plain-language findings, most useful first. m = money formatter. Only states what the numbers show. */
  function findings(a, m) {
    var out = [];
    function add(icon, tone, text) { out.push({ icon: icon, tone: tone, text: text }); }
    function b(x) { return '<b>' + x + '</b>'; }
    var esc = findings.esc;
    if (a.month.forecast != null && a.month.left > 0) {
      var f = a.month.forecast, l = a.month.lastTotal;
      add('🎯', l && f > l * 1.05 ? 'bad' : l && f < l * .95 ? 'good' : '', 'Heading for about ' + b(m(f)) + ' this month' + (l ? ', compared with ' + m(l) + ' last month' : '') + '.');
    }
    if (a.hasPrev) {
      var up = a.cats.filter(function (c) { return c.diff > 0; }).sort(function (x, y) { return y.diff - x.diff; })[0];
      var down = a.cats.filter(function (c) { return c.diff < 0; }).sort(function (x, y) { return x.diff - y.diff; })[0];
      if (up && up.diff > a.gross * .02) add('📈', 'bad', b(esc(up.cat)) + ' rose the most: ' + m(up.v) + ', up ' + b(m(up.diff)) + ' on the period before.');
      if (down && -down.diff > a.gross * .02) add('📉', 'good', b(esc(down.cat)) + ' fell the most: ' + m(down.v) + ', down ' + b(m(-down.diff)) + '.');
    }
    if (a.days >= 14 && a.wkAvg > 0 && a.wkndAvg > 0) {
      var r = a.wkndAvg / a.wkAvg;
      if (r >= 1.2) add('🗓️', '', 'You spend ' + b(r.toFixed(1) + '×') + ' as much on a Fri–Sun day (' + m(a.wkndAvg) + ') as on a Mon–Thu day (' + m(a.wkAvg) + '), not counting bills.');
      else if (r <= .83) add('🗓️', '', 'Mon–Thu days cost you more (' + b(m(a.wkAvg)) + ') than Fri–Sun days (' + m(a.wkndAvg) + '), not counting bills.');
    }
    var h = a.habits[0];
    if (h) add('🔁', '', 'You paid ' + b(esc(h.merchant)) + ' ' + b(h.n + ' times') + ', about ' + m(h.avg) + ' each time and ' + m(h.v) + ' in total.');
    if (a.small.length >= 5) { var st = sum(a.small); add('💵', '', b(a.small.length + ' small payments') + ' under ' + m(a.smallEdge) + ' added up to ' + b(m(st)) + '.'); }
    if (a.recurring.length) add('📆', '', b(a.recurring.length + ' payment' + (a.recurring.length > 1 ? 's' : '')) + ' look' + (a.recurring.length > 1 ? '' : 's') + ' monthly, together ' + b(m(sum(a.recurring))) + ' a month.');
    var top = a.cats[0];
    if (top && top.share >= 25) add('🥧', '', b(esc(top.cat)) + ' is ' + b(Math.round(top.share) + '%') + ' of your spending.');
    return out.slice(0, 6);
  }
  findings.esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };

  root.Insights = { compute: compute, findings: findings, WD: WD };
})(typeof window !== 'undefined' ? window : globalThis);
