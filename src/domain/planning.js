import { service } from './commerce.js';
import { transactionPaise } from './money.ts';
import { parseCsv, detectDelimiter } from '../services/csvImport.js';

export const merchants = ['Amazon','Flipkart','Zepto','Blinkit'];
export const iso = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export function validDay(day) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10) === day;
}
export function instalment(r, month, records, txns) {
  if (!validDay(month+'-01')) throw Error('Select a month');
  const [year,m] = month.split('-').map(Number);
  const start = new Date(r.start_at || r.created_at);
  const offset = (year-start.getFullYear())*12+m-1-start.getMonth();
  if ((r.start_at && offset < 0) || (r.term_count && offset >= r.term_count)) return null;
  const due = month+'-'+String(Math.min(r.due_day,new Date(year,m,0).getDate())).padStart(2,'0');
  const items = records.filter(x=>x.loan===r.id && x.month===month);
  const expected = transactionPaise(r.amount);
  let paid = 0;
  let conflict = false;
  for (const x of items) {
    if (!Number.isSafeInteger(x.paise) || x.paise<=0 || !validDay(x.date) || x.due!==due || x.expected!==expected ||
      (x.txn && (!txns.some(t=>t.id===x.txn && t.type==='expense' && transactionPaise(t.amount)===x.paise)
      || records.filter(p=>p.txn===x.txn).length!==1))) conflict=true;
    else paid+=x.paise;
  }
  const earlier = records.filter(x=>x.loan===r.id && x.closed && x.month<month);
  const closed = earlier.length===1;
  if (earlier.length>1 || (closed && instalment(r,earlier[0].month,records,txns)?.status!=='Paid')) conflict=true;
  if (paid>expected || (closed && items.length) || (items.some(x=>x.closed) && paid!==expected)) conflict=true;
  const status = conflict?'Review evidence':closed?'Closed':paid===expected?'Paid':paid?'Partial':r.paid_for===month?'Marked paid previously':'Unknown';
  return {due,items,expected,paid,status,outstanding:conflict?null:closed?0:expected-paid};
}

export function orderRows(text, enabled) {
  const [header,...rows]=parseCsv(text.trim(),detectDelimiter(text));
  if (header?.join(',').toLowerCase()!=='merchant,reference,date,amount,status,refund') throw Error('Check the CSV headings');
  const result=new Map();
  for (const [i,row] of rows.entries()) {
    const [merchant,ref,date,amount,status,refund]=row.map(x=>x.trim());
    if (!enabled.includes(merchant) || !merchants.includes(merchant) || !/^[\w.-]{1,80}$/.test(ref) ||
        !validDay(date) || row.length!==6 || !['ordered','delivered','cancelled','returned'].includes(status))
      throw Error('Check selected merchants and row '+(i+2));
    const total=transactionPaise(amount), requested=transactionPaise(refund||'0');
    const id=merchant+'/'+ref;
    if (!total || requested>total || result.has(id)) throw Error('Check totals or duplicate order on row '+(i+2));
    result.set(id,{id,merchant,ref,date,total,status,requested});
  }
  if (!result.size) throw Error('No order rows');
  return [...result.values()];
}

export function merchantSuggestions(enabled, txns) {
  return txns.filter(t=>{
    const name=service(t.merchant||'');
    return merchants.includes(name)&&enabled.includes(name);
  });
}
