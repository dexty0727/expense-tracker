const fs=require('fs'),vm=require('vm');
const ctx={Utilities:{getUuid:()=> 'abcdef12-0000'},console};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8'),ctx);
const cases=[
 'Rs.500.00 debited from A/c XX1234 on 12-12-26 to VPA swiggy@icici (UPI Ref No 434512345678). Not you? Call 18002586161 -HDFC Bank',
 'Sent Rs.250.00 From HDFC Bank A/C *1234 To ZOMATO LTD On 12/12/26 Ref 434598765432 Not You? Call 18002586161/SMS BLOCK UPI to 7308080808',
 'INR 1,299.00 spent on ICICI Bank Card XX9876 on 12-Dec-26 at AMAZON PAY INDIA. Avl Lmt: INR 1,20,000.00. If not you, call 1800 2662/SMS BLOCK 9876 to 9215676766',
 'Dear UPI user A/C X4321 debited by 120.0 on date 12Dec26 trf to BLINKIT Refno 434511112222. If not u? call 1800111109. -SBI',
 'INR 500.00 debited A/c no. XX5678 12-12-26 10:20:30 UPI/P2M/434533334444/UBER INDIA SYSTEMS Not you? SMS BLOCKUPI Cust ID to 919951860002 Axis Bank',
 'Your A/c XX1234 is credited with Rs.85,000.00 on 01-12-26 by NEFT from ACME CORP SALARY. Avl Bal: Rs.1,25,000.50 -HDFC Bank',
 'Rs.2,000 withdrawn at ATM on 10-12-26 from A/c XX1234. Avl bal Rs 12,000. -Kotak Bank',
 '123456 is your OTP for txn of Rs.999 at FLIPKART. Do not share. -HDFC Bank',
 'Your HDFC Bank Credit Card XX1111 statement: Total due Rs.12,345. Min amt due Rs.620. Due date 05-01-27',
 'Rs.1500 will be debited from your a/c on 15-12 for NETFLIX autopay mandate.',
 'ICICI Bank Acct XX123 debited for Rs 649.00 on 11-Dec-26; NETFLIX credited. UPI:434599990000. Call 18002662 for dispute. SMS BLOCK 123 to 9215676766',
 'Refund of Rs.399.00 credited to your A/c XX1234 from MYNTRA on 09-12-26. -HDFC Bank',
 'Dear Customer, your txn of INR 3,450.00 using Kotak Debit Card XX7777 at SHELL PETROL PUMP on 08-12-26 is successful.',
 'Payment of Rs 15,000.00 received towards your SBI Credit Card ending 4444. Thank you.',
 'Hey bro, I sent you the photos yesterday',
 'Get a pre-approved loan of up to Rs 5,00,000! Apply now.',
 'You have done a UPI txn. Check details! Dear Customer, Rs.180.00 has been debited from account **1234 to VPA rapido.bike@axisbank RAPIDO on 12-12-26. Your UPI transaction reference number is 434577778888.'
];
for(const c of cases){const p=ctx.parseTransaction(c,'');console.log((p?`${p.type.padEnd(6)} ${String(p.amount).padStart(8)} | ${p.merchant.padEnd(22)} | ${ctx.categorize(p,{}).padEnd(16)} | ${p.mode.padEnd(11)} | ${p.bank.padEnd(10)} | ${p.account} | ${p.ref}`:'— skipped —'),'  <=',c.slice(0,50));}
