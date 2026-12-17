import assert from 'node:assert/strict'
import test from 'node:test'
import { shoppingReview } from './shopping.ts'
const order = {id:'one',merchant:'sample',alias:'home',reference:'A'}
const other = {...order,id:'two',reference:'B'}
const event = {id:'e',order:'one',at:10,status:'delivered',source:'notification'}
const debit = {id:'d',amount:80000,kind:'debit'}
const credit = {id:'c',amount:15000,kind:'credit'}
const link = {id:'a',payment:'d',order:'one',amount:80000}
const refund = {id:'b',payment:'c',order:'one',amount:15000,refund:'r'}
const claim = {id:'r',order:'one',amount:15000,state:'requested'}
const review = (changes={},selected=['sample']) => shoppingReview(new Set(selected),{
  orders:[order,order],events:[event,{...event,id:'invoice',at:2,status:'ordered',source:'invoice'}],
  payments:[debit,credit],links:[link],claims:[claim],...changes})
test('invoice and later alert never double a debit or anticipate refunds', () => {
  const [before] = review()
  assert.equal(before.status,'delivered')
  assert.equal(before.pending,15000)
  assert.equal(before.net,80000)
  const [after] = review({links:[link,refund,link,refund]})
  assert.equal(after.net,65000)
  assert.equal(after.pending,0)
  assert.equal(after.links.length,2)
  assert.equal(review({claims:[{...claim,state:'store-credit'}]})[0].net,80000)
})
test('withdrawn consent excludes orders, cancelled COD contributes zero and equal purchases survive', () => {
  assert.deepEqual(review({},[]),[])
  const both = {orders:[order,other],claims:[],events:[{...event,order:'two',status:'cancelled'}]}
  assert.equal(review(both)[1].net,0)
  const second = {...link,id:'second',order:'two'}
  assert.throws(() => review({...both,links:[link,second]}))
  assert.deepEqual(review({...both,payments:[{...debit,amount:160000}],links:[link,second]}).map(r=>r.net),[80000,80000])
})
test('split tender, partial credits, conflicting evidence and ambiguous timestamps', () => {
  const [row] = review({payments:[debit,credit,{...debit,id:'wallet'}],
    links:[{...link,amount:40000},{...link,id:'w',payment:'wallet',amount:40000},{...refund,amount:5000}]})
  assert.equal(row.net,75000)
  assert.equal(row.pending,10000)
  assert.throws(()=>review({links:[link,{...link,amount:5}]}))
  assert.throws(()=>review({links:[link,refund],claims:[]}))
  assert.equal(review({events:[event,{...event,id:'x',status:'cancelled'}]})[0].status,'review')
})
