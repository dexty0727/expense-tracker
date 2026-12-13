// Mock Google services and exercise doPost end to end.
const fs=require('fs'),vm=require('vm'),assert=require('assert');
function Sheet(name){this.name=name;this.rows=[];}
Sheet.prototype={getLastRow(){return this.rows.length},getLastColumn(){return (this.rows[0]||[]).length},appendRow(r){this.rows.push(r.slice())},
 getRange(r,c,nr,nc){const sh=this;nr=nr||1;nc=nc||1;return{
  setValues(v){v.forEach((row,i)=>{sh.rows[r-1+i]=sh.rows[r-1+i]||[];row.forEach((x,j)=>sh.rows[r-1+i][c-1+j]=x)});return this},
  setFontWeight(){return this},
  getValues(){const o=[];for(let i=0;i<nr;i++){const row=[];for(let j=0;j<nc;j++)row.push((sh.rows[r-1+i]||[])[c-1+j]??'');o.push(row)}return o},
  setValue(v){sh.rows[r-1]=sh.rows[r-1]||[];sh.rows[r-1][c-1]=v},
  clearContent(){for(let j=0;j<nc;j++)sh.rows[r-1][c-1+j]=''}}},
 setFrozenRows(){},deleteRow(r){this.rows.splice(r-1,1)},deleteRows(r,n){this.rows.splice(r-1,n)}};
const sheets={};const ss={getId:()=>'X',getSheetByName:n=>sheets[n],insertSheet:n=>(sheets[n]=new Sheet(n))};
const props={};let uuid=0;
const ctx={console,JSON,Date,Math,
 SpreadsheetApp:{getActiveSpreadsheet:()=>ss,openById:()=>ss},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v})},
 Utilities:{getUuid:()=>('u'+(uuid++)).padEnd(12,'0')+'-x-y'},
 ScriptApp:{getProjectTriggers:()=>[],newTrigger:()=>({timeBased:()=>({everyHours:()=>({create(){}}),after:()=>({create(){}})})}),deleteTrigger(){}},
 GmailApp:{search:()=>[]},Logger:{log(){}},
 LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
 ContentService:{MimeType:{JSON:'json'},createTextOutput:t=>({setMimeType(){return JSON.parse(t)}})}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8'),ctx);
