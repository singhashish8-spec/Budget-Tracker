import test from 'node:test';
import assert from 'node:assert/strict';
import {serialCapture,retryDelay,permitted,captureJournal,captureAdvice} from './automation.js';
import {mergeSummary} from './recovery.js';

test('one active notification drain and one coalesced resume',async()=>{
  const calls=[];
  let active=0;
  const run=serialCapture(async only=>{
    assert.equal(++active,1);
    calls.push(only);
    await Promise.resolve();
    active--;
  });
  await Promise.all([run(true),run(true),run(false),run(false)]);
  assert.deepEqual(calls,[true,false]);
});
test('failed work releases the queue and retries back off to a fixed cap',async()=>{
  let count=0;
  const run=serialCapture(()=>{if(!count++)throw Error('read');return true;});
  await assert.rejects(run(),/read/);
  assert.equal(await run(),true);
  assert.deepEqual([0,1,4,55].map(retryDelay),[12000,24000,192000,192000]);
});
test('only allowed packages pass and diagnostics flag gaps',()=>{
  for(const [pkg,name] of [['com.zeptoconsumerapp','Zepto'],['in.org.npci.upiapp','BHIM'],['com.google.android.apps.messaging','Google Messages'],['com.android.vending','Google Play']]){
    assert.ok(permitted({package:pkg},[name]));
    assert.equal(permitted({package:pkg},[]),false);
    assert.equal(permitted({package:pkg+'.copy'},[name]),false);
  }
  assert.match(captureAdvice({granted:true,sources:['BHIM'],connected:true,dropped:1}),/gaps/);
  assert.match(captureAdvice({granted:false}),/access/);
});
test('history is bounded and drops unexpected fields on every write',()=>{
  let rows=[{text:'private'}];
  for(let i=0;i<30;i++)rows=captureJournal(rows,{text:'private',merchant:'private',read:i,failed:i===29},i);
  assert.equal(rows.length,20);
  assert.equal(rows[0].read,29);
  assert.equal(rows[0].failed,true);
  assert.equal(JSON.stringify(rows).includes('private'),false);
});
test('preview separates new IDs, changed amounts and incomplete documents',()=>{
  const a={id:'a',amount:10,type:'expense'},b={...a,id:'b'};
  assert.deepEqual(mergeSummary({transactions:[a,b],warrantyDocuments:[{id:'w'}]},[{...a,amount:10.01}]),
    {added:1,existing:1,changed:1,documents:1,missing:1});
});
