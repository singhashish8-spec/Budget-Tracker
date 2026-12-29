import test from 'node:test';
import assert from 'node:assert/strict';
import {movement,isRefund,displayName} from './listDisplay.js';
import {preferences} from './aurora.js';
test('activity totals use paise, retain bank refunds and exclude duplicate copies',()=>{
 const rows=[{type:'expense',amount:10.01},{type:'expense',amount:0.02},{amount:10.01,type:'expense',adjustment:'Duplicate'},{type:'income',adjustment:'Refund',amount:3}];
 assert.deepEqual(movement(rows),{sent:10.03,received:3});
 assert.ok(isRefund(rows[3]));
 assert.equal(displayName('THE SMOKE SHOP'),'The Smoke Shop');
 assert.equal(displayName('BHIM@upi'),'BHIM@upi');
 assert.equal(preferences({}).density,'Compact');
 assert.equal(preferences({density:'Relaxed'}).density,'Relaxed');
});