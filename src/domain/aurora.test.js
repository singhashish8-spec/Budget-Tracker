import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,preferences,groupMerchants,matchActivity,evidenceMap} from './aurora.js';

const now=new Date(2027,0,4);
const rows=[
  {merchant:'Processor',id:'a',type:'expense',amount:510.25,netPaise:50025,occurred_at:+new Date(2026,11,30),upiInfo:{app:'BHIM',bank:'Test Bank'}},
  {merchant:'Kiranakart Technologies Pvt Ltd',id:'b',type:'expense',amount:15.05,occurred_at:+now},
  {merchant:'Other',id:'c',type:'income',amount:10,netPaise:0,occurred_at:+now+1}
];
const map=evidenceMap({orders:[{id:'a',name:'Zepto',products:[{label:'Milk'}]}]});
test('receipt and alias project to one adjusted merchant without extra debits',()=>{
  const result=groupMerchants(rows,map,{...defaults,pins:['zepto']});
  assert.equal(result[0].count,2);
  assert.equal(result[0].latest.id,'b');
  assert.equal(result[0].spent,51530);
  assert.equal(result[1].received,0);
});
test('archiving changes visibility only',()=>{
  const p={...defaults,archives:['zepto']};
  assert.equal(groupMerchants(rows,map,p).length,1);
  assert.equal(groupMerchants(rows,map,p,true)[0].spent,51530);
  assert.deepEqual(matchActivity(rows,map,p),rows);
});
test('combine item, payment app, bank, amount and local month across year boundary',()=>{
  for(const q of ['Milk purchases','Zepto last month','Test Bank above ₹500','BHIM payments in December']){
    assert.deepEqual(matchActivity(rows,map,defaults,q,'All',now),[rows[0]]);
  }
  assert.deepEqual(matchActivity(rows,map,defaults,'above 510.25'),[]);
});
test('local tags and stars survive preference validation and invalid routes fall back',()=>{
  const p=preferences({stars:['a'],tags:{a:'Family',b:'bad'},tools:['x','x','x','x'],start:'unknown'});
  assert.deepEqual(p.tools,defaults.tools);
  assert.equal(p.start,'home');
  for(const scope of ['Shopping','UPI','Family','Starred'])assert.deepEqual(matchActivity(rows,map,p,'',scope),[rows[0]]);
});
