import test from 'node:test';
import assert from 'node:assert/strict';
import {project,receipt,nextBill,details} from './commerce.js';
const at=Date.UTC(2026,1,1,12),day=86400000;
const pay=(id,merchant='Zepto',amount=125)=>({merchant,amount,id:String(id),type:'expense',occurred_at:at+id*100});
const bill=receipt('Zepto Order ID: ZX1234\nMilk ₹75\nBread ₹50\nGrand Total ₹125',at,'Zepto');
test('one bill, two classified items, one expense',()=>{
  const result=project([pay(1)],[bill,bill]);
  assert.equal(result.orders.length,1);
  assert.deepEqual(result.orders[0].products.map(p=>p.category),['Dairy','Groceries']);
  assert.equal(result.orders[0].paise,12500);
});
test('equal amounts, distinct orders and merchants remain unresolved',()=>{
  assert.ok(project([pay(1),pay(2)],[bill]).orders.every(x=>!x.linked));
  assert.ok(project([pay(1)],[bill,{...bill,order:'ZX5678'}]).orders.every(x=>!x.linked));
  assert.equal(project([pay(1,'Other')],[bill]).orders[0].id,undefined);
});
test('BHIM and bank evidence match reference before ambiguous time',()=>{
  const ref='123456789012';
  const rows=project([pay(1),pay(2)],[{...bill,ref}],{},[{key:'upi.label.1',app:'BHIM',ref,bank:'Union Bank'},{key:'upi.label.2',ref:'123456789013'}]).orders;
  assert.equal(rows.filter(x=>x.linked).length,1);
  assert.equal(rows[0].app,'BHIM');
  assert.equal(details('A/c XX1234 UPI Ref 123456789012').account,'1234');
});
test('weekly estimate needs a pattern and excludes coin packs',()=>{
  const rows=[0,1,2].map(i=>({...pay(i,'DramaBox',199),occurred_at:at+i*7*day}));
  assert.equal(project(rows.slice(0,2),[]).plans[0].next,0);
  const r=project([...rows,pay(3,'DramaBox coins',499)],[]);
  assert.equal(r.extras.length,1);
  assert.equal(r.plans[0].annual,19900*52);
  assert.equal(r.plans[0].next,at+21*day);
});
test('mandate, cancelled plan and trials never post charges',()=>{
  for(const message of ['Netflix mandate created ₹199','Netflix subscription cancelled ₹199','Netflix trial ₹199']){
    const r=project([],[receipt(message,at,'BHIM')]);
    assert.equal(r.plans[0].total,0);
  }
  assert.equal(receipt('Netflix OTP 1234',at,'BHIM'),null);
});
test('month-end and leap year clamp',()=>{
  assert.equal(new Date(nextBill(new Date(2026,0,31),'Monthly')).getDate(),28);
  assert.equal(new Date(nextBill(new Date(2024,1,29),'Yearly')).getDate(),28);
});
test('refund reduces total without counting the receipt twice',()=>{
  const r=project([pay(1,'Netflix'),{...pay(2,'Netflix',25),type:'income'}],[]);
  assert.equal(r.plans[0].total,10000);
});
