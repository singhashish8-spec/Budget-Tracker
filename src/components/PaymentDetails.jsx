import MerchantMark from './MerchantMark';
import PrivateFiles from './PrivateFiles';
import {RecordActions} from './ActivityTools';
import {isShopping} from '../domain/commerce.js';
import {useEffect,useState} from 'react';
import {useApp} from '../state/useApp';
import {paymentTime,paymentEvidence} from '../domain/upi';
import {summary,assignZepto} from '../services/commerce';
import {colors} from '../theme/tokens';
import {fmtInr} from '../utils/currency';

// Mounted only for the payment being inspected. Never count an invoice as a debit.
export default function PaymentDetails({txn,evidence}){
  const {state,set,go,showToast}=useApp();
  const [saving,block]=useState(false);
  const [result,setResult]=useState(null);
  useEffect(()=>{
    if(state.privacy)return;
    let live=true;
    if(evidence===null)return;
    (evidence?Promise.resolve(evidence):summary(state.txns)).then(data=>{
      if(!live)return;
      const order=data.orders.find(row=>row.id===txn.id);
      const pending=data.review.some(r=>isShopping(r.event.name)&&r.candidates.some(p=>p.id===txn.id));
      setResult({order,pending,id:txn.id});
    }).catch(()=>{if(live)setResult({error:true,id:txn.id});});
    return ()=>{live=false;};
  },[txn.id,state.txns,state.billRevision,state.privacy,evidence]);
  if(state.privacy)return null;
  const info=txn.upiInfo||{};
  const loaded=result?.id===txn.id;
  const bill=loaded?result.order:null;
  const isUpi=txn.upiInfo||txn.method==='upi'||bill?.ref;
  const app=info.app||bill?.app;
  const bank=info.bank||bill?.bank||txn.detectedBank;
  const suffix=info.masked||bill?.account||txn.accountSuffix;
  const ref=info.ref||bill?.ref;
  const at=new Date(paymentTime(txn));
  const category=state.categories.find(c=>c.id===txn.cat)?.label;
  const fields=[
    ['Recorded',txn.source==='csv'?at.toLocaleDateString('en-IN'):at.toLocaleString('en-IN')],
    ['Category',category||'Uncategorised'],
    [bill?'Store':'Service',bill?.name||txn.detectedMerchant],
    ['Original payee',bill&&bill.name!==txn.merchant?txn.merchant:null],
    ['Source',paymentEvidence({...txn,sources:info.sources}).sources],
    ...(isUpi?[
      ['Payment app',app||'Not supplied'],
      ['Bank',bank||'Not supplied'],
      ['Account',suffix?'•••• '+suffix:'Not supplied'],
      ['UPI reference',ref||'Not supplied'],
      ['Transaction ID',info.transactionId||bill?.transactionId],
      ['UPI address',info.vpa||bill?.vpa],
    ]:[['Bank',bank],['Account',suffix?'•••• '+suffix:txn.source==='sms'?null:txn.account]]),
    ['Alert payee',info.payee&&info.payee!==txn.merchant?info.payee:null],
    ['Order',bill?.order],['Linked by',bill?.match||bill?.identity],
    [txn.adjustment,txn.adjustment&&'Net '+fmtInr(txn.netPaise/100)]
  ];
  return <section className="payment-slip" aria-label="Payment details" style={{display:'grid',gap:7,padding:13,borderRadius:16,background:colors.cardSurface,fontSize:14,overflowWrap:'anywhere'}}>
    <div className="slip-header"><MerchantMark name={bill?.name||txn.merchant}/><b>{bill?bill.name+' · Payment details':'Payment details'}</b></div>
    {fields.filter(([,v])=>v).map(([k,v])=><div key={k} style={{display:'flex',justifyContent:'space-between',gap:10}}>
      <span style={{color:colors.textSecondary}}>{k}</span><span style={{textAlign:'right',maxWidth:'64%'}}>{v}</span>
    </div>)}
    {loaded&&bill?.manual&&<button disabled={saving} style={{color:colors.primary,padding:12,borderRadius:12,background:colors.primaryTint}} onClick={async()=>{
      block(true);
      try{
        await assignZepto(txn.id,false);
        showToast(bill.name+' label removed');
      }catch{showToast('Check Shopping before retrying.','error');}finally{block(false);}
    }}>{'Undo '+bill.name+' label'}</button>}
    {loaded&&result.error&&<small>Could not load receipts. Reopen the payment to retry.</small>}
    {loaded&&result.pending&&!bill?.linked&&<small>Possible receipt match. Check Shopping → Review receipt links.</small>}
    {bill&&(!bill.products.length?<button className="au-btn" onClick={()=>{set({receiptStart:at.getTime()||Date.now()});go('purchases');}}>Items unavailable · Add invoice</button>:
      <details><summary>{bill.products.length} bill line{bill.products.length===1?'':'s'}</summary>
        {bill.products.map((p,i)=><p key={i}>{p.label}{p.quantity?' × '+p.quantity:''} · {fmtInr(p.paise/100)}<br/><small>{p.category}</small></p>)}
        <b>{bill.products.reduce((sum,p)=>sum+p.paise,0)===bill.paise?'Bill total':'Partial breakdown · payment'} · {fmtInr(bill.paise/100)}</b>
      </details>)}
    <RecordActions txn={txn}/>
    <PrivateFiles key={txn.id} id={txn.id}/>
  </section>;
}
