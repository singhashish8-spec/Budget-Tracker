import {transactionPaise} from './money.ts';

export function mergeSummary(data,current){
  const local=new Map(current.map(t=>[t.id,t]));
  let existing=0,changed=0;
  for(const t of data.transactions){
    const other=local.get(t.id);
    if(!other)continue;
    existing++;
    if(t.type!==other.type||transactionPaise(t.amount)!==transactionPaise(other.amount))changed++;
  }
  return {added:data.transactions.length-existing,existing,changed,
    documents:data.warrantyDocuments?.length||0,
    missing:(data.warrantyDocuments||[]).filter(d=>!d.id||!d.data).length};
}
