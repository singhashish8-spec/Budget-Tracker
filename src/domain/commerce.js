import {upiRef,sourceBank,paymentTime} from './upi.js';

const brands=['Zepto','Netflix','JioHotstar','Amazon Prime','DramaBox','FlickReels','ReelShort','ShortMax','GoodShort','Pocket FM','Kuku FM','YouTube Premium','Spotify','SonyLIV','ZEE5','Audible','Google One','Disney Plus','Prime Video'];
const days=86400000;
const num=s=>Math.round(Number(s?.replaceAll(',',''))*100)||0;
const clean=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
export function service(text){
  const s=clean(text);
  if(s.includes('hotstar'))return 'JioHotstar';
  if(s.includes('kiranakart'))return 'Zepto';
  return brands.find(b=>s.includes(clean(b)))||'';
}
function group(label){
  if(/milk|paneer|curd|cheese|butter/i.test(label))return 'Dairy';
  if(/soap|shampoo|toothpaste|sanitary|skin care/i.test(label))return 'Personal care';
  if(/cleaner|detergent|dishwash|tissue/i.test(label))return 'Household';
  if(/chocolate|chips|cookie|biscuit/i.test(label))return 'Snacks';
  if(/bread|atta|rice|dal|tomato|onion|banana|apple|potato|egg/i.test(label))return 'Groceries';
  if(/delivery|handling|fee|gst|tax/i.test(label))return 'Fees & tax';
  if(/discount|coupon|savings/i.test(label))return 'Discount';
  return 'Other';
}
export function details(s){
  return {ref:upiRef(s)||s.match(/\b(?:UPI|UTR|RRN)[ /:#-]+(\d{12})\b/i)?.[1]||'',
    bank:sourceBank('',s),account:s.match(/(?:a\/c|acct|account|ending)\s*(?:no\.?)?[\s:*x.-]*(\d{4})\b/i)?.[1]||'',
    vpa:s.match(/\b[\w.-]{2,64}@(?!gmail|yahoo|outlook)[a-z]{2,25}\b(?!\.)/i)?.[0]||''};
}
export function receipt(text,at,source){
  const s=text.slice(0,80000);
  if(/\b(otp|pin|password|verification code)\b/i.test(s))return null;
  const name=service(s);
  const order=s.match(/\b(?:order|invoice)\s*(?:id|no\.?|number)?[\s:#-]+((?=[a-z0-9.-]*\d)[a-z0-9.-]{4,60})/i)?.[1]||s.match(/GPA\.[\d.-]+/i)?.[0]||'';
  const cycle=/\b(weekly|per week|every (?:week|7 days))\b/i.test(s)?'Weekly':/\b(monthly|per month|every month)\b/i.test(s)?'Monthly':/\b(yearly|annual(?:ly)?|per year|every year)\b/i.test(s)?'Yearly':'';
  const status=/\b(?:coins?|tokens?|episode unlock|rentals?|top.up|gems?)\b/i.test(s)?'One-off':
    /refund(ed)?/i.test(s)?'Refund':/cancelled|canceled|revoked/i.test(s)?'Cancelled':
    /failed|declined/i.test(s)?'Failed':/paused/i.test(s)?'Paused':/expired/i.test(s)?'Expired':
    /\btrial\b/i.test(s)?'Trial':/will be|scheduled|pre.debit|mandate (?:created|registered|approved)/i.test(s)?'Notice':
    /delivered/i.test(s)?'Delivered':/renewed|paid|debited|charged|successful/i.test(s)?'Payment':'Observed';
  const money=s.match(/(?:grand total|total paid|amount paid|amount payable|bill total|^total)\s*:?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/im)||
    s.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i);
  const products=[];
  if(name==='Zepto')for(const line of s.split(/\r?\n/)){
    const m=line.trim().match(/^([a-z][\w &.,()%-]{1,65}?)\s+[-]?\s*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)$/i);
    if(!m||/total|amount|order|paid|invoice|balance|payment|address|mobile/i.test(m[1]))continue;
    const category=group(m[1]);
    products.push({label:m[1],category,paise:num(m[2])*(category==='Discount'?-1:1)});
    if(products.length>=150)break;
  }
  if(!name&&!/subscription|membership|autopay|mandate|renewal|GPA\./i.test(s))return null;
  const due=s.match(/(?:renews? on|next (?:payment|billing|renewal)(?: date)?)\s*:?\s*(\d{4}-\d\d-\d\d|\d{1,2} [a-z]{3,9} \d{4})/i)?.[1];
  return {name:name||'Unidentified billing',at,order,cycle,status,source,products,paise:num(money?.[1]),
    due:due?Date.parse(due+' 12:00')||0:0,...details(s)};
}
export function nextBill(at,cycle){
  const d=new Date(at),day=d.getDate();
  if(cycle==='Weekly')d.setDate(day+7);
  else if(['Monthly','Yearly'].includes(cycle)){
    d.setDate(1);d.setMonth(d.getMonth()+(cycle==='Monthly'?1:12));
    d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));
  }else return 0;
  return d.getTime();
}
export function project(txns,events,texts={},labels=[]){
  const map=new Map(labels.map(l=>[l.key.slice(10),l]));
  const payments=txns.map(t=>{
    const raw=(texts[t.id]||[]).join(' '),label=map.get(t.id)||{};
    const data=receipt(t.merchant+' '+raw,paymentTime(t),t.source);
    const meta=details(raw);
    return {...meta,id:t.id,at:paymentTime(t),name:data?.name||'',merchant:t.merchant,
      bank:label.bank||meta.bank,ref:label.ref||meta.ref,app:label.app,cycle:data?.cycle||'',
      status:data?.status==='One-off'?'One-off':'Payment',source:t.source,
      paise:Math.round(t.amount*100)*(t.type==='income'?-1:1)};
  });
  const bills=new Map();
  for(const e of [...events].sort((a,b)=>a.at-b.at)){
    if(!e.name||!Number.isFinite(e.at)||!Array.isArray(e.products))continue;
    const key=e.name+'|'+(e.order||e.ref||e.key)+(e.status==='Refund'?'|refund':'');
    const old=bills.get(key);
    bills.set(key,{...e,ref:e.ref||old?.ref,paise:e.paise||old?.paise,cycle:e.cycle||old?.cycle,
      at:old?.at||e.at,products:e.products.length?e.products:old?.products||[]});
  }
  const links=new Map();
  for(const e of bills.values()){
    if(['Notice','Cancelled','Failed','Paused','Expired','Trial'].includes(e.status))continue;
    const hit=payments.filter(p=>Math.abs(p.paise)===e.paise&&(p.paise<0)===(e.status==='Refund')&&
      (e.ref&&p.ref?e.ref===p.ref:p.name===e.name&&p.name!=='Unidentified billing'&&(e.source==='Receipt'&&e.order?new Date(p.at).toDateString()===new Date(e.at).toDateString():Math.abs(p.at-e.at)<15*60000)));
    if(hit.length===1){
      const id=hit[0].id;
      const prev=links.get(id);
      if(!links.has(id))links.set(id,e);
      else if(prev?.ref&&prev.ref===hit[0].ref&&e.ref!==hit[0].ref)continue;
      else if(e.ref&&e.ref===hit[0].ref&&prev&&prev.ref!==hit[0].ref)links.set(id,e);
      else links.set(id,null);
    }
  }
  const groups=new Map(),orders=[],unmatched=[],extras=[];
  const add=(name,row)=>{
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name).push(row);
  };
  const linked=new Set();
  for(const p of payments){
    const e=links.get(p.id);
    if(e)linked.add(e);
    const name=e?.name||p.name;
    const row={...p,name,order:e?.order,products:e?.products||[],cycle:e?.cycle||p.cycle,due:e?.due,
      status:p.paise<0?'Refund':e?.status||p.status,linked:!!e};
    if(name==='Zepto')orders.push(row);
    else if(row.status==='One-off')extras.push(row);
    else if(name&&name!=='Unidentified billing')add(name,row);
    else if(name)unmatched.push(row);
  }
  for(const e of bills.values())if(!linked.has(e)){
    if(e.name==='Zepto')orders.push(e);
    else if(e.status==='One-off')extras.push(e);
    else if(e.name==='Unidentified billing')unmatched.push(e);
    else add(e.name,e);
  }
  const plans=Array.from(groups,([name,rows])=>{
    rows.sort((a,b)=>b.at-a.at);
    const paid=rows.filter(r=>r.id&&r.paise>0);
    const latest=rows[0],price=paid[0]?.paise||latest.paise;
    let cycle=rows.find(r=>r.cycle)?.cycle||'';
    if(!cycle&&paid.length>=3){
      const gaps=[0,1].map(i=>Math.round((paid[i].at-paid[i+1].at)/days));
      if(gaps.every(g=>g===7))cycle='Weekly';
      if(gaps.every(g=>g>=28&&g<=31))cycle='Monthly';
      if(gaps.every(g=>g>=365&&g<=366))cycle='Yearly';
    }
    const stopped=['Cancelled','Failed','Paused','Expired','Refund'].includes(latest.status);
    const next=stopped?0:latest.due||nextBill(paid[0]?.at||latest.at,cycle);
    return {name,rows,cycle,price,next,status:latest.status,estimated:!latest.due,
      total:rows.reduce((a,r)=>a+(r.id?r.paise:0),0),count:paid.length,
      annual:next?price*({Weekly:52,Monthly:12,Yearly:1}[cycle]||0):0,
      changed:paid.length>1&&price!==paid[1].paise};
  });
  return {plans,orders,unmatched,extras};
}
