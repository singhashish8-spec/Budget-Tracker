import test from 'node:test';
import assert from 'node:assert/strict';
import { outlook, simulate } from './outlook.js';
import { paydayPlan } from './payday.ts';

const holds=[{id:'emi',kind:'commitment',due:'2026-12-22',outstanding:4000},
  {id:'buffer',kind:'buffer',outstanding:1000}];
const input={today:'2026-12-21',payday:'2026-12-24',cash:15001,review:0,
  reconciled:'2026-12-21',holds:[...holds,holds[0]]};
test('three days, deduplicated reserves and a preview leave the balance intact',()=>{
  const plan=paydayPlan(input);
  assert.equal(simulate(plan).daily,3333);
  assert.deepEqual(simulate(plan).timeline.map(h=>h.balance),[14001,10001]);
  assert.equal(simulate(plan,10001).remaining,0);
  assert.equal(simulate(plan,10002).shortfall,1);
  assert.equal(simulate(plan,10002).daily,0);
  assert.equal(plan.available,10001);
  assert.throws(()=>simulate(plan,-1));
  assert.throws(()=>simulate(plan,0.5));
});
test('unverified or uncertain funds cannot be simulated',()=>{
  for(const change of [{review:1},{reconciled:'2026-12-20'},{payday:null}])
    assert.equal(simulate(paydayPlan({...input,...change}),100),null);
});
const now=new Date(2026,11,21,12);
const txn=(month,amount,type='expense')=>({occurred_at:+new Date(2026,month,2),merchant:'Shop',cat:'food',amount,type});
const data={categories:[{id:'food',label:'Food'}],salaryDay:0,budgets:[{cat:'food',limit:180}],
  netWorthItems:[{kind:'asset',amount:200},{kind:'liability',amount:250}],
  txns:[8,9,10].flatMap(m=>[txn(m,100),txn(m,500,'income')])};
test('net amounts drive calendar summary, savings, budget and merchant review',()=>{
  const report=outlook({...data,txns:[...data.txns,{...txn(11,300),netPaise:20000},
    {...txn(11,500),netPaise:0},txn(12,9999)]},now);
  assert.equal(report.month.expense,20000);
  assert.equal(report.monthly,40000);
  assert.equal(report.unusual[0].typical,10000);
  assert.equal(report.over.length,1);
  assert.equal(report.risks.length,0);
  assert.equal(report.worth,-5000);
});
test('thin history suppresses projections and missing wealth stays unknown',()=>{
  const report=outlook({...data,txns:[txn(11,160)],netWorthItems:[]},now);
  assert.equal(report.monthly,null);
  assert.equal(report.worth,null);
  assert.equal(report.unusual.length,0);
  assert.equal(report.risks.length,1);
});
