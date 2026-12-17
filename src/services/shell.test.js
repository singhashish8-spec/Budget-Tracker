import test from 'node:test';
import assert from 'node:assert/strict';
import { validShell } from './shell.js';

test('supported bridge requires valid source scope',()=>{
  const ok={bridge:2,version:'2.0.0-rc1',code:8,sources:['BHIM'],available:['BHIM'],granted:true};
  assert.equal(validShell(ok),true);
  for(const bad of [undefined,null,{},...[
    {bridge:1},{bridge:3},{granted:'yes'},{code:7},{available:[]},{sources:'BHIM'}
  ].map(patch=>({...ok,...patch}))]) assert.equal(validShell(bad),false);
});
