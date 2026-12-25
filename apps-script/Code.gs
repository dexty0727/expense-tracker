/**
 * SMS Expense Tracker — Google Apps Script backend
 * ------------------------------------------------
 * Paste this into a Google Sheet's Extensions → Apps Script, run setup() once,
 * then Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).
 *
 * Receives bank SMS from an iPhone Shortcuts automation, scans Gmail for bank
 * alert emails, stores transactions in this spreadsheet, and serves them to the
 * dashboard web app. Every request must carry the secret key created by setup().
 */

var SHEET_TX = 'Transactions';
var SHEET_RULES = 'Rules';
var SHEET_REVIEW = 'Review';
var SHEET_SETTINGS = 'Settings';
var SHEET_SMSLOG = 'SMS Log';

var TX_HEADERS = ['id', 'date', 'type', 'amount', 'merchant', 'category', 'mode', 'bank',
  'account', 'ref', 'source', 'ignored', 'note', 'raw', 'msgId', 'currency'];

var DEFAULT_HOME_CURRENCY = 'AED';
// Currency words that can come before or after an amount
var CUR_WORDS = 'aed|dhs?|inr|rs\\.?|₹|usd|us\\$|\\$|eur|€|gbp|£|sar|qar|omr|kwd|bhd|pkr|php|egp|lkr|npr|cad|aud|sgd|chf|jpy|cny|try|thb|myr|idr';
function normCurrency_(c) {
  c = String(c || '').toLowerCase().replace(/\.$/, '');
  if (c === 'rs' || c === '₹' || c === 'inr') return 'INR';
  if (c === 'dh' || c === 'dhs' || c === 'aed') return 'AED';
  if (c === 'us$' || c === '$' || c === 'usd') return 'USD';
  if (c === '€') return 'EUR';
  if (c === '£') return 'GBP';
  return c.toUpperCase();
}

var CATEGORIES = ['Food & Dining', 'Groceries', 'Shopping', 'Transport', 'Fuel', 'Bills & Utilities',
  'Entertainment', 'Health', 'Travel', 'Rent & Housing', 'Education', 'Investments', 'EMI & Loans',
  'Insurance', 'Credit Card Bill', 'Cash Withdrawal', 'Transfers', 'Personal Care', 'Gifts & Donations',
  'Income', 'Refund', 'Own Transfer', 'Other'];

var CATEGORY_KEYWORDS = [
  ['Food & Dining', ['swiggy', 'zomato', 'restaurant', 'cafe', 'coffee', 'dominos', 'domino', 'mcdonald', 'kfc', 'starbucks',
    'pizza', 'burger', 'eatclub', 'box8', 'faasos', 'biryani', 'bakery', 'chai', 'dhaba', 'hotel food', 'subway',
    'haldiram', 'barbeque', 'eatsure', 'dunkin', 'baskin', 'magicpin', 'food', 'talabat', 'deliveroo', 'careem food', 'noon food', 'shawarma', 'karak', 'tim hortons', 'costa', 'caribou', 'shake shack', 'pf chang', 'hardees', 'popeyes', 'jollibee', 'eataly', 'zuma']],
  ['Groceries', ['bigbasket', 'blinkit', 'zepto', 'instamart', 'dmart', 'd mart', 'avenue supermarts', 'grofers', 'jiomart',
    'more retail', 'natures basket', 'nature s basket', 'ratnadeep', 'spencer', 'reliance fresh', 'smart bazaar', 'supermarket',
    'kirana', 'grocery', 'milkbasket', 'country delight', 'freshtohome', 'licious', 'vegetable', 'fruits', 'dairy', 'carrefour', 'lulu', 'spinneys', 'waitrose', 'choithrams', 'union coop', 'kibsons', 'instashop', 'west zone', 'al maya', 'viva supermarket', 'grandiose', 'nesto', 'el grocer', 'elgrocer', 'noon minutes', 'talabat mart', 'almaya', 'hypermarket', 'baqala', 'géant', 'geant', 'aswaaq', 'co-op', 'coop']],
  ['Shopping', ['amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'nykaa', 'tatacliq', 'tata cliq', 'croma', 'reliance digital',
    'decathlon', 'ikea', 'lifestyle', 'westside', 'pantaloons', 'shoppers stop', 'max fashion', 'zara', 'h&m', 'h m', 'uniqlo',
    'firstcry', 'lenskart', 'pepperfry', 'urban ladder', 'apple', 'samsung', 'vijay sales', 'trends', 'snapdeal', 'mall', 'noon', 'namshi', 'sharaf dg', 'emax', 'virgin megastore', 'centrepoint', 'home centre', 'home box', 'ace hardware', 'dragon mart', 'jumbo', 'axiom', 'eros', 'max', 'splash', 'dubai mall', 'mall of the emirates', 'amazon.ae', 'shein', 'temu', 'aliexpress']],
  ['Transport', ['uber', 'ola', 'rapido', 'metro', 'redbus', 'fastag', 'nhai', 'parking', 'toll', 'namma yatri', 'blusmart',
    'cab', 'bmtc', 'best bus', 'ksrtc', 'tsrtc', 'msrtc', 'careem', 'rta', 'nol', 'salik', 'hala', 'dubai taxi', 'parkin', 'mawaqif', 'darb', 'yango', 'zed', 'ekar', 'udrive', 'sixt', 'hertz', 'budget rent']],
  ['Fuel', ['petrol', 'hpcl', 'bpcl', 'iocl', 'indian oil', 'indianoil', 'bharat petroleum', 'hindustan petroleum', 'shell',
    'fuel', 'filling station', 'service station', 'nayara', 'jio-bp', 'jio bp', 'enoc', 'adnoc', 'emarat', 'eppco']],
  ['Bills & Utilities', ['electricity', 'bescom', 'tsspdcl', 'tneb', 'msedcl', 'adani electricity', 'tata power', 'bses',
    'airtel', 'jio', 'vodafone', 'vi prepaid', 'bsnl', 'act fibernet', 'broadband', 'hathway', 'tata play', 'dish tv',
    'gas', 'indane', 'hp gas', 'bharatgas', 'water', 'recharge', 'bbps', 'bill pay', 'billpay', 'postpaid', 'prepaid', 'dth', 'dewa', 'sewa', 'addc', 'aadc', 'fewa', 'etihad water', 'etisalat', 'e&', 'du', 'empower', 'tabreed', 'lootah', 'virgin mobile', 'swyp', 'tasheel', 'amer', 'icp', 'gdrfa', 'dubai police', 'traffic fine', 'tawtheeq']],
  ['Entertainment', ['netflix', 'spotify', 'hotstar', 'disney', 'prime video', 'primevideo', 'bookmyshow', 'pvr', 'inox',
    'youtube', 'sonyliv', 'zee5', 'jiocinema', 'gaana', 'apple music', 'steam', 'playstation', 'xbox', 'district', 'vox', 'reel cinemas', 'novo cinemas', 'osn', 'starzplay', 'shahid', 'anghami', 'platinumlist', 'virginmegastore tickets', 'ticketmaster', 'img worlds', 'global village']],
  ['Health', ['pharmacy', 'apollo', 'medplus', '1mg', 'tata 1mg', 'pharmeasy', 'netmeds', 'hospital', 'clinic', 'diagnostic',
    'lab', 'dental', 'doctor', 'practo', 'cult', 'cultfit', 'gym', 'fitness', 'medical', 'chemist', 'healthians', 'aster', 'life pharmacy', 'boots', 'bin sina', 'medcare', 'mediclinic', 'nmc', 'super care', 'okadoc', 'fitness first', 'gymnation']],
  ['Travel', ['makemytrip', 'goibibo', 'cleartrip', 'easemytrip', 'ixigo', 'irctc', 'indigo', 'air india', 'airindia', 'vistara',
    'akasa', 'spicejet', 'oyo', 'airbnb', 'booking.com', 'agoda', 'treebo', 'fabhotels', 'taj', 'marriott', 'hyatt', 'airport', 'emirates', 'flydubai', 'etihad', 'air arabia', 'wego', 'musafir', 'tripadvisor', 'expedia', 'qatar airways', 'saudia']],
  ['Rent & Housing', ['rent', 'nobroker', 'maintenance', 'society', 'housing', 'nestaway', 'urban company', 'urbanclap', 'plumber',
    'electrician', 'furlenco', 'ejari', 'ewaa', 'property', 'real estate', 'dubizzle', 'bayut', 'property finder', 'dld', 'cleaning', 'justlife']],
  ['Education', ['school', 'college', 'university', 'tuition', 'udemy', 'coursera', 'byju', 'unacademy', 'upgrad', 'vedantu',
    'books', 'stationery', 'exam', 'fees', 'gems', 'taaleem', 'aldar academies', 'nursery']],
  ['Investments', ['zerodha', 'groww', 'upstox', 'angel one', 'angelone', 'kuvera', 'coin', 'mutual fund', 'mf ', 'sip', 'nps',
    'ppf', 'smallcase', 'indmoney', 'paytm money', 'etmoney', 'icici direct', 'hdfc securities', 'clearing corp', 'iccl', 'nsccl',
    'bse ltd', 'nse', 'sarwa', 'interactive brokers', 'ibkr', 'baraka', 'etoro', 'stake', 'dfm', 'adx']],
  ['EMI & Loans', ['emi', 'loan', 'loans', 'finance', 'nbad loans', 'auto loan', 'personal loan', 'bajaj finance', 'bajaj finserv', 'home credit', 'nach', 'ecs', 'cred emi', 'lazypay',
    'simpl', 'zestmoney']],
  ['Insurance', ['lic', 'insurance', 'policy', 'policybazaar', 'acko', 'digit', 'hdfc life', 'icici pru', 'max life',
    'star health', 'care health', 'niva bupa', 'tata aig', 'sbi life', 'axa', 'gig', 'orient', 'oman insurance', 'sukoon', 'daman', 'tokio marine']],
  ['Credit Card Bill', ['credit card payment', 'cc payment', 'card payment', 'card bill', 'cred club', 'cred', 'billdesk cc',
    'payment received towards your card', 'payment towards card']],
  ['Personal Care', ['salon', 'spa', 'parlour', 'parlor', 'barber', 'grooming', 'naturals', 'lakme', 'looks salon', 'barbershop', 'tips & toes', 'nstyle', 'bloomingdale']],
  ['Gifts & Donations', ['donation', 'charity', 'temple', 'church', 'mosque', 'gurudwara', 'trust', 'foundation', 'ngo',
    'giveindia', 'ketto', 'milaap', 'gift']]
];

