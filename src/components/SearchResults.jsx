import {useDeferredValue,useMemo} from 'react';
import {useApp} from '../state/useApp';
import {useAurora,useEvidence} from '../state/useAurora';
import {matchActivity,merchantOf} from '../domain/aurora';
import {txnWhen} from '../utils/date';
import {fmt} from '../utils/currency';
import MerchantMark from './MerchantMark';

export default function SearchResults({query}){
  const {state,set,go}=useApp();
  const {map,data}=useEvidence();
  const {prefs}=useAurora();
  const q=useDeferredValue(query.trim().toLowerCase());
  const results=useMemo(()=>q&&!state.privacy?matchActivity(state.txns,map,prefs,q,'All',new Date(),state.categories):[],
    [state.txns,state.categories,state.privacy,map,prefs,q]);
  if(state.privacy||!q||q!==query.trim().toLowerCase())return null;
  const extras=[
    ['goals','Savings goals',state.goals],['reminders','Bills',state.reminders],
    ['warranty','Warranties',state.warranties],['subscriptions','Subscriptions',data?.plans],
    ['purchases','Purchases',data?.orders]
  ].map(([route,title,rows])=>[route,title,rows?.find(row=>
    [row.name,row.label,row.product,row.brand,row.order,row.alias,...(row.products||[]).map(p=>p.label)]
      .some(s=>String(s||'').toLowerCase().includes(q)))]);
  function activity(id){
    set({activityView:'Timeline',scope:'All',filter:'all',search:q,focusSearch:false,inspectPayment:id});
    go('transactions');
  }
  return <section className="search-results">
    <h3>Payments · {results.length}</h3>
    {results.slice(0,3).map(t=>{
      const name=merchantOf(t,map);
      return <button key={t.id} onClick={()=>activity(t.id)}>
        <MerchantMark name={name}/><span>{name}<small>{txnWhen(t)}</small></span>
        <b>{t.type==='income'?'+':'−'}{fmt(t.amount)}</b>
      </button>;
    })}
    <button className="view-switch" onClick={()=>activity(null)}>{results.length?'View results in Activity':'Search in Activity'}</button>
    {extras.map(([route,title,row])=>row&&<button key={route} onClick={()=>{
      if(route==='subscriptions'||route==='purchases')set({commerceQuery:{route,value:query.trim()}});
      go(route);
    }}>
      <span>{title}<small>{row.name||row.product||row.label}</small></span>›
    </button>)}
  </section>;
}
