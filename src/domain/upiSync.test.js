import test from 'node:test';
import assert from 'node:assert/strict';
import {paymentName,upiNotification,upiCsv} from './upi.js';
import {serialCapture} from './automation.js';

test('UPI alert supplies counterparty and actual posting app',()=>{
  const row=upiNotification({package:'com.phonepe.app',text:'Received ₹450 from Riya Mehta via UPI Ref 512345678912'});
  assert.equal(row.app,'PhonePe');
  assert.equal(row.type,'income');
  assert.equal(row.merchant,'Riya Mehta');
  assert.equal(paymentName({merchant:'Credit',upiInfo:{payee:row.merchant}}),'Riya Mehta');
  assert.equal(paymentName({merchant:'Debit',type:'expense'}),'Money sent');
  assert.equal(paymentName({merchant:'Credit',type:'income'}),'Money received');
});
test('UPI sync and normal poll report separately',async()=>{
  const run=serialCapture(async mode=>mode);
  assert.deepEqual(await Promise.all([run(true),run('upi'),run(false)]),[false,'upi',false]);
});
test('statement app and transaction ID remain distinct from bank reference',()=>{
  const csv='Date,Merchant,Amount,Transaction ID,UTR\n2026-12-01,Market,-450.25,T261201ABCDEFG,123456789012';
  const [row]=upiCsv(csv,'BHIM');
  assert.equal(row.app,'BHIM');
  assert.equal(row.transactionId,'T261201ABCDEFG');
  assert.equal(row.ref,'123456789012');
  assert.throws(()=>upiCsv('Date,Merchant,Amount,App\n2026-12-01,Market,-450.25,PhonePe','BHIM'));
});
