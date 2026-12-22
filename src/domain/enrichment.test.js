import test from 'node:test';
import assert from 'node:assert/strict';
import {project,receipt} from './commerce.js';
import {enrichTransactions} from './enrichment.js';
import {paymentApp,upiHistory,sourceBank} from './upi.js';
import {uniquePayment} from './paymentMatch.js';
const at=Date.UTC(2026,10,3),ref='123456789012';
const payment={id:'x',type:'expense',amount:125.35,source:'sms',merchant:'Processor',sms_address:'JX-AUBANK-S',sms_date:at};
const texts={x:['A/c XX0123 debited ₹125.35 via BHIM. UPI Ref '+ref]};
const bill=(name='Blinkit',items='Milk ₹75\nBread ₹50.35')=>({...receipt(name+' order AB1234\n'+items+'\nGrand total ₹125.35\nUPI Ref '+ref,at,'Receipt'),key:'receipt1'});
const run=(t=payment,events=[bill()],sms=texts,rules={})=>enrichTransactions([t],project([t],events,sms),rules)[0];

test('old SMS gains a payment app and bank, then a receipt, without changing the stored debit',()=>{
  assert.equal(sourceBank(payment.sms_address),'AU Small Finance Bank');
  const early=run(payment,[]);
  assert.equal(early.upiInfo.app,'BHIM');
  assert.equal(early.upiInfo.masked,'0123');
  assert.equal(early.detectedMerchant,undefined);
  const later=run();
  assert.equal(later.detectedMerchant,'Blinkit');
  assert.equal(later.cat,'groceries');
  assert.equal(later.amount,125.35);
  assert.equal(payment.cat,undefined);
  assert.equal(run(payment,[]).cat,null);
});
test('manual categories, rules and individual line categories remain distinct',()=>{
  assert.equal(run({...payment,cat:'food'}).cat,'food');
  assert.equal(run(payment,[bill()],texts,{blinkit:'health'}).cat,'health');
  const data=project([payment],[bill('Zepto','Milk ₹75\nSoap ₹50.35')],texts);
  assert.equal(enrichTransactions([payment],data)[0].cat,'shopping');
  assert.deepEqual(data.orders[0].products.map(p=>p.category),['Dairy','Personal care']);
  assert.equal(data.orders.length,1);
  assert.equal(run({...payment,type:'income'}).cat,null);
});
test('explicit payment channels are distinct from app handles and recipients',()=>{
  for(const [text,app] of [['via GPay','Google Pay'],['using PhonePe','PhonePe'],['paid with Amazon Pay','Amazon Pay'],['through Paytm','Paytm'],['via BHIM','BHIM']])assert.equal(paymentApp(text),app);
  for(const text of ['to phonepe@ybl','via UPI','via BHIM UPI','paid to Google Pay','via BHIM through PhonePe'])assert.equal(paymentApp(text),'');
  assert.equal(run({...payment,merchant:'zepto.friend@ybl'},[],{}).detectedMerchant,undefined);
  assert.equal(run({...payment,upiInfo:{vpa:'flipkart.pay@ybl'}},[],{}).detectedMerchant,'Flipkart');
  assert.equal(run({...payment,upiInfo:{vpa:'notflipkart@ybl'}},[],{}).detectedMerchant,undefined);
});
test('no automatic match on amount alone, competing orders or conflicting SMS references',()=>{
  assert.equal(run(payment,[bill()],{}).detectedMerchant,undefined);
  assert.equal(run(payment,[bill(),{...bill(),order:'AB9876',key:'second'}]).detectedMerchant,undefined);
  const history=upiHistory([payment],texts,[]);
  const alert={type:'expense',amount:125.35,ref,app:'BHIM'};
  assert.equal(uniquePayment(alert,history).id,'x');
  assert.equal(uniquePayment({...alert,app:'PhonePe'},history),null);
  const mixed={x:[...texts.x,'UPI Ref 123456789099']};
  assert.equal(uniquePayment(alert,upiHistory([payment],mixed,[])),null);
  assert.equal(run(payment,[bill()],mixed).detectedMerchant,undefined);
});
test('same-store order and reference notifications merge regardless of arrival order',()=>{
  const invoice=bill('Flipkart');
  const alert={...invoice,order:'',key:'alert',products:[]};
  for(const events of [[invoice,alert],[alert,invoice]]){
    const result=project([payment],events,texts);
    assert.equal(result.orders.length,1);
    assert.equal(result.orders[0].products.length,2);
    assert.equal(result.orders[0].linked,true);
  }
});
test('recurring plans and existing corrections preserve expense boundaries',()=>{
  const t={...payment,merchant:'Netflix monthly subscription'};
  assert.equal(run(t,[],{}).cat,'subscriptions');
  assert.equal(run({...t,adjustment:'Duplicate'},[],{}).cat,undefined);
  assert.equal(run({...t,adjustment:'Own transfer'},[],{}).cat,undefined);
});

test('receipt supplies a missing channel only after a verified match',()=>{
  const invoice={...receipt('Blinkit order AB1234\nPayment app:PhonePe\nGrand total ₹125.35\nUPI Ref '+ref,at,'Receipt'),key:'receipt'};
  const sms={x:['UPI/'+ref+' debited ₹125.35']};
  assert.equal(run(payment,[invoice],sms).upiInfo.app,'PhonePe');
  assert.equal(run(payment,[invoice],texts).detectedMerchant,undefined);
  assert.equal(run(payment,[invoice],texts).upiInfo.app,'BHIM');
  assert.equal(run(payment,[invoice],{}).upiInfo,undefined);
});
test('business categories require clear wording and exclude personal and deferred payments',()=>{
  for(const [merchant,cat] of [['Green Bakery','food'],['Local Pharmacy','health'],['City Metro Rail','transport'],['Fresh Supermarket','groceries'],['Personal Name',null],['cafe@bank',null]]){
    assert.equal(run({...payment,merchant},[],{}).cat,cat);
  }
  assert.equal(run({...payment,merchant:'Green Bakery',note:'Pay-later (sample)'},[],{}).cat,null);
});
test('item words do not turn coffee into fees or a phone into produce',()=>{
  const order=bill('Flipkart','Coffee ₹75\nApple iPhone ₹50.35');
  assert.deepEqual(order.products.map(p=>p.category),['Groceries','Electronics']);
  assert.equal(run(payment,[order]).cat,'shopping');
});
