import test from 'node:test';
import assert from 'node:assert/strict';
import { instalment, merchantSuggestions, orderRows } from './planning.js';

const loan={id:'loan',amount:100.05,due_day:31,start_at:+new Date(2028,0,1),term_count:3};
const feb={loan:'loan',month:'2028-02',due:'2028-02-29',date:'2028-02-12',expected:10005,paise:5};
const row=(payments,txns=[])=>instalment(loan,'2028-02',payments,txns);
test('EMI leap day, partial payment, early closure and removal',()=>{
  assert.equal(row([]).status,'Unknown');
  assert.equal(row([feb]).outstanding,10000);
  const settlement={...feb,paise:10000,closed:true};
  assert.equal(row([feb,settlement]).status,'Paid');
  assert.equal(instalment(loan,'2028-03',[feb,settlement],[]).status,'Closed');
  assert.equal(instalment(loan,'2028-03',[feb],[]).status,'Unknown');
  assert.equal(instalment(loan,'2028-04',[],[]),null);
});
test('missing, changed or multiply linked EMI evidence never counts as confirmed',()=>{
  const entry={...feb,txn:'t'};
  const txns=[{id:'t',type:'expense',amount:0.05}];
  assert.equal(row([entry],txns).status,'Partial');
  assert.equal(row([entry]).outstanding,null);
  assert.equal(row([entry,entry],txns).outstanding,null);
  assert.equal(row([{...entry,expected:1}],txns).outstanding,null);
});
test('shopping consent, refund bounds, calendar validation and duplicate references',()=>{
  const header='merchant,reference,date,amount,status,refund\n';
  const line='Amazon,X,2026-12-01,800.05,returned,150';
  assert.throws(()=>orderRows(header+line,[]));
  const parse=s=>orderRows(header+s,['Amazon']);
  assert.equal(parse(line)[0].total,80005);
  for (const invalid of [line+'\n'+line,line.replace('12-01','02-30'),line.replace('150','900')]) assert.throws(()=>parse(invalid));
  const txns=[{merchant:'Amazon India'},{merchant:'Zepto'}];
  assert.deepEqual(merchantSuggestions(['Zepto'],txns),[txns[1]]);
});

test('deleting linked closure evidence stops future months reporting closed',()=>{
  const p={...feb,paise:10005,txn:'payment',closed:true};
  assert.equal(instalment(loan,'2028-03',[p],[]).outstanding,null);
});

test('Amazon Pay and Prime are excluded from retail suggestions',()=>{
  const rows=['Amazon India','Amazon Pay','Amazon Prime','AmazonPay'].map(merchant=>({merchant}));
  assert.deepEqual(merchantSuggestions(['Amazon'],rows),[rows[0]]);
});

import {receiptHint} from './planning.js';
test('receipt suggestions require store, reference, total and one unallocated linked debit',()=>{
  const o={id:'Zepto/A123',merchant:'Zepto',ref:'A123',total:5000};
  const r={name:'Zepto',order:'A123',paise:5000,linked:true,id:'p'};
  assert.equal(receiptHint(o,[r],[]).id,'p');
  assert.equal(receiptHint(o,[{...r,name:'Blinkit'}],[]),null);
  for(const rows of [[r,r],[{...r,paise:4000}],[{...r,linked:false}]])
    assert.equal(receiptHint(o,rows,[]).id,undefined);
  const link={payment:'p',order:o.id,amount:5000};
  assert.match(receiptHint(o,[r],[link]).message,/same payment/);
  assert.match(receiptHint(o,[r],[{...link,order:'other'}]).message,/split/);
});
