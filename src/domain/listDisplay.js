export function displayName(value){
  const name=String(value||'').trim();
  if(!/[A-Z]/.test(name)||/[a-z@]/.test(name))return name;
  return name.replace(/[A-Z]+/g,word=>word.length<=2||/^(UPI|ATM|LIC|HDFC|SBI|ICICI|NEFT|IMPS|GST|IRCTC|BBPS|BMC|RBL|CNG|HPCL|IKEA|KFC|BSES)$/.test(word)?word:word[0]+word.slice(1).toLowerCase());
}
// Cash movements on the day they occurred. Skip only a confirmed duplicate.
export function movement(rows){
  let received=0,sent=0;
  for(const t of rows){
    if(t.adjustment==='Duplicate')continue;
    const paise=Math.round(Math.abs(t.amount)*100);
    if(t.type==='income')received+=paise;
    else sent+=paise;
  }
  return {received:received/100,sent:sent/100};
}
export const isRefund=(t,cat)=>t.type==='income'&&(/refund|reversal/i.test(t.adjustment||'')||/refund|reversal/i.test(cat||''));
