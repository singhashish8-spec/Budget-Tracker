import * as repo from '../db/repo';
import {isShopping,project} from '../domain/commerce.js';

export async function summary(txns){
  const [events,texts,labels,choices,rules,assignments]=await Promise.all([repo.reviewRows('bill.event.'),repo.listSmsTextByTxn(),repo.reviewRows('upi.label.'),repo.reviewRows('bill.choice.'),repo.reviewRows('bill.rule.'),repo.reviewRows('bill.merchant.')]);
  return project(txns,events,texts,labels,choices,rules,assignments);
}
export async function storeEvent(event,id){
  const value=JSON.stringify(event);
  if(!id){
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
    id=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
  }
  await repo.setSetting('bill.event.'+id,value);
  window.dispatchEvent(new Event('bill-change'));
}

export async function chooseLink(key,id){
  await repo.setSetting('bill.choice.'+key,JSON.stringify({id}));
  window.dispatchEvent(new Event('bill-change'));
}
export async function classify(label,category){
  await repo.setSetting('bill.rule.'+encodeURIComponent(label.trim().toLowerCase()),JSON.stringify({category}));
  window.dispatchEvent(new Event('bill-change'));
}

export async function assignZepto(id,enabled,store='Zepto'){
  if(!isShopping(store))throw Error('Check selected store');
  if(enabled){
    const fresh=await summary(await repo.listTransactions());
    if(!fresh.available.some(t=>t.id===id))throw Error('This payment changed. Reopen Shopping.');
  }
  await repo.setSetting('bill.merchant.'+id,JSON.stringify({name:enabled?store:''}));
  window.dispatchEvent(new Event('bill-change'));
}
