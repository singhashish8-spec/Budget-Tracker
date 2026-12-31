import test from 'node:test';
import assert from 'node:assert/strict';
import {memoryKey} from './learned.js';
test('category memory distinguishes direction and payment addresses, ignores references',()=>{
 const t={merchant:'  Pan   Shop ',type:'expense'};
 assert.equal(memoryKey(t),memoryKey({merchant:'pan shop'}));
 assert.notEqual(memoryKey(t),memoryKey({...t,type:'income'}));
 assert.equal(memoryKey({merchant:'Debit'}),'');
 assert.equal(memoryKey({...t,bnpl:true}),'');
 assert.equal(memoryKey({...t,upiInfo:{vpa:'SHOP@bank',ref:'123'}}),memoryKey({vpa:'shop@bank'}));
 assert.notEqual(memoryKey({...t,vpa:'a@bank'}),memoryKey({...t,vpa:'b@bank'}));
});
