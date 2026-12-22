import {useState,useEffect,useMemo} from 'react';
import {useApp} from '../state/useApp';
import {useAurora,useEvidence} from '../state/useAurora';
import {groupMerchants,shortcuts,reviewSummary} from '../domain/aurora';
import {txnWhen} from '../utils/date';
import {fmt} from '../utils/currency';
import {Card,Icon} from './ui';
import Amount from './Amount';
import QuickAddBar from './QuickAddBar';
import {reviewRows} from '../db/repo';

export function MerchantList({rows,map,limit}){
  const {set,go,openCategorySheet}=useApp();
  const {prefs}=useAurora();
  const [archive,toggle]=useState(false);
  const groups=useMemo(()=>groupMerchants(rows,map,prefs,archive),[rows,map,prefs,archive]);
  const [countShown,more]=useState(75);
  return <div>
    {!limit&&prefs.archives.length>0&&<button className="au-btn" onClick={()=>toggle(!archive)}>{archive?'Show active':'View archived'}</button>}
    {!groups.length&&<p>{rows.length?'No merchants in this view':'No transactions here yet'}</p>}
    {groups.slice(0,limit||countShown).map(({name,key,latest:t,count})=><div className="au-row" key={key}>
      <button aria-label={'Open history for '+name} onClick={()=>{set({merchantKey:key});go('merchant');}}>
        <span className="au-avatar">{prefs.pins.includes(key)?'★':Array.from(name)[0].toUpperCase()}</span>
        <span><b>{name}</b><small>{txnWhen(t)} · {count} record{count===1?'':'s'}</small></span>
      </button>
      <button onClick={()=>openCategorySheet(t.id)}><span><Amount>{t.type==='income'?'+':'−'}{fmt(t.amount)}</Amount><small>{t.adjustment||'Latest'}</small></span></button>
    </div>)}
    {!limit&&groups.length>countShown&&<button className="au-btn" onClick={()=>more(n=>n+75)}>Show more merchants</button>}
  </div>;
}

export function HomeHub({rows,children}){
  const {state,set,go}=useApp();
  const {prefs}=useAurora();
  const {data,map}=useEvidence();
  const [pending,update]=useState(null);
  useEffect(()=>{
    let active=true;
    reviewRows('local.review.').then(rows=>{if(active)update(rows);}).catch(()=>{if(active)update(null);});
    return ()=>{active=false;};
  },[state.txns,state.captureQueue,state.billRevision]);
  const review=reviewSummary(state.txns,state.captureQueue,pending||[],data?.review||[]);
  const label=pending&&data&&!data.error&&!state.privacy?'Review inbox · '+review.total:'Review inbox';
  const reviewButton=<button className="review-link" onClick={()=>go('inbox')}>{label} ›</button>;
  function activity(search){
    set({activityView:search?'Timeline':'Merchants',scope:'All',filter:'all',search:'',focusSearch:search});
    go('transactions');
  }
  return <>
    <div className="au-actions home-actions">
      <button onClick={()=>activity(true)}>Search</button>
      <button onClick={()=>go('customise')}>Customise</button>
      <button onClick={()=>set({shield:true})}>Hide screen</button>
    </div>
    {data?.error&&<p>Receipt history unavailable. Showing ledger entries.</p>}
    {prefs.hidden.includes('Review')&&review.total>0&&reviewButton}
    {prefs.blocks.filter(k=>!prefs.hidden.includes(k)).map(k=>{
      const size=prefs.sizes[k]||'Medium';
      if(k==='Shortcuts')return <div data-card={size} className="home-tools" key={k}>{prefs.tools.map(route=><button key={route} onClick={()=>go(route)}><span><Icon name={shortcuts[route][1]} size={22}/></span>{shortcuts[route][0]}</button>)}</div>;
      if(k==='Quick add')return <div key={k} data-card={size} className="au-quick">
        {size==='Large'&&<b>Quick add</b>}<QuickAddBar/>
        {size==='Large'&&<small>Try “500 groceries” or “got 5000 salary”.</small>}
      </div>;
      if(k==='Review')return <div key={k} data-card={size}>{children}{reviewButton}
        {size!=='Small'&&!state.privacy&&data&&!data.error&&pending&&<small>{review.payments} payments · {review.open.length} receipts · {review.categories} categories</small>}
        {size==='Large'&&!state.privacy&&review.open.slice(0,3).map(({event:e})=><p key={e.key}>{e.name} · {e.order||'Check receipt'}</p>)}
      </div>;
      return <Card key={k}><div className="au-actions"><b>Recent merchants</b><button onClick={()=>activity(false)}>See all</button></div><MerchantList rows={rows} map={map} limit={{Small:2,Medium:5,Large:10}[size]}/></Card>;
    })}
  </>;
}
