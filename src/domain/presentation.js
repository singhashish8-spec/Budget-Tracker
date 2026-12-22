import {paymentTime} from './upi.js';
import {merchantOf} from './aurora.js';

export const modes = {
  Essential:'Two recent payments and a compact summary',
  Comfortable:'Three recent payments and purchase details',
  Advanced:'Five recent payments, income and cash flow'
};

export function greeting(hour) {
  return hour<12?'Good morning':hour<17?'Good afternoon':'Good evening';
}

// Day numbers on the local calendar, including dates either side of a DST change.
export function dueLabel(timestamp, now=new Date()) {
  if (!Number.isFinite(timestamp)||timestamp<=0) return '';
  const day=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());
  const n=(day(new Date(timestamp))-day(now))/86400000;
  return n<0?'Check status':n===0?'Today':n===1?'Tomorrow':'In '+n+' days';
}

export function recentPayments(rows,map,prefs) {
  const hidden=new Set(prefs.archives);
  const limit=({Small:2,Large:10})[prefs.sizes.Merchants] ||
    ({Essential:2,Comfortable:3,Advanced:5})[prefs.mode] || 3;
  const latest=[];
  // Keep a bounded list even on a large statement. Preserve the order of ties.
  for (const row of rows) {
    if(hidden.size && hidden.has(merchantOf(row,map).toLowerCase())) continue;
    const time=paymentTime(row)||0;
    const i=latest.findIndex(other=>(paymentTime(other)||0)<time);
    if(i>=0)latest.splice(i,0,row);
    else if(latest.length<limit)latest.push(row);
    if(latest.length>limit)latest.pop();
  }
  return latest;
}