var BANKS = [
  ['Emirates NBD', /emirates ?nbd|\benbd\b/i], ['Emirates Islamic', /emirates islamic/i], ['ADCB', /\badcb\b|abu dhabi commercial/i],
  ['FAB', /\bfab\b|first abu dhabi/i], ['Mashreq', /mashreq/i], ['Dubai Islamic Bank', /\bdib\b|dubai islamic/i],
  ['RAKBANK', /rak ?bank/i], ['CBD', /\bcbd\b|commercial bank of dubai/i], ['ADIB', /\badib\b|abu dhabi islamic/i],
  ['Liv', /\bliv\b/i], ['Wio', /\bwio\b/i], ['Ajman Bank', /ajman bank/i], ['NBF', /\bnbf\b|national bank of fujairah/i],
  ['Sharjah Islamic Bank', /sharjah islamic|\bsib\b/i], ['CBI', /\bcbi\b|commercial bank international/i], ['Al Hilal', /al hilal/i],
  ['Emirates NBD', /\benbd\b/i],
  ['HDFC Bank', /hdfc/i], ['ICICI Bank', /icici/i], ['SBI', /\bsbi\b|state bank/i], ['Axis Bank', /axis/i],
  ['Kotak', /kotak/i], ['Yes Bank', /yes ?bank/i], ['IDFC First', /idfc/i], ['IndusInd', /indusind/i],
  ['Federal Bank', /federal/i], ['AU Bank', /\bau (small finance )?bank|aubank/i], ['RBL Bank', /\brbl\b/i],
  ['Bank of Baroda', /bank of baroda|\bbob\b/i], ['PNB', /\bpnb\b|punjab national/i], ['Canara Bank', /canara/i],
  ['Union Bank', /union bank/i], ['Indian Bank', /indian bank/i], ['IDBI', /\bidbi\b/i], ['Bank of India', /bank of india/i],
  ['Standard Chartered', /standard chartered|\bsc bank\b/i], ['HSBC', /hsbc/i], ['Citi', /\bciti/i],
  ['American Express', /amex|american express/i], ['OneCard', /onecard/i], ['Slice', /\bslice\b/i],
  ['Paytm', /paytm/i], ['Jupiter', /jupiter/i], ['Fi', /\bfi money\b|federal.*fi\b/i], ['AmazonPay', /amazon ?pay/i]
];

var GMAIL_DEFAULT_SENDERS = ['emiratesnbd.com', 'emiratesislamic.ae', 'adcb.com', 'bankfab.com', 'mashreq.com',
  'mashreqbank.com', 'dib.ae', 'rakbank.ae', 'cbd.ae', 'adib.ae', 'hsbc.ae', 'citibank.ae', 'liv.me', 'wio.io', 'ajmanbank.ae',
  'nbf.ae', 'sib.ae', 'cbi.ae', 'alhilalbank.ae', 'mashreqneo.com', 'careem.com', 'hdfcbank.net', 'hdfcbank.com', 'icicibank.com', 'sbi.co.in', 'axisbank.com', 'kotak.com',
  'yesbank.in', 'idfcfirstbank.com', 'indusind.com', 'federalbank.co.in', 'aubank.in', 'rblbank.com', 'bankofbaroda.co.in',
  'bankofbaroda.com', 'pnb.co.in', 'canarabank.com', 'unionbankofindia.co.in', 'indianbank.in', 'idbibank.co.in',
  'sc.com', 'hsbc.co.in', 'americanexpress.com', 'aexp.com', 'citibank.co.in', 'getonecard.app', 'sliceit.com',
  'paytm.com', 'paytmbank.com', 'jupiter.money', 'fi.money', 'bankofindia.co.in'];

// ----------------------------------------------------------------------------
// Setup
// ----------------------------------------------------------------------------

