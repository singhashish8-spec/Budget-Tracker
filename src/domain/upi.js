import { addMoney } from './money.ts';
import { upiRef,providerId } from './reference.js';
export { upiRef };
import { parseCsv, detectDelimiter, parseDateFlexible, parseAmount } from '../services/csvImport.js';
import { parseSms } from '../services/smsParse.js';

const apps = new Map([
  ['in.org.npci.upiapp','BHIM'],
  ['com.google.android.apps.nbu.paisa.user','Google Pay'],
  ['com.phonepe.app','PhonePe'],
  ['net.one97.paytm','Paytm'],
  ['in.amazon.mShop.android.shopping','Amazon Pay'],
]);
export const upiApps = [...apps.values()];
const banks = [
  ['HDFC Bank','HDFC(?: Bank)?|HDFCBK'],['ICICI Bank','ICICI(?: Bank)?|ICICIB'],
  ['State Bank of India','SBI|SBIUPI|SBIBNK|State Bank of India'],['Axis Bank','Axis Bank|AXISBK'],
  ['Union Bank of India','Union Bank(?: of India)?|UNIONB|UBININ'],['Bank of Baroda','Bank of Baroda|BOBUPI'],
  ['Kotak Mahindra Bank','Kotak(?: Mahindra)? Bank|KOTAKB'],['Punjab National Bank','Punjab National Bank|PNBSMS'],
  ['Bank of India','Bank of India'],['Indian Bank','Indian Bank'],
  ['Federal Bank','Federal Bank'],['Yes Bank','YES BANK'],
  ['AU Small Finance Bank','AUBANK|AU Bank|AU Small Finance Bank'],
  ['IndusInd Bank','IndusInd Bank'],
  ['Canara Bank','Canara Bank|CANBNK'],['IDFC FIRST Bank','IDFC FIRST Bank|IDFCFB'],
];
export const isUpi = text => /\bUPI(?:\b|ref|txn|rrn|transaction)/i.test(text || '');
const bankMatchers=banks.map(([name,pattern])=>[name,new RegExp('^(?:[A-Z]{2}-)?(?:'+pattern+')(?:-[A-Z])?$','i'),
    new RegExp('(?:^|\\bfrom |\\byour |\\bin |\\bvia )(?:'+pattern+')(?:\\s+(?:bank\\s+)?(?:a/c|ac\\b|account|acct)|\\s*[:\\-])','i')]);
export function sourceBank(sender, body='') {
  if(!sender&&!body)return '';
  const candidates=bankMatchers.filter(([,from,text])=>from.test(sender||'')||text.test(body));
  return candidates.length===1?candidates[0][0]:'';
}
// Only explicit payment-channel wording, never the payee's VPA suffix.
export function paymentApp(text){
  const matches=new Set();
  const wording=String(text||'').replace(/\bpayment app\s*[:=-]\s*/gi,'via ');
  for(const m of wording.matchAll(/\b(?:via|using|through|paid with)\s+(?:the\s+)?(bhim(?!\s+upi\b)|google\s*pay|gpay|phonepe|paytm|amazon\s*pay)\b(?!@)/gi)){
    const name=m[1].toLowerCase().replace(/\s/g,'');
    matches.add(({bhim:'BHIM',googlepay:'Google Pay',gpay:'Google Pay',phonepe:'PhonePe',paytm:'Paytm',amazonpay:'Amazon Pay'})[name]);
  }
  return matches.size===1?[...matches][0]:'';
}
export function paymentName(row,detected){
  const raw=String(row.merchant||'').trim();
  const generic=/^(?:credit|debit|payment|upi(?: payment)?|money (?:sent|received))$/i;
  if(raw&&!generic.test(raw))return merchantDisplay(detected||raw);
  for(const candidate of [row.upiInfo?.payee,row.payee,detected,row.upiInfo?.vpa,row.vpa]){
    if(candidate&&!generic.test(candidate))return merchantDisplay(candidate);
  }
  return row.type==='income'?'Money received':'Money sent';
}

