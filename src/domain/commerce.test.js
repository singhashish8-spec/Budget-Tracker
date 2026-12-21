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

import {forecast,breakdown} from './billing.js';
test('weekly renewals repeat within a 30-day window without posting expenses',()=>{
  const calendar=forecast([{name:'DramaBox',price:19900,cycle:'Weekly',next:at+day}],at);
  assert.equal(calendar.length,5);
  assert.equal(calendar.reduce((n,r)=>n+r.price,0),99500);
  assert.equal(forecast([{price:99,next:at-1,cycle:'Weekly'}],at).length,0);
});
test('January anchor survives February',()=>{
  const t=new Date(2027,0,31,12).getTime();
  const result=forecast([{price:99,next:nextBill(t,'Monthly'),anchor:31,cycle:'Monthly'}],t,70);
  assert.deepEqual(result.map(r=>new Date(r.at).getDate()),[28,31]);
});
test('manual receipt links are reversible and do not create expenses',()=>{
  const events=[{...bill,key:'bill.event.a'}];
  const payments=[pay(1),pay(2)];
  const manual=id=>project(payments,events,{},[],[{key:'bill.choice.bill.event.a',id}]);
  assert.equal(manual('2').orders.find(r=>r.linked).id,'2');
  assert.equal(manual('').review[0].candidates.length,2);
  assert.equal(manual('2').orders.reduce((a,b)=>a+b.paise,0),25000);
  assert.ok(!manual('missing').orders.some(r=>r.linked));
});
test('conflicting payment references cannot be linked even manually',()=>{
  const r=project([pay(1)],[{...bill,ref:'123456789012',key:'e'}],{},[{key:'upi.label.1',ref:'123456789013'}],[{key:'bill.choice.e',id:'1'}]);
  assert.equal(r.review[0].candidates.length,0);
  assert.ok(!r.orders.some(x=>x.linked));
});
test('product category learning keeps totals and incomplete receipts do not allocate',()=>{
  const r=project([pay(1)],[bill],{},[],[],[{key:'bill.rule.milk',category:'Groceries'}]);
  assert.deepEqual(breakdown(r.orders),[['Groceries',12500]]);
  assert.deepEqual(breakdown([{...r.orders[0],paise:15000}]),[]);
  assert.equal(receipt('Zepto\nMilk ₹75\nBread ₹50',at,'Receipt').paise,0);
});
test('a trial or pre-debit notice alone never invents an upcoming debit',()=>{
  const r=project([],[receipt('DramaBox weekly trial ₹199',at,'Receipt')]);
  assert.equal(r.plans[0].next,0);
});

test('processor-only Activity debit appears in Shopping from BHIM payee or explicit choice with no new spend',()=>{
  const ledger=[pay(1,'Payment processor',800)];
  const tag={key:'bill.merchant.1',name:'Zepto'};
  const show=(label={},tags=[])=>project(ledger,[],{},[{key:'upi.label.1',app:'BHIM',...label}],[],[],tags);
  assert.equal(show().available.length,1);
  assert.equal(show().orders.length,0);
  for(const result of [show({payee:'Kiranakart Technologies Private Limited'}),show({vpa:'zepto@ybl'}),show({},[tag])]){
    assert.equal(result.orders.length,1);
    assert.equal(result.orders[0].id,'1');
    assert.equal(result.orders[0].paise,80000);
    assert.equal(result.available.length,0);
    assert.equal(result.orders[0].products.length,0);
  }
  assert.equal(show({vpa:'notzepto@ybl'}).orders.length,0);
  assert.equal(show({},[{...tag,name:''}]).orders.length,0);
  assert.equal(ledger[0].merchant,'Payment processor');
  assert.equal(ledger.length,1);
});

