const fs=require('fs'),vm=require('vm');
const ctx={Utilities:{getUuid:()=> 'abcdef12-0000'},console};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8'),ctx);
const cases=[
 'Purchase of AED 45.50 with Debit Card ending 1234 at CARREFOUR CITY CENTRE, DUBAI. Avl Balance is AED 5,230.10',
 'Your Cr.Card XXX4321 was used for AED120.00 on 12/12/2026 14:22:10 at TALABAT,DUBAI-AE. Avl Cr. Limit is AED 18,880.00.',
 'AED 230.00 was spent on your Credit Card ending 5678 at NOON.COM on 12-DEC-2026. Available limit AED 9,770.00',
 'Transaction of AED 82.00 on your FAB Debit Card XXXX1111 at ENOC 1035 DUBAI on 12/12/2026 10:11. Available balance AED 3,400.00',
 'AED 1,000.00 has been debited from your account XXX9999 for a transfer to AHMED ALI. Ref: TRF123456789. -ADCB',
 'Dear Customer, your salary of AED 15,000.00 has been credited to your account XXX9999 on 01/12/2026. Mashreq',
 'Your card ending 1234 was used for USD 20.00 at NETFLIX.COM on 12/12/2026.',
 'Your OTP for transaction of AED 150.00 at AMAZON.AE is 123456. Do not share.',
 'ATM Cash withdrawal of AED 500.00 from account XXX1234 at ENBD ATM DUBAI MALL. Avl bal AED 2,000.00',
 'Refund of AED 75.00 from IKEA has been credited to your card ending 1234.',
 'Payment of AED 3,000.00 received for your credit card ending 5678. Thank you. Emirates NBD',
 'Salik: AED 4.00 has been deducted from your account for a toll trip on 12/12/2026. Balance: AED 46.00',
 'Your payment of AED 450.50 for DEWA account 2001234567 has been received. Thank you.',
 'Transaction of AED 2,500.00 has been credited to your account XXX9999 from MOHAMMED K. Ref 778899',
 'Enjoy 20% cashback up to AED 100 on dining with your FAB card! T&Cs apply.',
 'Dear Customer, AED 35.00 was debited from your Wio account for CAREEM RIDE on 12 Dec.'
];
for(const c of cases){const p=ctx.parseTransaction(c,'');console.log((p?`${p.type.padEnd(6)} ${(p.currency||'?')} ${String(p.amount).padStart(8)} | ${String(p.merchant).padEnd(22)} | ${ctx.categorize(p,{}).padEnd(16)} | ${p.mode.padEnd(11)} | ${String(p.bank).padEnd(12)} | ${p.account}`:'— skipped —'),' <=',c.slice(0,45));}

// Amazon Now is groceries, plain Amazon stays shopping
{ const a=require('assert'); const c=x=>ctx.categorize(ctx.parseTransaction(x,''),{});
  a.equal(c('AED 64.00 was spent on your Credit Card ending 5678 at AMAZON NOW on 20-DEC-2026. Available limit AED 9,000.00'),'Groceries');
  a.equal(c('Purchase of AED 30.00 with Card ending 1234 at AMAZONNOW DXB. Avl Balance AED 900.00'),'Groceries');
  a.equal(c('AED 230.00 was spent on your Credit Card ending 5678 at AMAZON.AE on 12-DEC-2026. Available limit AED 9,770.00'),'Shopping');
  console.log('AMAZON NOW OK'); }
