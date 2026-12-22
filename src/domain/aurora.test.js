import test from 'node:test';
import assert from 'node:assert/strict';
import {spendingComparison,reviewSummary,defaults,preferences,groupMerchants,matchActivity,evidenceMap} from './aurora.js';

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
test('review counts only pending decisions and counts each capture once',()=>{
  const receipts=[{requested:''},{requested:null}];
  assert.deepEqual(reviewSummary([{cat:null},{adjustment:'Duplicate'}],[{id:1}],[{id:1},{id:2,action:'ignore'}],receipts),
    {total:3,categories:1,payments:1,open:[receipts[1]]});
});
test('custom Home sizes allow only supported blocks and restore defaults',()=>{
  assert.deepEqual(preferences({sizes:{Merchants:'Large',Review:'Wide',fake:'Small'}}).sizes,{Merchants:'Large'});
  assert.deepEqual(preferences({sizes:{}}).sizes,{});
});
test('compare like dates across years and avoid double counting posted refunds',()=>{
  const activity=[...rows,{...rows[0],id:'d',occurred_at:+new Date(2026,11,2)},{...rows[0],id:'e',netPaise:0,occurred_at:+now}];
  for(const dim of ['Category','Merchant','Payment app']){
    const r=spendingComparison(activity,map,[],dim,0,now);
    assert.equal(r.spent,1505);
    assert.equal(r.prior,50025);
    assert.equal(r.income,0);
    assert.equal(r.groups.reduce((s,g)=>s+g.spent,0),r.spent);
  }
  assert.equal(spendingComparison(activity,map,[],'Merchant',-1,now).spent,100050);
  const march=spendingComparison([],map,[],'Category',0,new Date(2024,2,31));
  assert.equal(+march.previousEnd,+new Date(2024,2,1));
});

import {dueLabel,greeting,recentPayments} from './presentation.js';

test('display modes preserve custom order, pins and size overrides',()=>{
  const saved={blocks:[...defaults.blocks].reverse(),pins:['zepto'],hidden:['Review'],sizes:{Merchants:'Small'}};
  assert.deepEqual(preferences({...saved,mode:'unrecognised'}),{...defaults,...saved});
  const p=preferences({...saved,mode:'Advanced'});
  assert.equal(p.mode,'Advanced');
  assert.deepEqual(recentPayments(rows,map,p).map(t=>t.id),['c','b']);
});

test('recent payments stay separate, stable and respect archives',()=>{
  assert.deepEqual(recentPayments(rows,map,defaults).map(t=>t.id),['c','b','a']);
  assert.deepEqual(recentPayments(rows,map,{...defaults,archives:['zepto']}),[rows[2]]);
  assert.deepEqual(recentPayments([rows[1],{...rows[1],id:'d'}],map,defaults).map(t=>t.id),['b','d']);
});

test('renewal labels use local calendar dates across midnight and New Year',()=>{
  const eve=new Date(2026,11,31,23,58);
  assert.equal(dueLabel(+new Date(2027,0,1),eve),'Tomorrow');
  assert.equal(dueLabel(+eve-1000,eve),'Today');
  assert.equal(dueLabel(0,eve),'');
  assert.equal(dueLabel(+new Date(2026,11,30),eve),'Check status');
  assert.deepEqual([11,12,17].map(greeting),['Good morning','Good afternoon','Good evening']);
});
