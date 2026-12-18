import test from 'node:test';
import assert from 'node:assert/strict';
import {merchantDisplay,upiCategory,upiBreakdown,paymentEvidence,upiCsv,upiNotification,upiHistory,upiMatches,sourceBank} from './upi.js';

const text='You paid ₹450.25 to Market via UPI Ref 123456789012';
test('package evidence is separate from bank and payee names',()=>{
  for (const [pkg,app] of [['net.one97.paytm','Paytm'],['in.org.npci.upiapp','BHIM'],['com.phonepe.app','PhonePe'],
    ['com.google.android.apps.nbu.paisa.user','Google Pay'],['in.amazon.mShop.android.shopping','Amazon Pay']]){
    const row=upiNotification({package:pkg,text});
    assert.equal(row.app,app);
    assert.equal(row.bank,'');
    assert.equal(row.amount,450.25);
    assert.equal(row.ref,'123456789012');
  }
  assert.equal(upiNotification({package:'unrelated',text}),null);
  assert.equal(sourceBank('AX-HDFCBK-S','paid to ICICI Bank'), 'HDFC Bank');
  assert.equal(sourceBank('','paid to HDFC Bank'), '');
});
test('orders, payment requests, OTPs and pending payments are not imported',()=>{
  for(const body of ['Order delivered','Payment pending','Request','failed','OTP','Cashback']) {
    assert.equal(upiNotification({package:'in.amazon.mShop.android.shopping',text:body+' '+text}),null);
  }
});
test('past bank SMS and statement replay match references without guessing payer app',()=>{
  const head='Date,Merchant,Amount,App,Bank,Reference\n';
  const line='2026-12-01,Market,-450.25,PhonePe,HDFC Bank,123456789012';
  const [t]=upiCsv(head+line);
  const rows=upiHistory([{id:'x',type:'expense',amount:450.25,sms_address:'AD-HDFCBK',sms_date:t.occurredAt}],{x:[text]},[]);
  assert.equal(rows[0].app,'');
  assert.equal(rows[0].bank,'HDFC Bank');
  assert.equal(upiMatches(t,rows).length,1);
  assert.equal(upiMatches({...t,ref:'999999999999'},rows).length,0);
  assert.equal(upiMatches({...t,type:'income'},rows).length,0);
  assert.throws(()=>upiCsv(head+line.replace('450.25','450.255')));
});

test('history supports reordered statement columns and rejects ambiguous or unsuccessful rows',()=>{
  const head='Description,Date,Debit,Credit,Status,UTR\n';
  const row='Market,2026-12-01,99.50,0.00,Completed,123456789012';
  const [sent,received]=upiCsv(head+row+'\nRefund,2026-12-02,,30,Success,123456789013');
  assert.equal(sent.amount,99.5);
  assert.equal(sent.type,'expense');
  assert.equal(received.type,'income');
  assert.equal(received.ref,'123456789013');
  assert.equal(upiCsv('Date,Merchant,Amount\n2026-12-01,Store,-10')[0].type,'expense');
  for(const invalid of ['99,88',',','text,2','-12,','1.123,'])assert.throws(()=>upiCsv(head+row.replace('99.50,0.00',invalid)));
  assert.throws(()=>upiCsv(head+row.replace('Completed','Pending')));
  assert.throws(()=>upiCsv(head.replace('Status','Debit')+row));
});

test('UPI statement accepts explicit suffix only, rejects conflicting references',()=>{
  const head='Date,Merchant,Amount,Payment app,Bank,RRN,Account last 4,Transaction status\n';
  const line='2026-12-01,UPI/DR/123456789012/Shop,-500.25,BHIM,Union Bank of India,123456789012,0012,Completed';
  assert.equal(upiCsv(head+line)[0].masked,'0012');
  assert.throws(()=>upiCsv(head+line.replace('0012','1234567890')));
  assert.throws(()=>upiCsv(head+line.replace('DR/123456789012','DR/123456789011')));
});

test('BHIM, PhonePe, Paytm, Google Pay and Amazon Pay evidence remains separate from a merchant bank',()=>{
  for(const pkg of ['in.org.npci.upiapp','com.phonepe.app','net.one97.paytm','com.google.android.apps.nbu.paisa.user','in.amazon.mShop.android.shopping']){
    const p=upiNotification({package:pkg,text:'Your Union Bank of India A/c XX4621 debited INR 25.15 via UPI to store@ybl. RRN 123456789012'});
    assert.equal(p.bank,'Union Bank of India');
    assert.equal(p.masked,'4621');
    assert.equal(p.ref,'123456789012');
    assert.ok(p.app);
    assert.equal(p.vpa,'store@ybl');
    assert.equal(upiNotification({package:pkg,text:'INR 25.15 via UPI failed'}),null);
  }
  assert.equal(sourceBank('','from HDFC Bank account to your ICICI Bank account'),'');
  assert.equal(upiNotification({package:'in.amazon.mShop.android.shopping',text:'Paid ₹500 UTR 123456789012'}),null);
});
test('app and bank gross flows preserve paise and exclude reconciled duplicates',()=>{
  const x={app:'BHIM',source:'sms',sources:['sms','notification'],type:'expense',amount:0.1};
  const rows=[x,{...x,amount:0.2},{...x,type:'income'},{...x,adjustment:'Duplicate'}];
  assert.deepEqual(upiBreakdown(rows,'app'),[{name:'BHIM',count:3,sent:0.3,received:0.1}]);
  assert.equal(upiBreakdown(rows,'bank')[0].name,'Unknown bank');
  assert.equal(paymentEvidence(x).sources,'Bank SMS + Notification');
  assert.equal(paymentEvidence(x).coverage,'Reference missing');
});
test('only exact verified merchant aliases inherit expense rules',()=>{
  const t={merchant:'Kiranakart Technologies Private Limited',type:'expense'};
  assert.equal(merchantDisplay(t.merchant),'Zepto');
  assert.equal(merchantDisplay('Zepto investor'),'Zepto investor');
  assert.equal(upiCategory(t,{zepto:'groceries'}),'groceries');
  assert.equal(upiCategory({...t,type:'income'},{zepto:'groceries'}),null);
});
test('sentence-ending period is allowed but an email domain is not a VPA',()=>{
  const p=upiNotification({package:'in.org.npci.upiapp',text:'Paid ₹50 via UPI to shop@company.in. RRN 123456789012'});
  assert.equal(p.vpa,undefined);
});
