import { checked } from './ledger.ts';
import { transactionPaise } from './money.ts';
import { budgetRows, spendingForecast, txnTime } from '../state/selectors.js';

export function simulate(plan, purchase=0){
  if(plan.available===null)return null;
  if(checked(purchase)<0||checked(plan.days)<1)throw Error('Invalid scenario');
  const remaining=checked(plan.available-purchase);
  const daily=Math.floor(Math.max(0,remaining)/plan.days);
  const timeline=[];
  let balance=checked(plan.cash-purchase);
  for(const h of [...plan.deductions].sort((a,b)=>(a.due||'').localeCompare(b.due||''))){
    balance=checked(balance-h.outstanding);
    timeline.push({...h,balance});
  }
  return {remaining,daily,timeline,shortfall:Math.max(0,-remaining)};
}

export function outlook({txns,budgets,categories,salaryDay,netWorthItems},now=new Date()){
  const recorded=txns.filter(t=>txnTime(t)>0&&txnTime(t)<=+now);
  const periods=Array.from({length:4},(_,i)=>({
    start:+new Date(now.getFullYear(),now.getMonth()-i,1),income:0,expense:0
  }));
  const history=new Map(),current=[];
  for(const t of recorded){
    const index=periods.findIndex(m=>txnTime(t)>=m.start);
    if(index<0||!['expense','income'].includes(t.type))continue;
    const amount=t.netPaise??transactionPaise(t.amount);
    if(amount<=0)continue;
    const period=periods[index];
    period[t.type]=checked(period[t.type]+amount);
    const merchant=t.merchant?.trim().toLowerCase();
    if(t.type!=='expense'||!merchant)continue;
    if(!index)current.push({merchant,label:t.merchant,amount});
    else{
      if(!history.has(merchant))history.set(merchant,[]);
      history.get(merchant).push(amount);
    }
  }
  const unusual=[];
  for(const values of history.values()){
    if(values.length<3)continue;
    values.sort((a,b)=>a-b);
  }
  for(const row of current){
    const sample=history.get(row.merchant);
    if(!sample||sample.length<3)continue;
    const mid=Math.floor(sample.length/2);
    const typical=sample.length%2?sample[mid]:sample[mid-1]+Math.floor((sample[mid]-sample[mid-1])/2);
    if(row.amount>=2*typical)unusual.push({...row,typical});
  }
  const prior=periods.slice(1);
  const monthly=prior.every(m=>m.income&&m.expense)?
    Math.round(prior.reduce((n,m)=>checked(n+checked(m.income-m.expense)),0)/3):null;
  const active=r=>+r.window.start<=+now&&+now<+r.window.end;
  const options={salaryDay,now};
  const actual=budgetRows(recorded,categories,budgets,options).filter(active);
  const risks=spendingForecast(recorded,budgets,categories,options).filter(r=>active(r)&&r.spent<=r.limit);
  const items=netWorthItems.filter(i=>['asset','liability'].includes(i.kind));
  const worth=items.length?items.reduce((n,i)=>checked(n+(i.kind==='asset'?1:-1)*transactionPaise(i.amount)),0):null;
  return {month:periods[0],monthly,worth,unusual:unusual.sort((a,b)=>b.amount-a.amount).slice(0,3),
    over:actual.filter(r=>r.spent>r.limit),risks};
}
