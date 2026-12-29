import UpiSync from './UpiSync';
import MerchantMark from './MerchantMark';
import RecentPayments from './RecentPayments';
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
        <MerchantMark name={name} pinned={prefs.pins.includes(key)}/>
        <span><b>{name}</b><small>{txnWhen(t)} · {count} record{count===1?'':'s'}</small></span>
      </button>
      <button onClick={()=>openCategorySheet(t.id)}><span><Amount>{t.type==='income'?'+':'−'}{fmt(t.amount)}</Amount><small>{t.adjustment||'Latest'}</small></span></button>
    </div>)}
    {!limit&&groups.length>countShown&&<button className="au-btn" onClick={()=>more(n=>n+75)}>Show more merchants</button>}
  </div>;
}

export function SyncNow({onComplete}) {
  const {scanSms,state,go}=useApp();
  const [busy,setBusy]=useState(false);
  const [report,setReport]=useState('');
  async function sync(){
    if(busy || state.processing)return;
    setBusy(true);
    setReport('');
    try{
      const result=await scanSms({recent:true});
      if(result){
        setReport(result);
        onComplete?.();
      }
    }finally{setBusy(false);}
  }
  return <details className="payment-sync"><summary><span aria-hidden="true">↻</span> Sync</summary><div className="sync-actions"><div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
    <button type="button" onClick={sync} disabled={busy || state.processing}
      style={{display:'inline-flex',alignItems:'center',gap:6,minHeight:44,padding:'0 14px',borderRadius:24,background:'rgba(147,121,248,.16)',color:'inherit',fontWeight:600}}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10a8 8 0 0 0-14-3L3 10m0-6v6h6M4 14a8 8 0 0 0 14 3l3-3m0 6v-6h-6"/></svg>
      {busy?'Syncing…':'Sync SMS'}
    </button>
    <small role="status" style={{flex:report?'1 1 100%':'1 1 130px',fontSize:13,lineHeight:1.5}}>{report || 'Last 14 days of SMS'}</small>
    {report.includes('in Review inbox')&&<button type="button" style={{color:'inherit',minHeight:44}} onClick={()=>go('inbox')}>Open Review inbox →</button>}
    {report.includes('unrecognised')&&<button type="button" style={{color:'inherit',minHeight:44}} onClick={()=>go('sms')}>Check unrecognised SMS →</button>}
  </div><UpiSync/></div></details>;
}

export function HomeHub({rows,children}){
  const {state,set,go,openMenu}=useApp();
  const {prefs}=useAurora();
  const {data,map}=useEvidence();
  const [history,toggleHistory]=useState(false);
  const [pending,update]=useState(null);
  useEffect(()=>{
    let active=true;
    reviewRows('local.review.').then(rows=>{if(active)update(rows);}).catch(()=>{if(active)update(null);});
    return ()=>{active=false;};
  },[state.txns,state.captureQueue,state.billRevision]);
  const review=reviewSummary(state.txns,state.captureQueue,pending||[],data?.review||[]);
  const counted=pending&&data&&!data.error&&!state.privacy;
  const label=counted?(review.total?'Review inbox · '+review.total:'Review inbox · All clear'):'Review inbox';
  const summaryText=[[review.payments,'payment','payments'],[review.open.length,'receipt','receipts'],[review.categories,'category','categories']]
    .filter(([count])=>count>0).map(([count,one,many])=>count+' '+(count===1?one:many)).join(' · ');
  const reviewButton=<button className="review-link" onClick={()=>go('inbox')}>{label} ›</button>;
  function activity(timeline){
    set({activityView:timeline?'Timeline':'Merchants',scope:'All',filter:'all',search:'',focusSearch:false});
    go('transactions');
  }
  return <>
    <div className="au-actions home-actions">
      <button onClick={openMenu}>Search</button>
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
        {size!=='Small'&&counted&&summaryText&&<small>{summaryText}</small>}
        {size==='Large'&&!state.privacy&&review.open.slice(0,3).map(({event:e})=><p key={e.key}>{e.name} · {e.order||'Check receipt'}</p>)}
      </div>;
      return <Card className="recent-list" key={k} style={{gap:4}}>
        <div className="recent-heading">
          <b>{history?'Recent merchants':'Recent payments'}</b>
          <button onClick={()=>activity(!history)}>See all</button>
        </div>
        <SyncNow/>
        {history?<MerchantList rows={rows} map={map} limit={{Small:2,Medium:5,Large:10}[size]}/>:
          <RecentPayments rows={rows} map={map} data={data} prefs={prefs}/>}
        <button className="view-switch" onClick={()=>toggleHistory(!history)}>{history?'Show payments':'Group by merchant'}</button>
      </Card>;
    })}
  </>;
}
