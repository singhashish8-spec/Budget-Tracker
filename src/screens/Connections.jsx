import {sourceType,allSources} from '../domain/providers';
import {journalKey,captureAdvice,captureJournal} from '../domain/automation.js';
import {getSetting,removeReviewKey} from '../db/repo';
import {reconnectListener,resetCapture} from '../services/shell.js';
import {useEffect,useState,useRef} from 'react';
import {useApp} from '../state/useApp';
import {colors} from '../theme/tokens';
import {shellStatus,selectSources,forgetSource} from '../services/shell.js';
import {openNotificationSettings} from '../services/nativeTools.js';

const stack={display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:12};
const card={...stack,padding:16,borderRadius:18,background:colors.cardSurface};
const action={minHeight:48,borderRadius:14,padding:10,fontWeight:600,color:colors.primary,border:'1px solid currentColor'};
const time=n=>new Date(n).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'});

export default function Connections(){
  const {state,set,go,goBack,checkCaptures}=useApp();
  const latest=useRef(state);
  latest.current=state;
  const [search,find]=useState('');
  const [kind,filter]=useState('All');
  const [journal,history]=useState([]);
  const [info,update]=useState(null);
  const [busy,block]=useState(false);
  const [error,warn]=useState('');
  async function refresh(){
    const next=await shellStatus();
    if(!next?.history)throw Error();
    update(next);
    try{
      const rows=JSON.parse(await getSetting(journalKey,'[]'));
      history(Array.isArray(rows)&&rows.length?captureJournal(rows.slice(1),rows[0],rows[0].at):[]);
    }catch{history([]);}
    set({rcsCaptureEnabled:next.granted&&next.sources.length>0,captureQueue:latest.current.captureQueue.filter(c=>!c.eventId||(next.granted&&next.sources.includes(c.app)))});
    warn('');
  }
  const failure=()=>warn('Unable to verify settings. Refresh or turn off notification access in Android settings.');
  useEffect(()=>{
    let live=true;
    const resume=()=>{if(live&&!document.hidden)refresh().catch(failure);};
    resume();
    window.addEventListener('focus',resume);
    document.addEventListener('visibilitychange',resume);
    return ()=>{live=false;window.removeEventListener('focus',resume);document.removeEventListener('visibilitychange',resume);};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  async function change(task){
    if(busy)return;
    block(true);
    try{await task();await refresh();}catch{failure();}finally{block(false);}
  }
  function toggle(name,on){
    if(!on&&!window.confirm('Allow Budget Tracker to process payment, order or billing notifications from '+name+' on this phone?')) return;
    change(async()=>{
      const current=await shellStatus();
      if(!on&&(!current.granted||!current.installed.includes(name)))throw Error();
      await selectSources(on?current.sources.filter(x=>x!==name):[...new Set([...current.sources,name])]);
    });
  }
  return <div style={{flex:1,overflowY:'auto',padding:'calc(env(safe-area-inset-top, 0px) + 76px) 16px 110px'}}>
    <div style={stack}>
      <button style={{...action,justifySelf:'start'}} onClick={goBack}>Back</button>
      <h2>Connected apps</h2>
      {error&&<p role="alert">{error}</p>}
      <div style={card}>
        <b>{info?.decided?'Notification access':'Choose your sources · off by default'}</b>
        <span>Android can send notifications from all apps. Only the sources you allow below are checked for payments, shopping orders or subscriptions. Structured bill details are saved in the ledger and its backups. Clear imported details in Subscriptions. No sign-in or access to private payment history.</span>
        <span>Eligible titles and text are encrypted on this device for review for up to 7 days, with a 300-alert limit. Disconnecting pauses capture. Reconnecting can show retained alerts.</span>
        {info&&<b>Android access {info.granted?'on':'off'} · Listener {info.connected?'connected':'disconnected'}</b>}
        <button style={action} onClick={()=>openNotificationSettings().catch(failure)}>Manage Android access</button>
        <small>To revoke system access, turn off Budget Tracker there. Granting access alone never selects an app.</small>
        <button style={action} disabled={busy} onClick={()=>change(async()=>{})}>Refresh status</button>
        {info&&<button style={action} disabled={busy} onClick={()=>change(async()=>{await selectSources([]);goBack();})}>
          {info.sources.length?'Disconnect all':'Continue without capture'}</button>}
      </div>
      {info&&<section style={card}>
        <b>Automation status</b>
        <span>{captureAdvice(info,journal[0]?.failed)}</span>
        <span>{info.pending} queued · {info.dropped} expired or overflowed</span>
        <small>Android collects allowed alerts in the background. The app checks while open and on resume. Repeated errors slow automatic checks to save battery.</small>
        {info.granted&&!info.connected&&<button style={action} disabled={busy} onClick={()=>change(reconnectListener)}>Reconnect listener</button>}
        <button style={action} disabled={busy||!info.granted||!info.sources.length} onClick={()=>change(()=>checkCaptures(true))}>Retry saved alerts</button>
        {!state.privacy&&<details><summary>Recent processing attempts</summary>
          <small>Last 20 local attempts. Counts include retries and can overlap. Empty polls are omitted.</small>
          {!journal.length&&<p>No recorded attempts</p>}
          {journal.map((r,i)=><p key={i}>{time(r.at)} · {r.failed?'Retry needed':'Checked'}<br/>{r.read} read · {r.linked} linked · {r.review} for review · {r.bills} bills · {r.ignored} unrecognised</p>)}
          <button style={action} disabled={busy} onClick={()=>change(()=>removeReviewKey(journalKey))}>Clear processing history</button>
        </details>}
      </section>}
      {info&&<div style={card}>
        <b>Sources · {info.sources.length} enabled</b>
        <input type="search" className="tool-search" aria-label="Find a source" placeholder="Search apps" value={search} onChange={e=>find(e.target.value)}/>
        <div className="au-actions">{['All','Payments','Shopping','Subscriptions','Messages'].map(k=>
          <button key={k} aria-pressed={kind===k} onClick={()=>filter(k)}>{k}</button>)}</div>
        <small>Amazon Pay, Amazon orders and Amazon Prime use separate switches for the same Amazon India app. Prime Video has its own switch. Only new eligible alerts are captured.</small>
        {allSources.some(n=>!info.available.includes(n))&&<details>
          <summary>Additional sources need an APK upgrade</summary>
          <p>{allSources.filter(n=>!info.available.includes(n)).join(', ')}</p>
          <small>Use Purchases or Subscriptions to import past receipts.</small>
        </details>}
        <div className="au-actions"><button onClick={()=>go('purchases')}>Purchases</button><button onClick={()=>go('subscriptions')}>Subscriptions</button></div>
      </div>}
      {info?.available.filter(n=>(kind==='All'||sourceType(n)===kind)&&n.toLowerCase().includes(search.trim().toLowerCase()))
        .sort((a,b)=>Number(info.installed.includes(b))-Number(info.installed.includes(a))||a.localeCompare(b)).map(name=>{
        const on=info.sources.includes(name);
        return <section style={card} key={name}>
          <b>{name} · {on?'Allowed':'Off'}</b>
          <small>{info.installed.includes(name)?'Installed':'Not detected on this profile'} · {sourceType(name)==='Shopping'?'Orders and refunds go to Purchases.':sourceType(name)==='Subscriptions'?'Billing alerts go to Subscriptions.':name.endsWith('Messages')?'Payment messages go to Review inbox. SMS inbox access is separate.':'Payment alerts go to UPI activity.'}</small>
          <span>Last alert saved · {info.last[name]?time(info.last[name]):'None recorded'}</span>
          <button style={action} disabled={busy||(!on&&(!info.granted||!info.installed.includes(name)))} onClick={()=>toggle(name,on)}>{on?'Disconnect':'Allow'} {name}</button>
          <button style={{...action,color:colors.danger}} disabled={busy} onClick={()=>{
            if(window.confirm('Disconnect '+name+' and delete its pending native alerts and last capture time? Review inbox, saved transactions and permission history stay.'))change(()=>forgetSource(name));
          }}>Disconnect and delete pending alerts</button>
        </section>;
      })}
      <div style={card}>
        <b>Permission history</b>
        <small>Last 100 events on this phone. Android access times show when the app noticed a change. Earlier permission dates are unknown.</small>
        {info?.history.slice().reverse().map((e,i)=><div key={i}>{e.source} · {e.action}<br/><small>{time(e.at)}</small></div>)}
      </div>
      <details style={card}>
        <summary>Capture settings</summary>
        <p>Reset notification capture on this device. Saved transactions and the review inbox stay.</p>
        <button disabled={busy} style={{...action,color:colors.danger}} onClick={async()=>{
          if(!window.confirm('Disable capture and erase all queued alerts, older alerts and permission history?'))return;
          try {await resetCapture();window.location.reload();}
          catch {warn('Could not reset capture. Try again.');}
        }}>Clear and disable capture</button>
      </details>
      <button style={action} onClick={()=>go('upi')}>Review alerts or import UPI history</button>
    </div>
  </div>;
}