import {shoppingStats} from './billing.js';
test('retail receipts route to Shopping with fees and discounts, excluding payment and streaming brands',()=>{
  for(const merchant of ['Amazon.in','Flipkart','Blinkit','Zepto']){
    const e=receipt(merchant+' order AB1234\nMilk ₹120\nHandling fee ₹10\nDiscount -₹5\nGrand total ₹125',at,'Receipt');
    const r=project([pay(1,merchant)],[e]);
    assert.equal(r.orders.length,1);
    assert.equal(r.plans.length,0);
    assert.equal(r.orders[0].linked,true);
    assert.deepEqual(r.orders[0].products.map(p=>p.paise),[12000,1000,-500]);
  }
  assert.equal(project([pay(1,'Amazon Pay'),pay(2,'Amazon Prime'),pay(3,'MyZeptoFriend')],[]).orders.length,0);
});
test('credit follows reconciled processor debit and a pending refund cannot claim a credit',()=>{
  const e=receipt('Blinkit order AB1234 Grand total ₹125 UPI Ref 123456789012',at,'Receipt');
  const pending=receipt('Blinkit order AB1234 Refund initiated ₹25',at,'Receipt');
  const credit={...pay(2,'Processor',25),type:'income',linkedTo:'1',adjustment:'Refund'};
  const r=project([pay(1,'Processor'),credit],[e,pending],{},[{key:'upi.label.1',ref:e.ref}]);
  assert.ok(e.ref);
  assert.equal(r.orders.find(o=>o.id==='2').linked,false);
  assert.equal(r.orders.find(o=>o.pending).id,undefined);
  assert.deepEqual(shoppingStats(r.orders).stores,[{name:'Blinkit',count:1,paid:12500,credited:2500}]);
});
test('price ranges count distinct balanced bills and exclude unposted orders',()=>{
  const row={...bill,id:'1',linked:true};
  const second={...row,id:'2',products:[{label:'Milk',category:'Dairy',paise:12500}]};
  assert.deepEqual(shoppingStats([row,second,bill,{...row,id:'3',paise:10}]).repeats,
    [{label:'Milk',count:2,min:7500,max:12500}]);
});

test('COD stays manual across delivery updates unless a UPI reference agrees',()=>{
  const cod={...receipt('Myntra order MN1234 COD ₹125',at,'Receipt'),key:'m'};
  const payments=[pay(1,'Myntra')];
  const events=[cod,{...cod,cod:false,status:'Delivered',key:'d',at:at+1}];
  assert.equal(project(payments,events).review[0].candidates.length,1);
  assert.equal(project(payments,events,{},[],[{key:'bill.choice.m',id:'1'}]).orders[0].linked,true);
  assert.equal(project(payments,[{...cod,ref:'123456789012'}],{},[{key:'upi.label.1',ref:'123456789012'}]).orders[0].linked,true);
});
test('partial credits stay separate and never use the grand total as a refund',()=>{
  const base='Big Basket order BB1234\nGrand total ₹125\n';
  const refund=body=>receipt(base+body,at,'Receipt');
  assert.equal(refund('Refund processed').paise,0);
  assert.equal(refund('Refund initiated ₹25').pending,true);
  const events=['111111111111','222222222222'].map(ref=>({...refund('Refund amount ₹25'),ref,key:ref}));
  const payments=events.map((_,i)=>({...pay(i+2,'BigBasket',25),type:'income'}));
  const labels=events.map((e,i)=>({key:'upi.label.'+(i+2),ref:e.ref}));
  const result=project([pay(1,'BigBasket'),...payments],events,{},labels);
  assert.equal(result.orders.filter(o=>o.linked).length,2);
  assert.equal(shoppingStats(result.orders).stores[0].credited,5000);
  assert.equal(project(payments,[events[0]]).orders.some(o=>o.linked),false);
});
test('retail recognition keeps restaurant payments separate',()=>{
  for(const name of ['Instamart','Meesho','BigBasket','Myntra']){
    assert.equal(project([pay(1,name)],[]).orders[0].name,name);
  }
  assert.equal(project([pay(1,'Swiggy')],[]).orders.length,0);
});

import {subscriptionAlerts} from './commerce.js';
test('cancellation keeps historical debit and paid-through date under one account',()=>{
  const parse=(text,time)=>({...receipt('Netflix order AB1234 '+text,time,'Receipt'),alias:'Family'});
  const events=[parse('Premium plan monthly paid ₹125',at),parse('cancelled access until 2026-03-01',at+day)];
  const {plans}=project([pay(1,'Netflix')],events);
  assert.equal(plans.length,1);
  assert.equal(plans[0].tier,'Premium');
  assert.equal(plans[0].total,12500);
  assert.equal(plans[0].next,0);
  assert.equal(subscriptionAlerts(plans,at)[0].at,new Date(2026,2,1,12).getTime());
});
test('trials and retries remain outside paid calendar and preserve dates',()=>{
  for(const [text,key] of [['trial ends 2026-02-05','trialEnd'],['failed retry on 5 Feb 2026','retry']]){
    const e=receipt('DramaWave weekly ₹199 '+text+' renews on 2026-02-06',at,'Google Play');
    const {plans}=project([],[e]);
    assert.equal(plans[0][key],new Date(2026,1,5,12).getTime());
    assert.equal(plans[0].next,0);
    assert.equal(plans[0].total,0);
    assert.equal(subscriptionAlerts(plans,at).length,1);
  }
  assert.equal(receipt('Netflix renews on 2026-02-31',at,'Receipt').due,0);
});
test('separate accounts surface overlap and yearly reminders without posting notices',()=>{
  const events=['Family','Personal'].map(alias=>({...receipt('Netflix yearly scheduled ₹999 renews on 2026-02-24',at,'Receipt'),alias}));
  const {plans}=project([],events);
  assert.equal(plans.length,2);
  assert.equal(subscriptionAlerts(plans,at).length,4);
  assert.ok(plans.every(p=>p.count===0));
});
test('a confirmed subscription price rise surfaces in reminders',()=>{
  const {plans}=project([pay(1,'Netflix',100),pay(2,'Netflix',150)],[]);
  assert.equal(subscriptionAlerts(plans,at)[0].label,'Price increased');
});