export function upiNotification(item) {
  const app=apps.get(item.package);
  const text=[item.title,item.text].filter(Boolean).join(' ');
  if (!app || (!isUpi(text) && !['BHIM','Google Pay'].includes(app) && !(app!=='Amazon Pay' && upiRef(text) && /\b(?:UTR|RRN)\b/i.test(text))) ||
      /\b(?:failed|pending|unsuccessful|declined|request|otp|cashback|reward|offer|order|mandate|scheduled)\b/i.test(text)) return null;
  const parsed=parseSms(text);
  if (!parsed) return null;
  const party=text.match(parsed.type==='income'
    ? /\breceived\s+(?:₹|rs\.?|inr)\s*[\d,.]+\s+from\s+(.{1,80}?)(?=\s+(?:via|on|upi|ref|txn|utr|rrn|in your|into|using)\b|[.!](?:\s|$)|$)/i
    : /\b(?:sent|paid)\s+(?:₹|rs\.?|inr)\s*[\d,.]+\s+to\s+(.{1,80}?)(?=\s+(?:via|on|upi|ref|txn|utr|rrn|from|using)\b|[.!](?:\s|$)|$)/i)?.[1]?.trim();
  const account=text.match(/(?:a\/c|acct|account|ending)\s*(?:no\.?)?[\s:*x.-]*(\d{4})\b/i)?.[1];
  const vpa=text.match(/\b[\w.-]{2,64}@(?!gmail|yahoo|outlook)[a-z]{2,25}\b(?!\.[a-z0-9])/i)?.[0];
  return {...(account?{masked:account}:{}),...(vpa?{vpa}:{}),app,bank:sourceBank('',text),...(providerId(text)?{transactionId:providerId(text)}:{}),ref:upiRef(text),amount:parsed.amount,type:parsed.type,merchant:party||parsed.merchant};
}
export const paymentTime=t=>t.occurredAt??t.occurred_at??t.sms_date??t.created_at??t.postedAt;
export function upiHistory(txns,texts,labels) {
  const index=new Map(labels.map(l=>[l.key.slice('upi.label.'.length),l]));
  return txns.flatMap(t=>{
    const label=index.get(t.id)||t.upiInfo;
    const parts=(texts[t.id]||[]).filter(isUpi);
    const body=parts.join(' ');
    const refs=new Set(parts.map(upiRef).filter(Boolean));
    if(label?.ref)refs.add(label.ref);
    if (!label && !body && !isUpi(t.method) && !isUpi(t.account) && !(t.source==='csv' && isUpi(t.merchant))) return [];
    const masked=label?.masked||body.match(/(?:a\/c|acct|account|ending)\s*(?:no\.?)?[\s:*x.-]*(\d{4})\b/i)?.[1];
    return [{...t,transactionId:label?.transactionId||providerId(body),conflict:refs.size>1,masked,payee:label?.payee||'',sources:label?.sources||[],...(label?.vpa?{vpa:label.vpa}:{}),app:label?.app||t.upiInfo?.app||paymentApp(body),bank:label?.bank||t.upiInfo?.bank||sourceBank(t.sms_address||t.account,body),ref:label?.ref||upiRef(body||t.merchant)}];
  }).sort((a,b)=>paymentTime(b)-paymentTime(a));
}
export function upiCsv(text,statementApp=''){
  if(statementApp&&!upiApps.includes(statementApp))throw Error('Choose a supported payment app');
  const [head,...rows]=parseCsv(text.trim(),detectDelimiter(text));
  const aliases={description:'merchant',payee:'merchant',narration:'merchant',utr:'reference',rrn:'reference','upi ref no':'reference','upi transaction id':'transactionid','transaction id':'transactionid','txn id':'transactionid',
    'account last 4':'masked','account suffix':'masked','payment app':'app','transaction status':'status',
    'upi reference':'reference','transaction date':'date','bank name':'bank','app name':'app',
    'debit amount':'debit','credit amount':'credit',withdrawal:'debit',deposit:'credit'};
  const columns=(head||[]).map(x=>{
    const key=x.trim().toLowerCase();
    return Object.hasOwn(aliases,key)?aliases[key]:key;
  });
  const has=k=>columns.includes(k);
  const split=has('credit')&&has('debit');
  if(new Set(columns).size!==columns.length || !has('merchant') || !has('date') ||
      (has('amount')?(has('debit')||has('credit')):!split) ||
      columns.some(k=>!['date','merchant','amount','app','bank','reference','transactionid','debit','credit','status','masked'].includes(k)))
    throw Error('Check CSV headers. Use Date, Merchant and signed Amount or Debit and Credit.');
  if (!rows.length || rows.length>5000) throw Error('Choose 1–5000 payments');
  return rows.map((row,i)=>{
    const get=k=>row[columns.indexOf(k)]?.trim()||'';
    const id=get('transactionid');
    const merchant=get('merchant'),app=get('app')||statementApp,bank=get('bank'),ref=get('reference')||upiRef(merchant)||(/^\d{12}$/.test(id)?id:''),masked=get('masked');
    const occurredAt=parseDateFlexible(get('date'));
    const error=()=>Error('Check CSV row '+(i+2)+'. Only completed payments with one clear direction are supported.');
    if((statementApp&&app!==statementApp)||(id&&!/^[a-z0-9_-]{8,64}$/i.test(id)))throw error();
    if(masked&&!/^\d{4}$/.test(masked))throw error();
    if(ref&&upiRef(merchant)&&ref!==upiRef(merchant))throw error();
    if(has('status')&&!/^(success|successful|completed|settled)$/i.test(get('status'))) throw error();
    let amount=parseAmount(get('amount'));
    if(split){
      const side=k=>!get(k)||/^0(?:\.0{1,2})?$/.test(get(k))?0:parseAmount(get(k));
      const debit=side('debit'),credit=side('credit');
      if(debit==null||credit==null||debit<0||credit<0||!!debit===!!credit) throw error();
      amount=credit||-debit;
    }
    if (row.length!==columns.length || !occurredAt || !merchant || merchant.length>120 || !amount ||
        (app && !upiApps.includes(app)) || bank.length>60 || (ref && !/^\d{12}$/.test(ref))) throw error();
    return {merchant,...(id&&id!==ref?{transactionId:id}:{}),...(masked?{masked}:{}),amount:Math.abs(amount),type:amount<0?'expense':'income',occurredAt,app,bank,ref,source:'csv'};
  });
}

