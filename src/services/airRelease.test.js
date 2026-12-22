import test from 'node:test';
import assert from 'node:assert/strict';
import {availableRelease, sequence} from './airRelease.js';
const release={version:'1.14.0',size:1800000,changes:['Simpler menu'],sha256:'a'.repeat(64)};
const status={version:'1.9.0'};
test('Offer only a newer release with complete notes',()=>{
  assert.equal(availableRelease(release,status),release);
  for(const change of [{version:'1.14.0'},{highest:1015000},{next:'1.14.0'}])
    assert.equal(availableRelease(release,{...status,...change}),null);
  for(const change of [{changes:[]},{changes:[' ']},{size:0},{size:9000000},{sha256:'bad'}])
    assert.throws(()=>availableRelease({...release,...change},status));
  assert.throws(()=>sequence('01.14.0'));
});