/** Run once from the editor. Creates sheets, the secret key and the hourly Gmail scan. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Open this script from inside a Google Sheet (Extensions → Apps Script).');
  var props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', ss.getId());
  if (!props.getProperty('API_KEY')) {
    props.setProperty('API_KEY', Utilities.getUuid().replace(/-/g, '').slice(0, 24));
  }
  ensureSheet_(ss, SHEET_TX, TX_HEADERS);
  ensureSheet_(ss, SHEET_RULES, ['merchant', 'category']);
  ensureSheet_(ss, SHEET_REVIEW, ['date', 'source', 'text', 'msgId']);
  ensureSheet_(ss, SHEET_SETTINGS, ['key', 'value']);

  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'scanGmailRecent') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('scanGmailRecent').timeBased().everyHours(1).create();

  // Touch Gmail so authorization covers it now.
  GmailApp.search('newer_than:1d', 0, 1);

  Logger.log('==============================================');
  Logger.log('Setup done. Your SECRET KEY is:  ' + props.getProperty('API_KEY'));
  Logger.log('Next: Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).');
  Logger.log('Then run importGmailHistory() to load past months from Gmail (optional).');
  Logger.log('==============================================');
}

/** Show the key again if you lose it. */
function showKey() {
  Logger.log('SECRET KEY: ' + PropertiesService.getScriptProperties().getProperty('API_KEY'));
}

/** Make a brand-new key (old phones/shortcuts stop working until updated). */
function rotateKey() {
  var k = Utilities.getUuid().replace(/-/g, '').slice(0, 24);
  PropertiesService.getScriptProperties().setProperty('API_KEY', k);
  Logger.log('NEW SECRET KEY: ' + k);
}

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function ss_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

// ----------------------------------------------------------------------------
// Web API (all calls are POST with a JSON body; GET returns a health check)
// ----------------------------------------------------------------------------

