import {useState} from 'react';
import {useApp} from '../state/useApp';
import {useAurora,useEvidence} from '../state/useAurora';
import {groupMerchants,shortcuts} from '../domain/aurora';
import {txnWhen} from '../utils/date';
import {fmt} from '../utils/currency';
import {Card,Icon} from './ui';
import Amount from './Amount';
import QuickAddBar from './QuickAddBar';
import {isShopping} from '../domain/commerce';

export function MerchantList({rows,map,limit}){
  const {set,go,openCategorySheet}=useApp();
  const {prefs}=useAurora();
  const [archive,toggle]=useState(false);
  const groups=groupMerchants(rows,map,prefs,archive);
  return <div>
    {!limit&&prefs.archives.length>0&&<button className="au-btn" onClick={()=>toggle(!archive)}>{archive?'Show active':'View archived'}</button>}
    {!groups.length&&<p>{rows.length?'No merchants in this view':'No transactions here yet'}</p>}
    {groups.slice(0,limit).map(({name,key,latest:t,count})=><div className="au-row" key={key}>
      <button aria-label={'Open history for '+name} onClick={()=>{set({merchantKey:key});go('merchant');}}>
        <span className="au-avatar">{prefs.pins.includes(key)?'★':Array.from(name)[0].toUpperCase()}</span>
        <span><b>{name}</b><small>{txnWhen(t)} · {count} record{count===1?'':'s'}</small></span>
      </button>
      <button onClick={()=>openCategorySheet(t.id)}><span><Amount>{t.type==='income'?'+':'−'}{fmt(t.amount)}</Amount><small>{t.adjustment||'Latest'}</small></span></button>
    </div>)}
  </div>;
}

export function HomeHub({rows,children}){
  const {state,set,go}=useApp();
  const {prefs}=useAurora();
  const {data,map}=useEvidence();
  const review=data?.review||[],shopping=review.filter(r=>isShopping(r.event.name)).length;
  function activity(search){
    set({activityView:search?'Timeline':'Merchants',scope:'All',filter:'all',search:'',focusSearch:search});
    go('transactions');
  }
  return <>
    <div className="au-actions">
      <button onClick={()=>activity(true)}>Search</button>
      <button onClick={()=>go('customise')}>Customise</button>
      <button onClick={()=>set({shield:true})}>Hide screen</button>
    </div>
    {data?.error&&<p>Receipt history unavailable. Showing ledger entries.</p>}
    {prefs.blocks.filter(k=>!prefs.hidden.includes(k)).map(k=>{
      if(k==='Shortcuts')return <div className="home-tools" key={k}>{prefs.tools.map(route=><button key={route} onClick={()=>go(route)}><span><Icon name={shortcuts[route][1]} size={22}/></span>{shortcuts[route][0]}</button>)}</div>;
      if(k==='Quick add')return <QuickAddBar key={k}/>;
      if(k==='Review')return <div key={k}>{children}
        {!state.privacy&&[shopping,review.length-shopping].map((count,i)=>count>0?<button key={i} className="review-link" onClick={()=>go(i?'subscriptions':'purchases')}>Review {count} {i?'subscription':'shopping'} receipt{count===1?'':'s'}</button>:null)}
        <button className="au-btn" onClick={()=>go('inbox')}>Review inbox ›</button></div>;
      return <Card key={k}><div className="au-actions"><b>Recent merchants</b><button onClick={()=>activity(false)}>See all</button></div><MerchantList rows={rows} map={map} limit={5}/></Card>;
    })}
  </>;
}
