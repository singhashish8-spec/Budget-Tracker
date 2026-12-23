import test from 'node:test';
import assert from 'node:assert/strict';
import {eligibleSms} from './smsBatch.js';
import {upiRef,providerId} from './reference.js';

test('review backlog keeps dates, excludes decisions and ambiguous payments',()=>{
  const row={id:'sms-1',source:'sms',reason:'Verify payment',occurredAt:Date.now()-432000000,amount:52,type:'expense',merchant:'Shop'};
  const later={...row,id:'sms-2',amount:53,occurredAt:Date.now()-1000};
  assert.deepEqual(eligibleSms([row,later],[]),[later,row]);
  assert.deepEqual(eligibleSms([row],[{type:'expense',sms_date:row.occurredAt,amount:52}]),[]);
  assert.deepEqual(eligibleSms([row],[],[{type:'expense',postedAt:row.occurredAt,amount:52}]),[]);
  assert.deepEqual(eligibleSms([row,{...row,id:'sms-3'}],[]),[]);
  for(const patch of [{action:'ignore'},{action:'post'},{source:'notification'},{reason:'Possible overlap'},{reason:'Pay later'},{amount:1234567890123456}]){
    assert.deepEqual(eligibleSms([{...row,...patch}],[]),[]);
  }
});
test('bank references stay separate from app IDs',()=>{
  const text='UPI Transaction ID: T261223AAA12345 UPI Ref. No. 512345678901';
  assert.equal(upiRef(text),'512345678901');
  assert.equal(providerId(text),'T261223AAA12345');
  for(const s of ['UPI/DR/512345678901/SHOP','UPIRefNo:512345678901','UPI RRN-512345678901','UPI Ref. Number: 512345678901'])assert.equal(upiRef(s),'512345678901');
  for(const s of ['UPI ID: 512345678901@bank','Order ID: 512345678901','UPI Txn ID T261223AAA12345','UPI/DR/1234567890123'])assert.equal(upiRef(s),'');
});
