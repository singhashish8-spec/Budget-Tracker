import test from 'node:test';
import assert from 'node:assert/strict';
import {compareLoan,suggestedDebit} from './loans.js';
import {instalment} from './planning.js';

const input={principal:100000,emi:51000,rate:1200,month:'2028-01',day:31};
test('constant EMI, leap day and smaller final payment reconcile to paise',()=>{
  const {base}=compareLoan(input);
  assert.deepEqual(base.rows,[
    {due:'2028-01-31',capital:50000,charge:1000,payment:51000,balance:50000},
    {due:'2028-02-29',capital:50000,charge:500,payment:50500,balance:0}
  ]);
  assert.equal(base.interest,1500);
});
test('partial and full prepayments include fees and never alter baseline',()=>{
  const a=compareLoan({...input,extra:50000,fee:100});
  assert.equal(a.saved,900);
  assert.equal(a.months,1);
  assert.equal(a.base.rows.length,2);
  const b=compareLoan({...input,extra:100000,fee:1600});
  assert.equal(b.revised.rows.length,0);
  assert.equal(b.saved,-100);
});
test('zero interest, half-paise rounding and invalid comparisons',()=>{
  assert.equal(compareLoan({...input,rate:0}).base.interest,0);
  assert.equal(compareLoan({...input,principal:50}).base.interest,1);
  for(const values of [{rate:-1},{emi:1000},{extra:100001},{fee:1},{rate:0,emi:1},{principal:1.1}])
    assert.throws(()=>compareLoan({...input,...values}));
});
test('adjusted debits cannot settle an EMI or close a later month',()=>{
  const loan={id:'a',label:'Car loan',start_at:+new Date(2028,0,1),amount:510,due_day:31};
  const paid={loan:'a',txn:'x',month:'2028-01',date:'2028-01-30',due:'2028-01-31',expected:51000,paise:51000,closed:true};
  const t={id:'x',type:'expense',amount:510,cat:'emi',occurred_at:+new Date(2028,0,30)};
  const row=instalment(loan,paid.month,[],[]);
  assert.ok(suggestedDebit(t,loan,row));
  assert.equal(suggestedDebit({...t,occurred_at:+new Date(2028,0,1)},loan,row),false);
  for(const adjustment of ['Own transfer','Duplicate','Refund','Reversal']){
    const txns=[{...t,adjustment}];
    assert.equal(suggestedDebit(txns[0],loan,row),false);
    assert.equal(instalment(loan,'2028-02',[paid],txns).outstanding,null);
  }
});
