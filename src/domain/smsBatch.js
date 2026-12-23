import {transactionPaise} from './money.ts';

const time=t=>Number(t.occurredAt??t.occurred_at??t.sms_date??t.postedAt??t.created_at);
export function eligibleSms(rows,posted,captures=[]){
  const pending=rows.filter(r=>!r.action);
  const others=[...posted,...pending,...captures];
  return pending.filter(r=>{
    if(r.source!=='sms'||!r.id?.startsWith('sms-')||r.reason!=='Verify payment'||!r.merchant?.trim()||
      !['income','expense'].includes(r.type)||!(time(r)>0&&time(r)<=Date.now()))return false;
    try{if(transactionPaise(r.amount)<=0)return false;}catch{return false;}
    return !others.some(t=>{
      if(t===r||t.type!==r.type)return false;
      const a=r.upiInfo,b=t.upiInfo||t;
      if(a?.ref&&a.ref===b.ref)return true;
      if(a?.transactionId&&a.transactionId===b.transactionId)return true;
      if(Number(t.amount)!==Number(r.amount))return false;
      const delta=Math.abs(time(r)-time(t));
      if(delta<=300000)return true;
      if(a?.ref&&b.ref&&a.ref!==b.ref)return false;
      return !time(t)||delta<86400000||new Date(time(r)).toDateString()===new Date(time(t)).toDateString();
    });
  }).sort((a,b)=>time(b)-time(a));
}
