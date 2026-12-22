// Rebuild from evidence after each change. Never post, split or rewrite an expense.
const groceries=new Set(['Blinkit','Zepto','Instamart','BigBasket']);
const productTypes=new Map([
  ['Dairy','groceries'],['Groceries','groceries'],['Snacks','groceries'],
  ['Household','shopping'],['Personal care','shopping'],['Electronics','shopping'],['Health','health']
]);
function billCategory(row){
  const items=row.products.filter(p=>!['Discount','Fees & tax'].includes(p.category));
  // A partial invoice cannot determine the entire basket.
  if(items.length&&row.products.reduce((sum,p)=>sum+p.paise,0)===row.paise){
    const types=new Set(items.map(p=>productTypes.get(p.category)));
    if(!types.has(undefined))return types.size===1?[...types][0]:'shopping';
  }
  return groceries.has(row.name)?'groceries':'shopping';
}
export function enrichTransactions(rows,data,rules={}){
  if(!data?.payments)return rows;
  const payments=new Map(data.payments.map(p=>[p.id,p]));
  const stores=new Map(data.orders.filter(o=>o.id).map(o=>[o.id,o]));
  const plans=new Map(data.plans.flatMap(p=>p.rows.filter(r=>r.id).map(r=>[r.id,p])));
  return rows.map(t=>{
    const payment=payments.get(t.id);
    if(!payment||payment.conflict)return t;
    const order=stores.get(t.id),plan=plans.get(t.id);
    const p=order||payment;
    const merchant=order?.name||plan?.service;
    const upiInfo=p.upi?{...t.upiInfo,app:p.app||'',bank:p.bank||'',ref:p.ref||'',masked:p.account||'',vpa:p.vpa||''}:t.upiInfo;
    const learned=[t.merchant,merchant].filter(Boolean).map(s=>s.trim().toLowerCase().replace(/\s+/g,' '))
      .find(k=>Object.hasOwn(rules,k)&&rules[k]);
    const auto=t.type==='expense'&&!t.adjustment&&!t.cat&&!t.bnpl&&
      (learned?rules[learned]:order?billCategory(order):plan?.cycle?'subscriptions':plan?'entertainment':null);
    return {...t,upiInfo,cat:t.cat||auto||null,autoCategory:!!auto,
      detectedMerchant:merchant,detectedBank:p.bank,accountSuffix:p.account};
  });
}
