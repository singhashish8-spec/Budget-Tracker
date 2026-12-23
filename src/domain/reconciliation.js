import { transactionPaise } from './money.ts';

export const prefix = 'reconcile.v1.';
export const kinds = {refund:'Refund', reversal:'Reversal', transfer:'Own transfer', duplicate:'Duplicate'};
export const net = t => t.netPaise == null ? t.amount : t.netPaise / 100;
export function reasonForReview(body) {
  if (/\b(?:refund(?:ed)?|reversal|reversed|chargeback)\b/i.test(body)) return 'Possible refund or reversal';
  if (/\b(?:(?:own|self|internal)[ -]transfer|transfer(?:red)? (?:to|between) (?:my|your|own|self)|credit card (?:bill|payment))\b/i.test(body)) return 'Possible transfer or card settlement';
  return '';
}
export function compatible(a,b){
  return ['app','bank','masked','ref'].every(k=>!a?.[k]||!b?.[k]||String(a[k]).trim().toLowerCase()===String(b[k]).trim().toLowerCase());
}
export function combine(a={},b={}){
  if(!compatible(a,b)) throw Error('Conflicting bank, account, app or reference. Check both records.');
  const info=Object.fromEntries(['app','bank','ref','masked','vpa','payee'].map(k=>[k,a[k]||b[k]||'']));
  if(a.transactionId||b.transactionId)info.transactionId=a.transactionId||b.transactionId;
  info.sources=[...new Set([...(Array.isArray(a.sources)?a.sources:[]),...(Array.isArray(b.sources)?b.sources:[])])];
  return info;
}
export function relationship(kind, original, other){
  if(!original||!other||original.id===other.id||!Object.hasOwn(kinds,kind)) throw Error('Choose two different entries');
  const amount=transactionPaise(other.amount), gross=transactionPaise(original.amount);
  if(!amount || !gross) throw Error('Check amounts');
  if(kind==='duplicate'){
    if(original.type!==other.type||gross!==amount||!compatible(original.upiInfo,other.upiInfo)) throw Error('Different payments cannot be combined');
  }else{
    if(original.type!=='expense'||other.type!=='income') throw Error('Select a debit and its credit');
    if(kind==='refund'?amount>gross:amount!==gross) throw Error('Check the credited amount');
    if(kind==='reversal' && !compatible({masked:original.upiInfo?.masked,bank:original.upiInfo?.bank},other.upiInfo)) throw Error('Check the reversal account');
    if(kind==='transfer' && original.account && original.account===other.account && original.upiInfo?.masked && original.upiInfo.masked===other.upiInfo?.masked) throw Error('Check the transfer accounts');
  }
  return {kind,original:original.id,other:other.id,amount,gross,direction:original.type};
}
// Restate spend in the original purchase period. Keep both bank movements in Activity.
export function reconcileRows(rows,links){
  const map=new Map(rows.map(t=>{
    const row={...t,netPaise:transactionPaise(t.amount)};
    delete row.adjustment;
    delete row.linkedTo;
    delete row.hasLinks;
    return [t.id,row];
  }));
  const used=new Set(), parents=new Set(), issues=[];
  for(const link of links){
    const a=map.get(link.original), b=map.get(link.other);
    try{
      const check=relationship(link.kind,a,b);
      if(!Object.keys(check).every(k=>check[k]===link[k])||used.has(b.id)||used.has(a.id)||parents.has(b.id)||
         (parents.has(a.id)&&!(a.adjustment==='Refund'&&link.kind==='refund'))||
         a.netPaise<link.amount) throw Error('Conflicting or stale link');
      a.hasLinks=b.hasLinks=true;
      parents.add(a.id);
      used.add(b.id);
      b.netPaise=0;
      b.adjustment=kinds[link.kind];
      b.linkedTo=a.id;
      if(link.kind!=='duplicate'){
        a.netPaise-=link.amount;
        a.adjustment=kinds[link.kind];
      }
    }catch{issues.push(link);}
  }
  return {rows:[...map.values()],issues};
}
