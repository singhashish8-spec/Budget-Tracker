import * as repo from '../db/repo';
import {project} from '../domain/commerce.js';

export async function summary(txns){
  const [events,texts,labels]=await Promise.all([repo.reviewRows('bill.event.'),repo.listSmsTextByTxn(),repo.reviewRows('upi.label.')]);
  return project(txns,events,texts,labels);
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
