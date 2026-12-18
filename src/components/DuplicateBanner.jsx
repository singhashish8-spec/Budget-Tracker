import {useApp} from '../state/useApp';
import {compatible} from '../domain/reconciliation';

export default function DuplicateBanner(){
  const {state,go}=useApp();
  const seen=new Map();
  const possible=state.txns.some(t=>{
    if(t.source!=='sms'||!t.sms_date||t.adjustment)return false;
    const key=[t.sms_date,t.amount_paise,t.type].join('|');
    const old=seen.get(key);
    seen.set(key,t);
    return old && compatible(old.upiInfo,t.upiInfo);
  });
  if(!possible||state.privacy)return null;
  return <button className="review-link" onClick={()=>go('inbox')}>Check similar SMS payments · Review inbox ›</button>;
}