ctx.setup();
const key=props.API_KEY;
const post=b=>ctx.doPost({postData:{contents:JSON.stringify(b)}});
assert.equal(post({key:'bad',action:'list'}).ok,false);
let r=post({key,action:'sms',text:'Sent Rs.250.00 From HDFC Bank A/C *1234 To ZOMATO LTD On 12/12/26 Ref 434598765432 Not You?'});
assert.equal(r.result,'added');
r=post({key,action:'sms',text:'Sent Rs.250.00 From HDFC Bank A/C *1234 To ZOMATO LTD On 12/12/26 Ref 434598765432 Not You?'});
assert.equal(r.result,'duplicate');
r=post({key,action:'sms',text:'Hey are you coming?'}); assert.equal(r.result,'ignored');
r=post({key,action:'sms',text:'Your a/c XX1234 is debited for Rs 2,499 towards SI ref 88231.'}); console.log('SI msg ->',r.result, r.tx&&r.tx.merchant);
r=post({key,action:'sms',text:'Txn alert: Rs 999 paid on 12-12 hmm weird format'}); console.log('weird ->',r.result);
let l=post({key,action:'list'}); console.log('tx count',l.transactions.length,'review',l.review.length);
const id=l.transactions[0].id;
l=post({key,action:'update',id,fields:{category:'Shopping'},remember:true}); assert.equal(l.transactions[0].category,'Shopping');
post({key,action:'sms',text:'Sent Rs.400.00 From HDFC Bank A/C *1234 To ZOMATO LTD On 13/12/26 Ref 434598765999'});
l=post({key,action:'list'}); console.log('rule applied to new zomato tx:',l.transactions.map(t=>t.merchant+':'+t.category).join(', '));
l=post({key,action:'setBudgets',budgets:{Shopping:5000}}); assert.equal(l.budgets.Shopping,5000);
l=post({key,action:'add',amount:120,merchant:'chai stall',category:'Food & Dining'}); assert.equal(l.transactions.at(-1).source,'Manual');
l=post({key,action:'delete',id}); console.log('after delete',l.transactions.length);
if(l.review.length){l=post({key,action:'dismissReview',row:l.review[0].row});console.log('review after dismiss',l.review.length);}
console.log('ALL OK');
r=post({key,action:'sms',text:'Your Cr.Card XXX4321 was used for AED120.00 on 12/12/2026 at TALABAT,DUBAI-AE. Avl Cr. Limit is AED 18,880.00.'});
console.log('UAE sms ->',r.result,r.tx.currency,r.tx.amount,r.tx.merchant,r.tx.category);
l=post({key,action:'list'}); console.log('home',l.homeCurrency, 'currencies', l.transactions.map(t=>t.currency).join(','));
l=post({key,action:'setHomeCurrency',currency:'inr'}); console.log('home now',l.homeCurrency);
r=post({key,action:'sms',text:'Purchase of AED 45.50 with Debit Card ending 1234 at CARREFOUR CITY CENTRE, DUBAI. Avl Balance is AED 5,230.10',date:'2026-12-10T09:30:00.000Z'});
console.log('pasted ->',r.result,r.tx.date,r.tx.merchant);
r=post({key,action:'sms',text:'Purchase of AED 45.50 with Debit Card ending 1234 at CARREFOUR CITY CENTRE, DUBAI.',date:'2026-12-10T09:31:00.000Z'});
console.log('pasted again ->',r.result);
// Own-account transfer: learn name from a greeting, then Wio -> Mashreq move should be excluded on both sides
const cache={rows:ctx.readTx_(),rules:{},myNames:ctx.readMyNames_()};
ctx.learnMyName_('Hi JOHN SMITH, Your local transfer request has been processed',cache);
console.log('learned names:',ctx.readMyNames_().join(' '));
let a=ctx.recordText_("Your local transfer was processed. Your transfer is successful Hi JOHN SMITH, Your local transfer request has been processed Amount AED 2,340 To Account Reference ID john smith 39XXXX0002 LN100000 This was processed",new Date('2026-11-19T04:41:00Z'),'Email','communications@mail.wio.io','m1');
let b=ctx.recordText_("Transaction Notification. Your AC No:XXXXXXXX0001 is credited with AED 2340.00 for Aani Instant Payments (Local IPP Transfer).",new Date('2026-11-19T04:45:00Z'),'Email','MashreqAlerts@mashreq.com','m2');
l=post({key,action:'list'});
const pairTx=l.transactions.filter(t=>t.amount===2340);
console.log('own transfer pair:',pairTx.map(t=>t.type+':'+t.category+':ignored='+t.ignored).join(' | '));
assert(pairTx.length===2 && pairTx.every(t=>t.category==='Own Transfer'&&t.ignored));
// Review clear + dismissed memory
ctx.recordText_('Transaction alert: your account was debited AED 77 somewhere weird',new Date(),'Email','x@adcb.com','m3');
l=post({key,action:'list'}); const before=l.review.length;
l=post({key,action:'clearReview'}); console.log('review',before,'->',l.review.length,'dismissed:',ctx.getSetting_('dismissedMsgs'));
console.log('OWN TRANSFER + REVIEW OK');
ctx.ss_().getSheetByName('Review').appendRow([new Date(),'Email','some unreadable alert AED 5 debited ???','msgX']);
ctx.ss_().getSheetByName('Review').appendRow([new Date(),'Email','another','msgY']);
l=post({key,action:'list'}); const b2=l.review.length;
l=post({key,action:'clearReview'}); console.log('review',b2,'->',l.review.length,'dismissed:',ctx.getSetting_('dismissedMsgs'));
assert(l.review.length===0 && ctx.getSetting_('dismissedMsgs').includes('msgX'));
l=post({key,action:'redoGmailImport',months:6}); console.log('after redo: email tx left =',l.transactions.filter(t=>t.source==='Email').length);
console.log('CLEAR/REDO OK');

// SMS log
{
  const lr = post({ key, action: 'list' });
  assert.ok(Array.isArray(lr.smsLog) && lr.smsLog.length >= 3, 'sms log present');
  console.log('sms log:', lr.smsLog.slice(0, 3).map(l => l.result + (l.detail ? ' ' + l.detail : '')).join(' | '));
  console.log('SMS LOG OK');
}

// Key and action in the link; body has only the SMS text (iPhone Shortcut style)
{
  const r1 = ctx.doPost({ parameter: { key: ' ' + key + ' ', action: 'sms' }, postData: { contents: JSON.stringify({ text: 'Your Cr.Card XXX9999 was used for AED 77.00 at SPINNEYS DUBAI on 13/12/2026' }) } });
  assert.equal(r1.ok, true); assert.equal(r1.result, 'added');
  const r2 = ctx.doPost({ parameter: { key: 'nope', action: 'sms' }, postData: { contents: JSON.stringify({ text: 'x AED 1' }) } });
  assert.equal(r2.ok, false);
  const r3 = ctx.doPost({ parameter: { key, action: 'sms' }, postData: { contents: '{}' } });
  assert.equal(r3.error, 'No text');
  console.log('LINK KEY OK');
}
{
  const r = ctx.doPost({ parameter: { key, action: 'sms' }, postData: { contents: JSON.stringify({ text: ['Your Cr.Card XXX9999 was used for AED 31.00 at ZOOM MARKET DUBAI on 13/12/2026'] }) } });
  assert.equal(r.result, 'added');
  ctx.doPost({ parameter: { key, action: 'sms' }, postData: { contents: JSON.stringify({ text: '', foo: 'bar' }) } });
  const lg = post({ key, action: 'list' }).smsLog[0];
  assert.ok(/foo=/.test(lg.text)); console.log('empty log:', lg.text); console.log('ARRAY TEXT OK');
}
{
  const r = ctx.doPost({ parameter: { key, action: 'sms' }, postData: { contents: JSON.stringify({ '': 'Your Cr.Card XXX9999 was used for AED 64.00 at LULU HYPERMARKET on 13/12/2026\n' }) } });
  assert.equal(r.result, 'added'); console.log('BLANK FIELD NAME OK');
}
