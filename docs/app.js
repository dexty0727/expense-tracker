/* SMS Expense Tracker — dashboard (works on iPhone, Android and desktop browsers) */
(function () {
  'use strict';

  var APP_VERSION = 18;
  var LS_CONN = 'et_conn', LS_CACHE = 'et_cache', LS_OPTS = 'et_opts';
  var ICONS = {
    'Food & Dining': '🍔', 'Groceries': '🛒', 'Shopping': '🛍️', 'Transport': '🚕', 'Fuel': '⛽',
    'Bills & Utilities': '💡', 'Entertainment': '🎬', 'Health': '💊', 'Travel': '✈️', 'Rent & Housing': '🏠',
    'Education': '📚', 'Investments': '📈', 'EMI & Loans': '🏦', 'Insurance': '🛡️', 'Credit Card Bill': '💳',
    'Cash Withdrawal': '🏧', 'Transfers': '🔁', 'Personal Care': '💇', 'Gifts & Donations': '🎁',
    'Income': '💰', 'Refund': '↩️', 'Own Transfer': '⇄', 'Other': '📦'
  };
  var DEFAULT_CATS = Object.keys(ICONS);

  var state = {
    conn: load(LS_CONN, null),          // {url, key} or {demo:true}
    data: load(LS_CACHE, null),         // server payload
    opts: Object.assign({ excludeCardBill: true, excludeTransfers: false, theme: 'dark', source: 'all' }, load(LS_OPTS, {})),
    month: monthKey(new Date()),
    day: 0,              // selected day of the month (0 = whole month)
    view: 'overview',
    typeFilter: 'all',
    catFilter: '',
    search: '',
    busy: false
  };

  var $ = function (id) { return document.getElementById(id); };
  // One-time switch to the new dark look (still changeable in Settings)
  if (!state.opts.look2) { state.opts.theme = 'dark'; state.opts.look2 = 1; save(LS_OPTS, state.opts); }
  // Approximate value of 1 unit in AED. Used only to add up spends made in other currencies.
  var RATES = { AED: 1, USD: 3.6725, EUR: 4.0, GBP: 4.7, INR: 0.0425, SAR: 0.979, QAR: 1.009, OMR: 9.54, KWD: 11.95,
    BHD: 9.74, PKR: 0.0131, PHP: 0.0635, EGP: 0.075, LKR: 0.0123, NPR: 0.0266, CAD: 2.65, AUD: 2.4, SGD: 2.8,
    CHF: 4.3, JPY: 0.024, CNY: 0.51, TRY: 0.1, THB: 0.107, MYR: 0.83, IDR: 0.00023 };
  var CURRENCIES = ['AED', 'INR', 'USD', 'EUR', 'GBP', 'SAR', 'QAR', 'OMR', 'KWD', 'BHD', 'PKR', 'PHP', 'EGP'];
  var fmtCache = {};
  function home() { return (state.data && state.data.homeCurrency) || 'AED'; }
  function fmt(cur, dec) {
    var k = cur + dec;
    if (!fmtCache[k]) {
      try { fmtCache[k] = new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : 'en-AE', { style: 'currency', currency: cur, minimumFractionDigits: 0, maximumFractionDigits: dec }); }
      catch (e) { fmtCache[k] = { format: function (n) { return cur + ' ' + n.toFixed(dec); } }; }
    }
    return fmtCache[k];
  }
  function money(n, cur) { return fmt(cur || home(), 0).format(Math.round(n || 0)); }
  function money2(n, cur) { return fmt(cur || home(), 2).format(n || 0); }
  function conv(t) {
    var c = t.currency || home(), h = home();
    if (c === h) return t.amount;
    return t.amount * (RATES[c] || 1) / (RATES[h] || 1);
  }
  function compact(n) {
    n = Math.round(n || 0);
    var h = home(), sym = h === 'INR' ? '₹' : h + ' ';
    if (h === 'INR') {
      if (n >= 10000000) return sym + (n / 10000000).toFixed(1).replace(/\.0$/, '') + 'Cr';
      if (n >= 100000) return sym + (n / 100000).toFixed(1).replace(/\.0$/, '') + 'L';
    } else if (n >= 1000000) return sym + (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1000) return sym + (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k';
    return sym + n;
  }
  function txAmount(t, dec) {
    var c = t.currency || home();
    var main = (dec === 0 ? money : money2)(t.amount, c);
    return c === home() ? main : main + '<div class="approx">≈ ' + money(conv(t)) + '</div>';
  }
  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function monthKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function monthName(key, short) {
    var p = key.split('-');
    return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('en-IN', { month: short ? 'short' : 'long', year: 'numeric' });
  }
  function shiftMonth(key, n) { var p = key.split('-'); return monthKey(new Date(+p[0], +p[1] - 1 + n, 1)); }
  function icon(c) { return ICONS[c] || '📦'; }
  function cats() { return (state.data && state.data.categories) || DEFAULT_CATS; }

  // --------------------------------------------------------------------------
  // API
  // --------------------------------------------------------------------------
  function api(action, payload) {
    if (state.conn && state.conn.demo) return Promise.resolve(demoApi(action, payload || {}));
    var body = Object.assign({ key: state.conn.key, action: action }, payload || {});
    return fetch(state.conn.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow'
    }).then(function (r) {
      if (!r.ok) throw new Error('Server returned ' + r.status);
      return r.json();
    }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'Request failed');
      return j;
    });
  }

  function refresh(action, payload, msg) {
    setBusy(true);
    return api(action || 'list', payload).then(function (j) {
      if (j.transactions) { if (!state.data) state.anim = true; state.data = j; save(LS_CACHE, j); }
      if (action && action !== 'list') changeSeq++;
      setBusy(false, 'ok');
      render();
      if (msg) toast(typeof msg === 'function' ? msg(j) : msg);
      setTimeout(autoFix, 50);
      return j;
    }).catch(function (e) {
      setBusy(false, 'err');
      toast('⚠️ ' + (e.message === 'Failed to fetch' ? 'Offline — showing saved data' : e.message));
      throw e;
    });
  }

  // Amazon Now is grocery delivery: move such payments from Shopping to Groceries, once each.
  // Done here so it works without updating the Google script; each payment is handled only once, so changing it back sticks.
  var AMZ_NOW = /\b(amazon|amzn)[\s._-]*now\b|\bnoon[\s._-]*minutes\b/i, fixing = false, fixFailed = false;
  function cashMigrate() {
    var c = cashCfg(); if (c.mig >= 2 || !c.tx) return false;
    var byId = {}; allTx().forEach(function (t) { byId[t.id] = t; });
    var picked = [].concat((c.cards && c.cards.wio) || [], (c.cards && c.cards.share) || []);
    var names = {}, edits = {}, near = function (v, x) { return Math.abs((+v || 0) - x) < 1e-6; };
    Object.keys(c.tx).forEach(function (id) {
      var o = c.tx[id], t = byId[id]; if (!t || t.type !== 'debit') return;
      var key = t.account ? '#' + String(t.account).slice(-4) : '', bank = o.b && o.b.indexOf('bank:') === 0 ? o.b.slice(5) : '';
      if (key && picked.indexOf(key) >= 0) return;
      var amz = /\b(amazon|amzn)/i.test(t.merchant || ''), g = '';
      if (/rak/i.test(bank) || (!o.b && near(o.p, 0.15))) g = 'RAKBANK';
      else if (/emirates islamic/i.test(bank) || (!o.b && amz && near(o.p, 6))) g = 'Emirates Islamic';
      if (!g) return;
      var n = Object.assign({}, o);
      if (near(n.p, g === 'RAKBANK' ? 0.15 : 6)) { delete n.p; delete n.l; }   // now added automatically, so it would count twice
      if (key) { names[key] = g; if (n.b === 'bank:' + g) delete n.b; } else n.b = 'bank:' + g;
      edits[id] = n;
    });
    if (!Object.keys(edits).length) return false;
    fixing = true;
    var ks = Object.keys(names);
    saveCash(function (cc) {
      cc.mig = 2; cc.names = cc.names || {}; cc.tx = cc.tx || {};
      ks.forEach(function (k) { cc.names[k] = names[k]; });
      Object.keys(edits).forEach(function (id) { if (!cc.tx[id]) return; if (Object.keys(edits[id]).length) cc.tx[id] = edits[id]; else delete cc.tx[id]; });
    }, ks.length ? ks.map(function (k) { return names[k] + ' ••' + k.slice(1); }).join(' and ') + ' now set for every payment' : 'Cashback updated')
      .then(function () { fixing = false; }, function () { fixing = false; fixFailed = true; });
    return true;
  }
  function autoFix() {
    if (fixing || fixFailed || !state.data || !state.conn || state.busy) return;
    if (cashMigrate()) return;
    var done = {}; ((state.data.budgets || {}).__autoGroc || []).forEach(function (id) { done[id] = 1; });
    var todo = allTx().filter(function (t) { return t.type === 'debit' && t.source !== 'Manual' && !done[t.id] && AMZ_NOW.test((t.merchant || '') + ' ' + (t.raw || '')); });
    if (!todo.length) return;
    var move = todo.filter(function (t) { return t.category === 'Shopping' || t.category === 'Other'; });
    fixing = true;
    move.reduce(function (p, t) { return p.then(function () { return api('update', { id: t.id, fields: { category: 'Groceries' }, remember: false }); }); }, Promise.resolve())
      .then(function () {
        return saveBudgets(function (b) { b.__autoGroc = (b.__autoGroc || []).concat(todo.map(function (t) { return t.id; })).slice(-2000); },
          move.length ? (move.length === 1 ? '1 payment' : move.length + ' payments') + ' from Amazon Now / Noon Minutes moved to Groceries' : null);
      })
      .then(function () { fixing = false; }, function () { fixing = false; fixFailed = true; });
  }

  // Quiet background refresh: no pop-ups, and the screen is redrawn only when something changed.
  var changeSeq = 0, lastSync = 0, syncing = false;
  function fingerprint(j) { return j ? JSON.stringify([j.transactions, j.review, j.budgets, j.homeCurrency, j.smsLog, j.gmailImport, j.lastGmailScan]) : ''; }
  function syncQuiet() {
    if (!state.conn || state.busy || syncing) return;
    syncing = true; lastSync = Date.now();
    var seq = changeSeq, before = fingerprint(state.data);
    api('list').then(function (j) {
      syncing = false;
      if (state.busy || seq !== changeSeq || !j.transactions || !state.conn) return; // you changed something meanwhile; keep that
      setBusy(false, 'ok');
      if (fingerprint(j) === before) return;
      state.data = j; save(LS_CACHE, j); render(); setTimeout(autoFix, 50);
    }).catch(function () { syncing = false; if (!state.busy) setBusy(false, 'err'); });
  }

  var swReg = null, updateReady = false, seenDay = new Date().toDateString();
  /** Runs whenever the app comes to the front: newest data, newest app version, and the right month. */
  function wake() {
    if (document.visibilityState !== 'visible') return;
    var now = new Date();
    if (now.toDateString() !== seenDay) {
      var wasCurrent = state.month === monthKey(new Date(seenDay));
      seenDay = now.toDateString();
      if (wasCurrent && state.month !== monthKey(now)) { state.month = monthKey(now); state.day = 0; resetDailyScroll(); }
      render();
    }
    if (swReg) swReg.update().catch(function () {});
    if (Date.now() - lastSync > 10000) syncQuiet();
    applyUpdate();
  }
  /** Reload into the new version, but never while you are typing or have a panel open. */
  function applyUpdate() {
    if (!updateReady || state.busy || !$('sheet').hidden) return;
    var el = document.activeElement;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    updateReady = false;
    try { sessionStorage.setItem('et_resume', JSON.stringify({ view: state.view, month: state.month, y: window.scrollY })); } catch (e) {}
    location.reload();
  }
  function startUpdates() {
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', function (e) { if (e.persisted) wake(); });
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    setInterval(function () { if (document.visibilityState === 'visible' && Date.now() - lastSync > 170000) wake(); else applyUpdate(); }, 30000);
    if (!('serviceWorker' in navigator) || !/^https:$/.test(location.protocol)) return;
    var had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!had) { had = true; return; }     // first install, nothing to replace
      updateReady = true; applyUpdate();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (r) { swReg = r; }).catch(function () {});
  }

  function setBusy(b, result) {
    state.busy = b;
    var s = $('syncState'), btn = $('refreshBtn');
    btn.innerHTML = b ? '<span class="spin">⟳</span>' : '⟳';
    if (!b) {
      if (result === 'ok') s.textContent = '✓ ' + new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
      if (result === 'err') s.textContent = 'Offline';
    }
  }

  // --------------------------------------------------------------------------
  // Data helpers
  // --------------------------------------------------------------------------
  function allTx() { return (state.data && state.data.transactions) || []; }

  function counts(t) {
    if (t.ignored) return false;
    if (state.opts.excludeCardBill && t.category === 'Credit Card Bill') return false;
    if (state.opts.excludeTransfers && t.category === 'Transfers') return false;
    return true;
  }

  function inMonth(t, key) { return monthKey(new Date(t.date)) === key; }
  function daysIn(key) { return new Date(+key.slice(0, 4), +key.slice(5), 0).getDate(); }
  function dayDate(d) { return new Date(+state.month.slice(0, 4), +state.month.slice(5) - 1, d); }
  function dayLabel(d) { return dayDate(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }

  // Transactions for the chosen source. "All" shows SMS, Gmail and manual entries together and hides a Gmail
  // alert when the same payment already came in by SMS (same amount, currency and direction within 6 hours).
  var _pairs = {}, _vis = {};
  function pairs() {      // which Gmail alert belongs to which SMS, both ways
    var data = state.data;
    if (_pairs.data === data && _pairs.hide) return _pairs;
    var all = allTx(), hide = {}, twin = {}, used = {}, sms = all.filter(function (t) { return t.source === 'SMS'; });
    all.forEach(function (e) {
      if (e.source !== 'Email') return;
      var te = new Date(e.date).getTime();
      for (var i = 0; i < sms.length; i++) {
        var m = sms[i];
        if (used[m.id] || m.type !== e.type || (m.currency || '') !== (e.currency || '')) continue;
        if (Math.abs(Number(m.amount) - Number(e.amount)) > 0.005) continue;
        if (Math.abs(new Date(m.date).getTime() - te) > 6 * 3600000) continue;
        if (m.account && e.account && String(m.account).slice(-4) !== String(e.account).slice(-4)) continue;
        used[m.id] = 1; hide[e.id] = 1; twin[e.id] = m.id; twin[m.id] = e.id; break;
      }
    });
    _pairs = { data: data, hide: hide, twin: twin, merged: all.filter(function (t) { return !hide[t.id]; }) };
    return _pairs;
  }
  function visibleTx() {
    var src = state.opts.source || 'all', data = state.data;
    if (_vis.data === data && _vis.src === src) return _vis.list;
    var all = allTx(), p = src === 'all' ? pairs() : null;
    // Entries you typed in yourself belong in every view; only the automatic ones are split by SMS / Gmail
    var list = src === 'sms' ? all.filter(function (t) { return t.source !== 'Email'; }) : src === 'email' ? all.filter(function (t) { return t.source !== 'SMS'; }) : p.merged;
    _vis = { data: data, src: src, list: list, hide: p ? p.hide : {} };
    return list;
  }
  function dupsIn(month) {
    if ((state.opts.source || 'all') !== 'all') return 0;
    visibleTx();
    return allTx().filter(function (t) { return _vis.hide[t.id] && inMonth(t, month); }).length;
  }

  function monthStats(key, f) {
    f = f || {};
    var spent = 0, received = 0, n = 0, byCat = {}, byMerchant = {}, byDay = {}, byDayBudget = {}, byDayFixed = {}, fixed = {}, fixedList = {}, list = [], biggest = 0;
    var bc = dailyCfg().cats;
    visibleTx().forEach(function (t) {
      if (!inMonth(t, key)) return;
      if (f.day && new Date(t.date).getDate() !== f.day) return;
      if (f.cat && t.category !== f.cat) return;
      list.push(t);
      if (!counts(t)) return;
      n++;
      if (t.type === 'credit') {
        if (t.category === 'Refund') spent -= conv(t);
        else received += conv(t);
        return;
      }
      var v = conv(t);
      spent += v; if (v > biggest) biggest = v;
      byCat[t.category] = (byCat[t.category] || 0) + v;
      byMerchant[t.merchant] = (byMerchant[t.merchant] || 0) + v;
      var d = new Date(t.date).getDate();
      byDay[d] = (byDay[d] || 0) + v;
      var fx = fixedOf(t);
      if (fx) { byDayFixed[d] = (byDayFixed[d] || 0) + v; fixed[fx] = (fixed[fx] || 0) + v; (fixedList[fx] = fixedList[fx] || []).push(t); }
      else if (bc.indexOf(t.category) >= 0) byDayBudget[d] = (byDayBudget[d] || 0) + v;
    });
    delete byCat['Refund'];
    return { spent: Math.max(0, spent), received: received, n: n, byCat: byCat, byMerchant: byMerchant, byDay: byDay, byDayBudget: byDayBudget, byDayFixed: byDayFixed, fixed: fixed, fixedList: fixedList, list: list, biggest: biggest };
  }

  // --------------------------------------------------------------------------
  // Rendering
  // --------------------------------------------------------------------------
  function applyTheme() {
    if (state.opts.theme) document.documentElement.setAttribute('data-theme', state.opts.theme);
    else document.documentElement.removeAttribute('data-theme');
  }

  function render() {
    var connected = !!state.conn;
    $('tabs').hidden = !connected;
    $('monthNav').style.visibility = connected && (state.view === 'overview' || state.view === 'tx' || state.view === 'cashback') ? 'visible' : 'hidden';
    $('refreshBtn').hidden = !connected;
    $('addBtn').hidden = !connected || !(state.view === 'overview' || state.view === 'tx');
    document.querySelectorAll('.view').forEach(function (v) { v.hidden = true; });
    if (!connected) { $('view-connect').hidden = false; return; }
    $('view-' + state.view).hidden = false;
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.view === state.view); });
    $('monthLabel').textContent = monthName(state.month);
    $('nextMonth').disabled = state.month >= monthKey(new Date());
    $('nextMonth').style.opacity = $('nextMonth').disabled ? .3 : 1;
    var rc = ((state.data && state.data.review) || []).length;
    $('reviewBadge').hidden = !rc; $('reviewBadge').textContent = rc;

    if (state.view === 'overview') renderOverview();
    if (state.view === 'analytics') renderAnalytics();
    if (state.view === 'cashback') renderCashback();
    if (state.view === 'tx') renderTx();
    if (state.view === 'review') renderReview();
    if (state.view === 'settings') renderSettings();
  }

  // Category colours: the month's biggest categories get the 8 chart colours (in a fixed, colour-blind-checked
  // order); smaller ones share grey. Colours follow the category for the whole month, so they don't jump around.
  var colorMap = {};
  function setColors(stats) {
    var ranked = Object.keys(stats.byCat).filter(function (c) { return stats.byCat[c] > 0; }).sort(function (a, b) { return stats.byCat[b] - stats.byCat[a]; });
    var slots = ranked.length <= 8 ? 8 : 7;
    colorMap = {};
    ranked.slice(0, slots).forEach(function (c, i) { colorMap[c] = 'var(--c' + (i + 1) + ')'; });
  }
  // Daily budget: only some categories count; Fri, Sat and Sun get a bigger allowance.
  var DEFAULT_DAILY = { weekday: 100, weekend: 250, cats: ['Food & Dining', 'Groceries', 'Entertainment', 'Shopping'] };
  function dailyCfg() {
    var b = (state.data && state.data.budgets && state.data.budgets.__daily) || {};
    return { weekday: b.weekday > 0 ? +b.weekday : DEFAULT_DAILY.weekday, weekend: b.weekend > 0 ? +b.weekend : DEFAULT_DAILY.weekend, cats: Array.isArray(b.cats) && b.cats.length ? b.cats : DEFAULT_DAILY.cats };
  }
  // Fixed monthly spends: bills you plan for. On the day one is paid, that day's budget goes up by the same amount.
  var DEFAULT_FIXED = [
    { id: 'wifi', n: 'Wifi', b: 337, w: 'etisalat, e&, eand, du, wifi, internet, broadband' },
    { id: 'dewa', n: 'DEWA + Aquacool (AC)', b: 650, w: 'dewa, aquacool, aqua cool' },
    { id: 'carwash', n: 'Car cleaning', b: 30, w: 'car wash, carwash, car cleaning, car clean, car spa' },
    { id: 'clean', n: 'Cleaning', b: 100, w: 'cleaning, justmop, helpling, maid' },
    { id: 'fuel', n: 'Fuel', b: 500, w: 'fuel, enoc, eppco, adnoc, emarat, petrol' },
    { id: 'salik', n: 'Salik', b: 120, w: 'salik' }
  ];
  function fixedCfg() { var f = state.data && state.data.budgets && state.data.budgets.__fixed; return Array.isArray(f) ? f : DEFAULT_FIXED; }
  var _fx = {};
  function fixedOf(t) {   // id of the fixed spend this payment belongs to, or ''
    if (t.type !== 'debit') return '';
    var cfg = fixedCfg();
    if (_fx.cfg !== cfg) {
      _fx = { cfg: cfg, m: cfg.map(function (f) {
        var words = String(f.w || '').toLowerCase().split(',').map(function (x) { return x.trim(); }).filter(Boolean);
        var cats = words.map(function (w) { return w; });
        return { id: f.id, cats: cats, re: words.length ? new RegExp('(^|[^a-z0-9])(' + words.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')([^a-z0-9]|$)', 'i') : null };
      }) };
    }
    var m = ' ' + (t.merchant || '') + ' ', cat = String(t.category || '').toLowerCase(), mode = String(t.mode || '').toLowerCase();
    for (var i = 0; i < _fx.m.length; i++) {
      var f = _fx.m[i];
      if (f.re && (f.re.test(m) || f.re.test(' ' + mode + ' ')) || f.cats.indexOf(cat) >= 0) return f.id;
    }
    return '';
  }
  function fixedTable(list, months) {
    var cfg = fixedCfg(); if (!cfg.length) return '<p class="small muted">No fixed spends set.</p>';
    var keys = []; for (var i = months - 1; i >= 0; i--) keys.push(shiftMonth(monthKey(new Date()), -i));
    var sums = {}; keys.forEach(function (k) { sums[k] = {}; });
    list.forEach(function (t) { if (!counts(t)) return; var id = fixedOf(t), k = monthKey(new Date(t.date)); if (id && sums[k]) sums[k][id] = (sums[k][id] || 0) + conv(t); });
    var n0 = function (v) { return Math.round(v).toLocaleString('en-US'); };
    var cell = function (v, b) { return '<td class="' + (v > b + 0.5 ? 'over-label' : v ? '' : 'muted') + '">' + (v ? n0(v) : '–') + '</td>'; };
    var tot = {}; keys.forEach(function (k) { tot[k] = 0; });
    var budget = cfg.reduce(function (s, f) { return s + (+f.b || 0); }, 0);
    return '<div class="fx-wrap"><table class="fx-table"><thead><tr><th>' + esc(home()) + '</th><th>Plan</th>' + keys.map(function (k) { return '<th>' + monthName(k, true).split(' ')[0] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      cfg.map(function (f) { return '<tr><td>' + esc(f.n) + '</td><td class="muted">' + n0(+f.b || 0) + '</td>' + keys.map(function (k) { var v = sums[k][f.id] || 0; tot[k] += v; return cell(v, +f.b || 0); }).join('') + '</tr>'; }).join('') +
      '<tr class="fx-total"><td>Total</td><td>' + n0(budget) + '</td>' + keys.map(function (k) { return cell(tot[k], budget); }).join('') + '</tr></tbody></table></div>' +
      '<p class="tiny muted">Red means more than planned. ' + monthName(keys[keys.length - 1], true).split(' ')[0] + ' is still running.</p>';
  }
  function renderFixed(s) {
    var cfg = fixedCfg(), isCur = state.month === monthKey(new Date());
    var total = 0, plan = 0;
    var rows = cfg.map(function (f) {
      var v = s.fixed[f.id] || 0, b = +f.b || 0; total += v; plan += b;
      var over = v > b + 0.5, pct = b ? Math.min(100, v / b * 100) : (v ? 100 : 0);
      return '<div class="bar-row"' + (s.fixedList[f.id] ? ' data-fixed="' + esc(f.id) + '"' : '') + '><div class="ico">' + (f.id === 'fuel' ? '⛽' : f.id === 'salik' ? '🚗' : f.id === 'wifi' ? '📶' : f.id === 'dewa' ? '💡' : f.id === 'carwash' ? '🧽' : '🧹') + '</div><div class="name">' + esc(f.n) + '</div>' +
        '<div class="val">' + money(v) + '</div><div class="track"><div class="fill" style="width:' + pct.toFixed(1) + '%;' + (over ? 'background:var(--critical)' : '') + '"></div></div>' +
        '<div class="sub">' + (over ? '<span class="over-label">⚠ ' + money(v - b) + ' over the plan of ' + money(b) + '</span>' : (v ? money(b - v) + ' left of ' : 'plan ') + money(b)) + '</div></div>';
    }).join('');
    $('fixedBody').innerHTML = (cfg.length ? '<p class="small ' + (total > plan + 0.5 ? 'over-label' : 'muted') + '">' + money(total) + ' of ' + money(plan) + ' planned' + (isCur ? ' so far' : '') + (total > plan + 0.5 ? ' · ' + money(total - plan) + ' over' : '') + '</p><div class="bars">' + rows + '</div>' : '<p class="small muted">No fixed spends set.</p>') +
      '<p class="tiny muted">On the day one of these is paid, the daily budget goes up by the same amount.</p>';
  }
  function openFixed() {
    var cfg = fixedCfg();
    var row = function (f) { return '<div class="cr" data-id="' + esc(f.id) + '"><input type="text" class="crN" placeholder="Name, e.g. Gym" aria-label="Name" value="' + esc(f.n || '') + '"><span class="pct"><input type="number" inputmode="decimal" step="any" min="0" class="crP" aria-label="Monthly amount" value="' + (f.b || '') + '">' + esc(home()) + '</span><button type="button" class="icon-btn crX" aria-label="Remove">✕</button><input type="text" class="crW" placeholder="Shop name or category contains (comma between)" aria-label="Words" value="' + esc(f.w || '') + '"></div>'; };
    openSheet('<h3>Fixed monthly spends</h3><p class="small muted">A payment whose shop name, category or payment type contains one of the words counts here. On that day the daily budget goes up by the amount paid.</p>' +
      '<div id="fxList">' + cfg.map(row).join('') + '</div><button type="button" class="btn" id="fxAdd">＋ Add one</button><button class="btn primary" id="fxSave">Save</button>',
      function () {
        $('fxList').onclick = function (e) { var x = e.target.closest('.crX'); if (x) x.parentNode.remove(); };
        $('fxAdd').onclick = function () { $('fxList').insertAdjacentHTML('beforeend', row({ id: 'f' + Date.now().toString(36) })); $('fxList').lastChild.querySelector('input').focus(); };
        $('fxSave').onclick = function () {
          var out = [];
          $('fxList').querySelectorAll('.cr').forEach(function (d) {
            var n = d.querySelector('.crN').value.trim(), w = d.querySelector('.crW').value.trim(), b = parseFloat(d.querySelector('.crP').value) || 0;
            if (n || w) out.push({ id: d.dataset.id, n: n || w, b: b, w: w || n });
          });
          closeSheet();
          saveBudgets(function (bd) { bd.__fixed = out; }, 'Fixed spends saved').catch(function () {});
        };
      });
  }
  function isWeekend(date) { var g = date.getDay(); return g === 5 || g === 6 || g === 0; }
  function dayBudget(d) { var c = dailyCfg(); return isWeekend(dayDate(d)) ? c.weekend : c.weekday; }
  function catColor(c) { return colorMap[c] || 'var(--c-other)'; }

  function renderChips(id) {
    var h = '';
    if (state.day) h += '<button class="fchip" data-clear="day">📅 ' + esc(dayLabel(state.day)) + ' <b>✕</b></button>';
    if (state.catFilter) h += '<button class="fchip" data-clear="cat">' + icon(state.catFilter) + ' ' + esc(state.catFilter) + ' <b>✕</b></button>';
    if (state.day && state.catFilter) h += '<button class="fchip ghost" data-clear="all">Clear all</button>';
    $(id).innerHTML = h;
    $(id).hidden = !h;
    document.querySelectorAll('[data-src]').forEach(function (b) { b.classList.toggle('on', b.dataset.src === (state.opts.source || 'all')); });
  }

  function renderOverview() {
    var view = $('view-overview');
    if (state.anim) { view.classList.add('anim'); clearTimeout(renderOverview._t); renderOverview._t = setTimeout(function () { view.classList.remove('anim'); }, 700); state.anim = false; }
    var f = { day: state.day, cat: state.catFilter };
    var whole = monthStats(state.month);
    setColors(whole);
    var monthCat = monthStats(state.month, { cat: f.cat });   // daily chart: whole month, chosen category
    var dayAll = monthStats(state.month, { day: f.day });     // donut: chosen day, every category
    var s = monthStats(state.month, f);                       // everything else
    var now = new Date(), isCur = state.month === monthKey(now), dim = daysIn(state.month);
    var days = isCur ? now.getDate() : dim;
    renderChips('ovChips');

    // Hero
    $('heroLabel').textContent = (f.day ? 'Spent on ' + dayLabel(f.day) : 'Spent in ' + monthName(state.month)) + (f.cat ? ' · ' + f.cat : '');
    $('heroSpent').textContent = money(s.spent);
    var delta = '';
    if (f.day) {
      var avg = monthCat.spent / Math.max(1, days);
      if (!s.list.length) delta = 'Nothing recorded on this day';
      else if (avg > 0) {
        var dd = s.spent - avg, dp = Math.round(Math.abs(dd) / avg * 100);
        delta = '<span class="' + (dd > 0 ? 'delta-up' : 'delta-down') + '">' + (dd > 0 ? '▲ ' : '▼ ') + dp + '%</span> vs your daily average (' + money(avg) + ')';
      }
    } else {
      var prev = monthStats(shiftMonth(state.month, -1), { cat: f.cat });
      var prevComparable = prev.spent;
      if (isCur) { prevComparable = 0; Object.keys(prev.byDay).forEach(function (d) { if (+d <= days) prevComparable += prev.byDay[d]; }); }
      if (prevComparable > 0) {
        var diff = s.spent - prevComparable, pct = Math.round(Math.abs(diff) / prevComparable * 100);
        delta = '<span class="' + (diff > 0 ? 'delta-up' : 'delta-down') + '">' + (diff > 0 ? '▲ ' : '▼ ') + pct + '%</span> vs ' +
          (isCur ? 'same days last month (' + money(prevComparable) + ')' : monthName(shiftMonth(state.month, -1), true) + ' (' + money(prevComparable) + ')');
      } else if (!s.n) delta = 'No transactions yet';
    }
    $('heroDelta').innerHTML = delta;
    var srcName = { all: 'SMS + Gmail', sms: 'SMS + added by you', email: 'Gmail + added by you' }[state.opts.source || 'all'];
    var nd = dupsIn(state.month);
    $('heroSource').textContent = srcName + (nd ? ' · ' + nd + ' duplicate' + (nd > 1 ? 's' : '') + ' merged' : '');

    // Cashback and what the spending really cost
    var cb = cashSum(s.list);
    $('csSpent').textContent = money(s.spent); $('csBack').textContent = money(cb); $('csNet').textContent = money(s.spent - cb);
    $('csNote').textContent = (cb > 0 && s.spent > 0 ? (cb / s.spent * 100).toFixed(1) + '% back, estimated from your cashback rules' : 'No cashback found here yet') + ' ›';

    // Tiles
    $('tAvgLabel').textContent = f.day ? 'Biggest spend' : 'Avg / day';
    $('tAvg').textContent = money(f.day ? s.biggest : s.spent / Math.max(1, days));
    $('tCount').textContent = s.list.length;

    // Daily chart (tap a bar to focus on that day)
    var cfg = dailyCfg(), mode = state.opts.dayMode || 'budget';
    var catInBudget = !f.cat || cfg.cats.indexOf(f.cat) >= 0;
    var showLine = mode === 'budget' && catInBudget;
    var daily = [], overDays = 0, countedDays = 0, bSpent = 0, bAllowed = 0, fxTotal = 0;
    for (var d = 1; d <= dim; d++) {
      var bspend = whole.byDayBudget[d] || 0, bud = dayBudget(d), fx = whole.byDayFixed[d] || 0, fut = isCur && d > now.getDate();
      var over = bspend > bud;
      if (!fut) { countedDays++; bSpent += bspend; bAllowed += bud; fxTotal += fx; if (over) overDays++; }
      var bMode = mode === 'budget' && !f.cat, val = bMode ? bspend + fx : monthCat.byDay[d] || 0;
      var dt = dayDate(d);
      daily.push({ key: d, value: val, budget: bud + fx, fixed: bMode ? fx : 0, over: over, weekend: isWeekend(dt), future: fut, selected: d === f.day,
        wk: dt.toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2),
        tipHtml: esc(dayLabel(d)) + '<br><b>' + money(val) + '</b>' + (mode === 'budget' && !f.cat ? ' on daily-budget items' : '') +
          (fut ? '' : '<br><span class="' + (over ? 'over-label' : 'tip-hint') + '">' + (over ? '⚠ Over budget: ' : 'Budget items: ') + money(bspend) + ' of ' + money(bud) + '</span>') +
          (fut ? '<br><span class="tip-hint">Budget for this day: ' + money(bud) + '</span>'
            : '<br><span class="' + (over ? 'over-label' : 'ok-label') + '">' + (over ? 'Over by ' + money(bspend - bud) + ' this day' : money(bud - bspend) + (d === now.getDate() && isCur ? ' still left today' : ' left this day')) + '</span>' +
              '<br><span class="tip-hint">Month to date: ' + money(bSpent) + ' of ' + money(bAllowed) + '</span> <b class="' + (bAllowed - bSpent < 0 ? 'over-label' : 'ok-label') + '">' + (bAllowed - bSpent < 0 ? '−' : '+') + money(Math.abs(bAllowed - bSpent)) + '</b>') +
          (fx ? '<br><span class="tip-hint">Fixed spends ' + money(fx) + ': budget raised to ' + money(bud + fx) + '</span>' : '') +
          '<br><span class="tip-hint">Tap to ' + (d === f.day ? 'show the whole month' : 'see this day') + '</span>' });
    }
    dailyChart($('dailyChart'), daily, { showLine: showLine, anySelected: !!f.day, scrollTo: f.day || (isCur ? now.getDate() : 0) });
    $('dailyTitle').textContent = (mode === 'budget' && !f.cat ? 'Daily budget' : 'Daily spending') + (f.cat ? ' · ' + f.cat : '');
    document.querySelectorAll('[data-daymode]').forEach(function (b) { b.classList.toggle('on', b.dataset.daymode === mode); });
    $('dailySummary').innerHTML = countedDays ? (overDays ? '<span class="over-label">⚠ Over budget on ' + overDays + ' of ' + countedDays + ' days</span>' : '<span class="ok-label">✓ Within budget every day</span>') +
      ' · budget items ' + money(bSpent) + ' of ' + money(bAllowed) + (isCur ? ' so far' : '') + (fxTotal && mode === 'budget' && !f.cat ? ' · grey part of a bar is a fixed spend (' + money(fxTotal) + '), with the budget raised to match' : '') : '';
    renderFixed(whole);
    if (f.day) {
      var bsd = whole.byDayBudget[f.day] || 0, bd = dayBudget(f.day);
      $('heroDelta').innerHTML += '<div class="hero-budget ' + (bsd > bd ? 'over' : 'ok') + '">' + (bsd > bd ? '⚠ Over daily budget by ' + money(bsd - bd) : '✓ Within daily budget') +
        ' · ' + money(bsd) + ' of ' + money(bd) + (isWeekend(dayDate(f.day)) ? ' (Fri–Sun)' : '') + '</div>';
    }

    // Category donut + legend (tap to focus on a category)
    donut($('catDonut'), dayAll, f.cat);
    var budgets = (state.data && state.data.budgets) || {};
    var catRows = Object.keys(dayAll.byCat).filter(function (c) { return dayAll.byCat[c] > 0; }).map(function (c) { return { c: c, v: dayAll.byCat[c] }; });
    if (!f.day) Object.keys(budgets).forEach(function (c) { if (c.indexOf('__') !== 0 && budgets[c] > 0 && !dayAll.byCat[c]) catRows.push({ c: c, v: 0 }); });
    catRows.sort(function (a, b) { return b.v - a.v; });
    var maxCat = Math.max.apply(null, catRows.map(function (r) { return Math.max(r.v, f.day ? 0 : budgets[r.c] || 0); }).concat([1]));
    $('catList').innerHTML = catRows.length ? catRows.map(function (r) {
      var b = f.day ? 0 : budgets[r.c] || 0, pct = dayAll.spent ? Math.round(r.v / dayAll.spent * 100) : 0;
      var sub = pct + '% of spending', over = false;
      if (b > 0) {
        var used = r.v / b;
        over = used > 1;
        sub = over ? '<span class="over-label">⚠ Over budget by ' + money(r.v - b) + '</span> · budget ' + money(b)
          : (used >= .8 ? '<span class="near-label">● ' + Math.round(used * 100) + '% of budget</span>' : Math.round(used * 100) + '% of ' + money(b) + ' budget') + ' · ' + money(b - r.v) + ' left';
      }
      var w = b > 0 ? Math.min(100, r.v / b * 100) : r.v / maxCat * 100;
      var cls = 'bar-row' + (f.cat === r.c ? ' on' : f.cat ? ' dim' : '');
      return '<div class="' + cls + '" data-cat="' + esc(r.c) + '"><div class="ico">' + icon(r.c) + '</div><div class="name"><i class="dot" style="background:' + catColor(r.c) + '"></i>' + esc(r.c) + '</div><div class="val">' + money(r.v) + '</div>' +
        '<div class="track"><div class="fill' + (over ? ' over' : '') + '" style="width:' + w.toFixed(1) + '%;background:' + (over ? '' : catColor(r.c)) + '"></div></div><div class="sub">' + sub + '</div></div>';
    }).join('') : '<div class="empty-state">No spending' + (f.day ? ' on this day' : ' this month') + '</div>';
    $('catTitle').textContent = 'By category' + (f.day ? ' · ' + dayLabel(f.day) : '');

    // Top merchants
    var mer = Object.keys(s.byMerchant).map(function (m) { return { m: m, v: s.byMerchant[m] }; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 6);
    var maxM = mer.length ? mer[0].v : 1;
    $('merchantList').innerHTML = mer.length ? mer.map(function (r) {
      var c = merchantCategory(r.m);
      return '<div class="bar-row" data-merchant="' + esc(r.m) + '"><div class="ico">' + icon(c) + '</div><div class="name">' + esc(r.m) + '</div><div class="val">' + money(r.v) + '</div>' +
        '<div class="track"><div class="fill grad" style="width:' + (r.v / maxM * 100).toFixed(1) + '%"></div></div></div>';
    }).join('') : '<div class="empty-state">—</div>';

    // Last 6 months (tap a bar to open that month)
    var months = [];
    for (var i = 5; i >= 0; i--) {
      var k = shiftMonth(state.month, -i);
      months.push({ label: monthName(k, true).split(' ')[0], value: monthStats(k, { cat: f.cat }).spent, tip: monthName(k), key: k, selected: i === 0 });
    }
    barChart($('monthlyChart'), months, { height: 150, labelEvery: 1, anySelected: true });

    // Transactions for the current focus, or the latest few
    var focused = f.day || f.cat;
    var list = focused ? s.list.slice().sort(byDateDesc) : visibleTx().slice().sort(byDateDesc).slice(0, 5);
    $('recentTitle').textContent = focused ? 'Transactions (' + list.length + ')' : 'Recent';
    $('recentList').innerHTML = list.length ? list.slice(0, 40).map(function (t) { return txRow(t); }).join('') : '<div class="empty-state">' + (focused ? 'Nothing here.' : 'Your bank SMS will appear here as they arrive.') + '</div>';
  }

  // Donut of spending by category. The centre shows the total, or the chosen category.
  function donut(el, st, selected) {
    var rows = Object.keys(st.byCat).filter(function (c) { return st.byCat[c] > 0; }).map(function (c) { return { c: c, v: st.byCat[c] }; }).sort(function (a, b) { return b.v - a.v; });
    var total = rows.reduce(function (a, r) { return a + r.v; }, 0);
    var slices = [], other = 0;
    rows.forEach(function (r) { if (colorMap[r.c]) slices.push(r); else other += r.v; });
    if (other > 0) slices.push({ c: '', v: other, other: true });
    var S = 220, cx = S / 2, R = 84, SW = 30, C = 2 * Math.PI * R;
    var h = '<svg viewBox="0 0 ' + S + ' ' + S + '" role="img" aria-label="Spending by category">';
    h += '<circle cx="' + cx + '" cy="' + cx + '" r="' + R + '" fill="none" stroke="var(--surface-2)" stroke-width="' + SW + '"/>';
    var off = 0, gap = slices.length > 1 ? 3 : 0;
    slices.forEach(function (sl, i) {
      var len = sl.v / total * C, vis = Math.max(0.5, len - gap);
      var cls = 'slice' + (selected ? (sl.c === selected ? ' on' : ' dim') : '');
      h += '<circle class="' + cls + '" data-c="' + esc(sl.c) + '" data-v="' + sl.v + '" data-p="' + (sl.v / total * 100).toFixed(0) + '" data-other="' + (sl.other ? 1 : '') + '" cx="' + cx + '" cy="' + cx + '" r="' + R + '" fill="none" stroke="' + (sl.other ? 'var(--c-other)' : catColor(sl.c)) +
        '" stroke-width="' + SW + '" stroke-dasharray="' + vis.toFixed(2) + ' ' + (C - vis).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cx + ')" style="animation-delay:' + (i * 40) + 'ms"/>';
      off += len;
    });
    var selV = selected ? (st.byCat[selected] || 0) : 0;
    var top = selected ? selected : 'Total spent', mid = money(selected ? selV : total), bot = selected ? (total ? Math.round(selV / total * 100) : 0) + '% of total' : rows.length + ' categor' + (rows.length === 1 ? 'y' : 'ies');
    h += '<text class="d-top" x="' + cx + '" y="' + (cx - 18) + '" text-anchor="middle">' + esc(top.length > 18 ? top.slice(0, 17) + '…' : top) + '</text>';
    h += '<text class="d-mid" x="' + cx + '" y="' + (cx + 10) + '" text-anchor="middle">' + esc(mid) + '</text>';
    h += '<text class="d-bot" x="' + cx + '" y="' + (cx + 30) + '" text-anchor="middle">' + esc(bot) + '</text>';
    el.innerHTML = h + '</svg>';
  }

  function merchantCategory(m) {
    var t = allTx().find(function (x) { return x.merchant === m; });
    return t ? t.category : 'Other';
  }
  function byDateDesc(a, b) { return new Date(b.date) - new Date(a.date); }

  function txRow(t, withDate) {
    var d = new Date(t.date);
    var pn = payName(t), pk = pn === 'Bank not named' ? (t.account ? 'Account' : '') : pn;
    var meta = [t.category, /card/i.test(pk) ? '' : t.mode, pk && (pk + (t.account ? ' ••' + String(t.account).slice(-4) : '')), d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · ');
    if (withDate || state.view === 'overview') meta = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' · ' + t.category;
    return '<div class="tx' + (t.ignored ? ' ignored' : '') + '" data-id="' + esc(t.id) + '"><div class="ico">' + icon(t.category) + '</div>' +
      '<div style="min-width:0"><div class="m">' + esc(t.merchant) + '</div><div class="meta">' + esc(meta) + (t.note ? ' · ' + esc(t.note) : '') + '</div></div>' +
      '<div class="amt' + (t.type === 'credit' ? ' credit' : '') + '">' + (t.type === 'credit' ? '+' : '') + txAmount(t) + '</div></div>';
  }

  function filteredTx() {
    var q = state.search.trim().toLowerCase();
    return visibleTx().filter(function (t) {
      if (!q && !inMonth(t, state.month)) return false; // search spans all months
      if (!q && state.day && new Date(t.date).getDate() !== state.day) return false;
      if (state.typeFilter !== 'all' && t.type !== state.typeFilter) return false;
      if (state.catFilter && t.category !== state.catFilter) return false;
      if (q) {
        var hay = [t.merchant, t.note, t.bank, t.category, t.mode, t.account, String(t.amount), t.raw].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    }).sort(byDateDesc);
  }

  function renderTx() {
    var sel = $('catFilter');
    if (sel.options.length <= 1) cats().forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = icon(c) + ' ' + c; sel.appendChild(o); });
    sel.value = state.catFilter;
    renderChips('txChips');
    var list = filteredTx();
    var out = 0, inn = 0;
    list.forEach(function (t) { if (!counts(t)) return; if (t.type === 'credit') inn += conv(t); else out += conv(t); });
    $('txSummary').textContent = list.length + ' transactions' + (state.search ? ' (all months)' : '') + ' · spent ' + money(out) + (inn ? ' · received ' + money(inn) : '') + (!state.search && dupsIn(state.month) ? ' · ' + dupsIn(state.month) + ' SMS/Gmail duplicates merged this month' : '');
    if (!list.length) { $('txList').innerHTML = '<div class="empty-state">Nothing here.</div>'; return; }
    var groups = [], cur = null;
    list.forEach(function (t) {
      var k = new Date(t.date).toDateString();
      if (!cur || cur.k !== k) { cur = { k: k, d: new Date(t.date), items: [], total: 0 }; groups.push(cur); }
      cur.items.push(t);
      if (t.type === 'debit' && counts(t)) cur.total += conv(t);
    });
    $('txList').innerHTML = groups.map(function (g) {
      return '<div class="day-head"><span>' + g.d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: state.search ? 'numeric' : undefined }) +
        '</span><span class="num">' + (g.total ? money(g.total) : '') + '</span></div><div class="day-group">' + g.items.map(function (t) { return txRow(t); }).join('') + '</div>';
    }).join('');
  }

  function renderReview() {
    var items = (state.data && state.data.review) || [];
    $('clearReview').hidden = items.length < 2;
    $('reviewList').innerHTML = items.length ? items.map(function (r) {
      return '<div class="review-item" data-row="' + r.row + '"><div class="when">' + esc(r.source) + ' · ' + new Date(r.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + '</div>' +
        '<div class="txt">' + esc(r.text) + '</div><div class="row-btns"><button class="btn" data-act="add">Add as transaction</button><button class="btn" data-act="dismiss">Dismiss</button></div></div>';
    }).join('') : '<div class="empty-state">All clear ✓</div>';
  }

  function renderSettings() {
    var c = state.conn;
    $('connInfo').textContent = c.demo ? 'Demo mode — nothing is saved to Google.' : 'Connected to ' + c.url.replace(/^https:\/\/script\.google\.com\/macros\/s\/(.{6}).*$/, 'Google Apps Script (…$1…)');
    $('copySetupLink').hidden = !!c.demo;
    $('copyShortcutUrl').hidden = !!c.demo;
    var d = state.data || {};
    var info = d.lastGmailScan ? 'Checked automatically every hour. Last check: ' + new Date(d.lastGmailScan).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + '.' : 'Checked automatically every hour once set up.';
    if (d.gmailImport) {
      try {
        var g = JSON.parse(d.gmailImport);
        info += g.done ? ' History import finished: ' + g.added + ' transactions added from ' + g.months + ' months.' : ' History import running… ' + (g.added || 0) + ' added so far.';
      } catch (e) {}
    }
    $('gmailInfo').textContent = info;
    var LOGLBL = { added: '✓ Added', duplicate: '= Already had it', review: '? Sent to Review', ignored: '– Skipped (not a transaction)', error: '⚠ Error' };
    var log = d.smsLog || [];
    $('smsLog').innerHTML = log.length ? log.map(function (l) {
      return '<div class="smslog-row"><div><div class="small"><b>' + esc(LOGLBL[l.result] || l.result) + '</b>' + (l.detail ? ' · ' + esc(l.detail) : '') + '</div>' +
        '<div class="tiny muted">' + esc(new Date(l.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })) + ' · ' + esc(l.text) + '</div></div></div>';
    }).join('') : '<div class="empty-state small">No SMS received yet' + (c.demo ? '' : ' since this update') + '.</div>';
    $('optCardBill').checked = state.opts.excludeCardBill;
    $('optTransfers').checked = state.opts.excludeTransfers;
    $('optTheme').value = state.opts.theme;
    var hc = $('optHome');
    if (!hc.options.length) CURRENCIES.forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; hc.appendChild(o); });
    hc.value = home();
    $('appVersion').textContent = 'Version ' + APP_VERSION + '. The app checks for new data and new versions each time you open it.';
  }

  // --------------------------------------------------------------------------
  // Cashback (rules come from cashback.js). Saved inside the budgets setting so every phone shares it.
  // --------------------------------------------------------------------------
  function cashCfg() { return (state.data && state.data.budgets && state.data.budgets.__cashback) || {}; }
  var BANK_WORDS = [[/emirates islamic|\beib\b/i, 'Emirates Islamic'], [/\brak\s*bank|rakbank/i, 'RAKBANK'], [/\bwio\b/i, 'Wio'], [/emirates nbd|\benbd\b/i, 'Emirates NBD'],
    [/\badcb\b|abu dhabi commercial/i, 'ADCB'], [/\bfab\b|first abu dhabi/i, 'FAB'], [/mashreq/i, 'Mashreq'], [/\badib\b|abu dhabi islamic/i, 'ADIB'], [/\bdib\b|dubai islamic/i, 'DIB'],
    [/\bcbd\b|commercial bank of dubai/i, 'CBD'], [/\bhsbc\b/i, 'HSBC'], [/\bliv\b/i, 'Liv']];
  function bankName(t) {
    if (t.bank) return t.bank;
    var r = String(t.raw || ''); if (!r) return '';
    for (var i = 0; i < BANK_WORDS.length; i++) if (BANK_WORDS[i][0].test(r)) return BANK_WORDS[i][1];
    return '';
  }
  function smsTx() { return allTx().filter(function (t) { return t.source !== 'Email'; }); }  // Analytics and Cashback use SMS (and what you typed), not Gmail
  function norm(t) {
    return { id: t.id, date: new Date(t.date), type: t.type, v: conv(t), cat: t.category || 'Other', merchant: t.merchant, source: t.source, bank: acctBank(t) || bankName(t), fixed: fixedOf(t), account: t.account, mode: t.mode, ignored: !!t.ignored, raw: t.raw || '' };
  }
  function acctBank(t) { var n = cashCfg().names, k = t.account ? '#' + String(t.account).slice(-4) : ''; return k && n && n[k] ? n[k] : ''; }
  var _cash = {};
  function cashMap() {
    if (_cash.data !== state.data || !_cash.map) _cash = { data: state.data, map: Cashback.compute(allTx().map(norm), cashCfg(), pairs().twin) };
    return _cash.map;
  }
  // Which bank or card paid: chosen on the payment, remembered for the account, or read from the message
  var PAY_BANKS = ['Emirates NBD', 'Emirates Islamic', 'ADCB', 'FAB', 'Mashreq', 'RAKBANK', 'DIB', 'ADIB', 'CBD', 'HSBC', 'Liv', 'Wio'];
  function acctKey(t) { return t.account ? '#' + String(t.account).slice(-4) : ''; }
  function paidOf(t) {
    var b = getOverride(t.id).b, c = cashCfg(), k = acctKey(t);
    if (!b && k) {
      if (c.cards && c.cards.wio && c.cards.wio.indexOf(k) >= 0) b = 'wio';
      else if (c.cards && c.cards.share && c.cards.share.indexOf(k) >= 0) b = 'share';
      else if (c.names && c.names[k]) b = 'bank:' + c.names[k];
    }
    return b || '';
  }
  function bankOf(t) {
    var b = paidOf(t);
    if (b) return b === 'wio' ? 'Wio' : b === 'share' ? 'Emirates NBD' : b === 'cash' ? 'Cash' : b.slice(5);
    if (bankName(t)) return bankName(t);
    if (t.source === 'Manual' && /cash/i.test(t.mode || '')) return 'Cash';
    return 'Bank not named';
  }
  function payName(t) {   // what to show: the cashback card if it is one, otherwise the bank
    var x = norm(t), b = paidOf(t), c = cashCfg();
    if (b) x.paid = b;
    if (t.type === 'debit' && Cashback.onCard(x, 'wio', c)) return 'Wio credit card';
    if (t.type === 'debit' && Cashback.onCard(x, 'share', c)) return 'ENBD SHARE card';
    return bankOf(t);
  }
  function payChips(cur, auto) {
    var banks = PAY_BANKS.slice();
    allTx().forEach(function (t) { if (t.bank && banks.indexOf(t.bank) < 0) banks.push(t.bank); });
    (cashCfg().names ? Object.keys(cashCfg().names).map(function (k) { return cashCfg().names[k]; }) : []).forEach(function (n) { if (banks.indexOf(n) < 0) banks.push(n); });
    var opts = [['', auto ? 'Auto · ' + auto : 'Not set'], ['wio', '💳 Wio credit card'], ['share', '💳 ENBD SHARE card']]
      .concat(banks.map(function (n) { return ['bank:' + n, n === 'Emirates NBD' ? 'Emirates NBD (other card)' : n === 'Wio' ? 'Wio (account / debit)' : n]; }))
      .concat([['cash', '💵 Cash']]);
    if (cur && !opts.some(function (o) { return o[0] === cur; })) opts.push([cur, cur.slice(5)]);
    return '<div class="pay-grid">' + opts.map(function (o) { return '<button type="button" class="pay-chip' + (o[0] === cur ? ' on' : '') + '" data-pay="' + esc(o[0]) + '">' + esc(o[1]) + '</button>'; }).join('') +
      '<button type="button" class="pay-chip" data-pay="?">＋ Other bank</button></div>';
  }
  function bindPayChips(root, paid, onChange) {
    root.querySelectorAll('.pay-chip').forEach(function (b) {
      b.onclick = function () {
        var v = b.dataset.pay;
        if (v === '?') {
          var n = (prompt('Bank name') || '').trim().slice(0, 30); if (!n) return;
          v = 'bank:' + n; b.insertAdjacentHTML('beforebegin', '<button type="button" class="pay-chip" data-pay="' + esc(v) + '">' + esc(n) + '</button>');
          bindPayChips(root, paid, onChange); b = b.previousSibling;
        }
        root.querySelectorAll('.pay-chip').forEach(function (x) { x.classList.toggle('on', x === b); });
        paid.v = v; if (onChange) onChange(v);
      };
    });
  }
  /** Remember the bank/card for every payment from this account number. */
  function rememberPay(c, key, b) {
    var list = pairs().merged.map(norm);
    c.cards = c.cards || {}; c.names = c.names || {};
    ['wio', 'share'].forEach(function (w) {
      if (!c.cards[w]) c.cards[w] = Cashback.cards(list).filter(function (x) { return Cashback.onCard(x.sample, w, c); }).map(function (x) { return x.key; });
      c.cards[w] = c.cards[w].filter(function (k) { return k !== key; });
      if (b === w) c.cards[w].push(key);
    });
    if (b.indexOf('bank:') === 0) c.names[key] = b.slice(5); else delete c.names[key];
  }

  function cashOf(t) { var c = cashMap()[t.id]; return c && counts(t) ? c.total : 0; }
  function cashSum(list) { return list.reduce(function (a, t) { return a + cashOf(t); }, 0); }
  function cash2(n) { // always two decimals, so amounts line up
    var k = home() + 'c';
    if (!fmtCache[k]) { try { fmtCache[k] = new Intl.NumberFormat(home() === 'INR' ? 'en-IN' : 'en-AE', { style: 'currency', currency: home(), minimumFractionDigits: 2, maximumFractionDigits: 2 }); } catch (e) { fmtCache[k] = { format: function (x) { return home() + ' ' + x.toFixed(2); } }; } }
    return fmtCache[k].format(n || 0);
  }
  function pctText(p) { return (Math.round(p * 100) / 100) + '%'; }

  /** Change the saved budgets safely: read the newest copy first so another phone's changes are kept. */
  function saveBudgets(change, msg) {
    setBusy(true);
    return api('list').then(function (j) {
      var b = JSON.parse(JSON.stringify(j.budgets || {}));
      b = change(b) || b;
      if (JSON.stringify(b).length > 45000) throw new Error('Too many saved cashback changes');
      return refresh('setBudgets', { budgets: b }, msg);
    }, function (e) { setBusy(false, 'err'); toast('⚠️ Not saved: ' + (e.message === 'Failed to fetch' ? 'you are offline' : e.message)); throw e; });
  }
  function saveCash(change, msg) {
    return saveBudgets(function (b) { var c = b.__cashback || {}; change(c); b.__cashback = c; }, msg);
  }
  function setOverride(id, o, msg, more) {
    return saveCash(function (c) {
      if (more) more(c);
      c.tx = c.tx || {};
      var tw = pairs().twin[id]; if (tw) delete c.tx[tw];
      if (o && Object.keys(o).length) c.tx[id] = o; else delete c.tx[id];
    }, msg);
  }
  function autoPay(t) {   // what the app works out on its own, for the "Auto" choice
    var o = getOverride(t.id), keep = o.b;
    try { if (keep) delete o.b; return payName(t); } finally { if (keep) o.b = keep; }
  }
  function getOverride(id) { var x = cashCfg().tx || {}, tw = pairs().twin[id]; return x[id] || (tw && x[tw]) || {}; }

  function walletTotals(list) {
    var map = cashMap(), w = {};
    list.forEach(function (t) {
      if (!counts(t) || !map[t.id]) return;
      map[t.id].parts.forEach(function (p) {
        if (!p.amt) return;
        var x = w[p.wallet] = w[p.wallet] || { name: p.wallet, amt: 0, n: 0, list: [] };
        x.amt += p.amt; if (p.amt > 0) x.n++; x.list.push(t);
      });
    });
    return Object.keys(w).map(function (k) { return w[k]; }).sort(function (a, b) { return b.amt - a.amt; });
  }
  function walletIcon(n) { return n === 'Noon credits' ? '🟡' : n === 'Amazon' ? '📦' : /card/i.test(n) ? '💳' : '🎁'; }
  function walletBars(ws, sub) {
    var max = Math.max.apply(null, ws.map(function (w) { return w.amt; }).concat([.01]));
    return '<div class="bars">' + ws.map(function (w) {
      return '<div class="bar-row"' + drill(w.name, w.list.map(norm), 'cashback ' + cash2(w.amt)) + '><div class="ico">' + walletIcon(w.name) + '</div><div class="name">' + esc(w.name) + '</div><div class="val pos">' + cash2(w.amt) + '</div>' +
        '<div class="track"><div class="fill good" style="width:' + Math.max(0, w.amt / max * 100).toFixed(1) + '%"></div></div><div class="sub">' + sub(w) + '</div></div>';
    }).join('') + '</div>';
  }
  function cardKnown(which) {
    var cfg = cashCfg();
    return !!(cfg.cards && cfg.cards[which]) || allTx().some(function (t) { return t.type === 'debit' && Cashback.onCard(norm(t), which, cfg); });
  }

  function renderCashback() {
    drills = [];
    var map = cashMap(), all = smsTx(), list = all.filter(function (t) { return inMonth(t, state.month) && counts(t); });
    var total = cashSum(list), spent = 0;
    list.forEach(function (t) { if (t.type === 'debit') spent += conv(t); else if (t.category === 'Refund') spent -= conv(t); });
    var prev = cashSum(all.filter(function (t) { return inMonth(t, shiftMonth(state.month, -1)); }));
    var h = '<div class="hero card"><div class="hero-label">Cashback in ' + monthName(state.month) + '</div><div class="hero-value">' + cash2(total) + '</div>' +
      '<div class="hero-sub">' + (spent > 0 && total > 0 ? '<b>' + (total / spent * 100).toFixed(1) + '%</b> back on ' + money(spent) + ' spent. Net spend <b>' + money(spent - total) + '</b>.' : 'Nothing earned in this month yet.') + (prev > 0 ? ' The month before: ' + money(prev) + '.' : '') + '</div>' +
      '<div class="hero-src">Estimated from your rules · SMS only</div></div>';

    var cc0 = cashCfg();
    if (!(cc0.cards && cc0.cards.share)) {
      var enb = Cashback.cards(smsTx().map(norm)).filter(function (c) { return c.account && (!c.bank || /emirates nbd|enbd/i.test(c.bank)); }).slice(0, 6);
      if (enb.length) h += '<div class="card"><div class="card-head"><h2>Which is your ENBD SHARE card?</h2></div><p class="small muted an-sub">Tap it once. Every payment from that card then gets the SHARE card cashback, on both phones.</p><div class="cards-pick">' +
        enb.map(function (c) { return '<button type="button" class="ck" data-sharepick="' + esc(c.key) + '">' + esc(c.bank || 'Bank not named') + ' ••' + esc(c.account) + '<small>' + esc(c.mode || 'account') + ' · ' + plural(c.n, 'payment') + '</small></button>'; }).join('') + '</div></div>';
    }
    [['RAKBANK', /rak\s*bank|rakbank/i, '0.15% on all spends'], ['Emirates Islamic', /emirates islamic/i, '6% on Amazon and Amazon Now']].forEach(function (x) {
      var cc1 = cashCfg(); if (cc1.noAsk && cc1.noAsk[x[0]]) return;
      var known = smsTx().some(function (t) { return t.type === 'debit' && x[1].test(norm(t).bank || ''); });
      if (known) return;
      var opts = Cashback.cards(smsTx().map(norm)).filter(function (c) { return c.account && !c.bank && !((cc1.cards && cc1.cards.wio) || []).concat((cc1.cards && cc1.cards.share) || []).some(function (k) { return k === c.key; }); }).slice(0, 6);
      if (!opts.length) return;
      h += '<div class="card"><div class="card-head"><h2>Which is your ' + x[0] + ' card?</h2></div><p class="small muted an-sub">Your messages don’t name the bank. Tap the card once and every payment from it gets ' + x[2] + '.</p><div class="cards-pick">' +
        opts.map(function (c) { return '<button type="button" class="ck" data-bankpick="' + esc(c.key) + '" data-bank="' + esc(x[0]) + '">Bank not named ••' + esc(c.account) + '<small>' + esc(c.mode || 'account') + ' · ' + plural(c.n, 'payment') + '</small></button>'; }).join('') +
        '<button type="button" class="ck" data-noask="' + esc(x[0]) + '">I don’t use this card<small>stop asking</small></button></div></div>';
    });
    var ask = [];
    if (!cardKnown('wio')) ask.push('Wio credit card');
    if (ask.length && allTx().length) h += '<div class="card"><div class="card-head"><h2>One thing to set up</h2></div><p class="small muted an-sub">I couldn’t recognise your <b>' + ask.join('</b> or <b>') + '</b> in your payments, so its cashback isn’t counted yet. Pick the card from the list once.</p><button class="btn primary" data-cbrules="1">Choose my cards</button></div>';

    var unclear = [];
    if (unclear.length) h += '<div class="card"><div class="card-head"><h2>What were these Noon orders?</h2></div><p class="small muted an-sub">The message only says “Noon”. Food earns ' + '' + '.</p>' +
      unclear.slice(0, 8).map(function (t) {
        return '<div class="noon-q"><div><b>' + money2(t.amount, t.currency || home()) + '</b> <span class="tiny muted">' + esc(new Date(t.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })) + '</span></div>' +
          '<div class="seg mini"><button data-noon="food" data-tx="' + esc(t.id) + '">🍔 Food</button><button data-noon="groc" data-tx="' + esc(t.id) + '">🛒 Groceries</button><button data-noon="other" data-tx="' + esc(t.id) + '">Other</button></div></div>';
      }).join('') + (unclear.length > 8 ? '<p class="tiny muted">' + (unclear.length - 8) + ' more after these.</p>' : '') + '</div>';

    var ws = walletTotals(list), ever = {};
    walletTotals(all).forEach(function (w) { ever[w.name] = w; });
    ws = ws.concat(Object.keys(ever).filter(function (k) { return !ws.some(function (w) { return w.name === k; }); }).map(function (k) { return { name: k, amt: 0, n: 0, list: [] }; }));
    h += '<div class="card"><div class="card-head"><h2>Where it adds up</h2><button class="link" data-cbrules="1">Edit rules</button></div>' + (ws.length ? walletBars(ws, function (w) { return plural(w.n, 'payment') + ' this month · ' + money(ever[w.name].amt) + ' in all your records'; }) : '<div class="empty-state">No cashback found yet.</div>') + '</div>';

    var tab = state.cbTab || 'all';
    var shown = list.filter(function (t) { var c = map[t.id]; if (!c) return false; return tab === 'edited' ? c.edited || !!getOverride(t.id).b : tab === 'earned' ? Math.abs(c.total) > 0.001 : c.refund || Cashback.NOT_PURCHASE.indexOf(t.category) < 0; }).sort(byDateDesc);
    h += '<div class="card"><div class="card-head"><h2>Payments</h2></div><div class="seg an-seg cb-seg">' + [['all', 'All payments'], ['earned', 'With cashback'], ['edited', 'Edited']].map(function (x) { return '<button data-cbtab="' + x[0] + '"' + (tab === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>' +
      '<p class="hint">Tap a payment to set the bank or card it was paid with, or to change its cashback</p><div class="tx-list cb-list">' + (shown.length ? shown.slice(0, 150).map(function (t) {
        var c = map[t.id], on = c.parts.filter(function (p) { return !p.off && p.amt; });
        var pv = conv(t), rate = pv ? Math.abs(c.total) / pv * 100 : 0, pn = payName(t);
        return '<div class="tx" data-id="' + esc(t.id) + '"><div class="ico">' + icon(t.category) + '</div><div style="min-width:0"><div class="m">' + esc(t.merchant) + '</div><div class="meta">' + shortDate(new Date(t.date)) + ' · <b class="pay-tag' + (pn === 'Bank not named' ? ' unk' : '') + '">' + esc(pn) + '</b>' +
          (on.length ? ' · ' + on.map(function (p) { return esc(p.label) + (p.pct ? ' ' + pctText(p.pct) : ''); }).join(' + ') : '') + (c.edited || getOverride(t.id).b ? ' · edited' : '') + '</div></div>' +
          '<div class="amt"><span class="' + (c.total > 0 ? 'pos' : c.total < 0 ? 'neg' : 'muted') + '">' + (c.total > 0 ? '+' : c.total < 0 ? '−' : '') + cash2(Math.abs(c.total)) + '</span><div class="approx">' + (Math.round(rate * 10) / 10) + '% of ' + money2(t.amount, t.currency || home()) + '</div></div></div>';
      }).join('') : '<div class="empty-state">Nothing here this month.</div>') + '</div></div>';
    $('cbBody').innerHTML = h;
  }

  function openRules() {
    var cfg = JSON.parse(JSON.stringify(cashCfg())), list = smsTx().map(norm), found = Cashback.cards(list).slice(0, 24);
    var custom = cfg.custom || [];
    var row = function (c) { return '<div class="cr" data-id="' + esc(c.id) + '"><input type="text" class="crN" placeholder="Name, e.g. Talabat" aria-label="Name" value="' + esc(c.n || '') + '"><input type="text" class="crW" placeholder="Shop name contains" aria-label="Shop name contains" value="' + esc(c.w || '') + '"><span class="pct"><input type="number" inputmode="decimal" step="any" min="0" max="100" class="crP" aria-label="Percent" value="' + (c.p || '') + '">%</span><button type="button" class="icon-btn crX" aria-label="Remove">✕</button></div>'; };
    var picker = function (which, title) {
      return '<label>' + title + '</label><div class="cards-pick" data-which="' + which + '">' + (found.length ? found.map(function (c) {
        var on = Cashback.onCard(c.sample, which, cfg);
        return '<button type="button" class="ck' + (on ? ' on' : '') + '" data-k="' + esc(c.key) + '">' + esc(c.bank || 'Bank not named') + (c.account ? ' ••' + esc(c.account) : '') + '<small>' + esc(c.mode || 'account') + ' · ' + plural(c.n, 'payment') + '</small></button>';
      }).join('') : '<p class="tiny muted">No cards seen yet.</p>') + '</div>';
    };
    openSheet('<h3>Cashback rules</h3><p class="small muted">Used for every payment, old and new. To change just one payment, tap that payment instead.</p>' +
      Cashback.RULES.map(function (r) { return '<div class="rule"><span>' + esc(r.label) + '</span><span class="pct"><input type="number" inputmode="decimal" step="any" min="0" max="100" data-rule="' + r.id + '" aria-label="' + esc(r.label) + ' percent" value="' + Cashback.pctOf(r.id, cfg) + '">%</span></div>'; }).join('') +
      '<p class="tiny muted">Amazon 6% counts only when paid with an Emirates Islamic card. SHARE card 0.15% also covers Salik, parking and internet bills.</p>' +
      picker('wio', 'Which of these is your Wio credit card?') + picker('share', 'Which of these is your ENBD SHARE card?') +
      '<label class="check"><input type="checkbox" id="crStack"' + (cfg.stack === false ? '' : ' checked') + '> <span>Add platform and card cashback together <span class="tiny muted">(Noon food paid by Wio card: 20% + 2%). Off: only the higher one counts.</span></span></label>' +
      '<label>Other platforms</label><div id="crList">' + custom.map(row).join('') + '</div><button type="button" class="btn" id="crAdd">＋ Add a platform</button>' +
      '<button class="btn primary" id="crSave">Save rules</button>',
      function (root) {
        var touched = {};
        root.querySelectorAll('.ck').forEach(function (b) { b.onclick = function () { b.classList.toggle('on'); touched[b.parentNode.dataset.which] = 1; }; });
        $('crList').onclick = function (e) { var x = e.target.closest('.crX'); if (x) x.parentNode.remove(); };
        $('crAdd').onclick = function () { $('crList').insertAdjacentHTML('beforeend', row({ id: 'c' + Date.now().toString(36) })); $('crList').lastChild.querySelector('input').focus(); };
        $('crSave').onclick = function () {
          var rules = {}, bad = false, own = [];
          root.querySelectorAll('[data-rule]').forEach(function (i) {
            var v = parseFloat(i.value === '' ? '0' : i.value), r = Cashback.RULES.find(function (x) { return x.id === i.dataset.rule; });
            if (!(v >= 0 && v <= 100)) bad = true; else if (v !== r.pct) rules[r.id] = v;
          });
          root.querySelectorAll('.cr').forEach(function (d) {
            var n = d.querySelector('.crN').value.trim(), w = d.querySelector('.crW').value.trim() || n, p = parseFloat(d.querySelector('.crP').value);
            if (!n && !w) return;
            if (!(p >= 0 && p <= 100)) { bad = true; return; }
            own.push({ id: d.dataset.id, n: n || w, w: w, p: p });
          });
          if (bad) { toast('Percentages must be between 0 and 100'); return; }
          var picks = {};
          root.querySelectorAll('.cards-pick').forEach(function (d) { if (touched[d.dataset.which]) picks[d.dataset.which] = [].map.call(d.querySelectorAll('.ck.on'), function (b) { return b.dataset.k; }); });
          var stack = $('crStack').checked;
          closeSheet();
          saveCash(function (c) {
            c.rules = rules; c.custom = own; c.stack = stack; c.cards = c.cards || {};
            Object.keys(picks).forEach(function (k) { if (picks[k].length) c.cards[k] = picks[k]; else delete c.cards[k]; });
          }, 'Cashback rules saved').catch(function () {});
        };
      });
    $('sheet').scrollTop = 0;
  }

  // --------------------------------------------------------------------------
  // Analytics (numbers come from analytics.js)
  // --------------------------------------------------------------------------
  var drills = [];
  function drill(title, list, note) { drills.push({ title: title, list: list, note: note || '' }); return ' data-drill="' + (drills.length - 1) + '"'; }
  function openDrill(i) {
    var d = drills[i]; if (!d || !d.list.length) return;
    var byId = {}; allTx().forEach(function (t) { byId[t.id] = t; });
    var l = d.list.map(function (x) { return byId[x.id]; }).filter(Boolean).sort(byDateDesc);
    var tot = d.list.reduce(function (a, x) { return a + x.v; }, 0);
    openSheet('<h3>' + esc(d.title) + '</h3><p class="small muted">' + l.length + ' payment' + (l.length === 1 ? '' : 's') + ' · ' + money(tot) + (d.note ? ' · ' + esc(d.note) : '') + '</p><div class="tx-list">' +
      l.slice(0, 100).map(function (t) { return txRow(t, true); }).join('') + '</div>' + (l.length > 100 ? '<p class="tiny muted center">Showing the latest 100</p>' : ''));
    $('sheet').scrollTop = 0;
  }
  function anCard(title, sub, body) { return '<div class="card"><div class="card-head"><h2>' + title + '</h2></div>' + (sub ? '<p class="small muted an-sub">' + sub + '</p>' : '') + body + '</div>'; }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function shortDate(d) { return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function deltaTag(diff, base) {
    if (diff == null) return '';
    if (Math.abs(diff) < 1) return '<span class="muted">no change</span>';
    var pct = base > 0 ? Math.round(Math.abs(diff) / base * 100) : 0;
    return '<span class="' + (diff > 0 ? 'delta-up' : 'delta-down') + '">' + (diff > 0 ? '▲ ' : '▼ ') + (base > 0 ? (pct > 999 ? money(Math.abs(diff)) : pct + '%') : 'new') + '</span>';
  }

  function renderAnalytics() {
    var range = state.opts.range || 90, scope = state.opts.anScope || 'all', cfg = dailyCfg();
    document.querySelectorAll('[data-src]').forEach(function (b) { b.classList.toggle('on', b.dataset.src === (state.opts.source || 'all')); });
    document.querySelectorAll('[data-range]').forEach(function (b) { b.classList.toggle('on', +b.dataset.range === range); });
    document.querySelectorAll('[data-anscope]').forEach(function (b) { b.classList.toggle('on', b.dataset.anscope === scope); });
    drills = [];
    var list = smsTx().filter(counts).map(function (t) {
      return { id: t.id, date: new Date(t.date), type: t.type, v: conv(t), cat: t.category || 'Other', merchant: t.merchant, source: t.source, bank: bankName(t), account: t.account, fixed: fixedOf(t) };
    });
    var a = Insights.compute(list, { now: new Date(), days: range, only: scope === 'everyday' ? cfg.cats : null, budgetCats: cfg.cats, weekday: cfg.weekday, weekend: cfg.weekend, scale: home() === 'INR' ? 20 : 1 });
    var body = $('anBody');
    if (a.empty || !a.n) { $('anNote').textContent = ''; body.innerHTML = '<div class="card empty-state">No spending found for this choice yet.</div>'; return; }
    var everyday = scope === 'everyday';
    $('anNote').textContent = 'SMS only · ' + shortDate(a.start) + ' – ' + shortDate(a.end) + (a.shortHistory ? ' (your records start here)' : '') + (everyday ? ' · only ' + cfg.cats.join(', ') : '') +
      (a.hasPrev ? ' · compared with the ' + range + ' days before' : ' · not enough history yet to compare with the period before');
    var h = '', noBills = everyday ? '' : ' Rent, loans, bills and transfers are left out.';

    // Summary
    var saved = a.received - a.spent;
    h += '<div class="tiles">' +
      '<div class="tile"><div class="tile-label">Spent</div><div class="tile-value">' + money(a.spent) + '</div><div class="tile-sub">' + deltaTag(a.hasPrev ? a.spent - a.prevSpent : null, a.prevSpent) + '</div></div>' +
      '<div class="tile"><div class="tile-label">Average day</div><div class="tile-value">' + money(a.avgDay) + '</div><div class="tile-sub">' + a.days + ' days</div></div>' +
      '<div class="tile"><div class="tile-label">Typical payment</div><div class="tile-value">' + money(a.typicalPayment) + '</div><div class="tile-sub">' + plural(a.n, 'payment') + '</div></div>' +
      (!everyday && a.received > 0 ? '<div class="tile"><div class="tile-label">Kept from income</div><div class="tile-value ' + (saved < 0 ? 'neg' : 'pos') + '">' + Math.round(saved / a.received * 100) + '%</div><div class="tile-sub">' + money(Math.abs(saved)) + (saved < 0 ? ' overspent' : ' of ' + money(a.received)) + '</div></div>'
        : '<div class="tile"><div class="tile-label">No-spend days</div><div class="tile-value">' + a.noSpend + '</div><div class="tile-sub">of ' + a.days + '</div></div>') + '</div>';

    // Findings
    Insights.findings.esc = esc;
    var fs = Insights.findings(a, money);
    if (fs.length) h += anCard('What stands out', '', '<div class="finds">' + fs.map(function (f) { return '<div class="find ' + f.tone + '"><span>' + f.icon + '</span><div>' + f.text + '</div></div>'; }).join('') + '</div>');

    // This month vs last
    var mo = a.month;
    h += anCard('This month so far', (mo.forecast != null && mo.left > 0 ? 'Heading for about <b>' + money(mo.forecast) + '</b>: ' + money(mo.soFar) + ' so far, plus ' + plural(mo.left, 'day') + ' at your usual ' + money(mo.typical) + (mo.due.length ? ', plus ' + money(mo.due.reduce(function (x, r) { return x + r.v; }, 0)) + ' in bills still due' : '') + '.' : money(mo.soFar) + ' so far.'),
      '<div class="chart" id="anMonth"></div><div class="dc-legend"><span><i class="lg-solid"></i>' + monthName(monthKey(new Date()), true) + '</span>' + (mo.last ? '<span><i class="lg-grey"></i>' + monthName(shiftMonth(monthKey(new Date()), -1), true) + '</span>' : '') + '</div>');

    // Categories
    var maxMonth = function (c) { return Math.max.apply(null, c.months.concat([1])); };
    h += anCard('Where it goes', 'Small bars show each of the last 6 months. Tap a row to see the payments.', '<div class="an-list">' + a.cats.slice(0, 12).map(function (c) {
      var mx = maxMonth(c);
      return '<div class="an-cat"' + drill(c.cat, c.list) + '><div class="ico">' + icon(c.cat) + '</div><div class="grow"><div class="name">' + esc(c.cat) + '</div><div class="tiny muted">' + (c.n ? Math.round(c.share) + '% · ' + plural(c.n, 'payment') : 'nothing this period') + '</div></div>' +
        '<div class="spark" aria-hidden="true">' + c.months.map(function (v, i) { return '<i style="height:' + Math.max(v > 0 ? 8 : 3, v / mx * 100).toFixed(0) + '%"' + (i === 5 ? ' class="now"' : '') + '></i>'; }).join('') + '</div>' +
        '<div class="right"><div class="val">' + money(c.v) + '</div><div class="tiny">' + deltaTag(c.diff, c.prev) + '</div></div></div>';
    }).join('') + '</div>');

    // Day of week
    h += anCard('Which days cost most', 'Average for each day of the week. Fri–Sun averages <b>' + money(a.wkndAvg) + '</b> a day, Mon–Thu <b>' + money(a.wkAvg) + '</b>.' + noBills, '<div class="chart" id="anWeek"></div>');

    // Time of day
    if (a.timedN >= 10) {
      var topB = a.heat.slice().sort(function (x, y) { return y.total - x.total; })[0];
      h += anCard('When you spend', 'Most goes out in the <b>' + topB.name.toLowerCase() + '</b> (' + topB.hint + '): ' + money(topB.total) + '. Tap a square to see the payments.' + noBills,
        '<div class="heat"><span></span>' + Insights.WD.map(function (n) { return '<span class="hh">' + n + '</span>'; }).join('') + a.heat.map(function (r) {
          return '<span class="hl"><b>' + r.name + '</b>' + r.hint + '</span>' + r.cells.map(function (c, i) {
            var lvl = c.total > 0 ? Math.max(12, Math.round(Math.sqrt(c.total / a.heatMax) * 100)) : 0;
            return '<button class="hc' + (lvl > 55 ? ' strong' : '') + '"' + (c.n ? drill(Insights.WD[i] + ' · ' + r.name + ' (' + r.hint + ')', c.list) + ' style="background:color-mix(in srgb, var(--accent-2) ' + lvl + '%, var(--surface-2))"' : ' disabled') +
              ' aria-label="' + Insights.WD[i] + ' ' + r.name + ' ' + money(c.total) + '">' + (c.n ? compact(c.total).replace(/^[A-Z]{3} |^₹/, '') : '') + '</button>';
          }).join('');
        }).join('') + '</div><p class="hint">Totals in ' + home() + '. Stronger orange means more. Times come from the SMS or email; entries you typed in are left out.</p>');
    }

    // Daily budget
    var bu = a.budget;
    h += anCard('Daily budget', '', '<div class="an-stats"><div><b class="' + (bu.within / bu.days >= .7 ? 'pos' : 'neg') + '">' + Math.round(bu.within / bu.days * 100) + '%</b><span>days within budget (' + bu.within + ' of ' + bu.days + ')</span></div>' +
      '<div><b>' + bu.best + '</b><span>best run of days within budget</span></div><div><b>' + bu.streak + '</b><span>days in a row now</span></div><div><b>' + money(bu.overBy) + '</b><span>spent above budget in total</span></div></div>' +
      (bu.over.length ? '<p class="small muted an-sub">Highest days: ' + bu.over.slice().sort(function (x, y) { return y.spent - x.spent; }).slice(0, 3).map(function (d) { return shortDate(d.date) + ' (' + money(d.spent) + ')'; }).join(', ') + '</p>' : ''));

    // Habits
    if (a.habits.length) h += anCard('Your regular places', 'Where you paid 3 times or more.', '<div class="an-list">' + a.habits.slice(0, 8).map(function (m) {
      return '<div class="an-cat"' + drill(m.merchant, m.list) + '><div class="ico">' + icon(m.cat) + '</div><div class="grow"><div class="name">' + esc(m.merchant) + '</div><div class="tiny muted">' + m.n + ' times · about every ' + (m.every < 1.5 ? 'day' : Math.round(m.every) + ' days') + '</div></div>' +
        '<div class="right"><div class="val">' + money(m.v) + '</div><div class="tiny muted">avg ' + money(m.avg) + '</div></div></div>';
    }).join('') + '</div>');

    // Payment size
    h += anCard('Size of payments', 'How many payments you make at each size. The bold number is what they add up to.', '<div class="chart" id="anSize"></div>');

    // Monthly payments
    if (a.recurring.length) h += anCard('Looks monthly', 'About the same amount to the same place, a month apart. Together <b>' + money(a.recurring.reduce(function (x, r) { return x + r.v; }, 0)) + '</b> a month.', '<div class="an-list">' + a.recurring.slice(0, 12).map(function (r) {
      return '<div class="an-cat"' + drill(r.merchant, r.list) + '><div class="ico">' + icon(r.cat) + '</div><div class="grow"><div class="name">' + esc(r.merchant) + '</div><div class="tiny muted">seen ' + r.times + ' times · next around ' + shortDate(r.next) + '</div></div><div class="right"><div class="val">' + money(r.v) + '</div></div></div>';
    }).join('') + '</div>');

    // Fixed monthly spends
    if (!everyday) h += anCard('Fixed monthly spends', 'Each one raises that day’s budget, so it never shows as overspending day to day. Here you can see if the month stayed within your plan.', fixedTable(smsTx(), 3));

    // Spending by bank
    var byId = {}, banks = {};
    allTx().forEach(function (t) { byId[t.id] = t; });
    a.list.forEach(function (x) {
      var t = byId[x.id]; if (!t) return;
      var b = bankOf(t), g = banks[b] = banks[b] || { name: b, v: 0, n: 0, list: [], cats: {} };
      g.v += x.v; g.n++; g.list.push(x);
      var c = g.cats[x.cat] = g.cats[x.cat] || { cat: x.cat, v: 0, list: [] }; c.v += x.v; c.list.push(x);
    });
    var bl = Object.keys(banks).map(function (k) { return banks[k]; }).sort(function (p, q) { return q.v - p.v; });
    if (bl.length) {
      var sel = banks[state.anBank] || bl[0], gross = bl.reduce(function (s, b) { return s + b.v; }, 0), bmax = bl[0].v;
      var cl = Object.keys(sel.cats).map(function (k) { return sel.cats[k]; }).sort(function (p, q) { return q.v - p.v; });
      h += anCard('Spending by bank', 'Tap a bank to see what it was spent on. Not right? Open a payment and set “Paid with”.',
        '<div class="bars">' + bl.map(function (b) {
          return '<div class="bar-row bank-row' + (b === sel ? ' on' : '') + '" data-anbank="' + esc(b.name) + '"><div class="ico">' + (b.name === 'Cash' ? '💵' : b.name === 'Bank not named' ? '❔' : '🏦') + '</div><div class="name">' + esc(b.name) + '</div><div class="val">' + money(b.v) + '</div>' +
            '<div class="track"><div class="fill" style="width:' + (b.v / bmax * 100).toFixed(1) + '%"></div></div><div class="sub">' + Math.round(b.v / gross * 100) + '% · ' + plural(b.n, 'payment') + '</div></div>';
        }).join('') + '</div>' +
        '<p class="small muted cb-mt"><b>' + esc(sel.name) + '</b> by category</p><div class="bars">' + cl.map(function (c) {
          return '<div class="bar-row"' + drill(sel.name + ' · ' + c.cat, c.list) + '><div class="ico">' + icon(c.cat) + '</div><div class="name">' + esc(c.cat) + '</div><div class="val">' + money(c.v) + '</div>' +
            '<div class="track"><div class="fill" style="width:' + (c.v / cl[0].v * 100).toFixed(1) + '%;background:' + catColor(c.cat) + '"></div></div><div class="sub">' + Math.round(c.v / sel.v * 100) + '% of ' + esc(sel.name) + ' · ' + plural(c.list.length, 'payment') + '</div></div>';
        }).join('') + '</div>');
    }

    // Cashback
    var inP = smsTx().filter(function (t) { var d = new Date(t.date); return counts(t) && d >= a.start && d <= new Date() && (!everyday || cfg.cats.indexOf(t.category) >= 0); });
    var cbT = cashSum(inP), cbW = walletTotals(inP), missed = 0, missL = [];
    h += anCard('Your cashback', cbT > 0 ? '<b>' + money(cbT) + '</b> back on ' + money(a.spent) + ', about <b>' + (cbT / Math.max(1, a.spent) * 100).toFixed(1) + '%</b>. That makes your net spend <b>' + money(a.spent - cbT) + '</b>. Estimated from your rules.' : 'No cashback found in this period.',
      (cbW.length ? walletBars(cbW, function (w) { return Math.round(w.amt / cbT * 100) + '% of your cashback · ' + plural(w.n, 'payment'); }) + '<p class="small muted cb-mt">Each month</p><div class="chart" id="anCash"></div>' : '') +
      (missed >= 1 ? '<div class="find cb-mt"' + drill('Could have used the SHARE card', missL) + '><span>💡</span><div>Paying with your <b>SHARE card</b> at its shops would have given you about <b>' + money(missed) + '</b> more on ' + plural(missL.length, 'payment') + '. Tap to see them.</div></div>' : '') +
      '<button class="link cb-mt" data-goto="cashback">Open Cashback ›</button>');

    // Unusual
    if (a.unusual.length) h += anCard('Bigger than usual', 'At least 3 times what you normally pay in that category.', '<div class="an-list">' + a.unusual.slice(0, 6).map(function (u) {
      return '<div class="an-cat"' + drill(u.tx.merchant, [u.tx]) + '><div class="ico">' + icon(u.tx.cat) + '</div><div class="grow"><div class="name">' + esc(u.tx.merchant) + '</div><div class="tiny muted">' + shortDate(u.tx.date) + ' · usual ' + esc(u.tx.cat) + ' payment is ' + money(u.usual) + '</div></div><div class="right"><div class="val">' + money(u.tx.v) + '</div><div class="tiny delta-up">' + u.times.toFixed(1) + '×</div></div></div>';
    }).join('') + '</div>');

    body.innerHTML = h;

    lineChart($('anMonth'), mo);
    if ($('anCash')) barChart($('anCash'), a.months.map(function (m) {
      var k = monthKey(m), l = smsTx().filter(function (t) { return inMonth(t, k) && (!everyday || cfg.cats.indexOf(t.category) >= 0); }), v = Math.max(0, cashSum(l));
      return { label: monthName(k, true).split(' ')[0], value: v, tipHtml: monthName(k) + '<br><b>' + money(v) + '</b> cashback' };
    }), { height: 140, labelEvery: 1 });
    barChart($('anWeek'), a.weekdays.map(function (w) {
      return { label: w.name, value: w.avg, drill: { title: w.name + ' spending', list: w.list }, tipHtml: w.name + '<br><b>' + money(w.avg) + '</b> on average<br><span class="tip-hint">' + money(w.total) + ' over ' + plural(w.days, 'day') + '</span>' };
    }), { height: 170, labelEvery: 1 });
    barChart($('anSize'), a.sizes.map(function (z) {
      var name = z.hi === Infinity ? num(z.lo) + '+' : num(z.lo) + '–' + num(z.hi);
      return { label: name, sub: compact(z.total).replace(/^[A-Z]{3} |^₹/, ''), value: z.n, drill: { title: 'Payments of ' + home() + ' ' + name, list: z.list }, tipHtml: home() + ' ' + name + '<br><b>' + plural(z.n, 'payment') + '</b><br><span class="tip-hint">' + money(z.total) + ' in total</span>' };
    }), { height: 180, labelEvery: 1, plain: true, padB: 38 });
  }
  function num(n) { return Math.round(n).toLocaleString('en-US'); }

  // Running total: this month (orange) against last month (grey)
  function lineChart(el, mo) {
    var W = Math.max(280, Math.round(el.clientWidth || 340)), H = 180, padL = 48, padR = 8, padT = 10, padB = 22, n = Math.max(mo.dim, mo.last ? mo.dimLast : 0);
    var max = Math.max.apply(null, mo.cum.concat(mo.last || [], [1])), step = niceStep(max / 3), top = Math.ceil(max / step) * step;
    var x = function (i) { return padL + (W - padL - padR) * (n > 1 ? i / (n - 1) : 0); }, y = function (v) { return padT + (H - padT - padB) * (1 - v / top); };
    var path = function (arr) { return arr.map(function (v, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1); }).join(''); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Running total this month against last month"><g class="axis">';
    for (var v = 0; v <= top + .001; v += step) s += '<line class="gridline" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (padL - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + compact(v) + '</text>';
    [1, 8, 15, 22, 29].forEach(function (d) { if (d <= n) s += '<text x="' + x(d - 1) + '" y="' + (H - 5) + '" text-anchor="middle">' + d + '</text>'; });
    s += '</g>';
    if (mo.last) s += '<path class="ln last" d="' + path(mo.last) + '"/>';
    s += '<path class="ln this" d="' + path(mo.cum) + '"/><circle class="ln-dot" cx="' + x(mo.cum.length - 1) + '" cy="' + y(mo.soFar) + '" r="4.5"/>';
    var data = [], w = (W - padL - padR) / Math.max(1, n - 1);
    for (var i = 0; i < n; i++) {
      s += '<rect class="hit" data-i="' + i + '" x="' + (x(i) - w / 2) + '" y="0" width="' + w + '" height="' + H + '"/>';
      data.push({ tipHtml: 'By day ' + (i + 1) + (mo.cum[i] != null ? '<br>This month <b>' + money(mo.cum[i]) + '</b>' : '') + (mo.last && mo.last[i] != null ? '<br>Last month <b>' + money(mo.last[i]) + '</b>' : '') });
    }
    el.innerHTML = s + '</svg>'; el._data = data;
  }

  // --------------------------------------------------------------------------
  // Bar chart (single series, hover/tap tooltip)
  // --------------------------------------------------------------------------
  function barChart(el, data, o) {
    var W = Math.max(280, Math.round(el.clientWidth || 340)), H = o.height || 160, padL = o.plain ? 30 : 48, padR = 4, padT = 8, padB = o.padB || 22;
    var max = Math.max.apply(null, data.map(function (d) { return d.value; }).concat([0]));
    if (max <= 0) { el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '"><text class="empty" x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle">No spending yet</text></svg>'; return; }
    var step = niceStep(max / 3); if (o.plain) step = Math.max(1, Math.ceil(step));
    var top = Math.ceil(max / step) * step;
    var iw = W - padL - padR, ih = H - padT - padB, n = data.length, slot = iw / n, bw = Math.max(3, Math.min(28, slot - 2));
    var y = function (v) { return padT + ih - v / top * ih; };
    var gid = 'g-' + el.id;
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Bar chart"><defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="var(--accent-2)"/><stop offset="1" stop-color="var(--accent)"/></linearGradient></defs><g class="axis">';
    for (var v = 0; v <= top + 0.001; v += step) {
      s += '<line class="gridline" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
      s += '<text x="' + (padL - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + (o.plain ? num(v) : compact(v)) + '</text>';
    }
    data.forEach(function (d, i) {
      if (d.sub) s += '<text class="b-sub" x="' + (padL + slot * i + slot / 2) + '" y="' + (H - 5) + '" text-anchor="middle">' + esc(d.sub) + '</text>';
      if (i % o.labelEvery === 0 || (o.labelEvery > 1 && i === n - 1 && (n - 1) % o.labelEvery > 2))
        s += '<text x="' + (padL + slot * i + slot / 2) + '" y="' + (H - padB + 17) + '" text-anchor="middle">' + esc(d.label) + '</text>';
    });
    s += '</g>';
    data.forEach(function (d, i) {
      var x = padL + slot * i + (slot - bw) / 2, h = Math.max(0, y(0) - y(d.value)), r = Math.min(4, bw / 2, h);
      s += '<rect class="hit" data-i="' + i + '" x="' + (padL + slot * i) + '" y="' + padT + '" width="' + slot + '" height="' + ih + '"/>';
      if (h > 0) {
        var cls = 'bar' + (o.anySelected && !d.selected ? ' dim' : '') + (d.selected ? ' sel' : '');
        // rounded top, square base
        s += '<path class="' + cls + '" fill="url(#' + gid + ')" style="animation-delay:' + Math.min(i * 12, 400) + 'ms" d="M' + x + ',' + y(0) + 'V' + (y(0) - h + r) + 'Q' + x + ',' + (y(0) - h) + ' ' + (x + r) + ',' + (y(0) - h) +
          'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + (y(0) - h) + ' ' + (x + bw) + ',' + (y(0) - h + r) + 'V' + y(0) + 'Z"/>';
      } else s += '<g></g>';
    });
    if (o.avg > 0 && o.avg < top) s += '<line class="avg-line" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(o.avg) + '" y2="' + y(o.avg) + '"/><text class="avg-text" x="' + (W - padR) + '" y="' + (y(o.avg) - 4) + '" text-anchor="end">avg ' + compact(o.avg) + '</text>';
    s += '</svg>';
    el.innerHTML = s;
    el._data = data;
  }
  // Daily chart: wide day columns in a sideways-scrolling strip so each day is easy to tap.
  function dailyChart(el, data, o) {
    var old = el.querySelector('.dc-scroll'), prevScroll = old ? old.scrollLeft : null;
    var H = 210, padT = 16, padB = 38, ih = H - padT - padB, AX = 48, SLOT = 33;
    var vw = Math.max(260, (el.clientWidth || 340) - AX), n = data.length;
    var W = Math.max(vw, n * SLOT), slot = W / n, bw = Math.min(20, slot - 11);
    var max = Math.max.apply(null, data.map(function (d) { return Math.max(d.value, o.showLine ? d.budget : 0); }).concat([1]));
    var step = niceStep(max / 3), top = Math.ceil(max / step) * step;
    var y = function (v) { return padT + ih - v / top * ih; };
    var ax = '<svg class="dc-axis" width="' + AX + '" height="' + H + '" viewBox="0 0 ' + AX + ' ' + H + '"><g class="axis">';
    var s = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Daily spending chart"><defs><linearGradient id="g-daily" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="var(--accent-2)"/><stop offset="1" stop-color="var(--accent)"/></linearGradient></defs>';
    data.forEach(function (d, i) { if (d.weekend) s += '<rect class="wkend" x="' + (i * slot + 1) + '" y="' + padT + '" width="' + (slot - 2) + '" height="' + (ih + 30) + '" rx="8"/>'; });
    s += '<g class="axis">';
    for (var v = 0; v <= top + 0.001; v += step) {
      s += '<line class="gridline" x1="0" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
      ax += '<text x="' + (AX - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + compact(v) + '</text>';
    }
    data.forEach(function (d, i) {
      var cx = i * slot + slot / 2;
      s += '<text class="dnum' + (d.selected ? ' sel' : '') + '" x="' + cx + '" y="' + (H - 20) + '" text-anchor="middle">' + d.key + '</text>';
      s += '<text class="dwk" x="' + cx + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(d.wk) + '</text>';
    });
    s += '</g>';
    if (o.showLine) {
      var path = '';
      data.forEach(function (d, i) { var yy = y(d.budget).toFixed(1); path += (i ? 'V' + yy : 'M0,' + yy) + 'H' + ((i + 1) * slot).toFixed(1); });
      s += '<path class="budget-line" d="' + path + '"/>';
    }
    data.forEach(function (d, i) {
      var x = i * slot + (slot - bw) / 2, h = Math.max(0, y(0) - y(d.value)), r = Math.min(5, bw / 2, h);
      s += '<rect class="hit" data-i="' + i + '" x="' + (i * slot) + '" y="0" width="' + slot + '" height="' + H + '"/>';
      if (h > 0) {
        var cls = 'bar' + (o.anySelected && !d.selected ? ' dim' : '') + (d.selected ? ' sel' : '') + (d.over ? ' over' : '');
        s += '<path class="' + cls + '" fill="' + (d.over ? 'var(--critical)' : 'url(#g-daily)') + '" style="animation-delay:' + Math.min(i * 12, 400) + 'ms" d="M' + x + ',' + y(0) + 'V' + (y(0) - h + r) + 'Q' + x + ',' + (y(0) - h) + ' ' + (x + r) + ',' + (y(0) - h) +
          'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + (y(0) - h) + ' ' + (x + bw) + ',' + (y(0) - h + r) + 'V' + y(0) + 'Z"/>';
        if (d.fixed > 0) { var fh = Math.min(h, y(0) - y(d.fixed)); s += '<rect class="fixed-part" x="' + x + '" y="' + (y(0) - fh) + '" width="' + bw + '" height="' + fh + '"/>'; }
        if (d.over) s += '<text class="over-mark" x="' + (x + bw / 2) + '" y="' + (y(0) - h - 4) + '" text-anchor="middle">!</text>';
      } else s += '<g></g>';
      if (d.selected) s += '<rect class="sel-ring" x="' + (i * slot + 2) + '" y="' + (padT - 6) + '" width="' + (slot - 4) + '" height="' + (ih + 40) + '" rx="10"/>';
    });
    s += '</svg>';
    el.innerHTML = '<div class="dc">' + ax + '</g></svg><div class="dc-scroll">' + s + '</div></div>';
    el._data = data;
    var sc = el.querySelector('.dc-scroll');
    sc.style.scrollBehavior = 'auto';
    if (prevScroll != null) sc.scrollLeft = prevScroll;
    else if (o.scrollTo) sc.scrollLeft = Math.max(0, (o.scrollTo - 0.5) * slot - sc.clientWidth / 2);
    sc.style.scrollBehavior = '';
  }

  function niceStep(raw) {
    var p = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  function chartHover(e) {
    var tip = $('tooltip');
    var sl = e.target.closest && e.target.closest('.slice');
    if (sl) {
      tip.innerHTML = esc(sl.dataset.other ? 'Smaller categories' : sl.dataset.c) + '<br><b>' + money(+sl.dataset.v) + '</b> · ' + sl.dataset.p + '%';
      tip.hidden = false;
      var pt = e.touches ? e.touches[0] : e;
      tip.style.left = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, pt.clientX - tip.offsetWidth / 2)) + 'px';
      tip.style.top = Math.max(8, pt.clientY - tip.offsetHeight - 14) + 'px';
      return;
    }
    var hit = e.target.closest && e.target.closest('.hit');
    document.querySelectorAll('.bar.hl').forEach(function (b) { b.classList.remove('hl'); });
    if (!hit) { tip.hidden = true; return; }
    var chart = hit.closest('.chart'), d = chart._data[+hit.dataset.i];
    var bar = hit.nextElementSibling; if (bar && bar.classList.contains('bar')) bar.classList.add('hl');
    tip.innerHTML = d.tipHtml ? d.tipHtml : esc(d.tip) + '<br><b>' + money(d.value) + '</b>' + (chart.id === 'dailyChart' ? '<br><span class="tip-hint">Tap to ' + (d.selected ? 'show the whole month' : 'see this day') + '</span>' : chart.id === 'monthlyChart' && !d.selected ? '<br><span class="tip-hint">Tap to open</span>' : '');
    tip.hidden = false;
    var r = hit.getBoundingClientRect(), tw = tip.offsetWidth;
    var left = Math.min(window.innerWidth - tw - 8, Math.max(8, r.left + r.width / 2 - tw / 2));
    tip.style.left = left + 'px';
    // Above the chart if it fits under the header, otherwise below it; never under the header or the tab bar
    var th = tip.offsetHeight, top = r.top - th + 4;
    if (top < 64) top = Math.min(r.bottom + 4, window.innerHeight - th - 76);
    tip.style.top = Math.max(64, top) + 'px';
  }

  // --------------------------------------------------------------------------
  // Sheets (bottom panels)
  // --------------------------------------------------------------------------
  function openSheet(html, onMount) {
    $('sheetBody').innerHTML = html;
    $('sheet').hidden = false; $('sheetBackdrop').hidden = false;
    $('sheet').scrollTop = 0;
    document.body.style.overflow = 'hidden';
    if (onMount) onMount($('sheetBody'));
  }
  function closeSheet() { $('sheet').hidden = true; $('sheetBackdrop').hidden = true; document.body.style.overflow = ''; $('tooltip').hidden = true; }

  function catChips(selected) {
    return '<div class="cat-grid">' + cats().map(function (c) {
      return '<button class="cat-chip' + (c === selected ? ' on' : '') + '" data-c="' + esc(c) + '"><span>' + icon(c) + '</span>' + esc(c) + '</button>';
    }).join('') + '</div>';
  }

  function openTx(id) {
    var t = allTx().find(function (x) { return x.id === id; });
    if (!t) return;
    var d = new Date(t.date);
    var same = allTx().filter(function (x) { return x.merchant === t.merchant; }).length;
    openSheet(
      '<h3>' + esc(t.merchant) + '</h3>' +
      '<div class="big-amt" style="color:' + (t.type === 'credit' ? 'var(--good)' : 'inherit') + '">' + (t.type === 'credit' ? '+' : '−') + txAmount(t) + '</div>' +
      '<dl class="kv"><dt>When</dt><dd>' + d.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + '</dd>' +
      (t.bank || t.account ? '<dt>From message</dt><dd>' + esc(t.bank || 'bank not named') + (t.account ? ' ••' + esc(String(t.account).slice(-4)) : '') + '</dd>' : '') +
      '<dt>Mode</dt><dd>' + esc(t.mode || '—') + '</dd><dt>Source</dt><dd>' + esc(t.source) + '</dd>' + (t.ref ? '<dt>Ref</dt><dd>' + esc(t.ref) + '</dd>' : '') + '</dl>' +
      '<label>Paid with</label>' + payChips(getOverride(t.id).b || '', autoPay(t)) +
      (t.account ? '<label class="check"><input type="checkbox" id="ePayAll"> <span>Use this for every payment from ••' + esc(String(t.account).slice(-4)) + '</span></label>' : '') +
      (t.type === 'debit' || t.category === 'Refund' ? '<div class="cb-box" id="eCash"></div>' : '') +
      '<label>Merchant name<input type="text" id="eMerchant" value="' + esc(t.merchant) + '"></label>' +
      '<label>Category</label>' + catChips(t.category) +
      '<label class="check"><input type="checkbox" id="eRemember" checked> Always use this category for “' + esc(t.merchant) + '”' + (same > 1 ? ' (' + same + ' transactions)' : '') + '</label>' +
      '<label>Note<input type="text" id="eNote" value="' + esc(t.note || '') + '" placeholder="Add a note"></label>' +
      '<label class="check"><input type="checkbox" id="eIgnore"' + (t.ignored ? ' checked' : '') + '> Leave out of totals (e.g. moving money between my own accounts)</label>' +
      (t.raw ? '<div class="raw">' + esc(t.raw) + '</div>' : '') +
      '<div class="actions"><button class="btn danger-outline" id="eDelete">Delete</button><button class="btn primary" id="eSave">Save</button></div>',
      function (root) {
        var paid = { v: getOverride(t.id).b || '' }, paid0 = paid.v, chosen = t.category, cash = cashEditor(t, paid);
        bindPayChips(root, paid, function () { if (cash) cash.draw(); });
        root.querySelectorAll('.cat-chip').forEach(function (b) {
          b.onclick = function () { root.querySelectorAll('.cat-chip').forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); chosen = b.dataset.c; if (cash) cash.draw(chosen); };
        });
        $('eSave').onclick = function () {
          var fields = { note: $('eNote').value.trim(), ignored: $('eIgnore').checked };
          var newMerchant = $('eMerchant').value.trim();
          if (newMerchant && newMerchant !== t.merchant) fields.merchant = newMerchant;
          if (chosen !== t.category || $('eRemember').checked) fields.category = chosen;
          var ov = cash ? cash.changed() : (paid.v !== paid0 ? { value: (function () { var o = Object.assign({}, getOverride(t.id)); if (paid.v) o.b = paid.v; else delete o.b; return o; })() } : null);
          if (ov && ov.bad) { toast('Cashback must be between 0 and 100%'); return; }
          var payAll = $('ePayAll') && $('ePayAll').checked && paid.v ? paid.v : '';
          if (payAll && !ov) ov = { value: getOverride(t.id) };
          closeSheet();
          refresh('update', { id: t.id, fields: fields, remember: $('eRemember').checked && !!fields.category }, function (j) {
            return j.changed > 1 ? 'Saved · updated ' + j.changed + ' transactions' : 'Saved';
          }).then(function () { if (ov) return setOverride(t.id, ov.value, 'Saved', payAll ? function (c) { rememberPay(c, acctKey(t), payAll); } : null); }).catch(function () {});
        };
        $('eDelete').onclick = function () {
          if (!confirm('Delete this transaction? This cannot be undone.')) return;
          closeSheet();
          refresh('delete', { id: t.id }, 'Deleted').catch(function () {});
        };
      });
  }

  /** Cashback part of the transaction panel: untick a default, or add your own % or amount. */
  function cashEditor(t, paid) {
    var box = $('eCash'); if (!box) return null;
    var o = JSON.parse(JSON.stringify(getOverride(t.id))), before = JSON.stringify(o), off = o.x || [], refund = t.type !== 'debit', base = norm(t);
    box.innerHTML = '<div class="cb-head"><b>Cashback</b><span id="cTotal"></span></div><div id="cParts"></div>' + (refund ? '' :
      '<div class="cb-own"><label>Add your own %<input type="number" inputmode="decimal" step="any" min="0" max="100" id="cPct" placeholder="e.g. 15" value="' + (o.p || '') + '"></label>' +
      '<label>or amount (' + home() + ')<input type="number" inputmode="decimal" step="any" min="0" id="cAmt" placeholder="e.g. 20" value="' + (o.a || '') + '"></label></div>' +
      '<label>Offer name (optional)<input type="text" id="cLbl" maxlength="30" placeholder="e.g. Weekend bank offer" value="' + esc(o.l || '') + '"></label>');
    function read() {
      var r = {};
      if (paid && paid.v) r.b = paid.v;
      if (off.length) r.x = off.slice();
      if (!refund) {
        var p = parseFloat($('cPct').value), a = parseFloat($('cAmt').value), l = $('cLbl').value.trim();
        if (p) r.p = p; if (a) r.a = a; if (l && (p || a)) r.l = l; if (o.k) r.k = o.k;
      }
      return r;
    }
    function draw(cat) {
      if (cat) base.cat = cat;
      var r = refund ? cashMap()[t.id] || { parts: [], total: 0 } : Cashback.forPayment(base, cashCfg(), read());
      if (refund) r = { parts: r.parts, total: r.parts.reduce(function (s, p) { p = refundPart(p); return s + (off.indexOf(p.id) >= 0 ? 0 : p.full); }, 0) };
      var auto = r.parts.filter(function (p) { return !p.own; });
      $('cParts').innerHTML = auto.length ? auto.map(function (p) {
        var no = off.indexOf(p.id) >= 0, amt = refund ? refundPart(p).full : base.v * p.pct / 100;
        return '<label class="check"><input type="checkbox" data-part="' + esc(p.id) + '"' + (no ? '' : ' checked') + '><span>' + esc(p.label) + ' ' + pctText(p.pct) + '</span><b>' + (amt < 0 ? '−' : '') + cash2(Math.abs(amt)) + '</b></label>';
      }).join('') : '<p class="small muted">' + (refund ? 'No cashback to take back for this refund.' : 'No automatic cashback for this payment.') + '</p>';
      $('cTotal').textContent = (r.total < 0 ? '−' : '') + cash2(Math.abs(r.total)) + (!refund && base.v ? ' · ' + (r.total / base.v * 100).toFixed(1) + '%' : '');
    }
    function refundPart(p) {
      if (p.full == null) { var c = JSON.parse(JSON.stringify(cashCfg())); if (c.tx) { delete c.tx[t.id]; var tw = pairs().twin[t.id]; if (tw) delete c.tx[tw]; }
        var m = Cashback.compute(allTx().map(norm), c, pairs().twin)[t.id], q = m && m.parts.find(function (x) { return x.id === p.id; }); p.full = q ? q.amt : 0; }
      return p;
    }
    box.onchange = function (e) { var id = e.target.dataset.part; if (id) { off = off.filter(function (x) { return x !== id; }); if (!e.target.checked) off.push(id); draw(); } };
    box.oninput = function (e) { if (!e.target.dataset.part) draw(); };
    draw();
    return { draw: draw, changed: function () {
      var r = read(); if (r.p < 0 || r.p > 100 || r.a < 0) return { bad: true };
      if (!refund && !paid) delete r.b;
      return JSON.stringify(r) === before || (!Object.keys(r).length && before === '{}') ? null : { value: r };
    } };
  }

  function openAdd(prefill, onSubmit) {
    prefill = prefill || {};
    var today = new Date(); var iso = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    var chosen = prefill.category || 'Food & Dining';
    openSheet(
      '<h3>' + (prefill.title || 'Add transaction') + '</h3>' +
      (prefill.title ? '' : '<button class="paste-cta" id="aPasteLink">📋 Missed a bank SMS? <b>Paste it instead</b></button>') +
      '<div class="seg" id="aType" style="margin-top:8px;width:max-content"><button data-v="debit" class="' + (prefill.type === 'credit' ? '' : 'on') + '">Spent</button><button data-v="credit" class="' + (prefill.type === 'credit' ? 'on' : '') + '">Received</button></div>' +
      '<div class="amt-row"><label>Amount<input type="number" inputmode="decimal" id="aAmount" value="' + (prefill.amount || '') + '" placeholder="0"></label>' +
      '<label>Currency<select id="aCur">' + CURRENCIES.map(function (c) { return '<option' + (c === (prefill.currency || home()) ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></label></div>' +
      '<label>Merchant / description<input type="text" id="aMerchant" value="' + esc(prefill.merchant || '') + '" placeholder="e.g. Cash at market"></label>' +
      '<label>Date<input type="date" id="aDate" value="' + (prefill.date || iso) + '"></label>' +
      '<label>Category</label>' + catChips(chosen) +
      '<label>Paid with</label>' + payChips(prefill.title ? '' : 'cash') +
      '<button class="btn primary" id="aSave">Add</button>',
      function (root) {
        var type = prefill.type === 'credit' ? 'credit' : 'debit', paid = { v: prefill.title ? '' : 'cash' };
        bindPayChips(root, paid);
        if ($('aPasteLink')) $('aPasteLink').onclick = function () { closeSheet(); openPaste(); };
        root.querySelectorAll('#aType button').forEach(function (b) {
          b.onclick = function () { root.querySelectorAll('#aType button').forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); type = b.dataset.v; };
        });
        root.querySelectorAll('.cat-chip').forEach(function (b) {
          b.onclick = function () { root.querySelectorAll('.cat-chip').forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); chosen = b.dataset.c; };
        });
        $('aSave').onclick = function () {
          var amt = parseFloat($('aAmount').value);
          if (!(amt > 0)) { toast('Enter an amount'); return; }
          var dv = $('aDate').value, dt = dv ? new Date(dv + 'T12:00:00') : new Date();
          if (dv === iso) dt = new Date();
          var payload = { type: type, amount: amt, merchant: $('aMerchant').value.trim() || 'Cash', date: dt.toISOString(), category: chosen, mode: paid.v && paid.v !== 'cash' ? 'Card' : prefill.mode || 'Cash', currency: $('aCur').value };
          closeSheet();
          (onSubmit ? function (p) { return onSubmit(p).then(function (j) { var nw = j && (j.transactions || []).slice(-1)[0]; if (nw && paid.v && nw.merchant && nw.amount === p.amount) return setOverride(nw.id, { b: paid.v }); }); } : function (p) {
            var n0 = state.data && state.data.transactions ? state.data.transactions.length : 0, had = {};
            allTx().forEach(function (x) { had[x.id] = 1; });
            return refresh('add', p, function (j) {
              var nw = (j.transactions || []).filter(function (x) { return !had[x.id]; })[0];
              if (nw && paid.v) setTimeout(function () { setOverride(nw.id, { b: paid.v }).catch(function () {}); }, 0);
              // Show the month it was added to, so it's on screen straight away
              var k = monthKey(dt);
              if (k !== state.month) { state.month = k; render(); }
              return (j.transactions || []).length > n0 ? 'Added to ' + monthName(k) : 'Saved, but it didn’t come back from the Google Sheet. Tap ⟳ at the top to refresh.';
            });
          })(payload).catch(function () {});
        };
        setTimeout(function () { if (!prefill.amount) $('aAmount').focus(); }, 250);
      });
  }

  // Paste one or more bank SMS (e.g. ones missed while offline); the server reads them exactly like automatic ones.
  function openPaste() {
    var now = new Date(), local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    openSheet(
      '<h3>Paste bank SMS</h3>' +
      '<p class="small muted">In Messages, press and hold the bank SMS → <b>Copy</b>, then paste it here. You can paste several at once, with an empty line between them.</p>' +
      '<textarea id="pText" rows="6" placeholder="e.g. Purchase of AED 45.50 with Debit Card ending 1234 at CARREFOUR…"></textarea>' +
      '<button class="btn" id="pClip">📋 Paste from clipboard</button>' +
      '<label>When did the SMS arrive?<input type="datetime-local" id="pWhen" value="' + local + '"></label>' +
      '<button class="btn primary" id="pSave">Add</button>',
      function () {
        $('pClip').onclick = function () {
          if (!navigator.clipboard || !navigator.clipboard.readText) { toast('Press and hold in the box, then tap Paste'); $('pText').focus(); return; }
          navigator.clipboard.readText().then(function (t) {
            if (!t) { toast('Clipboard is empty'); return; }
            var box = $('pText'); box.value = box.value.trim() ? box.value.trim() + '\n\n' + t.trim() : t.trim();
          }, function () { toast('Press and hold in the box, then tap Paste'); $('pText').focus(); });
        };
        $('pSave').onclick = function () {
          var msgs = $('pText').value.split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(Boolean);
          if (!msgs.length) { toast('Paste an SMS first'); return; }
          var when = $('pWhen').value ? new Date($('pWhen').value) : new Date();
          closeSheet();
          setBusy(true);
          var tally = { added: 0, duplicate: 0, review: 0, ignored: 0 };
          msgs.reduce(function (p, text, i) {
            // space multiple messages a minute apart so they don't look like duplicates of each other
            var d = new Date(when.getTime() + i * 60000);
            return p.then(function () { return api('sms', { text: text, date: d.toISOString() }); })
              .then(function (r) { tally[r.result] = (tally[r.result] || 0) + 1; });
          }, Promise.resolve()).then(function () {
            var parts = [];
            if (tally.added) parts.push(tally.added + ' added');
            if (tally.duplicate) parts.push(tally.duplicate + ' already recorded');
            if (tally.review) parts.push(tally.review + ' sent to Review');
            if (tally.ignored) parts.push(tally.ignored + ' not a transaction');
            return refresh('list', null, parts.join(' · ') || 'Done');
          }).catch(function (e) { setBusy(false, 'err'); toast('⚠️ ' + e.message); });
        };
        setTimeout(function () { $('pText').focus(); }, 250);
      });
  }

  function openBudgets() {
    var budgets = (state.data && state.data.budgets) || {};
    var spendCats = cats().filter(function (c) { return ['Income', 'Refund', 'Credit Card Bill', 'Own Transfer'].indexOf(c) < 0; });
    var dc = dailyCfg();
    openSheet('<h3>Daily budget</h3><p class="small muted">Spending allowed per day on the categories you tick. Days over it turn red on the daily chart.</p>' +
      '<div class="amt-row2"><label>Mon–Thu<input type="number" inputmode="decimal" id="dWeekday" value="' + dc.weekday + '"></label><label>Fri, Sat, Sun<input type="number" inputmode="decimal" id="dWeekend" value="' + dc.weekend + '"></label></div>' +
      '<label>Counts towards the daily budget</label><div class="cat-grid">' + spendCats.map(function (c) {
        return '<button type="button" class="cat-chip dcat' + (dc.cats.indexOf(c) >= 0 ? ' on' : '') + '" data-c="' + esc(c) + '"><span>' + icon(c) + '</span>' + esc(c) + '</button>';
      }).join('') + '</div>' +
      '<h3 style="margin-top:22px">Monthly budgets</h3><p class="small muted">Leave blank for no budget. Budgets sync across your phones.</p>' +
      spendCats.map(function (c) {
        return '<div class="budget-row"><span>' + icon(c) + '</span><span>' + esc(c) + '</span><input type="number" inputmode="numeric" data-c="' + esc(c) + '" value="' + (budgets[c] || '') + '" placeholder="' + home() + '"></div>';
      }).join('') + '<button class="btn primary" id="bSave">Save budgets</button>',
      function (root) {
        root.querySelectorAll('.dcat').forEach(function (b) { b.onclick = function () { b.classList.toggle('on'); }; });
        $('bSave').onclick = function () {
          var b = {};
          var picked = []; root.querySelectorAll('.dcat.on').forEach(function (x) { picked.push(x.dataset.c); });
          b.__daily = { weekday: parseFloat($('dWeekday').value) || DEFAULT_DAILY.weekday, weekend: parseFloat($('dWeekend').value) || DEFAULT_DAILY.weekend, cats: picked.length ? picked : DEFAULT_DAILY.cats };
          root.querySelectorAll('input[data-c]').forEach(function (i) { var v = parseFloat(i.value); if (v > 0) b[i.dataset.c] = v; });
          closeSheet();
          saveBudgets(function (old) { Object.keys(old).forEach(function (k) { if (k.indexOf('__') === 0 && k !== '__daily') b[k] = old[k]; }); return b; }, 'Budgets saved').catch(function () {});
        };
      });
  }

  function showTable(kind) {
    var rows = [];
    if (kind === 'daily') {
      var s = monthStats(state.month, { cat: state.catFilter });
      Object.keys(s.byDay).sort(function (a, b) { return a - b; }).forEach(function (d) { rows.push([d + ' ' + monthName(state.month, true), s.byDay[d]]); });
    } else {
      for (var i = 5; i >= 0; i--) { var k = shiftMonth(state.month, -i); rows.push([monthName(k), monthStats(k, { cat: state.catFilter }).spent]); }
    }
    openSheet('<h3>' + (kind === 'daily' ? 'Daily spending' : 'Monthly spending') + '</h3><table class="data"><thead><tr><th>' + (kind === 'daily' ? 'Day' : 'Month') + '</th><th>Spent</th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + money2(r[1]) + '</td></tr>'; }).join('') : '<tr><td colspan="2">No data</td></tr>') + '</tbody></table>');
  }

  // --------------------------------------------------------------------------
  // Export
  // --------------------------------------------------------------------------
  function exportCsv(onlyMonth) {
    var list = allTx().filter(function (t) { return !onlyMonth || inMonth(t, state.month); }).sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
    var head = ['Date', 'Time', 'Type', 'Amount', 'Currency', 'Amount (' + home() + ')', 'Merchant', 'Category', 'Mode', 'Bank', 'Account', 'Ref', 'Source', 'Counted', 'Note', 'Cashback (' + home() + ')'];
    var lines = [head.join(',')].concat(list.map(function (t) {
      var d = new Date(t.date);
      return [d.toLocaleDateString('en-CA'), d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), t.type === 'credit' ? 'Received' : 'Spent',
        t.amount, t.currency || home(), Math.round(conv(t) * 100) / 100, t.merchant, t.category, t.mode, t.bank, t.account ? "'" + t.account : '', t.ref ? "'" + t.ref : '', t.source, counts(t) ? 'Yes' : 'No', t.note, Math.round(cashOf(t) * 100) / 100
      ].map(csvCell).join(',');
    }));
    var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var name = 'expenses-' + (onlyMonth ? state.month : 'all') + '.csv';
    if (navigator.canShare && navigator.share) {
      try {
        var file = new File([blob], name, { type: 'text/csv' });
        if (navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(function () {}); return; }
      } catch (e) {}
    }
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function csvCell(v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }

  // --------------------------------------------------------------------------
  // Connection
  // --------------------------------------------------------------------------
  function connect(url, key) {
    url = (url || '').trim(); key = (key || '').trim();
    var err = $('connectErr'); err.hidden = true;
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+\/exec/.test(url)) { err.textContent = 'That doesn’t look like an Apps Script Web app URL (it should end in /exec).'; err.hidden = false; return; }
    if (key.length < 8) { err.textContent = 'Enter the secret key from setup.'; err.hidden = false; return; }
    state.conn = { url: url, key: key };
    $('connectBtn').disabled = true; $('connectBtn').textContent = 'Connecting…';
    refresh('list').then(function () {
      save(LS_CONN, state.conn);
      toast('Connected ✓');
    }).catch(function (e) {
      state.conn = null;
      err.textContent = 'Could not connect: ' + e.message + '. Check the URL, the key, and that the deployment allows “Anyone”.';
      err.hidden = false;
      render();
    }).then(function () { $('connectBtn').disabled = false; $('connectBtn').textContent = 'Connect'; });
  }

  function readSetupHash() {
    var m = /[#&]connect=([^&]+)/.exec(location.hash);
    if (!m) return;
    try {
      var o = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(m[1])))));
      history.replaceState(null, '', location.pathname + location.search);
      if (o.u && o.k) { $('cUrl').value = o.u; $('cKey').value = o.k; state.conn = null; connect(o.u, o.k); }
    } catch (e) { toast('Setup link is damaged'); }
  }

  function setupLink() {
    var payload = btoa(unescape(encodeURIComponent(JSON.stringify({ u: state.conn.url, k: state.conn.key }))));
    return location.origin + location.pathname + '#connect=' + encodeURIComponent(payload);
  }

  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 2600);
  }

  // --------------------------------------------------------------------------
  // Demo mode (local fake data)
  // --------------------------------------------------------------------------
  var demo = null;
  function demoApi(action, p) {
    if (!demo) demo = makeDemo();
    if (action === 'update') {
      var t = demo.transactions.find(function (x) { return x.id === p.id; }); var changed = 1;
      Object.assign(t, p.fields || {});
      if (p.remember && p.fields.category) demo.transactions.forEach(function (x) { if (x !== t && x.merchant === t.merchant && x.category !== p.fields.category) { x.category = p.fields.category; changed++; } });
      return Object.assign({}, demo, { ok: true, changed: changed });
    }
    if (action === 'add') demo.transactions.push(Object.assign({ id: 'm' + Date.now(), source: 'Manual', bank: '', account: '', ref: '', ignored: false, note: '' }, p));
    if (action === 'delete') demo.transactions = demo.transactions.filter(function (x) { return x.id !== p.id; });
    if (action === 'setBudgets') demo.budgets = p.budgets;
    if (action === 'setHomeCurrency') demo.homeCurrency = p.currency;
    if (action === 'clearReview') demo.review = [];
    if (action === 'redoGmailImport') demo.gmailImport = JSON.stringify({ months: p.months, added: 0, done: false });
    if (action === 'dismissReview') demo.review = demo.review.filter(function (r) { return r.row !== p.row; });
    if (action === 'reviewToTx') { demoApi('add', p); demo.review = demo.review.filter(function (r) { return r.row !== p.row; }); }
    if (action === 'startGmailImport') demo.gmailImport = JSON.stringify({ months: p.months, added: 0, done: false });
    if (action === 'scanGmail') demo.lastGmailScan = new Date().toISOString();
    if (action === 'sms') return { ok: true, result: /\b(aed|rs|inr|usd)\b/i.test(p.text) ? 'review' : 'ignored' };
    return Object.assign({ ok: true }, demo);
  }
  function makeDemo() {
    var seed = 7; function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    var M = [['Talabat', 'Food & Dining', 25, 120, 'Credit Card'], ['Deliveroo', 'Food & Dining', 30, 140, 'Credit Card'], ['Carrefour', 'Groceries', 40, 450, 'Debit Card'],
      ['Spinneys', 'Groceries', 60, 380, 'Credit Card'], ['Noon', 'Shopping', 50, 400, 'Credit Card'], ['Amazon Now', 'Shopping', 20, 90, 'Credit Card'], ['Noon Food', 'Food & Dining', 30, 110, 'Credit Card'], ['Noon Minutes', 'Shopping', 25, 160, 'Credit Card'], ['Enoc', 'Fuel', 9, 120, 'Credit Card'], ['Salik', 'Transport', 6, 8, 'Salik'], ['Temu', 'Shopping', 3, 70, 'Credit Card'], ['Amazon.ae', 'Shopping', 40, 600, 'Credit Card'], ['Careem', 'Transport', 18, 90, 'Credit Card'],
      ['Salik', 'Transport', 4, 8, 'Salik'], ['Enoc', 'Fuel', 80, 220, 'Debit Card'], ['Tim Hortons', 'Food & Dining', 15, 45, 'Debit Card'],
      ['Life Pharmacy', 'Health', 30, 250, 'Debit Card'], ['Vox Cinemas', 'Entertainment', 50, 180, 'Credit Card'], ['Ahmed Ali', 'Transfers', 100, 1500, 'Bank']];
    var tx = [], now = new Date(), id = 0;
    for (var back = 0; back < 120; back++) {
      var day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
      var k = Math.floor(rnd() * 4);
      for (var j = 0; j < k; j++) {
        var m = M[Math.floor(rnd() * M.length)];
        var dt = new Date(day.getTime() + (8 + rnd() * 14) * 3600000);
        if (dt > now) continue;
        tx.push({ id: 'd' + (id++), date: dt.toISOString(), type: 'debit', amount: Math.round(m[2] + rnd() * (m[3] - m[2])), merchant: m[0], category: m[1], mode: m[4],
          bank: m[0] === 'Amazon.ae' || m[0] === 'Life Pharmacy' ? '' : m[0] === 'Vox Cinemas' ? 'Emirates NBD' : m[4] === 'Credit Card' ? 'Wio' : 'Emirates NBD',
          account: m[0] === 'Amazon.ae' ? '3333' : m[0] === 'Life Pharmacy' ? '4444' : m[0] === 'Vox Cinemas' ? '9012' : m[4] === 'Credit Card' ? '5678' : '1234', currency: 'AED', ref: '', source: rnd() > .2 ? 'SMS' : 'Email', ignored: false, note: '',
          raw: m[0] === 'Amazon.ae' || m[0] === 'Life Pharmacy' ? '' : m[4] === 'Credit Card' ? 'Your Cr.Card XXX5678 was used for AED' + m[2] + '.00 at ' + m[0].toUpperCase() + ',DUBAI-AE. Avl Cr. Limit is AED 18,880.00.' : '' });
        var last = tx[tx.length - 1];
        if (last.source === 'SMS' && rnd() > .6) tx.push(Object.assign({}, last, { id: 'd' + (id++), source: 'Email', date: new Date(dt.getTime() + 4 * 60000).toISOString() }));
      }
      if (day.getDate() === 1) {
        tx.push({ id: 'd' + (id++), date: new Date(day.getTime() + 10 * 3600000).toISOString(), type: 'credit', amount: 18000, currency: 'AED', merchant: 'Salary', category: 'Income', mode: 'Bank', bank: 'Emirates NBD', account: '1234', ref: '', source: 'SMS', ignored: false, note: '', raw: '' });
        tx.push({ id: 'd' + (id++), date: new Date(day.getTime() + 11 * 3600000).toISOString(), type: 'debit', amount: 6500, currency: 'AED', merchant: 'Rent', category: 'Rent & Housing', mode: 'Bank', bank: 'Emirates NBD', account: '1234', ref: '', source: 'SMS', ignored: false, note: 'Flat rent', raw: '' });
      }
      if (day.getDate() === 5) tx.push({ id: 'd' + (id++), date: new Date(day.getTime() + 9 * 3600000).toISOString(), type: 'debit', amount: 15.99, currency: 'USD', merchant: 'Netflix', category: 'Entertainment', mode: 'Credit Card', bank: 'Mashreq', account: '5678', ref: '', source: 'SMS', ignored: false, note: '', raw: '' });
      if (day.getDate() === 12) tx.push({ id: 'd' + (id++), date: new Date(day.getTime() + 9 * 3600000).toISOString(), type: 'debit', amount: 420, currency: 'AED', merchant: 'Dewa', category: 'Bills & Utilities', mode: 'Bank', bank: 'Emirates NBD', account: '1234', ref: '', source: 'Email', ignored: false, note: '', raw: '' });
    }
    return {
      transactions: tx, categories: DEFAULT_CATS,
      budgets: { 'Food & Dining': 1500, 'Shopping': 1200, 'Transport': 600 }, homeCurrency: 'AED',
      review: [{ row: 2, date: new Date(now.getTime() - 3600000).toISOString(), source: 'SMS', text: 'Your a/c XXX1234 has a debit of AED 299.00 towards SI 88231 on 12/12/2026. Avl bal AED 8,210.00' }],
      lastGmailScan: new Date(now.getTime() - 25 * 60000).toISOString(), gmailImport: '',
      smsLog: [{ date: new Date(now.getTime() - 3600000).toISOString(), result: 'added', detail: 'AED 42.5 Careem', text: 'Your Cr.Card XXX1234 was used for AED 42.50 at CAREEM ...' }]
    };
  }

  // --------------------------------------------------------------------------
  // Events
  // --------------------------------------------------------------------------
  function bind() {
    $('connectBtn').onclick = function () { connect($('cUrl').value, $('cKey').value); };
    $('demoBtn').onclick = function () { state.conn = { demo: true }; save(LS_CONN, state.conn); refresh('list', null, 'Demo data loaded'); };
    $('prevMonth').onclick = function () { state.month = shiftMonth(state.month, -1); state.day = 0; state.anim = true; resetDailyScroll(); render(); };
    $('nextMonth').onclick = function () { if (state.month < monthKey(new Date())) { state.month = shiftMonth(state.month, 1); state.day = 0; state.anim = true; resetDailyScroll(); render(); } };
    $('monthLabel').onclick = function () { state.month = monthKey(new Date()); state.day = 0; state.anim = true; resetDailyScroll(); render(); };
    $('refreshBtn').onclick = function () { refresh('list').catch(function () {}); };
    $('tabs').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      state.view = b.dataset.view; window.scrollTo(0, 0); render();
    };
    $('addBtn').onclick = function () { openAdd(); };
    $('sheetBackdrop').onclick = closeSheet;
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });

    document.addEventListener('click', function (e) {
      var tx = e.target.closest('.tx'); if (tx) { openTx(tx.dataset.id); return; }
      var dm = e.target.closest('[data-daymode]');
      if (dm) { state.opts.dayMode = dm.dataset.daymode; save(LS_OPTS, state.opts); render(); return; }
      if (e.target.closest('#editDaily')) { openBudgets(); return; }
      if (e.target.closest('#editFixed')) { openFixed(); return; }
      var fxr = e.target.closest('[data-fixed]');
      if (fxr) { var fs = monthStats(state.month), fl = (fs.fixedList[fxr.dataset.fixed] || []).map(norm), fc = fixedCfg().find(function (x) { return x.id === fxr.dataset.fixed; }); drills = [{ title: fc ? fc.n : 'Fixed spend', list: fl, note: 'fixed monthly spend' }]; openDrill(0); return; }
      if (e.target.closest('[data-cbrules]')) { openRules(); return; }
      var ct = e.target.closest('[data-cbtab]');
      if (ct) { state.cbTab = ct.dataset.cbtab; renderCashback(); return; }
      var bp = e.target.closest('[data-bankpick]');
      if (bp) { if (state.busy) return; saveCash(function (c) { rememberPay(c, bp.dataset.bankpick, 'bank:' + bp.dataset.bank); }, bp.dataset.bank + ' card saved').catch(function () {}); return; }
      var na = e.target.closest('[data-noask]');
      if (na) { if (state.busy) return; saveCash(function (c) { c.noAsk = c.noAsk || {}; c.noAsk[na.dataset.noask] = 1; }, 'OK').catch(function () {}); return; }
      var sp = e.target.closest('[data-sharepick]');
      if (sp) { if (state.busy) return; saveCash(function (c) { c.cards = c.cards || {}; c.cards.share = []; rememberPay(c, sp.dataset.sharepick, 'share'); }, 'SHARE card saved').catch(function () {}); return; }
      var nq = e.target.closest('[data-noon]');
      if (nq) {
        if (state.busy) return;
        if (nq.dataset.noon === 'other') setOverride(nq.dataset.tx, Object.assign({}, getOverride(nq.dataset.tx), { k: 'o' }), 'Saved').catch(function () {});
        else refresh('update', { id: nq.dataset.tx, fields: { category: nq.dataset.noon === 'food' ? 'Food & Dining' : 'Groceries' }, remember: false }, 'Saved').catch(function () {});
        return;
      }
      var rg = e.target.closest('[data-range]');
      if (rg) { state.opts.range = +rg.dataset.range; save(LS_OPTS, state.opts); render(); return; }
      var sco = e.target.closest('[data-anscope]');
      if (sco) { state.opts.anScope = sco.dataset.anscope; save(LS_OPTS, state.opts); render(); return; }
      var ab = e.target.closest('[data-anbank]');
      if (ab) { state.anBank = ab.dataset.anbank; var y = window.scrollY; renderAnalytics(); window.scrollTo(0, y); return; }
      var dr = e.target.closest('[data-drill]');
      if (dr) { openDrill(+dr.dataset.drill); return; }
      var ab = e.target.closest('#anWeek .hit, #anSize .hit');
      if (ab) { var ad = ab.closest('.chart')._data[+ab.dataset.i].drill; $('tooltip').hidden = true; drills.push({ title: ad.title, list: ad.list, note: '' }); openDrill(drills.length - 1); return; }
      var src = e.target.closest('[data-src]');
      if (src) { state.opts.source = src.dataset.src; save(LS_OPTS, state.opts); state.anim = true; render(); return; }
      var clr = e.target.closest('[data-clear]');
      if (clr) { var w = clr.dataset.clear; if (w !== 'cat') state.day = 0; if (w !== 'day') state.catFilter = ''; syncFilters(); render(); return; }
      var bar = e.target.closest('#dailyChart .hit');
      if (bar) { var dd = $('dailyChart')._data[+bar.dataset.i]; state.day = state.day === dd.key ? 0 : dd.key; $('tooltip').hidden = true; render(); return; }
      var mbar = e.target.closest('#monthlyChart .hit');
      if (mbar) { var mm = $('monthlyChart')._data[+mbar.dataset.i]; if (mm.key !== state.month) { state.month = mm.key; state.day = 0; resetDailyScroll(); state.anim = true; $('tooltip').hidden = true; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); } return; }
      var slice = e.target.closest('.slice');
      if (slice) { if (slice.dataset.other) { toast('Smaller categories are listed below the chart'); return; } state.catFilter = state.catFilter === slice.dataset.c ? '' : slice.dataset.c; $('tooltip').hidden = true; syncFilters(); render(); return; }
      var cat = e.target.closest('[data-cat]');
      if (cat) { state.catFilter = state.catFilter === cat.dataset.cat ? '' : cat.dataset.cat; syncFilters(); render(); return; }
      var mer = e.target.closest('[data-merchant]');
      if (mer) { state.search = ''; state.catFilter = ''; $('search').value = ''; state.view = 'tx'; state.search = mer.dataset.merchant; $('search').value = state.search; render(); return; }
      var go = e.target.closest('[data-goto]'); if (go) { state.view = go.dataset.goto; window.scrollTo(0, 0); render(); return; }
      var tb = e.target.closest('[data-table]'); if (tb) { showTable(tb.dataset.table); return; }
      var rv = e.target.closest('.review-item [data-act]');
      if (rv) {
        var row = +rv.closest('.review-item').dataset.row;
        var item = state.data.review.find(function (r) { return r.row === row; });
        if (rv.dataset.act === 'dismiss') refresh('dismissReview', { row: row }, 'Dismissed').catch(function () {});
        else {
          var am = /(?:rs\.?|inr|₹|aed|dhs?|usd|eur|gbp|sar)\s*([\d,]+(?:\.\d+)?)/i.exec(item.text);
          var cm = /\b(aed|dhs?|inr|rs|usd|eur|gbp|sar)\b/i.exec(item.text);
          var cur = cm ? ({ rs: 'INR', dh: 'AED', dhs: 'AED' }[cm[1].toLowerCase()] || cm[1].toUpperCase()) : home();
          openAdd({ title: 'Add from message', amount: am ? parseFloat(am[1].replace(/,/g, '')) : '', type: /credited|received/i.test(item.text) ? 'credit' : 'debit',
            date: new Date(item.date).toISOString().slice(0, 10), mode: 'Bank', category: 'Other', currency: cur },
            function (p) { return refresh('reviewToTx', Object.assign(p, { row: row }), 'Added'); });
        }
      }
    });
    ['mousemove', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, chartHover, { passive: true }); });
    window.addEventListener('scroll', function () { $('tooltip').hidden = true; }, { passive: true });
    var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (state.view === 'overview' && state.conn) renderOverview(); if (state.view === 'analytics' && state.conn) renderAnalytics(); }, 150); });

    $('search').oninput = function () { state.search = this.value; renderTx(); };
    $('catFilter').onchange = function () { state.catFilter = this.value; renderTx(); };
    $('typeSeg').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; state.typeFilter = b.dataset.v; syncFilters(); renderTx(); };
    $('editBudgets').onclick = openBudgets;

    $('copySetupLink').onclick = function () {
      var link = setupLink();
      var done = function () { toast('Setup link copied — open it on your other phone'); };
      if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) navigator.share({ title: 'Expenses setup link', url: link }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, function () { prompt('Copy this link:', link); });
      else prompt('Copy this link:', link);
    };
    $('copyShortcutUrl').onclick = function () {
      var c = state.conn;
      var link = c.url + (c.url.indexOf('?') < 0 ? '?' : '&') + 'action=sms&key=' + encodeURIComponent(c.key);
      var box = $('shortcutUrlBox');
      box.value = link; box.hidden = false; box.focus(); box.select();
      if (navigator.clipboard) navigator.clipboard.writeText(link).then(function () { toast('Link copied. Paste it into the Shortcut'); }, function () { toast('Select the link below and copy it'); });
      else toast('Select the link below and copy it');
    };
    $('disconnectBtn').onclick = function () {
      if (!confirm('Disconnect this device? Your data stays in your Google Sheet.')) return;
      localStorage.removeItem(LS_CONN); localStorage.removeItem(LS_CACHE);
      state.conn = null; state.data = null; demo = null; state.view = 'overview'; render();
    };
    $('scanGmail').onclick = function () { refresh('scanGmail', null, 'Gmail checked').catch(function () {}); };
    $('importGmail').onclick = function () {
      var m = $('importMonths').value;
      refresh('startGmailImport', { months: +m }, 'Import started — runs in the background, pull to refresh in a few minutes').catch(function () {});
    };
    $('clearReview').onclick = function () {
      if (!confirm('Dismiss all ' + ((state.data && state.data.review) || []).length + ' messages in Review? They won\'t come back.')) return;
      refresh('clearReview', null, 'Review cleared').catch(function () {});
    };
    $('redoImport').onclick = function () {
      var m = $('importMonths').value;
      if (!confirm('Remove the transactions that came from Gmail and import the last ' + m + ' months again? SMS and manual entries are kept.')) return;
      refresh('redoGmailImport', { months: +m }, 'Re-import started. Check back in 10–20 minutes').catch(function () {});
    };
    $('exportMonth').onclick = function () { exportCsv(true); };
    $('exportAll').onclick = function () { exportCsv(false); };
    $('optCardBill').onchange = function () { state.opts.excludeCardBill = this.checked; save(LS_OPTS, state.opts); };
    $('optTransfers').onchange = function () { state.opts.excludeTransfers = this.checked; save(LS_OPTS, state.opts); };
    $('optHome').onchange = function () { fmtCache = {}; refresh('setHomeCurrency', { currency: this.value }, 'Main currency: ' + this.value).catch(function () {}); };
    $('optTheme').onchange = function () { state.opts.theme = this.value; save(LS_OPTS, state.opts); applyTheme(); };
  }

  function resetDailyScroll() { $('dailyChart').innerHTML = ''; }
  function syncFilters() {
    document.querySelectorAll('#typeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === state.typeFilter); });
    $('catFilter').value = state.catFilter;
  }

  // --------------------------------------------------------------------------
  // Start
  // --------------------------------------------------------------------------
  applyTheme();
  bind();
  var resume = null;
  try { resume = JSON.parse(sessionStorage.getItem('et_resume')); sessionStorage.removeItem('et_resume'); } catch (e) {}
  if (resume && $('view-' + resume.view)) { state.view = resume.view; state.month = resume.month; }
  render();
  if (resume) window.scrollTo(0, resume.y || 0);
  readSetupHash();
  if (state.conn) refresh('list').catch(function () {});
  lastSync = Date.now();
  startUpdates();
})();