function doGet() {
  return json_({ ok: true, app: 'sms-expense-tracker', hint: 'Use POST with your key.' });
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    // Shortcuts can also send form fields
    body = (e && e.parameter) || {};
  }
  // The key and action can also come in the link itself (?key=…&action=sms), so the iPhone Shortcut
  // only needs the SMS text in its body. Values are trimmed so a stray space doesn't break it.
  var q = (e && e.parameter) || {};
  if (typeof body !== 'object' || body === null) body = {};
  if (!body.key && q.key) body.key = q.key;
  if (!body.action && q.action) body.action = q.action;
  if (!body.text && !body.message && q.text) body.text = q.text;
  var key = PropertiesService.getScriptProperties().getProperty('API_KEY');
  if (!key || String(body.key || '').trim() !== key) return json_({ ok: false, error: 'Wrong or missing key' });
  ensureTxHeaders_();

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    switch (body.action || 'sms') {
      case 'sms': return json_(handleSms_(body));
      case 'list': return json_(listAll_());
      case 'update': return json_(updateTx_(body));
      case 'add': return json_(addManual_(body));
      case 'delete': return json_(deleteTx_(body.id));
      case 'setBudgets': return json_(setSetting_('budgets', JSON.stringify(body.budgets || {})));
      case 'dismissReview': return json_(dismissReview_(body.row));
      case 'clearReview': return json_(clearReview_());
      case 'redoGmailImport': redoGmailImport_(body.months); return json_(listAll_());
      case 'reviewToTx': return json_(reviewToTx_(body));
      case 'scanGmail': scanGmailRecent(); return json_(listAll_());
      case 'startGmailImport': return json_(startGmailImport_(body.months));
      case 'setHomeCurrency': _homeCur = null; return json_(setSetting_('homeCurrency', String(body.currency || DEFAULT_HOME_CURRENCY).toUpperCase()));
      case 'ping': return json_({ ok: true });
      default: return json_({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// ----------------------------------------------------------------------------
// SMS intake
// ----------------------------------------------------------------------------

function handleSms_(body) {
  var raw = body.text || body.message || body.content || body.body || body.sms || body.input || '';
  // iOS can send the message as an object or a list; take whatever text is in it
  if (typeof raw === 'object') raw = flattenText_(raw);
  // If the Shortcut field has another name (or none), use any other value that was sent
  if (!String(raw).trim()) {
    raw = Object.keys(body).filter(function (k) { return ['key', 'action', 'date', 'sender'].indexOf(k) < 0; })
      .map(function (k) { return flattenText_(body[k]); }).join(' ');
  }
  var text = String(raw).trim();
  if (!text) {
    var seen = Object.keys(body).filter(function (k) { return k !== 'key'; }).map(function (k) {
      return k + '=' + JSON.stringify(body[k]).slice(0, 60);
    }).join(', ');
    logSms_('(empty) Phone sent: ' + (seen || 'nothing besides the key'), 'error', 'No SMS text received');
    return { ok: false, error: 'No text' };
  }
  var when = body.date ? new Date(body.date) : new Date();
  if (isNaN(when.getTime())) when = new Date();
  var res;
  try {
    res = recordText_(text, when, 'SMS', String(body.sender || ''), '');
  } catch (err) {
    logSms_(text, 'error', String(err && err.message || err));
    throw err;
  }
  var t = res.tx;
  logSms_(text, res.status, t ? (t.currency || '') + ' ' + t.amount + ' ' + (t.merchant || '') : '');
  return { ok: true, result: res.status, tx: t || null };
}

function flattenText_(v) {
  if (v == null) return '';
  if (typeof v !== 'object') return String(v);
  if (Array.isArray(v)) return v.map(flattenText_).join(' ');
  return Object.keys(v).map(function (k) { return flattenText_(v[k]); }).join(' ');
}

/** Every SMS the phone sends is written to the "SMS Log" tab, so you can see that it arrived and what happened to it. */
function logSms_(text, result, detail) {
  try {
    var ss = ss_();
    var sh = ss.getSheetByName(SHEET_SMSLOG) || ensureSheet_(ss, SHEET_SMSLOG, ['received', 'result', 'detail', 'text']);
    if (sh.getLastRow() === 0) sh.appendRow(['received', 'result', 'detail', 'text']);
    sh.appendRow([new Date(), result, detail || '', String(text).slice(0, 500)]);
    if (sh.getLastRow() > 600) sh.deleteRows(2, 100);
  } catch (e) {}
}

function readSmsLog_(n) {
  var sh = ss_().getSheetByName(SHEET_SMSLOG);
  if (!sh || sh.getLastRow() < 2) return [];
  var count = Math.min(n, sh.getLastRow() - 1);
  return sh.getRange(sh.getLastRow() - count + 1, 1, count, 4).getValues().reverse().map(function (r) {
    return { date: r[0] instanceof Date ? r[0].toISOString() : String(r[0]), result: r[1], detail: r[2], text: String(r[3]).slice(0, 160) };
  });
}

/**
 * Parse and store one message. Returns {status: 'added'|'duplicate'|'review'|'ignored', tx}
 */
function recordText_(text, when, source, sender, msgId, cache) {
  var parsed = parseTransaction(text, sender);
  if (!parsed) {
    if (looksFinancial_(text) && (source !== 'Email' || looksLikeAlert_(text))) {
      ss_().getSheetByName(SHEET_REVIEW).appendRow([when, source, text.slice(0, 1000), msgId || '']);
      return { status: 'review' };
    }
    return { status: 'ignored' };
  }
  var sh = ss_().getSheetByName(SHEET_TX);
  var rows = cache ? cache.rows : readTx_(sh);
  var dup = findDuplicate_(rows, parsed, when, msgId);
  if (dup) return { status: 'duplicate', tx: dup };

  var rules = cache ? cache.rules : readRules_();
  var myNames = cache && cache.myNames ? cache.myNames : readMyNames_();
  var own = isOwnName_(parsed.merchant, myNames);
  var tx = {
    id: Utilities.getUuid().slice(0, 8) + when.getTime().toString(36),
    date: when,
    type: parsed.type,
    amount: parsed.amount,
    merchant: parsed.merchant,
    category: own ? 'Own Transfer' : categorize(parsed, rules),
    mode: parsed.mode,
    bank: parsed.bank,
    account: parsed.account,
    ref: parsed.ref,
    source: source,
    ignored: own,
    note: '',
    raw: text.slice(0, 1000),
    msgId: msgId || '',
    currency: parsed.currency || homeCurrency_()
  };
  // Money leaving one of your accounts and arriving in another (same amount within 2 days)
  // is a move between your own accounts, not spending or income.
  var pair = findOwnTransferPair_(rows, tx, own);
  if (pair) {
    tx.category = 'Own Transfer'; tx.ignored = true;
    if (pair.category !== 'Own Transfer' || !isTrue_(pair.ignored)) {
      sh.getRange(pair._row, TX_HEADERS.indexOf('category') + 1).setValue('Own Transfer');
      sh.getRange(pair._row, TX_HEADERS.indexOf('ignored') + 1).setValue(true);
      pair.category = 'Own Transfer'; pair.ignored = true;
    }
  }
  sh.appendRow(TX_HEADERS.map(function (h) { return tx[h]; }));
  tx._row = sh.getLastRow();
  rows.push(tx);
  return { status: 'added', tx: serializeTx_(tx) };
}

function isTrue_(v) { return v === true || v === 'TRUE' || v === 'true'; }

function findOwnTransferPair_(rows, tx, own) {
  var t = new Date(tx.date).getTime();
  for (var i = rows.length - 1; i >= 0; i--) {
    var r = rows[i];
    if (!r._row || r.type === tx.type || Number(r.amount) !== Number(tx.amount)) continue;
    if ((r.currency || tx.currency) !== tx.currency) continue;
    if (Math.abs(new Date(r.date).getTime() - t) > 2 * 24 * 3600 * 1000) continue;
    if (r.source === 'Manual') continue;
    // Pair only when one side is already known to be an own-account move, or both look like transfers.
    var otherOwn = r.category === 'Own Transfer';
    var bothTransfers = /transfer|ipp|aani|own account/i.test(String(r.raw) + ' ' + String(tx.raw));
    var differentBanks = r.bank && tx.bank && r.bank !== tx.bank;
    if (own || otherOwn || (bothTransfers && differentBanks && Number(tx.amount) >= 500)) return r;
  }
  return null;
}

/** Your own name(s), learned from bank email greetings ("Hi …", "Dear …"), stored in the Settings sheet. */
function readMyNames_() {
  return (getSetting_('myNames') || '').toLowerCase().split(/[,\s]+/).filter(function (w) { return w.length >= 3; });
}

function learnMyName_(text, cache) {
  var m = /\b(?:hi|dear|hello)\s+(?:mr\.?|ms\.?|mrs\.?|dr\.?)?\s*([A-Za-z]+(?:\s+[A-Za-z]+){1,5})\s*,/i.exec(text);
  if (!m) return;
  var words = m[1].toLowerCase().split(/\s+/).filter(function (w) {
    return w.length >= 3 && !/^(customer|valued|client|member|sir|madam|cardholder|user|team)$/.test(w);
  });
  if (words.length < 2) return;
  var have = cache.myNames || readMyNames_();
  var added = words.filter(function (w) { return have.indexOf(w) < 0; });
  if (!added.length) return;
  cache.myNames = have.concat(added);
  setSettingRaw_('myNames', cache.myNames.join(' '));
}

function isOwnName_(merchant, myNames) {
  if (!myNames || !myNames.length || !merchant) return false;
  var words = String(merchant).toLowerCase().split(/[^a-z]+/).filter(function (w) { return w.length >= 3; });
  var hits = words.filter(function (w) { return myNames.indexOf(w) >= 0; }).length;
  return hits >= 2 || (hits >= 1 && words.length === 1 && myNames.indexOf(words[0]) >= 0 && words[0].length >= 5);
}

/** Emails only go to Review when they read like an alert about one transaction, not marketing. */
function looksLikeAlert_(text) {
  var t = String(text).toLowerCase();
  if (/(wasn'?t successful|unsuccessful|failed|saving(s)? space|reopened)/.test(t)) return false;
  if (/\b(win|earn|offer|offers|cashback|campaign|apply now|save up to|get aed|rewards?|exclusive|discount|% off|sale|newsletter|webinar|terms and conditions|interest rate|profit rate)\b/.test(t)) return false;
  return /(is debited|was debited|has been debited|is credited|was credited|has been credited|debited (with|for|by)|credited (with|for|by)|was used|purchase of|transaction (alert|notification)|payment of .{0,40}(received|made)|transfer (is|was|has been) (successful|processed)|refund)/.test(t);
}

function looksFinancial_(text) {
  return /(debit|credit|spent|withdrawn|paid|sent|received|txn|transaction)/i.test(text) &&
    new RegExp('(' + CUR_WORDS + ')\\s*\\d|\\d\\s*(' + CUR_WORDS + ')\\b', 'i').test(text) && !/\botp\b|one time password|verification code/i.test(text);
}

// ----------------------------------------------------------------------------
// Parser — Indian bank SMS / alert email formats
// ----------------------------------------------------------------------------

function parseTransaction(text, sender) {
  var t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  var low = t.toLowerCase();

  // Not transactions
  if (/\botp\b|one[- ]time password|verification code|\bcode is\b|\bpin is\b/.test(low)) return null;
  // Moves inside your own savings / deposits are not spending
  if (/saving(s)? space|fixed saving|savings pot|term deposit (opened|booked|matured|renewed)|fixed deposit (opened|booked|matured|renewed)|has been reopened|beneficiary (has been )?(successfully )?added|closure request|card (has been )?(activated|blocked|closed)/.test(low)) return null;
  if (/wasn'?t successful|was not successful|transfer (request )?(has )?failed|credited back to your account as/.test(low)) return null;
  if (/cashback (of )?up ?to|\bearn\b|\bwin\b|campaign|rewarding|noon credits|bonus|offer|\bt ?& ?c'?s? apply|terms (and|&) conditions apply|\benjoy\b|\d+% (off|cashback|discount)|click here|https?:\/\/|www\./.test(low) && !/(debited|credited|spent|used for|purchase of|withdrawn|deducted)/.test(low)) return null;
  if (/will be (debited|charged|deducted)|is due|due date|min(imum)?\.? amt|minimum amount|amount due|total due|has requested|collect request|requested money|request of|e-?statement|statement (for|of|is)|pre-?approved|eligible for|apply now|get (a |an )?(loan|credit)|offer|cashback of up to|win |reward points? (balance|earned)|mandate (created|registered|set up)|auto ?pay (set|registered|created)|declined|failed|unsuccessful|could not be|reversed due to|insufficient/.test(low)) {
    // "reversal / refund" credits are handled below; declined / failed are skipped
    if (!/refund|reversal|reversed/.test(low) || /declined|failed|unsuccessful|could not be|insufficient/.test(low)) return null;
  }

  // Debit / credit keyword (first one wins)
  var debitRe = /\b(transfer (?:request )?(?:has been |was |is )?(?:processed|successful|initiated)|your transfer is successful|local transfer|money transfer|repayment of|repayment done|debited|debit(?:ed)? (?:of|for|by|with)|spent|sent|paid|withdrawn|withdrawal|purchase|deducted|charged|dr\b|transferred to|payment of|txn of|used (?:at|for))/i;
  var creditRe = /\b(credited|credit(?:ed)? (?:of|for|by|with)|received|deposited|refund(?:ed)?|reversal|reversed|cr\b(?![. ]*(card|limit|lmt|crd))|added to)/i;
  var dm = debitRe.exec(t), cm = creditRe.exec(t);
  // "Transaction of AED 50 on your card" is a debit unless the message says credited
  if (!dm) { var weak = /\b(transaction of|trx of|txn of|amount of)\b/i.exec(t); if (weak && !cm) dm = weak; }
  if (!dm && !cm) return null;
  var type;
  if (dm && cm) type = dm.index <= cm.index ? 'debit' : 'credit';
  else type = dm ? 'debit' : 'credit';
  // "Your card ... payment of Rs X received" -> credit to card = card bill payment, treat as credit
  var cardPayment = /credit repayment|repayment done|card repayment|payment of .{0,40}towards your credit card|card bill payment|(payment|paid).{0,60}(received|credited).{0,40}\bcard\b|\bcard\b.{0,40}payment.{0,40}(received|credited)|thank you for (the |your )?payment.{0,60}\bcard\b|received towards your .{0,20}card/i.test(t);
  if (cardPayment) type = 'credit';

  // Amount
  var am = pickAmount_(t);
  if (!am || !am.amount || am.amount <= 0) return null;
  var amount = am.amount;

  var parsed = {
    type: type,
    amount: amount,
    merchant: extractMerchant_(t, type),
    mode: detectMode_(t),
    bank: detectBank_(t + ' ' + (sender || '')),
    account: extractAccount_(t),
    ref: extractRef_(t),
    refund: /refund|reversal|reversed|cashback/i.test(t),
    currency: am.currency || '',
    transfer: /\btransfer|\btrf\b|\bremittance|\bsent to\b/i.test(t)
  };
  if (type === 'credit' && /\bsalary\b/i.test(t)) parsed.merchant = 'Salary';
  if (/\b(amazon|amzn)[\s._-]*now\b/i.test(t)) parsed.amazonNow = true;  // Amazon's quick grocery delivery
  if (parsed.merchant === 'Unknown' || parsed.merchant === 'Credit') {
    var b = BRAND_FALLBACK.filter(function (w) { return new RegExp('\\b' + w + '\\b', 'i').test(t); })[0];
    if (b) parsed.merchant = b.length <= 4 ? b.toUpperCase() : b.charAt(0).toUpperCase() + b.slice(1);
  }
  if (cardPayment) { parsed.merchant = 'Card Payment'; parsed.cardPayment = true; }
  if (parsed.mode === 'ATM' && type === 'debit') parsed.merchant = 'ATM Withdrawal';
  if (parsed.merchant === 'Unknown' && parsed.mode === 'Auto-debit') parsed.merchant = 'Auto-debit';
  return parsed;
}

var BRAND_FALLBACK = ['salik', 'dewa', 'sewa', 'addc', 'fewa', 'etisalat', 'careem', 'talabat', 'deliveroo', 'noon', 'amazon now', 'amazon',
  'enoc', 'adnoc', 'emarat', 'nol', 'rta', 'carrefour', 'lulu', 'swiggy', 'zomato', 'uber', 'netflix', 'spotify', 'parkin', 'empower'];

/** Returns {amount, currency} — the first amount that is not a balance / limit. */
function pickAmount_(t) {
  var pre = new RegExp('(?:^|[^a-z])(' + CUR_WORDS + '|mrp)\\s*:?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,3})?)', 'gi');
  var post = new RegExp('([0-9][0-9,]*(?:\\.[0-9]{1,3})?)\\s*(' + CUR_WORDS + ')(?![a-z])', 'gi');
  var found = [], m;
  while ((m = pre.exec(t)) !== null) found.push({ idx: m.index, amount: m[2], cur: m[1] });
  while ((m = post.exec(t)) !== null) found.push({ idx: m.index, amount: m[1], cur: m[2] });
  found.sort(function (a, b) { return a.idx - b.idx; });
  for (var i = 0; i < found.length; i++) {
    var f = found[i];
    var before = t.slice(Math.max(0, f.idx - 24), f.idx + 1).toLowerCase();
    if (/(avl|avail|available|\bbal\b|\bbal\.|balance|limit|lmt|outstanding|total due|min(imum)? (amt|amount|due)|up ?to)[^0-9]*$/.test(before)) continue;
    var v = parseFloat(String(f.amount).replace(/,/g, ''));
    if (!(v > 0)) continue;
    return { amount: v, currency: f.cur.toLowerCase() === 'mrp' ? '' : normCurrency_(f.cur) };
  }
  // SBI style: "debited by 120.0" / "credited by 500" (no currency word)
  var m2 = /(?:debited|credited|withdrawn|spent|paid|sent)\s*(?:by|for|of|with)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/i.exec(t);
  if (m2) return { amount: parseFloat(m2[1].replace(/,/g, '')), currency: '' };
  return null;
}

function extractMerchant_(t, type) {
  var pats = [
    /credited with .{0,30}?\bfor\s+([A-Za-z][A-Za-z ]{2,40}?)(?=\s*\(|[.,;]|$)/i,
    /reference id\s+([a-z][a-z.' ]{2,40}?)\s+[0-9x]{4,}/i,
    /\bbeneficiary(?: name)?\s*:?\s+([A-Za-z][A-Za-z.' ]{2,40}?)(?=\s+(?:account|iban|a\/c|ref|amount|on|\d)\b|[.,;:|]|$)/i,
    /UPI\/(?:P2M|P2A|DR|CR|MOB|PAY|COLLECT)?\/?\d{6,}\/([^\/\n]{2,40}?)(?=\s+(?:not|on|ref|avl|bal|call)\b|\/|[.,;]|$)/i,
    /;\s*([A-Za-z0-9&.' \-]{2,40}?)\s+credited\b/i,
    /\bVPA\s+([a-z0-9.\-_]+@[a-z0-9]+)(?:\s+([A-Z][A-Z0-9&.' ]{1,30}?)(?=\s+on\b|[.,;]|$))?/,
    /\bVPA\s+([a-z0-9.\-_]+@[a-z0-9]+)/i,
    /\bto\s+VPA\s+([a-z0-9.\-_]+@[a-z0-9]+)/i,
    /\btrf to\s+([A-Za-z0-9&.' \-]{2,40}?)(?=\s+(?:ref|refno|on|upi|not)\b|[.,;]|$)/i,
    /\bat\s+([A-Za-z0-9&.'*@_\- ]{2,40}?)(?=\s+(?:on|via|ref|txn|using|with|for|is|was|avl|available|card|\d{1,2}[-\/])\b|[.,;:]|$)/i,
    /\b(?:sent|paid|transferred|payment)\b.{0,40}?\bto\s+([A-Za-z0-9&.'@_\- ]{2,40}?)(?=\s+(?:on|via|ref|upi|from|a\/c|ac|not|using|\d{1,2}[-\/])\b|[.,;:]|$)/i,
    /\bto\s+([A-Za-z0-9&.'@_\- ]{2,40}?)(?=\s+(?:on|via|ref|upi|not|using|\d{1,2}[-\/])\b|[.,;:]|$)/i,
    /\bfor\s+(?!(?:AED|USD|EUR|GBP|INR|RS|SAR)\b)([A-Z][A-Z0-9&.'\- ]{2,40}?)(?=\s+(?:on|account|acct|a\/c|ref)\b|[.,;]|$)/,
    /\btowards\s+([A-Za-z0-9&.'@_\- ]{2,40}?)(?=\s+(?:on|via|ref|upi|not)\b|[.,;:]|$)/i,
    /\bInfo:?\s*([A-Za-z0-9&.'@_\-\/ ]{2,40}?)(?=[.,;]|\s+(?:avl|bal|ref)|$)/i,
    /\b(?:from|by)\s+([A-Za-z0-9&.'@_\- ]{2,40}?)(?=\s+(?:on|via|ref|upi|not|a\/c|has|have|is|was|were|into|to|for|\d{1,2}[-\/]|\d{1,2}[-\/])\b|[.,;:]|$)/i
  ];
  for (var i = 0; i < pats.length; i++) {
    var m = pats[i].exec(t);
    if (!m) continue;
    var v = (m[2] || m[1] || '').trim();
    v = v.replace(/^(neft|imps|rtgs|upi|ach|nach)\s*(from|-|\/|:)?\s*/i, '');
    if (/@/.test(v)) v = v.split('@')[0].replace(/[._\-]+/g, ' ').replace(/\d{6,}/g, '').trim() || v;
    v = cleanMerchant_(v);
    if (!v || !/[a-z]{2}/i.test(v)) continue;
    if (/^(your|you|a\/?c|ac|account|card|bank|the|us|beneficiary|si|ref|nach|ecs|mandate|xx+\d*|\*+\d*|\d+)$/i.test(v)) continue;
    if (/^(your )?(a\/?c|account|card)\b/i.test(v)) continue;
    if (/online banking|mobile banking|mobile app|details|customer care|call us/i.test(v)) continue;
    if (/hdfc bank|icici bank|sbi|axis bank|kotak/i.test(v) && v.split(' ').length <= 3 && i >= 4) continue;
    return v;
  }
  return type === 'credit' ? 'Credit' : 'Unknown';
}

function cleanMerchant_(v) {
  v = String(v || '')
    .replace(/\b(pvt|private|ltd|limited|llp|inc|india|technologies|retail|services|solutions|l\.?l\.?c|fze|fzco|fz|trading|est)\b\.?/gi, ' ')
    .replace(/([\s\-]+(dubai|abu dhabi|sharjah|ajman|al ain|fujairah|rak|ae|are|uae))+\s*$/i, '')
    .replace(/\s+\d{2,6}$/, '')
    .replace(/[*#]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s.\-:]+|[\s.\-:]+$/g, '')
    .trim();
  if (v.length < 2) return '';
  if (v === v.toUpperCase() || v === v.toLowerCase()) {
    v = v.toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
  }
  return v.slice(0, 40);
}

function detectMode_(t) {
  if (/\bupi\b|\bvpa\b|@ok|@ybl|@paytm|@axl|@ibl|@apl/i.test(t)) return 'UPI';
  if (/\batm\b|withdrawn|cash withdrawal/i.test(t)) return 'ATM';
  if (/\bsalik\b/i.test(t)) return 'Salik';
  if (/credit card|\bcc\b|cr\.? ?card/i.test(t)) return 'Credit Card';
  if (/debit card|\bdc\b/i.test(t)) return 'Debit Card';
  if (/\bcard\b/i.test(t)) return 'Card';
  if (/\bneft\b/i.test(t)) return 'NEFT';
  if (/\bimps\b/i.test(t)) return 'IMPS';
  if (/\brtgs\b/i.test(t)) return 'RTGS';
  if (/\bnach\b|\becs\b|auto ?debit|si\b|standing instruction/i.test(t)) return 'Auto-debit';
  return 'Bank';
}

function detectBank_(t) {
  for (var i = 0; i < BANKS.length; i++) if (BANKS[i][1].test(t)) return BANKS[i][0];
  return '';
}

function extractAccount_(t) {
  var m = /(?:a\/c|ac|acct|account|card|a\/c no\.?)\s*(?:no\.?|number|ending(?: with)?|ending in)?\s*[:.]?\s*[x*#.]*\s*(\d{3,6})\b/i.exec(t);
  if (m) return m[1].slice(-4);
  m = /\b[xX*]{2,}(\d{3,6})\b/.exec(t);
  return m ? m[1].slice(-4) : '';
}

function extractRef_(t) {
  var m = /(?:upi ref(?:erence)?(?: no)?|ref(?:erence)?(?:\s*no)?|refno|utr(?:\s*no)?|txn(?:\s*id| no)?|rrn|transaction id)\s*[:.#-]?\s*([a-z0-9]{6,})/i.exec(t);
  if (m && /\d/.test(m[1])) return m[1];
  m = /UPI(?:\/(?:[A-Z0-9]+\/)?|\s*:\s*)(\d{9,})/i.exec(t);
  return m ? m[1] : '';
}

// ----------------------------------------------------------------------------
// Categorization
// ----------------------------------------------------------------------------

function categorize(parsed, rules) {
  var m = (parsed.merchant || '').toLowerCase();
  if (rules && rules[m]) return rules[m];
  if (parsed.cardPayment) return 'Credit Card Bill';
  if (parsed.type !== 'credit' && (parsed.amazonNow || /\b(amazon|amzn)[\s._-]*now\b|\bnoon[\s._-]*minutes\b/.test(m))) return 'Groceries';
  if (parsed.type === 'credit') {
    if (parsed.refund) return 'Refund';
    return 'Income';
  }
  if (parsed.mode === 'ATM') return 'Cash Withdrawal';
  var hay = ' ' + m + ' ';
  for (var i = 0; i < CATEGORY_KEYWORDS.length; i++) {
    var words = CATEGORY_KEYWORDS[i][1];
    for (var j = 0; j < words.length; j++) {
      var w = words[j];
      if (w.length <= 4) {
        if (new RegExp('(^|[^a-z])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z]|$)').test(hay)) return CATEGORY_KEYWORDS[i][0];
      } else if (hay.indexOf(w) >= 0) return CATEGORY_KEYWORDS[i][0];
    }
  }
  if (parsed.transfer || parsed.mode === 'UPI' || parsed.mode === 'IMPS' || parsed.mode === 'NEFT' || parsed.mode === 'RTGS') return 'Transfers';
  return 'Other';
}

function readRules_() {
  var sh = ss_().getSheetByName(SHEET_RULES);
  var out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
    if (r[0]) out[String(r[0]).toLowerCase()] = r[1];
  });
  return out;
}

function saveRule_(merchant, category) {
  var sh = ss_().getSheetByName(SHEET_RULES);
  var key = String(merchant || '').toLowerCase();
  if (!key) return;
  var n = sh.getLastRow();
  if (n >= 2) {
    var vals = sh.getRange(2, 1, n - 1, 1).getValues();
    for (var i = 0; i < vals.length; i++) {
      if (String(vals[i][0]).toLowerCase() === key) { sh.getRange(i + 2, 2).setValue(category); return; }
    }
  }
  sh.appendRow([key, category]);
}

// ----------------------------------------------------------------------------
// Storage helpers
// ----------------------------------------------------------------------------

function readTx_(sh) {
  sh = sh || ss_().getSheetByName(SHEET_TX);
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, TX_HEADERS.length).getValues().map(function (r, i) {
    var o = { _row: i + 2 };
    TX_HEADERS.forEach(function (h, j) { o[h] = r[j]; });
    return o;
  });
}

function findDuplicate_(rows, p, when, msgId) {
  var t = when.getTime();
  for (var i = rows.length - 1; i >= 0; i--) {
    var r = rows[i];
    if (msgId && r.msgId === msgId) return serializeTx_(r);
    if (Number(r.amount) !== p.amount || r.type !== p.type) continue;
    if (p.ref && r.ref && String(r.ref) === String(p.ref)) return serializeTx_(r);
    var rt = new Date(r.date).getTime();
    if (r.source === 'Manual') continue;
    if (p.currency && r.currency && p.currency !== r.currency) continue;
    if (p.ref && r.ref) continue; // both have refs and they differ
    if (Math.abs(rt - t) > 20 * 60 * 1000) continue;
    var bothAcct = p.account && r.account;
    if (bothAcct && String(r.account) === String(p.account)) return serializeTx_(r);
    if (!bothAcct && String(r.merchant || '').toLowerCase() === String(p.merchant || '').toLowerCase()) return serializeTx_(r);
  }
  return null;
}

function serializeTx_(r) {
  var o = {};
  TX_HEADERS.forEach(function (h) {
    if (h === 'raw' || h === 'msgId') return;
    var v = r[h];
    if (v instanceof Date) v = v.toISOString();
    o[h] = v;
  });
  o.amount = Number(o.amount) || 0;
  o.currency = o.currency || homeCurrency_();
  o.ignored = o.ignored === true || o.ignored === 'TRUE' || o.ignored === 'true';
  o.raw = String(r.raw || '').slice(0, 400);
  return o;
}

function listAll_() {
  var ss = ss_();
  var tx = readTx_(ss.getSheetByName(SHEET_TX)).map(serializeTx_);
  var rev = ss.getSheetByName(SHEET_REVIEW);
  var review = [];
  if (rev && rev.getLastRow() >= 2) {
    review = rev.getRange(2, 1, rev.getLastRow() - 1, 3).getValues().map(function (r, i) {
      return { row: i + 2, date: r[0] instanceof Date ? r[0].toISOString() : String(r[0]), source: r[1], text: r[2] };
    }).filter(function (r) { return r.text; });
  }
  var budgets = {};
  try { budgets = JSON.parse(getSetting_('budgets') || '{}'); } catch (e) {}
  var props = PropertiesService.getScriptProperties();
  return {
    ok: true,
    transactions: tx,
    review: review,
    budgets: budgets,
    categories: CATEGORIES,
    homeCurrency: homeCurrency_(),
    lastGmailScan: props.getProperty('LAST_GMAIL_SCAN') || '',
    gmailImport: props.getProperty('IMPORT_STATE') || '',
    smsLog: readSmsLog_(15)
  };
}

function updateTx_(body) {
  var sh = ss_().getSheetByName(SHEET_TX);
  var rows = readTx_(sh);
  var target = null;
  rows.forEach(function (r) { if (r.id === body.id) target = r; });
  if (!target) return { ok: false, error: 'Not found' };
  var fields = body.fields || {};
  ['category', 'merchant', 'note', 'ignored', 'type', 'amount'].forEach(function (f) {
    if (fields.hasOwnProperty(f)) {
      var col = TX_HEADERS.indexOf(f) + 1;
      var v = f === 'amount' ? Number(fields[f]) : (f === 'ignored' ? !!fields[f] : fields[f]);
      sh.getRange(target._row, col).setValue(v);
      target[f] = v;
    }
  });
  var changed = 1;
  if (fields.category && body.remember) {
    saveRule_(target.merchant, fields.category);
    var key = String(target.merchant).toLowerCase();
    var col = TX_HEADERS.indexOf('category') + 1;
    rows.forEach(function (r) {
      if (r.id !== target.id && String(r.merchant).toLowerCase() === key && r.category !== fields.category) {
        sh.getRange(r._row, col).setValue(fields.category);
        changed++;
      }
    });
  }
  var out = listAll_();
  out.changed = changed;
  return out;
}

function addManual_(body) {
  var when = body.date ? new Date(body.date) : new Date();
  var tx = {
    id: Utilities.getUuid().slice(0, 8) + when.getTime().toString(36),
    date: when, type: body.type === 'credit' ? 'credit' : 'debit', amount: Number(body.amount) || 0,
    merchant: cleanMerchant_(body.merchant || 'Cash') || 'Cash', category: body.category || 'Other',
    mode: body.mode || 'Cash', bank: '', account: '', ref: '', source: 'Manual', ignored: false,
    note: body.note || '', raw: '', msgId: '', currency: body.currency || homeCurrency_()
  };
  if (!tx.amount) return { ok: false, error: 'Amount required' };
  ss_().getSheetByName(SHEET_TX).appendRow(TX_HEADERS.map(function (h) { return tx[h]; }));
  return listAll_();
}

function deleteTx_(id) {
  var sh = ss_().getSheetByName(SHEET_TX);
  var rows = readTx_(sh);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].id === id) { sh.deleteRow(rows[i]._row); break; }
  }
  return listAll_();
}

function dismissReview_(row) {
  var sh = ss_().getSheetByName(SHEET_REVIEW);
  row = Number(row);
  if (row >= 2 && row <= sh.getLastRow()) {
    rememberDismissed_([sh.getRange(row, 4).getValue()]);
    sh.getRange(row, 1, 1, 4).clearContent();
  }
  return listAll_();
}

function clearReview_() {
  var sh = ss_().getSheetByName(SHEET_REVIEW);
  var n = sh.getLastRow();
  if (n >= 2) {
    rememberDismissed_(sh.getRange(2, 4, n - 1, 1).getValues().map(function (r) { return r[0]; }));
    sh.deleteRows(2, n - 1);
  }
  return listAll_();
}

/** Email ids you dismissed, so the hourly scan doesn't bring them back. Keeps the latest 3000. */
function rememberDismissed_(ids) {
  ids = ids.filter(String);
  if (!ids.length) return;
  var list = (getSetting_('dismissedMsgs') || '').split(',').filter(String).concat(ids);
  setSettingRaw_('dismissedMsgs', list.slice(-3000).join(','));
}

/** Removes everything that came from Gmail (and its Review items), then imports again with the latest rules. */
function redoGmailImport_(months) {
  var ss = ss_();
  var sh = ss.getSheetByName(SHEET_TX);
  var rows = readTx_(sh);
  for (var i = rows.length - 1; i >= 0; i--) if (rows[i].source === 'Email') sh.deleteRow(rows[i]._row);
  var rev = ss.getSheetByName(SHEET_REVIEW);
  var n = rev.getLastRow();
  if (n >= 2) {
    var vals = rev.getRange(2, 1, n - 1, 4).getValues();
    for (var j = vals.length - 1; j >= 0; j--) if (vals[j][1] === 'Email' || !vals[j][2]) rev.deleteRow(j + 2);
  }
  setSettingRaw_('dismissedMsgs', '');
  return startGmailImport_(months);
}

function reviewToTx_(body) {
  addManual_({ date: body.date, type: body.type, amount: body.amount, merchant: body.merchant,
    category: body.category, mode: body.mode || 'Bank', note: 'From review' });
  return dismissReview_(body.row);
}

var _homeCur = null;
function homeCurrency_() {
  if (!_homeCur) _homeCur = getSetting_('homeCurrency') || DEFAULT_HOME_CURRENCY;
  return _homeCur;
}

/** Adds any new header columns (e.g. 'currency') to sheets made by an older version. */
function ensureTxHeaders_() {
  var sh = ss_().getSheetByName(SHEET_TX);
  if (!sh) return;
  var n = sh.getLastColumn();
  if (n < TX_HEADERS.length) {
    sh.getRange(1, 1, 1, TX_HEADERS.length).setValues([TX_HEADERS]).setFontWeight('bold');
  }
}

function getSetting_(k) {
  var sh = ss_().getSheetByName(SHEET_SETTINGS);
  if (!sh || sh.getLastRow() < 2) return '';
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
  for (var i = 0; i < vals.length; i++) if (vals[i][0] === k) return String(vals[i][1]);
  return '';
}

function setSettingRaw_(k, v) {
  var sh = ss_().getSheetByName(SHEET_SETTINGS);
  var n = sh.getLastRow();
  if (n >= 2) {
    var vals = sh.getRange(2, 1, n - 1, 1).getValues();
    for (var i = 0; i < vals.length; i++) if (vals[i][0] === k) { sh.getRange(i + 2, 2).setValue(v); return; }
  }
  sh.appendRow([k, v]);
}

function setSetting_(k, v) {
  var sh = ss_().getSheetByName(SHEET_SETTINGS);
  var n = sh.getLastRow();
  if (n >= 2) {
    var vals = sh.getRange(2, 1, n - 1, 1).getValues();
    for (var i = 0; i < vals.length; i++) if (vals[i][0] === k) { sh.getRange(i + 2, 2).setValue(v); return listAll_(); }
  }
  sh.appendRow([k, v]);
  return listAll_();
}

// ----------------------------------------------------------------------------
// Gmail
// ----------------------------------------------------------------------------

function gmailQuery_(newer) {
  var extra = (getSetting_('gmailSenders') || '').split(/[,\s]+/).filter(String);
  var senders = GMAIL_DEFAULT_SENDERS.concat(extra);
  return 'from:(' + senders.join(' OR ') + ') ' +
    '(debited OR credited OR spent OR "transaction" OR txn OR UPI OR withdrawn OR "sent" OR "paid" OR purchase OR "used for" OR transfer OR repayment OR refund) ' +
    '-subject:(statement OR OTP OR offer OR offers OR win OR earn OR cashback OR rewards OR sale OR save OR newsletter) -category:promotions ' + (newer || '');
}

/** Hourly trigger: look at bank emails from the last 2 days. */
function scanGmailRecent() {
  processGmail_(gmailQuery_('newer_than:2d'), 0, 100);
  PropertiesService.getScriptProperties().setProperty('LAST_GMAIL_SCAN', new Date().toISOString());
}

/** Run from the editor (or the app's button) to load past months of bank emails. */
function importGmailHistory() {
  startGmailImport_(6);
  continueGmailImport();
}

function startGmailImport_(months) {
  months = Math.max(1, Math.min(24, Number(months) || 6));
  var props = PropertiesService.getScriptProperties();
  props.setProperty('IMPORT_STATE', JSON.stringify({ months: months, start: 0, added: 0, done: false, started: new Date().toISOString() }));
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'continueGmailImport') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('continueGmailImport').timeBased().after(30 * 1000).create();
  return { ok: true, gmailImport: props.getProperty('IMPORT_STATE') };
}

/** Works through history in chunks so it never hits the 6-minute limit. */
function continueGmailImport() {
  var props = PropertiesService.getScriptProperties();
  var state = JSON.parse(props.getProperty('IMPORT_STATE') || '{}');
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'continueGmailImport') ScriptApp.deleteTrigger(t);
  });
  if (!state.months || state.done) return;
  var started = Date.now();
  var q = gmailQuery_('newer_than:' + (state.months * 31) + 'd');
  while (Date.now() - started < 4 * 60 * 1000) {
    var r = processGmail_(q, state.start, 100);
    state.start += r.threads;
    state.added += r.added;
    if (r.threads < 100) { state.done = true; break; }
  }
  state.updated = new Date().toISOString();
  props.setProperty('IMPORT_STATE', JSON.stringify(state));
  if (!state.done) ScriptApp.newTrigger('continueGmailImport').timeBased().after(60 * 1000).create();
}

function processGmail_(query, start, max) {
  var threads = GmailApp.search(query, start, max);
  var sh = ss_().getSheetByName(SHEET_TX);
  var cache = { rows: readTx_(sh), rules: readRules_(), myNames: readMyNames_() };
  var seen = {};
  cache.rows.forEach(function (r) { if (r.msgId) seen[r.msgId] = true; });
  var rev = ss_().getSheetByName(SHEET_REVIEW);
  if (rev.getLastRow() >= 2) rev.getRange(2, 4, rev.getLastRow() - 1, 1).getValues().forEach(function (r) { if (r[0]) seen[r[0]] = true; });
  var dismissed = (getSetting_('dismissedMsgs') || '').split(',');
  dismissed.forEach(function (id) { if (id) seen[id] = true; });
  var added = 0;
  threads.forEach(function (th) {
    th.getMessages().forEach(function (msg) {
      var id = msg.getId();
      if (seen[id]) return;
      var body = cleanEmail_(msg.getPlainBody() || '');
      learnMyName_(body, cache);
      var text = (msg.getSubject() + '. ' + trimEmail_(body)).slice(0, 1200);
      var res = recordText_(text, msg.getDate(), 'Email', msg.getFrom(), id, cache);
      if (res.status === 'added') added++;
      seen[id] = true;
    });
  });
  return { threads: threads.length, added: added };
}

/** Bank emails arrive as tables and links; turn them into one plain sentence-like line. */
function cleanEmail_(body) {
  return String(body)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')      // markdown links -> text
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u0600-\u06FF]+/g, ' ')             // Arabic copy of the same text
    .replace(/[|#*_>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trimEmail_(body) {
  // Keep the part around the transaction sentence; drop greetings and footers.
  var i = body.search(/(debited|credited|spent|withdrawn|was used|purchase of|payment of|transfer request|repayment|refund|transaction|txn)/i);
  if (i < 0) return body.slice(0, 600);
  return body.slice(Math.max(0, i - 200), i + 500);
}

// ----------------------------------------------------------------------------
// Manual test from the editor
// ----------------------------------------------------------------------------

function testParser() {
  [
    'Rs.500.00 debited from A/c XX1234 on 12-12-26 to VPA swiggy@icici (UPI Ref No 434512345678). Not you? Call 18002586161 -HDFC Bank',
    'INR 1,299.00 spent on ICICI Bank Card XX9876 on 12-Dec-26 at AMAZON PAY INDIA. Avl Lmt: INR 1,20,000.00.'
  ].forEach(function (s) { Logger.log(JSON.stringify(parseTransaction(s))); });
}
