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
  ['Canara Bank','Canara Bank|CANBNK'],['IDFC FIRST Bank','IDFC FIRST Bank|IDFCFB'],
];
export const isUpi = text => /\bUPI\b/i.test(text || '');
export function upiRef(text) {
  return String(text||'').match(/(?:\bUPI\/(?:DR|CR)\/|\b(?:UPI\s*)?(?:UTR|RRN|ref(?:erence)?|txn|transaction)\s*(?:no\.?|number|id)?[\s:#-]+)(\d{12})\b/i)?.[1] || '';
}
export function sourceBank(sender, body='') {
  const candidates = banks.filter(([,pattern])=>new RegExp('^(?:[A-Z]{2}-)?(?:'+pattern+')(?:-[A-Z])?$','i').test(sender||'') ||
    new RegExp('(?:^|\\bfrom |\\byour |\\bin |\\bvia )(?:'+pattern+')(?:\\s+(?:bank\\s+)?(?:a/c|ac\\b|account|acct)|\\s*[:\\-])','i').test(body));
  return candidates.length===1?candidates[0][0]:'';
}
export function upiNotification(item) {
  const app=apps.get(item.package);
  const text=[item.title,item.text].filter(Boolean).join(' ');
  if (!app || (!isUpi(text) && !['BHIM','Google Pay'].includes(app)) ||
      /\b(?:failed|pending|unsuccessful|declined|request|otp|cashback|reward|offer|order|mandate|scheduled)\b/i.test(text)) return null;
  const parsed=parseSms(text);
  if (!parsed) return null;
  const account=text.match(/(?:a\/c|acct|account|ending)\s*(?:no\.?)?[\s:*x.-]*(\d{4})\b/i)?.[1];
  const vpa=text.match(/\b[\w.-]{2,64}@(?!gmail|yahoo|outlook)[a-z]{2,25}\b(?!\.)/i)?.[0];
  return {...(account?{masked:account}:{}),...(vpa?{vpa}:{}),app,bank:sourceBank('',text),ref:upiRef(text),amount:parsed.amount,type:parsed.type,merchant:parsed.merchant};
}
export const paymentTime=t=>t.occurredAt??t.occurred_at??t.sms_date??t.created_at??t.postedAt;
export function upiHistory(txns,texts,labels) {
  const index=new Map(labels.map(l=>[l.key.slice('upi.label.'.length),l]));
  return txns.flatMap(t=>{
    const label=index.get(t.id);
    const body=(texts[t.id]||[]).filter(isUpi).join(' ');
    if (!label && !body && !isUpi(t.method) && !isUpi(t.account) && !(t.source==='csv' && isUpi(t.merchant))) return [];
    return [{...t,...(label?.masked?{masked:label.masked}:{}),...(label?.vpa?{vpa:label.vpa}:{}),app:label?.app||'',bank:label?.bank||sourceBank(t.sms_address||t.account,body),ref:label?.ref||upiRef(body||t.merchant)}];
  }).sort((a,b)=>paymentTime(b)-paymentTime(a));
}
export function upiCsv(text){
  const [head,...rows]=parseCsv(text.trim(),detectDelimiter(text));
  const aliases={description:'merchant',payee:'merchant',narration:'merchant',utr:'reference',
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
      columns.some(k=>!['date','merchant','amount','app','bank','reference','debit','credit','status'].includes(k)))
    throw Error('Check CSV headers. Use Date, Merchant and signed Amount or Debit and Credit.');
  if (!rows.length || rows.length>5000) throw Error('Choose 1–5000 payments');
  return rows.map((row,i)=>{
    const get=k=>row[columns.indexOf(k)]?.trim()||'';
    const merchant=get('merchant'),app=get('app'),bank=get('bank'),ref=get('reference');
    const occurredAt=parseDateFlexible(get('date'));
    const error=()=>Error('Check CSV row '+(i+2)+'. Only completed payments with one clear direction are supported.');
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
    return {merchant,amount:Math.abs(amount),type:amount<0?'expense':'income',occurredAt,app,bank,ref,source:'csv'};
  });
}

export const upiPackage=pkg=>apps.get(pkg);
export function upiMatches(item,history) {
  return history.filter(t=>t.type===item.type && (item.ref && t.ref
    ? item.ref===t.ref : item.amount===t.amount && Math.abs(paymentTime(t)-paymentTime(item))<86400000));
}
