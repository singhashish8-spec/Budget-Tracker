import {useApp} from '../state/useApp';
import {useAurora} from '../state/useAurora';
import {profiles,flip} from '../domain/aurora';

export function RecordActions({txn}){
  const {prefs,save}=useAurora();
  const id=String(txn.id);
  return <div className="au-actions">
    <button aria-pressed={prefs.stars.includes(id)} onClick={()=>save({stars:flip(prefs.stars,id)})}>{prefs.stars.includes(id)?'★ Starred':'☆ Star'}</button>
    <select aria-label="Record tag" value={prefs.tags[id]||(txn.business?'Office':'Personal')} onChange={e=>save({tags:{...prefs.tags,[id]:e.target.value}})}>
      {profiles.map(x=><option key={x}>{x}</option>)}
    </select>
  </div>;
}
export default function ActivityTools({rows,draft,setDraft}){
  const {state,set,go}=useApp();
  const {prefs,save,undo}=useAurora();
  const scope=state.scope||'All',q=draft.trim();
  return <>
    <div className="mode-rail">
      {['Timeline','Merchants'].map(x=><button key={x} aria-pressed={(state.activityView||'Timeline')===x} onClick={()=>set({activityView:x})}>{x}</button>)}
      <button onClick={()=>go('calendar')}>Calendar</button>
    </div>
    <details className="activity-options">
      <summary>Filters &amp; saved searches <span>{scope==='All'?'':scope+' · '}{rows.length} {rows.length===1?'result':'results'}</span></summary>
    <div className="au-actions">
      <select aria-label="Activity scope" value={scope} onChange={e=>set({scope:e.target.value})}>
        {['All','Shopping','Subscriptions','UPI','Bills','Starred',...profiles].map(x=><option key={x}>{x}</option>)}
      </select>
      <button onClick={()=>{setDraft('');set({search:'',filter:'all',scope:'All'});}}>Reset</button>
      {undo&&<button onClick={undo}>Undo last preference</button>}
    </div>
    {!state.privacy&&<>
      <p>Try “Zepto last month” or “BHIM above 500”. Saved searches and tags stay on this device.</p>
      <div className="au-actions">
        {q&&<button onClick={()=>save({queries:flip(prefs.queries,q).slice(0,12)})}>{prefs.queries.includes(q)?'Forget search':'Save search'}</button>}
        {prefs.queries.map(x=><button key={x} onClick={()=>setDraft(x)}>{x}</button>)}
      </div>
      <div className="au-actions">
        <select aria-label="Tag all matching transactions" value="" disabled={!rows.length||state.search!==draft} onChange={e=>{
          const label=e.target.value;
          if(label&&window.confirm('Apply '+label+' to all '+rows.length+' matching transactions?'))save({tags:{...prefs.tags,...Object.fromEntries(rows.map(t=>[t.id,label]))}});
        }}><option value="">Tag all {rows.length} results…</option>{profiles.map(x=><option key={x}>{x}</option>)}</select>
      </div>
    </>}</details>
  </>;
}
