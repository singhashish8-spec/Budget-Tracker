import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDateFlexible, rowsToTransactions, stageStatement, parseAmount } from './csvImport.js';

test('refuse ambiguous statement dates, amounts and simultaneous credits and debits', () => {
  assert.equal(parseDateFlexible('31/02/2026'), null);
  for (const raw of ['1.203', '10abc', '4.5.6']) assert.equal(parseAmount(raw), null);
  const map = {dateCol:0,merchantCol:1,typeMode:'debitCredit',debitCol:2,creditCol:3};
  assert.deepEqual(rowsToTransactions([['01/01/2026','Test','121','10']],map), []);
});

test('repeated CSV, SMS overlap and same-price purchases are held for review', () => {
  const sample = {type:'expense',amount:12.34,occurredAt:+new Date(2026,0,1)};
  const staged = stageStatement([sample,sample,{...sample, amount:12.35}], []);
  assert.deepEqual(staged.map(t => t.included), [true,false,true]);
  const replay = stageStatement([sample], [{type:'expense',amount:12.34,sms_date:sample.occurredAt+25000}]);
  assert.equal(replay[0].included, false);
  assert.equal(replay[0].source,'csv');
});

test('statement grouping never changes an ambiguous decimal into a larger expense', () => {
  for (const raw of ['12,34','1 2','1,,200','2₹50','90071992547409.91','(-5)']) assert.equal(parseAmount(raw),null);
  for (const raw of ['₹ 1,23,456.78','123,456.78','123456.78']) assert.equal(parseAmount(raw),123456.78);
  assert.equal(parseAmount('(₹ 1,234.50)'),-1234.50);
});

test('UPI statement reference replay across dates is blocked but different references remain selectable',()=>{
  const m={dateCol:0,merchantCol:1,typeMode:'signed',amountCol:2};
  const row=['01/01/2026','UPI/DR/123456789012/Shop','-800.25'];
  const txns=rowsToTransactions([row,['02/01/2026',row[1],row[2]],[row[0],'UPI/DR/123456789013/Shop',row[2]]],m);
  assert.deepEqual(stageStatement(txns,[]).map(t=>t.blocked),[false,true,false]);
  assert.equal(stageStatement([txns[1]],[txns[0]])[0].blocked,true);
  assert.equal(stageStatement([{...txns[0],merchant:'Refund'}],[])[0].included,false);
});