test('unit prices require explicit counts on balanced receipts, not package weights',()=>{
  const sample=(id,line)=>({...receipt('Zepto order AB12'+id+'\n'+line+' ₹120\nGrand total ₹120',at,'Receipt'),id,linked:true});
  const rows=[sample('1','Milk 500ml × 2'),sample('2','Milk 500ml Qty: 3'),sample('3','Milk 500ml')];
  assert.deepEqual(shoppingStats(rows).repeats,[{label:'Milk 500ml',count:2,min:4000,max:6000,unit:true}]);
  assert.deepEqual(breakdown(rows),[['Dairy',36000]]);
});
test('store selection preserves original debit and rejects unknown aliases',()=>{
  const ledger=[pay(1,'Payment processor')];
  const select=name=>project(ledger,[],{},[],[],[],[{name,key:'bill.merchant.1'}]);
  assert.equal(select('Blinkit').orders[0].name,'Blinkit');
  assert.equal(select('Unknown').orders.length,0);
  assert.equal(ledger[0].merchant,'Payment processor');
});
test('conflicting account evidence blocks automatic receipt linking even with identical reference',()=>{
  const ref='123456789012';
  const result=project([pay(1)],[{...bill,ref,key:'test',account:'1234'}],{},[{key:'upi.label.1',ref,masked:'5678'}]);
  assert.equal(result.orders.filter(r=>r.linked).length,0);
  assert.equal(result.review[0].candidates.length,0);
});

import {renewalHolds} from './billing.js';
test('dated price notices change forecasts without changing recorded payments',()=>{
  const notice=receipt('Netflix monthly scheduled ₹250 renews on 2026-02-10',at+day,'Receipt');
  const {plans}=project([pay(1,'Netflix',199)],[notice]);
  assert.equal(plans[0].total,19900);
  assert.equal(plans[0].price,25000);
  assert.equal(plans[0].prior,19900);
  assert.ok(subscriptionAlerts(plans,at).some(a=>a.label==='Check upcoming price'));
  assert.equal(renewalHolds(plans,'2026-02-05','2026-02-10').length,0);
  assert.equal(renewalHolds(plans,'2026-02-05','2026-02-11')[0].outstanding,25000);
});
test('renewal holds preserve local dates and skip stopped plans',()=>{
  const plans=[{name:'Service',next:+new Date(2026,11,25,11),cycle:'Weekly',price:9900},{next:0,price:10000}];
  assert.deepEqual(renewalHolds(plans,'2026-12-25','2027-01-08').map(h=>h.due),['2026-12-25','2027-01-01']);
});
test('Zepto order and BHIM reference-only alert enrich one SMS debit in either order',()=>{
  const ref='123456789012';
  const ledger=[{...pay(1,'Processor'),sms_address:'AD-HDFCBK',source:'sms',upiInfo:{app:'BHIM',ref}}];
  const sms={1:['A/c XX1234 debited ₹125 UPI Ref '+ref]};
  const alert={...receipt('Zepto paid ₹125 UPI Ref '+ref,at,'Zepto'),key:'a'};
  const invoice={...bill,ref,key:'b'};
  for(const events of [[alert,invoice],[invoice,alert]]){
    const r=project(ledger,events,sms);
    assert.equal(r.orders.length,1);
    assert.equal(r.orders[0].order,'ZX1234');
    assert.equal(r.orders[0].bank,'HDFC Bank');
    assert.equal(r.orders[0].app,'BHIM');
    assert.equal(r.orders[0].products.length,2);
    assert.equal(r.review.length,0);
  }
  assert.equal(project(ledger,[invoice],{1:['UPI Ref 999999999999']}).review.length,1);
  for(const conflict of [{order:'ZX5678'},{account:'4567',order:''},{paise:5500}]){
    const r=project(ledger,[{...invoice,account:'1234'},{...invoice,key:'c',...conflict}],sms);
    assert.equal(r.review.length,2);
    assert.ok(r.orders.every(x=>!x.linked));
  }
});
