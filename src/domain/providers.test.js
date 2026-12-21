import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sourceName,sourceType,providerEvent,amazonPackage,allSources,directSources} from './providers.js';
import {project,service} from './commerce.js';
import {permitted} from './automation.js';

const event=(pkg,text,channel)=>({package:pkg,title:'',postedAt:123456789,text,channel});
test('native allowlist, package visibility and web consent agree for every source',()=>{
  const base='android/app/src/main/';
  const policy=readFileSync(base+'java/com/budgettracker/app/CapturePolicy.java','utf8');
  const manifest=readFileSync(base+'AndroidManifest.xml','utf8');
  const channels=new Set(['Amazon','Amazon Prime']);
  for(const [,pkg,name] of policy.matchAll(/map\.put\("([^"]+)","([^"]+)"\)/g)){
    assert.ok(manifest.includes('android:name="'+pkg+'"'),name);
    const item=event(pkg,'',name);
    assert.equal(sourceName(item),name);
    assert.equal(permitted(item,[name]),true);
    assert.equal(permitted(item,[]),false);
    assert.equal(permitted({...item,package:pkg+'.fake'},[name]),false);
    channels.add(name);
  }
  assert.deepEqual(channels,new Set(allSources));
  assert.equal(channels.size,38);
});
test('Amazon India shopping, Prime and Pay require separate consent',()=>{
  for(const channel of ['Amazon','Amazon Prime','Amazon Pay']){
    const item=event(amazonPackage,'Amazon order AB1234 confirmed ₹120',channel);
    for(const name of ['Amazon','Amazon Prime','Amazon Pay'])assert.equal(permitted(item,[name]),name===channel);
    if(channel==='Amazon Pay')assert.equal(providerEvent(item),null);
    else assert.equal(providerEvent(item).name,channel);
  }
  assert.equal(sourceName(event(amazonPackage,'')),'Amazon Pay');
});
test('all opted-in merchant alerts produce evidence only, even with another brand in the title',()=>{
  for(const [pkg,name] of directSources){
    const store=sourceType(name)==='Shopping';
    const text=store?'Order AB1234 confirmed ₹120':'Monthly subscription renewed ₹120';
    const item=event(pkg,text);
    const e=providerEvent({...item,title:'Amazon'});
    assert.equal(e.name,name);
    assert.equal(e.paise,12000);
    const r=project([],[{...e,key:'test'}]);
    if(store)assert.equal(r.orders[0].id,undefined);
    else assert.equal(r.plans[0].total,0);
    assert.equal(providerEvent(event(pkg,'OTP '+text)),null);
  }
});
test('vertical drama passes and coins stay separate from subscriptions',()=>{
  assert.equal(service('Fleek Reels monthly'),'FlickReels');
  const e=providerEvent(event('com.storymatrix.drama','Coins purchased ₹89'));
  assert.equal(e.status,'One-off');
  assert.equal(project([],[e]).plans.length,0);
  assert.equal(providerEvent(event('com.netflix.mediaclient','Subscription renewal due ₹299')).status,'Notice');
});
