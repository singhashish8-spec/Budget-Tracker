import test from 'node:test'
import assert from 'node:assert/strict'
import { reconcile } from './ledger.ts'
import { paydayPlan } from './payday.ts'

const accounts = [{id:'bank', kind:'cash', opening:4200000}, {id:'visa', kind:'card', opening:0}]
const purchase = {id:'p', account:'visa', kind:'purchase', amount:1000000}
const payment = {id:'x', account:'bank', kind:'transfer', to:'visa', amount:1000000}
const refund = {id:'r', account:'visa', kind:'refund', original:'p', amount:10001}
const post = (...items) => reconcile(accounts, items)

test('card repayment changes debt and cash, replay never doubles expense', () => {
  assert.equal(post(purchase).liability, 1000000)
  const result = post(purchase,payment,purchase,payment)
  assert.equal(result.liability, 0)
  assert.equal(result.expense, 1000000)
  assert.equal(result.cash, 3200000)
  assert.throws(() => post(payment,{...payment,to:'other'}))
})
test('late imports, refunds, reversal and retrospective correction', () => {
  const result = post(refund,purchase,{...refund,id:'r2',amount:1})
  assert.equal(result.expense,989998)
  assert.equal(result.liability,989998)
  assert.equal(post(purchase,{...refund,kind:'reversal',amount:1000000}).expense,0)
  assert.throws(() => post(refund))
  assert.throws(() => post({...purchase,amount:1},refund))
  assert.throws(() => post(purchase,{...refund,kind:'reversal'}))
  assert.throws(() => post({...purchase,amount:0.2}))
  assert.throws(() => post({...payment,to:'bank'}))
  assert.throws(() => post({...payment,to:'other'}))
})
const rent = {id:'rent',kind:'commitment',due:'2026-12-25',outstanding:1800000}
const holds = [rent, {...rent,id:'emi',outstanding:600000},
  {id:'protected',kind:'savings',outstanding:500000},{id:'buffer',kind:'buffer',outstanding:300000}]
const plan = overrides => paydayPlan({today:'2026-12-17',reconciled:'2026-12-17',payday:'2027-01-02',
  cash:4200000,review:0,holds,...overrides})
test('rent settlement releases the hold and discretionary payment reduces available by exactly ₹400', () => {
  assert.equal(plan({holds:[...holds,rent]}).available,1000000)
  const paid = {account:'bank',kind:'purchase',id:'rent-paid',amount:1800000}
  const after = cash => plan({cash,holds:holds.slice(1)}).available
  assert.equal(after(post(paid).cash),1000000)
  assert.equal(after(post(paid,{...paid,id:'other',amount:40000}).cash),960000)
  assert.equal(plan({cash:2000000}).shortfall,1200000)
})
test('payday boundary, overdue bills, delay across months and leap day', () => {
  const extra = {...rent,id:'later',due:'2027-01-02'}
  assert.equal(plan({holds:[...holds,extra]}).days,16)
  assert.equal(plan({holds:[...holds,extra]}).available,1000000)
  assert.equal(plan({holds:[...holds,extra],payday:'2027-01-03'}).available,-800000)
  assert.equal(plan({today:'2028-02-28',reconciled:'2028-02-28',payday:'2028-03-01'}).days,2)
  assert.throws(() => plan({payday:'2027-02-29'}))
})
test('withhold forecasts until missing, delayed or ambiguous inputs are reconciled', () => {
  for (const override of [{cash:null},{holds:null},{review:null},{review:1},{reconciled:'2026-12-16'},
    {payday:null},{payday:'2026-12-17'},{holds:[rent,{...rent,outstanding:1}]},{holds:[{...rent,due:null}]}]) {
    assert.equal(plan(override).available,null)
  }
})
