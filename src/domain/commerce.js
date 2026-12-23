import {transactionPaise} from './money.ts';
import {pairBills,categories} from './billing.js';
import {providerId} from './reference.js';
import {upiRef,sourceBank,paymentTime,paymentApp,isUpi} from './upi.js';

const brands=['Netflix','JioHotstar','Amazon Prime','DramaBox','QuickTV','Kuku TV','MoboReels','DramaWave','FlickReels','ReelShort','ShortMax','GoodShort','Pocket FM','Kuku FM','YouTube Premium','Spotify','SonyLIV','ZEE5','Audible','Google One','Disney Plus','Prime Video'];
const days=86400000;
const num=s=>Math.round(Number(s?.replaceAll(',',''))*100)||0;
const clean=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
const brandKeys=brands.map(b=>[b,clean(b)]);
export const stores=['Amazon','Flipkart','Zepto','Blinkit','Instamart','BigBasket','Myntra','Meesho'];
export const isShopping=name=>stores.includes(name);
export function service(text){
  const s=clean(text);
  if(/\b(?:flick|fleek)\s*reels?\b/i.test(text))return 'FlickReels';
  if(/\bdisney\s*\+/i.test(text)&&!s.includes('hotstar'))return 'Disney Plus';
  if(s.includes('hotstar'))return 'JioHotstar';
  if(/\b(?:zepto|kiranakart)\b/i.test(text))return 'Zepto';
  if(/\bblinkit\b/i.test(text))return 'Blinkit';
  if(/\bflipkart\b/i.test(text))return 'Flipkart';
  if(/\binstamart\b/i.test(text))return 'Instamart';
  if(/\bbig\s*basket\b/i.test(text))return 'BigBasket';
  if(/\bmyntra\b/i.test(text))return 'Myntra';
  if(/\bmeesho\b/i.test(text))return 'Meesho';
  if(!/amazon\s*(?:pay|prime)|prime video|audible|kindle/i.test(text)&&
    (/\bamazon(?:\.in|\s+(?:india|shopping|seller services|order|invoice|marketplace))\b/i.test(text)||/^amazon$/i.test(text.trim())))return 'Amazon';
  return brandKeys.find(([,key])=>s.includes(key))?.[0]||'';
}
function group(label){
  if(/discount|coupon|savings/i.test(label))return 'Discount';
  if(/\b(?:delivery|handling|fees?|gst|tax)\b/i.test(label))return 'Fees & tax';
  if(/\b(?:iphone|smartphone|headphones?|earbuds?|charger|laptop|tablet case|usb cable|power bank)\b/i.test(label))return 'Electronics';
  if(/\b(?:bandages?|thermometer|first aid|antiseptic|paracetamol)\b/i.test(label))return 'Health';
  if(/\b(?:milk|paneer|curd|cheese|butter)\b/i.test(label))return 'Dairy';
  if(/soap|shampoo|toothpaste|sanitary|skin care/i.test(label))return 'Personal care';
  if(/cleaner|detergent|dishwash|tissue/i.test(label))return 'Household';
  if(/chocolate|chips|cookie|biscuit/i.test(label))return 'Snacks';
  if(/\b(?:bread|atta|rice|dal|tomato(?:es)?|onions?|bananas?|apples?|potato(?:es)?|eggs?|coffee|tea|flour|pulses|lentils?|sugar|basmati|wheat|oats|spinach|carrots?)\b/i.test(label))return 'Groceries';
  return 'Other';
}
export function details(s){
  return {ref:upiRef(s),...(isUpi(s)&&providerId(s)?{transactionId:providerId(s)}:{}),
    bank:sourceBank('',s),account:s.match(/(?:a\/c|acct|account|ending)\s*(?:no\.?)?[\s:*x.-]*(\d{4})\b/i)?.[1]||'',
    vpa:s.match(/\b[\w.-]{2,64}@(?!gmail|yahoo|outlook)[a-z]{2,25}\b(?!\.[a-z0-9])/i)?.[0]||''};
}
export function receipt(text,at,source,provider){
  const s=text.slice(0,80000);
  if(/\b(otp|pin|password|verification code)\b/i.test(s))return null;
  const name=provider||service(s);
  if(!name&&!/subscription|membership|autopay|mandate|renewal|GPA\./i.test(s))return null;
  const order=s.match(/\b(?:order|invoice)\s*(?:id|no\.?|number)?[\s:#-]+((?=[a-z0-9.-]*\d)[a-z0-9.-]{4,60})/i)?.[1]||s.match(/GPA\.[\d.-]+/i)?.[0]||'';
  const cycle=/\b(weekly|per week|every (?:week|7 days))\b/i.test(s)?'Weekly':/\b(monthly|per month|every month)\b/i.test(s)?'Monthly':/\b(yearly|annual(?:ly)?|per year|every year)\b/i.test(s)?'Yearly':'';
  const status=isShopping(name)&&/refund/i.test(s)?'Refund':
    isShopping(name)&&/\breturned\b/i.test(s)?'Returned':
    /\b(?:coins?|tokens?|episode unlock|rentals?|top.up|gems?|one.time pass|day pass)\b/i.test(s)?'One-off':
    /refund(ed)?/i.test(s)?'Refund':/cancelled|canceled|revoked/i.test(s)?'Cancelled':
    /failed|declined|retry(?:ing)?|try again/i.test(s)?'Failed':/paused/i.test(s)?'Paused':/expired/i.test(s)?'Expired':
    /\btrial\b/i.test(s)?'Trial':/will be|scheduled|pre.debit|mandate (?:created|registered|approved)/i.test(s)?'Notice':
    /delivered/i.test(s)?'Delivered':/renewed|paid|debited|charged|successful/i.test(s)?'Payment':'Observed';
  const cod=isShopping(name)&&status!=='Refund'&&/\b(?:cod|(?:cash|pay) on delivery)\b/i.test(s);
  const pending=status==='Refund'&&isShopping(name)&&/\b(?:requested|approved|initiated|pending|expected|processing|will|within|declined|failed)\b/i.test(s);
  let money=s.match(/(?:grand total|total paid|amount paid|amount payable|bill total|^total)\s*:?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/im)||
    s.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if(isShopping(name)&&status==='Refund'){
    // A refund statement may also include the much larger original bill.
    money=s.match(/\brefund(?:ed)?(?:\s+(?:amount|of|for|initiated|approved|requested|credited|processed|is|was))*[ :.-]*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i)||
      s.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)\s+(?:has been |was )?refunded\b/i);
  }
  const products=[];
  if(isShopping(name)&&status!=='Refund')for(const line of s.split(/\r?\n/)){
    const m=line.trim().replace(/×/g,'x').match(/^([a-z][\w &.,():%-]{1,65}?)\s+[-]?\s*(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)$/i);
    if(!m||/total|amount|order|paid|invoice|balance|payment|address|mobile/i.test(m[1]))continue;
    const counted=m[1].match(/^(.+?)\s+(?:x\s*|qty\s*:?\s*)([1-9]\d{0,2})$/i);
    const label=(counted?.[1]||m[1]).trim();
    const category=group(label);
    products.push({label,category,...(counted?{quantity:Number(counted[2])}:{}),paise:num(m[2])*(category==='Discount'?-1:1)});
    if(products.length>=150)break;
  }
  if(products.length&&(!money||!/total|payable|amount paid/i.test(money[0])))money=null;
  const milestones=isShopping(name)?{}:subscriptionDates(s);
  const tier=isShopping(name)?'':s.match(/\b(?:plan\s*[:-]?\s*(basic|standard|premium|mobile|family|individual|super|gold|vip)|(basic|standard|premium|mobile|family|individual|super|gold|vip)\s+plan)\b/i);
  return {...(cod?{cod:true}:{}),...(pending?{pending:true}:{}),name:name||'Unidentified billing',at,order,cycle,status,source,products,paise:num(money?.[1]),
    app:paymentApp(s),...milestones,tier:tier?.[1]||tier?.[2]||'',...details(s)};
}
function subscriptionDates(text){
  const dates={due:0};
  const pattern=/\b(renews? on|next (?:payment|billing|renewal)(?: date)?|trial (?:ends?|expires?)(?: on)?|(?:access|valid|paid) (?:until|through|till)|retry(?:ing)? on)\s*:?\s*(\d{4}-\d\d-\d\d|\d{1,2} [a-z]{3,9} \d{4})\b/gi;
  for(const [,label,value] of text.matchAll(pattern)){
    const iso=value.includes('-');
    const date=new Date(iso?value+'T12:00:00':value+' 12:00');
    if(date.getDate()!==Number(iso?value.slice(-2):value.split(' ')[0]))continue;
    const key=/^trial/i.test(label)?'trialEnd':/^retry/i.test(label)?'retry':/^(access|valid|paid)/i.test(label)?'through':'due';
    dates[key]=date.getTime();
  }
  return dates;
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
function storeIdentity(label){
  const local=String(label.vpa||'').split('@')[0];
  const names=new Set();
  for(const value of [local,String(label.payee||'').trim()]){
    const m=value.match(/^(zepto|kiranakart|blinkit|flipkart|big\s*basket|myntra|meesho|instamart)(?:[._ -]?(?:pay|online|technologies|payments|internet|commerce))?(?: (?:private|pvt) (?:ltd|limited))?\.?$/i);
    if(m)names.add(service(m[1]));
  }
  return {store:names.size===1?[...names][0]:'',ambiguous:names.size>1};
}
export function project(txns,events,texts={},labels=[],choices=[],rules=[],assignments=[]){
  const assigned=new Map(assignments.filter(a=>isShopping(a.name)).map(a=>[a.key.slice('bill.merchant.'.length),a.name]));
  const learned=new Map(rules.filter(r=>categories.includes(r.category)).map(r=>[r.key,r.category]));
  const map=new Map(labels.map(l=>[l.key.slice(10),l]));
  const payments=txns.filter(t=>!['Duplicate','Own transfer'].includes(t.adjustment)).map(t=>{
    const raw=(texts[t.id]||[]).join(' '),label=map.get(t.id)||t.upiInfo||{};
    // A handle like zepto.friend@bank is not a merchant name.
    const cleanText=(t.merchant+' '+raw).replace(/[\w.-]+@[\w.-]+/g,' ');
    const data=receipt(cleanText,paymentTime(t),t.source);
    const meta=details(raw);
    const known=data?.name&&data.name!=='Unidentified billing';
    const manual=!known&&assigned.has(t.id);
    const {store,ambiguous}=storeIdentity({...label,vpa:label.vpa||meta.vpa||details(t.merchant||"").vpa});
    const detected=!known&&store;
    const refs=new Set((texts[t.id]||[]).map(s=>details(s).ref).filter(Boolean));
    const conflict=!!(ambiguous||refs.size>1||(known&&store&&data.name!==store)||
      (label.ref&&meta.ref&&label.ref!==meta.ref)||(label.masked&&meta.account&&label.masked!==meta.account));
    const app=label.app||paymentApp(raw);
    const upi=!!(app||label.ref||label.vpa||meta.vpa||isUpi(raw)||isUpi(t.method)||isUpi(t.account));
    return {...meta,linkedTo:t.linkedTo,id:t.id,at:paymentTime(t),name:manual?assigned.get(t.id):conflict?'':detected||data?.name||'',merchant:t.merchant,
      manual,identity:manual?'Your selection':detected?'UPI merchant details':'',
      transactionId:label.transactionId||meta.transactionId,account:label.masked||meta.account,vpa:label.vpa||meta.vpa,bank:label.bank||meta.bank||sourceBank(t.sms_address||t.account,raw),ref:label.ref||meta.ref,app,upi,
      conflict,cycle:data?.cycle||'',
      status:data?.status==='One-off'?'One-off':'Payment',source:t.source,
      paise:transactionPaise(t.amount)*(t.type==='income'?-1:1)};
  });
  // A notification may have the UTR but no order number. Only borrow an
  // order ID when every receipt with that UTR points to the same order.
  const orderRefs=new Map(),decided=new Set(choices.filter(c=>c.id!=null).map(c=>c.key.slice('bill.choice.'.length)));
  const eligible=e=>isShopping(e.name)&&/^\d{12}$/.test(e.ref)&&!e.pending&&!e.cod&&['Observed','Payment','Delivered'].includes(e.status);
  for(const e of events)if(eligible(e)&&e.order){
    const ids=orderRefs.get(e.name+"|"+e.ref)||new Set();
    ids.add(e.order);
    orderRefs.set(e.name+"|"+e.ref,ids);
  }
  const bills=new Map();
  for(const e of [...events].sort((a,b)=>a.at-b.at)){
    if(!e.name||!Number.isFinite(e.at)||!Array.isArray(e.products))continue;
    const lifecycle=!isShopping(e.name)&&['Cancelled','Paused','Trial','Expired','Failed','Notice'].includes(e.status);
    const ids=eligible(e)&&orderRefs.get(e.name+"|"+e.ref);
    const order=e.order||(ids?.size===1?[...ids][0]:'');
    const key=JSON.stringify([e.name,e.alias||'',lifecycle?e.status:''])+'|'+(order||e.ref||e.key)+(e.status==='Refund'?'|refund|'+(e.ref||e.key||''):'');
    const old=bills.get(key);
    if(old&&((isShopping(e.name)&&(
        (old.app&&e.app&&old.app!==e.app)||
        (old.account&&e.account&&old.account!==e.account)||
        (old.bank&&e.bank&&old.bank.toLowerCase()!==e.bank.toLowerCase())||
        (decided.has(old.key)&&decided.has(e.key)&&old.key!==e.key)))||(e.ref&&old.ref&&e.ref!==old.ref)||(e.paise&&old.paise&&e.paise!==old.paise))){
      bills.set(key+'|'+e.key,{...e});
      continue;
    }
    bills.set(key,{...e,app:e.app||old?.app,order:old?.order||e.order,bank:e.bank||old?.bank,account:e.account||old?.account,
      cod:e.cod||old?.cod,key:decided.has(e.key)?e.key:old?.key||e.key,ref:e.ref||old?.ref,paise:e.paise||old?.paise,cycle:e.cycle||old?.cycle,
      at:lifecycle?e.at:old?.at||e.at,products:e.products.length?e.products:old?.products||[]});
  }
  for(const e of bills.values()){
    e.products=e.products.map(p=>{
      const rule=learned.get('bill.rule.'+encodeURIComponent(p.label.trim().toLowerCase()));
      return rule&&categories.includes(p.category)?{...p,category:rule}:p;
    });
  }
  // Resolve debit receipts first so a reconciled credit follows its original store.
  const eventsList=[...bills.values()];
  const {links,review}=pairBills(eventsList.filter(e=>e.status!=='Refund'),payments,choices);
  const owners=new Map(payments.filter(p=>p.paise>0).map(p=>[p.id,links.get(p.id)?.event.name||p.name]));
  for(const p of payments){
    if(p.paise<0&&p.linkedTo&&owners.has(p.linkedTo)){
      p.name=owners.get(p.linkedTo);
      p.alias=links.get(p.linkedTo)?.event.alias;
      p.identity='Linked ledger credit';
    }
  }
  const refunds=pairBills(eventsList.filter(e=>e.status==='Refund'),payments,choices);
  for(const [id,pair] of refunds.links)links.set(id,pair);
  review.push(...refunds.review);
  const groups=new Map(),orders=[],unmatched=[],extras=[];
  const add=(name,row)=>{
    if(row.alias)name+=' · '+row.alias;
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name).push(row);
  };
  const linked=new Set();
  for(const p of payments){
    const pair=links.get(p.id),e=pair?.event;
    if(e)linked.add(e);
    const name=e?.name||p.name;
    const row={...p,name,app:p.app||e?.app,upi:p.upi||!!e?.app,bank:p.bank||e?.bank,account:p.account||e?.account,alias:p.alias||e?.alias,tier:e?.tier,cod:e?.cod,eventKey:e?.key,match:pair?.mode,order:e?.order,products:e?.products||[],cycle:e?.cycle||p.cycle,due:e?.due,
      ref:p.ref||e?.ref||'',
      status:p.paise<0?'Refund':e?.status||p.status,linked:!!e};
    if(isShopping(name))orders.push(row);
    else if(row.status==='One-off')extras.push(row);
    else if(name&&name!=='Unidentified billing')add(name,row);
    else if(name)unmatched.push(row);
  }
  for(const e of bills.values())if(!linked.has(e)){
    if(isShopping(e.name))orders.push(e);
    else if(e.status==='One-off')extras.push(e);
    else if(e.name==='Unidentified billing')unmatched.push(e);
    else add(e.name,e);
  }
  const plans=Array.from(groups,([name,rows])=>{
    const stop=['Cancelled','Failed','Paused','Expired','Refund'];
    rows.sort((a,b)=>b.at-a.at||Number(stop.includes(b.status))-Number(stop.includes(a.status)));
    const paid=rows.filter(r=>r.id&&r.paise>0);
    const latest=rows[0];
    const quoted=latest.status==='Notice'&&latest.due&&latest.paise>0&&paid.length>0&&latest.paise!==paid[0].paise;
    const price=quoted?latest.paise:paid[0]?.paise||latest.paise;
    let cycle=rows.find(r=>r.cycle)?.cycle||'';
    if(!cycle&&paid.length>=3){
      const gaps=[0,1].map(i=>Math.round((paid[i].at-paid[i+1].at)/days));
      if(gaps.every(g=>g===7))cycle='Weekly';
      if(gaps.every(g=>g>=28&&g<=31))cycle='Monthly';
      if(gaps.every(g=>g>=365&&g<=366))cycle='Yearly';
    }
    const stopped=stop.includes(latest.status)||latest.status==='Trial';
    const next=stopped?0:latest.due||(paid.length?nextBill(paid[0].at,cycle):0);
    const anchor=paid.length&&!latest.due?new Date(paid[0].at).getDate():undefined;
    return {name,service:latest.name,tier:rows.find(r=>r.tier)?.tier,through:latest.through,
      retry:latest.status==='Failed'?latest.retry:0,trialEnd:latest.status==='Trial'?latest.trialEnd:0,
      rows,cycle,price,next,anchor,quoted:!!quoted,prior:paid[quoted?0:1]?.paise,status:latest.status,estimated:!latest.due,
      total:rows.reduce((a,r)=>a+(r.id?r.paise:0),0),count:paid.length,
      annual:next?price*({Weekly:52,Monthly:12,Yearly:1}[cycle]||0):0,
      changed:!!quoted||(paid.length>1&&price!==paid[1].paise)};
  });
  const available=payments.filter(p=>p.paise>0 && !links.has(p.id) && (!p.name||p.name==='Unidentified billing'));
  return {plans,orders,unmatched,extras,review,available,payments};
}

export function subscriptionAlerts(plans,now=Date.now()){
  const alerts=[];
  for(const p of plans){
    const add=(label,at=0)=>alerts.push({name:p.name,label,at});
    if(p.changed&&p.status!=='Cancelled')add(p.quoted?'Check upcoming price':p.price>p.prior?'Price increased':'Price decreased');
    if(p.status==='Failed')add('Payment failed · check retry',p.retry);
    if(p.trialEnd&&p.trialEnd-now<=7*days)add(p.trialEnd<now?'Check trial status':'Trial ends',p.trialEnd);
    if(p.status==='Cancelled'&&p.through>=now)add('Cancelled · access until',p.through);
    if(p.next&&p.next<now)add('Verify renewal',p.next);
    if(p.next>=now&&p.next-now<=(p.cycle==='Yearly'?30:7)*days){
      add(p.estimated?'Estimated renewal':'Renewal due',p.next);
    }
    if(p.next>=now&&plans.some(q=>q!==p&&q.service===p.service&&q.next>=now))add('Possible overlapping plans');
  }
  return alerts.sort((a,b)=>a.at-b.at);
}
