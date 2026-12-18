import test from 'node:test';
import assert from 'node:assert/strict';
import { relationship, reconcileRows, compatible, combine, reasonForReview, prefix } from './reconciliation.js';
import { homeTotals, spendByCategory, topCategories } from '../state/selectors.js';
import { validateBackup } from '../db/restore.js';
import { parseSms, dedupeParsed } from '../services/smsParse.js';
import { buildReportHtml } from '../services/reportHtml.js';
const a={id:'a',amount:800.25,amount_paise:80025,type:'expense',cat:'food',merchant:'Shop',date:'1 Dec',account:'A'};
const b={...a,id:'b',type:'income',account:'B'};
const c={...b,id:'c',amount:150.15,amount_paise:15015};
const link=relationship('refund',a,c);
test('partial credit restates category, Home and report to the paise. Undo and replay preserve gross',()=>{
  const {rows}=reconcileRows([a,c],[link]);
  assert.deepEqual(homeTotals(rows),{spend:650.1,income:0,spendPct:0});
  assert.equal(spendByCategory(rows).food,650.1);
  assert.match(buildReportHtml(rows,[]),/650\.1/);
  assert.equal(reconcileRows(rows,[link]).rows[0].netPaise,65010);
  assert.equal(reconcileRows(rows,[]).rows[0].netPaise,80025);
  assert.equal(rows[0].amount,800.25);
  assert.equal(homeTotals([a,c]).spendPct,533);
});
test('full refund, reversal and own transfer leave no phantom income or invalid chart bars',()=>{
  for(const kind of ['refund','reversal','transfer']){
    const {rows}=reconcileRows([a,b],[relationship(kind,a,b)]);
    assert.equal(homeTotals(rows).spend,0);
    assert.equal(homeTotals(rows).income,0);
    assert.deepEqual(topCategories(rows,[]),[]);
  }
  assert.throws(()=>relationship('reversal',a,c));
  assert.throws(()=>relationship('transfer',a,c));
});
test('stale, duplicated and overallocated links fail closed',()=>{
  const links=[link,link,relationship('refund',a,b)];
  assert.equal(reconcileRows([a,b,c],links).issues.length,2);
  assert.equal(reconcileRows([{...a,amount:99},c],[link]).issues.length,1);
  const backup={app:'Budget Tracker',transactions:[a,c],backupVersion:4,transactionUnit:'INR_PAISA',settings:[{key:prefix+c.id,value:JSON.stringify(link)}]};
  validateBackup(backup);
  assert.throws(()=>validateBackup({...backup,transactions:[a]}));
});
test('reference, account and app conflicts block merges. Missing details can be completed',()=>{
  const x={ref:'111111111111',bank:'Union Bank of India',masked:'1111'};
  assert.equal(combine(x,{app:'BHIM'}).bank,x.bank);
  for(const y of [{ref:'222222222222'},{masked:'3333'},{bank:'Other'}]){
    assert.equal(compatible(x,y),false);
    assert.throws(()=>combine(x,y));
    assert.throws(()=>relationship('duplicate',{...a,upiInfo:x},{...a,id:'d',upiInfo:y}));
  }
  const d={...a,id:'d'};
  assert.equal(homeTotals(reconcileRows([a,d],[relationship('duplicate',a,d)]).rows).spend,800.25);
});
test('same payee amount and minute is insufficient. Failures, pending payments and corrections',()=>{
  const entry={merchant:'Shop',date:1234,type:'expense',amount:123.45,rawSms:'first'};
  assert.equal(dedupeParsed([entry,{...entry,date:1235}]).length,2);
  assert.equal(dedupeParsed([{...entry,ref:'111111111111'},{...entry,ref:'222222222222',rawSms:'second'}]).length,2);
  assert.equal(dedupeParsed([{...entry,ref:'111111111111'},{...entry,ref:'111111111111',rawSms:'second'}]).length,1);
  for(const status of ['pending','failed','declined'])assert.equal(parseSms('INR 10 debited via UPI. Status '+status),null);
  for(const text of ['Self transfer','Refund credited','Debit reversed']) assert.ok(reasonForReview(text));
});

test('BHIM + SMS + Zepto stays one expense whichever payment source came first',async()=>{
  const {uniquePayment}=await import('./paymentMatch.js');
  const {receipt,project}=await import('./commerce.js');
  const {upiNotification}=await import('./upi.js');
  const ref='123456789012',at=Date.UTC(2026,11,18,7);
  const alert=upiNotification({package:'in.org.npci.upiapp',text:'You paid ₹800.25 to Zepto via UPI Ref '+ref});
  const sms={amount:800.25,type:'expense',ref,masked:'0025',bank:'Union Bank of India'};
  for(const [first,next] of [[sms,alert],[alert,sms]]){
    const original={...first,id:'payment',merchant:'Zepto',occurred_at:at};
    const matched=uniquePayment(next,[original]);
    assert.equal(matched.id,'payment');
    const info=combine(matched,next);
    const order=receipt('Zepto Order ZX9988\nMilk ₹500\nBread ₹300.25\nGrand total ₹800.25\nUPI Ref '+ref,at,'Receipt');
    const ledger=[original];
    const {orders}=project(ledger,[order,order],{},[{...info,key:'upi.label.payment'}]);
    assert.equal(orders.length,1);
    assert.equal(orders[0].app,'BHIM');
    assert.equal(orders[0].bank,'Union Bank of India');
    assert.equal(orders[0].products.length,2);
    assert.equal(homeTotals(ledger).spend,800.25);
    for(const change of [{amount:800},{ref:''},{type:'income'},{ref:'123456789013'},{bank:'Other',masked:'0011',app:'Paytm'}])
      assert.equal(uniquePayment({...next,...change},ledger),null);
    assert.equal(uniquePayment(next,[original,{...original,id:'another'}]),null);
  }
});
