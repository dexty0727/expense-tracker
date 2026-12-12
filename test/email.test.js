// Email formats seen in real UAE bank alerts (names and numbers replaced).
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const ctx={Utilities:{getUuid:()=> 'abcdef12-0000'},console};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8'),ctx);
const E=(subj,body)=>subj+'. '+ctx.trimEmail_(ctx.cleanEmail_(body));
const cases=[
 [E('Transaction Notification','| Dear Customer, |\n| Thank you for banking with Mashreq. |\n| Your AC No:XXXXXXXX0001 is credited with AED 1500.00 for Aani Instant Payments (Local IPP Transfer). Login to Online Banking for details. |'),'MashreqAlerts@mashreq.com','credit 1500'],
 [E("Your local transfer was processed",'| # Your transfer is successful |\n| Hi JOHN SMITH, Your local transfer request has been processed |\n| Amount | AED 2,340 |\n| To Account Reference ID | john smith 39XXXX0002 LN10000000000000 |\n| This was processed from your account number 39XXXX0002. Team Wio |'),'communications@mail.wio.io','debit 2340'],
 [E("Your local transfer wasn't successful",'Your transaction failed Hi JOHN SMITH, Your transaction has been credited back to your account as your local transfer request was unsuccessful. Amount AED 1500 To John Smith'),'communications@mail.wio.io','skip'],
 [E('Wio Credit repayment done','Wio Credit repayment done Hi JOHN SMITH, You\'ve made a successful credit repayment of AED 2100. Don\'t forget- every time you repay us in full'),'communications@mail.wio.io','credit 2100 Credit Card Bill'],
 [E('Fixed Saving Space partial withdrawal','You withdrew from your Fixed Saving Space Hi JOHN, You\'ve made a partial withdrawal from your Fixed Saving Space. The total amount of AED 12.5 in interest'),'communications@mail.wio.io','skip'],
 [E('Fixed Saving Space Opened','You\'ve opened a Fixed Saving Space Hi JOHN, Congrats. Amount AED 5000.0 Tenor'),'communications@mail.wio.io','skip'],
 [E('HSBC UAE: DIRECT DEBIT NOTIFICATION','From HSBC: Account 23 -000***-1 was debited for AED 1234.56 on 20261101 for NBAD LOANS .Please safe keep this unique DDR Reference No. 90000000000000000000001.'),'info@email.hsbc.ae','debit 1234.56 EMI & Loans'],
 [E('Thank you for your Credit Card bill payment','Your Credit Card payment CIF: XXX00XXX Dear JOHN SMITH, Payment of AED 990.00 towards your Credit Card ending 0003 on 01/11/2026 was received through Online Banking. Your available limit is AED 20,000.00'),'CardPayment@emiratesnbd.com','credit 990 Credit Card Bill'],
 [E('Credit transaction alert for your Emirates Islamic Credit Card ending 0004','Credit Card Refund Notification Dear Customer, Amount of AED 88.50 from Amazon Marketplace has been credited to your card ending with 0004.'),'noreply@emiratesislamic.ae','credit 88.5 Refund'],
 [E('Get AED 100 in noon Credits on your first utility payment','Your first utility bill comes with a bonus CIF: xxx00xxx Dear JOHN SMITH, Pay your first utility bill and earn AED 100 in noon Credits'),'personalbanking@emiratesnbd.com','skip'],
 [E('Make your first purchase abroad more rewarding','Earn AED 100 in noon Credits when you spend abroad. Spend 2000 or more during the campaign period.'),'personalbanking@emiratesnbd.com','skip'],
];
let fail=0;
for(const [t,sender,exp] of cases){
  const p=ctx.parseTransaction(t,sender);
  const got=p?`${p.type} ${p.amount}`+(exp.split(' ').length>2?' '+ctx.categorize(p,{}):''):'skip';
  const ok=got===exp; if(!ok)fail++;
  console.log(ok?'ok  ':'FAIL',got.padEnd(32),p?('| '+p.merchant+' | '+p.bank):'','  <=',t.slice(0,60));
  if(!p) console.log('      review? alert=',ctx.looksLikeAlert_(t),'financial=',ctx.looksFinancial_(t));
}
console.log(fail?fail+' FAILED':'ALL EMAIL CASES OK');
