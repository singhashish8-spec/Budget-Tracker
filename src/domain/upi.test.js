import test from 'node:test';
import assert from 'node:assert/strict';
import {upiCsv,upiNotification,upiHistory,upiMatches,sourceBank} from './upi.js';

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
