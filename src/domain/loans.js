import { checked } from './ledger.ts';
import { transactionPaise } from './money.ts';

export function eligibleDebit(t){
  return t.type==='expense'&&!t.adjustment&&t.amount>0&&
    (t.netPaise==null||t.netPaise===transactionPaise(t.amount));
}

export function loanDate(month,offset,day){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!Number.isInteger(day)||day<1||day>31)
    throw Error('Check month and due day');
  const [year,m]=month.split('-').map(Number);
  const end=new Date(Date.UTC(year,m+offset,0));
  end.setUTCDate(Math.min(day,end.getUTCDate()));
  return end.toISOString().slice(0,10);
}

export function suggestedDebit(t,loan,row){
  if(!eligibleDebit(t)||!row?.outstanding||transactionPaise(t.amount)!==row.outstanding)return false;
  const at=new Date(t.occurred_at||t.sms_date||t.created_at);
  const delta=Math.abs(Date.UTC(at.getFullYear(),at.getMonth(),at.getDate())-Date.parse(row.due));
  const label=loan.label.trim().toLowerCase();
  return delta<=7*86400000&&(t.cat==='emi'||(label.length>=3&&t.merchant?.toLowerCase().includes(label)));
}

// Inputs in paise and basis points. Round half up once per monthly interest charge.
export function compareLoan({principal,rate,emi,month,day,extra=0,fee=0}){
  if([principal,rate,emi,extra,fee].some(v=>checked(v)<0)||!principal||!emi||extra>principal||(!extra&&fee))
    throw Error('Check principal, rate, prepayment and fee.');
  function schedule(balance){
    const rows=[];
    let interest=0;
    while(balance>0){
      if(rows.length>=600)throw Error('Check inputs. Schedule exceeds 600 months.');
      const charge=checked(Number((BigInt(balance)*BigInt(rate)+60000n)/120000n));
      if(charge>=emi)throw Error('EMI must exceed the monthly interest.');
      const capital=Math.min(balance,emi-charge);
      interest=checked(interest+charge);
      balance-=capital;
      rows.push({due:loanDate(month,rows.length,day),capital,charge,balance,payment:capital+charge});
    }
    return {rows,interest};
  }
  const base=schedule(principal);
  const revised=extra?schedule(principal-extra):base;
  return {base,revised,saved:checked(base.interest-revised.interest-fee),months:base.rows.length-revised.rows.length};
}