export const upiPackage=pkg=>apps.get(pkg);
export function upiMatches(item,history) {
  return history.filter(t=>t.type===item.type && (item.ref && t.ref
    ? item.ref===t.ref : item.amount===t.amount && Math.abs(paymentTime(t)-paymentTime(item))<86400000));
}

// Flow totals keep credits distinct from money sent. Excluded duplicates never count.
export function upiBreakdown(history,field){
  if(!['bank','app'].includes(field))throw Error('Invalid UPI grouping');
  const groups=new Map();
  for(const t of history){
    if(t.adjustment==='Duplicate')continue;
    const name=t[field]||'Unknown '+field;
    const group=groups.get(name)||{name,count:0,sent:0,received:0};
    group.count++;
    const key=t.type==='income'?'received':'sent';
    group[key]=addMoney(group[key],t.amount);
    groups.set(name,group);
  }
  return [...groups.values()].sort((a,b)=>b.sent-a.sent||b.received-a.received);
}

export function upiCategory(t,rules){
  if(t.type!=='expense')return null;
  const key=t.merchant.trim().toLowerCase().replace(/\s+/g,' ');
  if(Object.hasOwn(rules,key))return rules[key];
  const display=merchantDisplay(key).toLowerCase();
  return Object.hasOwn(rules,display)?rules[display]:t.cat||null;
}

export function paymentEvidence(t){
  const sources=[...new Set([t.source,...(Array.isArray(t.sources)?t.sources:[])])];
  const origin={sms:'Bank SMS',notification:'Notification',csv:'Statement',manual:'Manual entry',edit:'Edited labels'};
  return {
    sources:sources.filter(k=>Object.hasOwn(origin,k)).map(k=>origin[k]).join(' + ')||'Unknown source',
    coverage:!t.ref?'Reference missing':!t.app||!t.bank?'Partial details':'Reference, app and bank recorded',
  };
}

export function merchantDisplay(merchant){
  const clean=String(merchant||'').trim().replace(/\s+/g,' ');
  if(/^(?:zepto|kiranakart)(?: technologies)?(?: (?:pvt|private) (?:ltd|limited))?\.?$/i.test(clean))return 'Zepto';
  if(/^netflix(?: entertainment services india)?(?: (?:pvt|private) (?:ltd|limited))?\.?$/i.test(clean))return 'Netflix';
  return clean;
}
