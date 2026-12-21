import {useState} from 'react';
import {chooseLink,summary} from '../services/commerce';
import {useApp} from '../state/useApp';
import {fmtInr} from '../utils/currency';
import {reviewSummary} from '../domain/aurora';

export default function ReceiptQueue({data,run}){
  const {state,goReview,go}=useApp();
  const [last,remember]=useState(null);
  const {total,open,categories,payments}=reviewSummary(state.txns,state.captureQueue,data.rows,data.receipts.review);
  const parked=data.receipts.review.filter(r=>r.requested==='');
  const decide=(entry,id)=>run(async()=>{
    const key=entry.event.key;
    const fresh=(await summary(state.txns)).review.find(r=>r.event.key===key);
    if(!fresh||fresh.requested!==entry.requested||(id&&!fresh.candidates.some(p=>p.id===id)))throw Error('Receipt changed. Reopen Review.');
    await chooseLink(key,id);
    remember({key,id,prior:entry.requested??null});
  });
  return <>
    <b>{total} pending decisions</b>
    <small>{payments} payments · {open.length} receipts · {categories} categories</small>
    {categories>0&&<button className="au-btn" onClick={goReview}>Choose categories · {categories}</button>}
    {last&&<button className="au-btn" onClick={()=>run(async()=>{
      await chooseLink(last.key,last.prior);remember(null);
    })}>Undo receipt decision</button>}
    {open.map(entry=>{
      const {event:e,candidates,conflict}=entry;
      return <details key={e.key}>
        <summary style={{paddingBlock:12}}>{e.name} · {e.order||e.status} · {fmtInr(e.paise/100)}</summary>
        <p>{new Date(e.at).toLocaleDateString('en-IN')} · {e.source}</p>
        <p>{conflict?'Conflicting receipts. Check the order and reference.':candidates.length?'Compare these recorded payments. Linking leaves spending unchanged.':'No compatible payment. Check the amount, bank and reference in Activity.'}</p>
        {candidates.map(p=><button className="au-btn" key={p.id} onClick={()=>decide(entry,p.id)}>
          Link {p.merchant} · {fmtInr(p.paise/100)} · {new Date(p.at).toLocaleString('en-IN')} {p.app} {p.bank} {p.ref}
        </button>)}
        <div className="au-actions">
          <button onClick={()=>go('transactions')}>Activity</button>
          <button onClick={()=>decide(entry,'')}>Keep separate</button>
        </div>
      </details>;
    })}
    {!!parked.length&&<details><summary>Kept separate · {parked.length}</summary>
      {parked.map(r=><button className="au-btn" key={r.event.key} onClick={()=>decide(r,null)}>Recheck {r.event.name} {r.event.order} · {fmtInr(r.event.paise/100)}</button>)}
    </details>}
  </>;
}
