import {findAmounts,parseSms} from '../services/smsParse.js';
import {memoryKey} from './learned.js';
import {compatible} from './reconciliation.js';
import {parsePaise,transactionPaise} from './money.ts';

export const storageKey='local.moneyCoach.v1';
export const time=t=>Number(t.occurred_at??t.sms_date??t.created_at??t.occurredAt??0);
const clean=x=>String(x??'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const gross=t=>transactionPaise(t.amount);
const signed=t=>gross(t)*(t.type==='income'?1:-1);
const ref=t=>clean(t.upiInfo?.ref||t.ref);
const sum=(rows,f)=>rows.reduce((n,t)=>n+f(t),0);
export function settings(raw){
  let data;
  try{data=JSON.parse(raw);}catch{return [];}
  return Array.isArray(data)?data.filter(r=>r&&['alias','kind','slot','keep'].includes(r.mode)&&typeof r.key==='string'&&r.key&&typeof r.value==='string'&&r.value.trim()):[];
}
export function learn(rules,mode,key,value){
  if(!key)return rules;
  const next=rules.filter(r=>r.mode!==mode||r.key!==key);
  return value?.trim()?[...next,{mode,key,value:value.trim()}]:next;
}
export function recall(rules,mode,key){
  return key?rules?.find(r=>r.mode===mode&&r.key===key)?.value:undefined;
}
export function merchant(t,rules){
  const custom=recall(rules,'alias',memoryKey(t));
  if(custom)return custom;
  const raw=t.detectedMerchant||t.merchant||'Unknown';
  const known=[[/^(?:swiggy|bundl technologies)\b/i,'Swiggy'],[/^zomato\b/i,'Zomato'],
    [/^(?:amzn seller services|amazon seller services|amazon\.in)\b/i,'Amazon'],[/^zepto\b/i,'Zepto']];
  return known.find(([pattern])=>pattern.test(raw.trim()))?.[1]||raw.trim();
}
export function movement(t,body='',rules=[]){
  if(t.adjustment)return t.adjustment;
  const saved=recall(rules,'kind',t.id);
  if(saved)return saved;
  const text=[t.merchant,t.note,body].join(' ');
  if(t.type==='income'){
    if(/\b(reversed|reversal|chargeback)\b/i.test(text))return 'Reversal';
    if(/\brefund(?:ed)?\b/i.test(text))return 'Refund';
    if(/\bsalary\b|\bpayroll\b/i.test(text))return 'Salary';
    if(/\b(repaid|repayment|paid back)\b/i.test(text))return 'Repayment';
  }else{
    if(/\batm\b.{0,40}\b(?:cash|withdraw\w*)\b|\b(?:withdraw\w*|cash)\b.{0,40}\batm\b/i.test(text))return 'Cash withdrawal';
    if(/\b(?:credit card|cc)\s+(?:bill|payment|settlement)\b/i.test(text))return 'Card settlement';
    if(/\b(sip|mutual fund|investment)\b/i.test(text))return 'Investment';
  }
  if(/\b(?:own|self|internal)[ -]transfer\b|\btransfer(?:red)? to (?:my|own|self)\b/i.test(text))return 'Own transfer';
  return t.type==='income'?'Income':'Purchase';
}
export function route(score){
  return score>=95?'Automatic':score>=75?'Provisional':'Review';
}
export function understand(body,sender='',rules=[]){
  const parsed=parseSms(body);
  if(!parsed)return {score:0,status:'Review',reason:'No completed payment amount'};
  try{transactionPaise(parsed.amount);}
  catch{return {unsupported:true,score:0,status:'Review',reason:'Amount outside supported range'};}
  const amounts=findAmounts(body,true);
  const values=amounts.filter(a=>!a.isBalance&&a.value>0).map(a=>a.value);
  const template=sender&&values.length>1?clean(sender)+' · '+parsed.type+' · '+clean(body).replace(/\d[\d,.]*/g,'#'):'';
  const slot=Number(recall(rules,'slot',template));
  const learned=Number.isInteger(slot)&&values[slot]>0&&Number.isSafeInteger(Math.round(values[slot]*100));
  const conflict=/\b(?:debited|paid|sent)\b/i.test(body)&&/\b(?:credited|received)\b/i.test(body);
  const ambiguous=new Set(values).size>1&&!learned;
  const score=conflict?55:ambiguous?60:parsed.bnpl?65:!values.length?80:learned?98:parsed.ref?99:96;
  const reason=conflict?'Both payment directions':ambiguous?'Several possible amounts':parsed.bnpl?'Pay later':
    !values.length?'Amount without currency':learned?'Confirmed message pattern':parsed.ref?'Payment with reference':'Single payment amount';
  const account=body.match(/\b(?:a\/c|acct|account|ending)\s*(?:no\.?)?[\s:*x.-]*(\d{4})\b/i)?.[1];
  const balances=amounts.filter(a=>a.isBalance&&(a.suffix||/\b(?:bal(?:ance)?|avlbal|avblbal|availbal)\b/i.test(body.slice(Math.max(0,a.index-34),a.index))));
  const balance=balances.length===1&&Number.isSafeInteger(Math.round(balances[0].value*100))?Math.round(balances[0].value*100):null;
  return {...parsed,amount:learned?values[slot]:parsed.amount,values,template,learned,account,balance,score,status:route(score),reason};
}
export function compare(a,b){
  if(!a||!b||a===b||a.id&&a.id===b.id)return 'Unrelated';
  const same=ref(a)&&ref(a)===ref(b);
  if(ref(a)&&ref(b)&&!same)return 'Unrelated';
  if(a.type!==b.type||gross(a)!==gross(b)||!compatible(a.upiInfo,b.upiInfo))return same?'Conflict':'Unrelated';
  if(same&&a.upiInfo?.transactionId&&b.upiInfo?.transactionId&&a.upiInfo.transactionId!==b.upiInfo.transactionId)return 'Conflict';
  if(same)return 'Reference match';
  return time(a)&&time(b)&&Math.abs(time(a)-time(b))<=300000&&clean(a.merchant)&&clean(a.merchant)===clean(b.merchant)?'Possible duplicate':'Unrelated';
}
export function audit(t,bodies,rules=[]){
  const facts=bodies.map(body=>understand(body,t.sms_address||t.account,rules));
  const fact=facts[0];
  const blocked=t.hasLinks||t.adjustment||t.source!=='sms'||facts.length!==1;
  const kept=recall(rules,'keep',t.id)===String(gross(t))+' '+t.type;
  if(!fact||kept)return {facts};
  if(fact.ref&&ref(t)&&clean(fact.ref)!==ref(t))return {facts,warning:'Reference differs from message'};
  if(fact.account&&t.upiInfo?.masked&&String(t.upiInfo.masked).slice(-4)!==fact.account)return {facts,warning:'Different account endings'};
  if(blocked||!fact.amount)return {facts,warning:facts.length>1?'Multiple messages linked':!fact.amount?'Unreadable source':''};
  const mismatch=gross(t)!==transactionPaise(fact.amount)||t.type!==fact.type;
  const warning=mismatch?(fact.balance===gross(t)?'Recorded balance':'Amount or direction differs'):fact.score<95?fact.reason:'';
  const patch=mismatch&&fact.score>=75?{amount:fact.amount,type:fact.type}:null;
  return {facts,warning,patch};
}
export function reconcile(rows){
  const last=new Map(),result=[];
  for(const t of [...rows].sort((a,b)=>time(a)-time(b))){
    if(!time(t)||!t.accountKey||t.adjustment==='Duplicate')continue;
    const prev=last.get(t.accountKey);
    if(prev&&prev.at<time(t)&&t.balance!=null){
      const expected=prev.value+signed(t);
      result.push({id:t.id,account:t.accountKey,expected,actual:t.balance,gap:t.balance-expected});
    }
    if(t.balance!=null)last.set(t.accountKey,{value:t.balance,at:time(t)});
    else if(prev)last.set(t.accountKey,{value:prev.value+signed(t),at:time(t)});
  }
  return result;
}
export function receipt(order){
  const lines=order?.products||[], groups=new Map();
  for(const p of lines){
    if(!Number.isSafeInteger(p.paise))continue;
    const category=p.category||'Other';
    groups.set(category,(groups.get(category)||0)+p.paise);
  }
  const total=sum([...groups.values()],x=>x);
  return {lines,groups:[...groups],total,gap:Number.isSafeInteger(order?.paise)?order.paise-total:null};
}
export function cashEntries(input,at){
  const parts=input.trim().split(/\s*(?:\band\b|[;\n])\s*/i);
  if(parts.length>20)throw Error('Enter up to 20 cash payments.');
  return parts.map(part=>{
    const m=part.match(/^(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)\s+(.{1,100})$/i);
    if(!m||!parsePaise(m[1]))throw Error('Use an amount and a name for every payment.');
    return {merchant:m[2].trim(),amount:parsePaise(m[1])/100,source:'manual',method:'cash',account:'Cash',type:'expense',occurredAt:at,date:new Date(at).toLocaleDateString('en-IN')};
  });
}
export function wallet(rows){
  return sum(rows,t=>t.adjustment==='Duplicate'?0:t.kind==='Cash withdrawal'?gross(t):t.method==='cash'?signed(t):0);
}
export function anomaly(t,history){
  const prior=history.filter(r=>time(r)<time(t)&&r.type===t.type&&clean(r.name||r.merchant)===clean(t.name||t.merchant));
  const amounts=prior.map(gross).sort((a,b)=>a-b);
  if(prior.length>=3&&gross(t)>3*amounts[Math.floor(amounts.length/2)])return 'Over 3× usual amount';
  if(prior.filter(r=>time(t)-time(r)<3600000).length>=3)return 'Four or more payments in an hour';
  if(prior.length&&/\b(emi|subscription|renewal)\b/i.test(t.merchant+' '+(t.note||''))&&gross(t)>gross(prior.at(-1)))return 'Recurring amount increased';
  return '';
}
export function forecast(rows,now=new Date(),due=0){
  const y=now.getFullYear(),m=now.getMonth(),days=new Date(y,m+1,0).getDate(),day=now.getDate();
  const current=rows.filter(t=>time(t)>=+new Date(y,m,1)&&time(t)<=+now);
  const included=current.filter(t=>!['Own transfer','Card settlement','Cash withdrawal','Duplicate','Reversal','Repayment'].includes(t.kind));
  const value=t=>t.netPaise??gross(t);
  const income=sum(included.filter(t=>t.type==='income'&&t.kind!=='Refund'),value);
  const spent=sum(included.filter(t=>t.type==='expense'),value)-sum(included.filter(t=>t.type==='income'&&t.kind==='Refund'),value);
  const variable=sum(included.filter(t=>t.type==='expense'&&t.kind!=='Investment'&&!/\b(?:emi|rent|subscription)\b/i.test(t.merchant+' '+(t.note||''))),value);
  const remaining=Math.round(variable*(days-day)/day)+due;
  return {income,spent,remaining,savings:income-spent-remaining,daily:day===days?0:Math.max(0,Math.floor((income-spent-due)/(days-day))),early:day<7};
}
export function ask(rows,input,now=new Date()){
  let q=clean(input).replace(/[?]/g,'');
  const last=q.includes('last month'),current=q.includes('this month'),weekends=/\bweekends?\b/.test(q);
  const income=/\b(income|received|salary|credited)\b/.test(q);
  const expense=/\b(spend|spent|spending|paid|expenses?|debited)\b/.test(q);
  const min=q.match(/\b(?:above|over|more than)\s*₹?([\d,.]+)/);
  const max=q.match(/\b(?:below|under|less than)\s*₹?([\d,.]+)/);
  const bounds=[min,max].map(x=>x?parsePaise(x[1].replace(/,/g,'')):null);
  const start=+new Date(now.getFullYear(),now.getMonth()-(last?1:0),1);
  const end=last?+new Date(now.getFullYear(),now.getMonth(),1):+now+1;
  q=q.replace(min?.[0]||'','').replace(max?.[0]||'','').replace(/\b(?:(?:last|this) month|how much|did|have|my|i|on|to|from|through|via|in|for|show|me|all|the|transactions?|payments?|weekends?|income|received|credited|spend|spent|spending|paid|expenses?|debited)\b/g,' ').trim();
  const terms=q.split(/\s+/).filter(Boolean);
  const matches=rows.filter(t=>{
    if((last||current)&&(time(t)<start||time(t)>=end))return false;
    if(weekends&&![0,6].includes(new Date(time(t)).getDay()))return false;
    if(income!==expense&&(t.type==='income')!==income)return false;
    const amount=t.netPaise??gross(t);
    if(!amount||(min&&amount<=bounds[0])||(max&&amount>=bounds[1]))return false;
    const hay=clean([t.name,t.merchant,t.kind,t.method,t.upiInfo?.app,t.category,t.note,t.items].join(' '));
    return terms.every(term=>hay.includes(term));
  });
  return {matches,spent:sum(matches.filter(t=>t.type==='expense'),t=>t.netPaise??gross(t)),received:sum(matches.filter(t=>t.type==='income'),t=>t.netPaise??gross(t))};
}
export function health(txns,texts,rules,orders,categories){
  const receipts=new Map(orders.filter(o=>o.id).map(o=>[o.id,o]));
  const byRef=new Map(),byName=new Map(),pairs=[],alerts=[];
  const rows=[...txns].sort((a,b)=>time(a)-time(b)).map(t=>{
    const bodies=texts[t.id]||[],check=audit(t,bodies,rules);
    const fact=check.facts[0],order=receipts.get(t.id);
    const bank=t.sms_address||t.upiInfo?.bank;
    if(order&&Number.isSafeInteger(order.paise)&&gross(t)!==order.paise){
      check.warning='Receipt and payment amounts differ';
      check.patch=null;
    }
    const row={...t,ref:t.ref||fact?.ref,check,bodies,name:merchant(t,rules),kind:movement(t,bodies[0],rules),
      category:categories.find(c=>c.id===t.cat)?.label,items:order?.products?.map(p=>p.label).join(' '),
      accountKey:bank&&fact?.account?bank+' · '+fact.account:'',balance:fact?.balance};
    const key=clean(row.name)+'|'+row.type;
    const prior=byName.get(key)||[];
    const warning=anomaly(row,prior);
    if(warning)alerts.push({row,warning});
    const twin=(ref(row)&&byRef.get(ref(row)))||prior.at(-1);
    const result=compare(row,twin);
    if(result!=='Unrelated'&&!row.hasLinks&&!twin.hasLinks)pairs.push({row,twin,result});
    if(ref(row))byRef.set(ref(row),row);
    prior.push(row);
    if(prior.length>60)prior.shift();
    byName.set(key,prior);
    return row;
  });
  return {rows:rows.reverse(),pairs,alerts,balances:reconcile(rows),cash:wallet(rows)};
}
