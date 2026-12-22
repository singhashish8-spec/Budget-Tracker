import { compatible } from './reconciliation.js';
import { transactionPaise } from './money.ts';

// A reference on its own is never authority to discard an alert.
export function uniquePayment(item,history){
  if(!/^\d{12}$/.test(item.ref||''))return null;
  const candidates=history.filter(t=>t.type===item.type&&t.ref===item.ref&&t.adjustment!=='Duplicate');
  if(candidates.length!==1)return null;
  const t=candidates[0];
  if(t.conflict||!compatible(t,item)||transactionPaise(t.amount)!==transactionPaise(item.amount))return null;
  return t;
}
