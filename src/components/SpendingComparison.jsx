import {useMemo,useState} from 'react';
import {useApp} from '../state/useApp';
import {useEvidence} from '../state/useAurora';
import {merchantOf,spendingComparison} from '../domain/aurora';
import {paymentTime} from '../domain/upi';
import {net} from '../domain/reconciliation';
import {fmt} from '../utils/currency';
import {Card} from './ui';
import Amount from './Amount';

function range(start,end){
  const last=new Date(+end-1);
  return '1–'+last.getDate()+' '+start.toLocaleDateString('en-IN',{month:'short',year:'numeric'});
}
export default function SpendingComparison(){
  const {state,openCategorySheet}=useApp();
  const {map,data}=useEvidence();
  const [offset,move]=useState(0);
  const [dimension,select]=useState('Category');
  const [limit,more]=useState(5);
  const result=useMemo(()=>spendingComparison(state.txns,map,state.categories,dimension,offset),[state.txns,map,state.categories,dimension,offset]);
  const {spent,prior,income,groups,start,end,previous,previousEnd}=result;
  if(state.privacy)return <Card>Show balances to compare spending.</Card>;
  return <Card style={{flexShrink:0,gap:12,overflowWrap:'anywhere'}}>
    <b>Spending comparison</b>
    <div className="au-actions">
      <button aria-label="Earlier spending" onClick={()=>move(offset-1)}>‹</button>
      <b>{range(start,end)}</b>
      <button disabled={!offset} aria-label="Later spending" onClick={()=>move(offset+1)}>›</button>
    </div>
    <strong style={{fontSize:26}}><Amount>{fmt(spent/100)}</Amount></strong>
    <div aria-hidden="true" className="period-bars">{[spent,prior].map((amount,i)=><span key={i} style={{width:100*amount/Math.max(1,spent,prior)+"%"}}/>)}</div>
    <small>{range(previous,previousEnd)} · <Amount>{fmt(prior/100)}</Amount></small>
    <div>{prior===0?'No earlier spending recorded':spent===prior?'Unchanged':<Amount>{fmt(Math.abs(spent-prior)/100)} {spent>prior?'more':'less'} ({Math.round(Math.abs(spent-prior)*100/prior)}%)</Amount>}</div>
    <div>Income less expenses · <Amount>{fmt((income-spent)/100)}</Amount></div>
    <small>Recorded amounts after adjustments. Refunds reduce the original purchase period.</small>
    {data?.error&&<small>Receipt labels unavailable. Using payment records.</small>}
    <div className="au-actions">
      {['Category','Merchant','Payment app'].map(d=><button key={d} aria-pressed={d===dimension} onClick={()=>{select(d);more(5);}}>{d}</button>)}
    </div>
    {!groups.length&&<p>No recorded spending in either period.</p>}
    {groups.slice(0,limit).map(g=><details key={[offset,dimension,g.key].join('/')}>
      <summary style={{paddingBlock:8,cursor:'pointer'}}>
        {g.label} · <Amount>{fmt(g.spent/100)}</Amount>
        <div style={{height:6,background:'var(--c-track)',borderRadius:6,marginBlock:6}}>
          <div style={{height:'100%',borderRadius:6,background:'var(--c-primary)',width:(spent?100*g.spent/spent:0)+'%'}}/>
        </div>
        <small><Amount>{spent?Math.round(g.spent*100/spent):0}% of spend · Previous {fmt(g.prior/100)}</Amount></small>
      </summary>
      {!g.rows.length&&<small>No spending in the selected period.</small>}
      {g.rows.map(t=><button className="au-btn au-actions" style={{width:'100%'}} key={t.id} onClick={()=>openCategorySheet(t.id)}>
        {new Date(paymentTime(t)).getDate()} · {merchantOf(t,map)} <Amount>{fmt(net(t))}</Amount>
      </button>)}
    </details>)}
    {groups.length>limit&&<button className="au-btn" onClick={()=>more(limit+10)}>Show more</button>}
  </Card>;
}
