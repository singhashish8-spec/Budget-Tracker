import {displayName,isRefund} from '../domain/listDisplay.js';
import {useMemo,useState} from 'react';
import {useApp} from '../state/useApp';
import {merchantOf} from '../domain/aurora';
import {recentPayments} from '../domain/presentation';
import {txnWhen} from '../utils/date';
import {fmt} from '../utils/currency';
import Amount from './Amount';
import MerchantMark from './MerchantMark';
import PaymentDetails from './PaymentDetails';

export default function RecentPayments({rows,map,data,prefs}){
  const {state,set,go,openCategorySheet}=useApp();
  const [open,expand]=useState(null);
  const payments=useMemo(()=>recentPayments(rows,map,prefs),[rows,map,prefs]);
  if(!payments.length)return <p className="au-hint">{rows.length?'All recent merchants are archived.':'No payments in this period.'}</p>;
  return payments.map(t=>{
    const name=merchantOf(t,map),key=name.toLowerCase(),bill=map.get(t.id);
    const category=state.categories.find(c=>c.id===t.cat)?.label;
    const app=t.upiInfo?.app||bill?.app;
    const detail=!state.privacy&&[app,t.adjustment||(prefs.mode!=='Essential'&&category)].filter(Boolean).join(' · ');
    const expanded=open===t.id&&!state.privacy;
    return <div className="payment-group" key={t.id}>
      <div className="au-row recent-payment">
        <button aria-label={'Open history for '+name} onClick={()=>{set({merchantKey:key});go('merchant');}}>
          <MerchantMark name={name} pinned={prefs.pins.includes(key)}/>
        </button>
        <button aria-expanded={expanded} onClick={()=>state.privacy?go('transactions'):expand(expanded?null:t.id)}>
          <span><b>{displayName(name)}</b><small>{txnWhen(t)}{detail?' · '+detail:''}</small></span>
          <span className={isRefund(t,category)?'flow-refund':t.type==='income'?'flow-in':''}>
            <Amount>{t.type==='income'?'+':'−'}{fmt(t.amount)}</Amount>
            {!state.privacy&&bill?.products?.length>0&&<small>View bill</small>}
          </span>
        </button>
      </div>
      {expanded&&<>
        <PaymentDetails txn={t} evidence={data}/>
        <button className="au-btn" onClick={()=>openCategorySheet(t.id)}>Edit record</button>
      </>}
    </div>;
  });
}
