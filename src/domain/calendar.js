import {transactionPaise} from './money.ts';
import {payCycleWindow} from '../utils/date.js';

export const dayKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export const day=s=>new Date(s+'T00:00:00');
export const shift=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
export const month=(d,n=0,number=1)=>new Date(d.getFullYear(),d.getMonth()+n,Math.min(number,new Date(d.getFullYear(),d.getMonth()+n+1,0).getDate()));
export function period(d,unit,pay=0){
  if(unit==='Year')return {start:new Date(d.getFullYear(),0,1),end:new Date(d.getFullYear()+1,0,1)};
  if(unit==='Month')return payCycleWindow(pay,d);
  const start=shift(d,unit==='Week'?-(d.getDay()+6)%7:0);
  return {start,end:shift(start,unit==='Week'?7:1)};
}
export function dates(start,end){
  const result=[];
  for(let d=start;d<end;d=shift(d,1))result.push(d);
  return result;
}
export const layers=['Expenses','Income','Refunds','Transfers','EMIs','Subscriptions','Bills','Card dues','Investments','Purchases','Notes','Payday','Warranties'];
export function classify(t,category=''){
  const name=t.merchant||'';
  const words=category+' '+name;
  if(t.adjustment==='Duplicate')return null;
  if(t.adjustment==='Transfer'||/\b(?:self transfer|own account transfer)\b/i.test(words))return 'Transfers';
  if(t.type==='income')return /refund|reversal/i.test(t.adjustment||category)||/\brefund(?:ed)?\b/i.test(name)?'Refunds':'Income';
  if(/credit card (?:bill|payment|repayment)|card settlement/i.test(words))return 'Card dues';
  if(t.cat==='invest'||/\bSIP\b|investment/i.test(category))return 'Investments';
  if(t.cat==='emi'||/\bEMI\b/i.test(words))return 'EMIs';
  if(t.cat==='subscriptions'||/subscription/i.test(category))return 'Subscriptions';
  return 'Expenses';
}
export function records(txns,categories){
  const labels=new Map(categories.map(c=>[c.id,c.label]));
  return txns.flatMap(t=>{
    const when=t.occurred_at??t.sms_date??t.created_at;
    const category=labels.get(t.cat)||'';
    const kind=classify(t,category);
    if(!kind||!when||!Number.isFinite(+new Date(when)))return [];
    const amount=transactionPaise(Math.abs(t.amount));
    const incoming=t.type==='income';
    const transfer=kind==='Transfers';
    const settlement=kind==='Card dues';
    return [{date:dayKey(new Date(when)),when,category,kind,t,amount,
      cash:transfer?0:incoming?amount:-amount,
      income:kind==='Income'?amount:0,
      spend:incoming||transfer||settlement?0:(t.netPaise??amount),
      refund:kind==='Refunds'&&!t.linkedTo?amount:0}];
  });
}
export function aggregate(events){
  const sums={income:0,spend:0,refund:0,cash:0,planned:0,due:0};
  for(const e of events){
    if(e.t){
      sums.income+=e.income;sums.spend+=e.spend;sums.refund+=e.refund;sums.cash+=e.cash;
    }else if(!e.done){
      sums.planned+=e.cash||0;
      if(e.cash<0)sums.due-=e.cash;
    }
  }
  return {...sums,net:sums.income-sums.spend+sums.refund};
}
export function balanceAt(events,base,today,target){
  if(!Number.isSafeInteger(base))return null;
  let balance=base;
  for(const e of events){
    if(target<today){
      if(e.t&&e.date>target&&e.date<=today)balance-=e.cash;
    }else if(!e.t&&!e.done&&e.date>=today&&e.date<=target)balance+=e.cash||0;
  }
  return balance;
}
export function summarise(days){
  const total=days.reduce((n,d)=>n+d.spend,0);
  const peak=days.reduce((a,b)=>!a||b.spend>a.spend?b:a,null);
  const average=group=>group.length?Math.round(group.reduce((n,d)=>n+d.spend,0)/group.length):null;
  const weekend=d=>[0,6].includes(d.date.getDay());
  return {total,peak:peak?.spend?peak:null,zero:days.filter(d=>!d.spend).length,
    average:average(days),weekday:average(days.filter(d=>!weekend(d))),weekend:average(days.filter(weekend))};
}
