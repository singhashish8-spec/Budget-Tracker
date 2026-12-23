import {PageHeader} from '../components/TopBar';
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
  const [expanded,expand]=useState('');
  const visible=(info?.available||[]).filter(n=>(kind==='All'||sourceType(n)===kind)&&n.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a,b)=>Number(info.installed.includes(b))-Number(info.installed.includes(a))||a.localeCompare(b));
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
    change(async()=>{
      const current=await shellStatus();
      if(!on&&(!current.granted||!current.installed.includes(name)))throw Error();
      await selectSources(on?current.sources.filter(x=>x!==name):[...new Set([...current.sources,name])]);
    });
  }
  return <div style={{flex:1,overflowY:'auto',padding:'calc(env(safe-area-inset-top, 0px) + 14px) 16px 110px'}}>
    <div style={stack}>
      <PageHeader back={goBack} title="Connected apps"/>
      {error&&<p role="alert">{error}</p>}
      <section style={{...card,gap:8}}>
        <button type="button" onClick={()=>openNotificationSettings().catch(failure)}
          style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,minHeight:48,textAlign:'left',color:'inherit'}}>
          <b>Notification access</b>
          <span style={{color:colors.primary,fontWeight:600}}>{info?.granted?'On':'Android settings'} ›</span>
        </button>
        <small style={{color:colors.textSecondary}}>{!info?'Checking access…':!info.granted?'Allow access in Android settings to enable apps below.':!info.connected?'Capture paused. Check automation status below.':'Only selected apps are checked for new payment, order and billing alerts.'}</small>
        <details><summary style={{color:colors.primary}}>Privacy and storage</summary>
          <p>Android can send notifications from all apps. Only enabled sources are processed. Eligible titles and text are encrypted on this phone for up to 7 days, with a 300-alert limit. Turning off a switch pauses capture. Saved alerts may reappear when you turn it on again.</p>
          <p>Structured bill details are kept in the ledger and backups. Clear imported details in Subscriptions. SMS inbox access is separate.</p>
          <p>Amazon orders, Amazon Pay and Amazon Prime share the Amazon India app. Prime Video is separate.</p>
        </details>
        {info&&!info.sources.length&&<button style={action} disabled={busy} onClick={()=>change(async()=>{await selectSources([]);goBack();})}>Continue without capture</button>}
      </section>
      {info&&<>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <b>{info.decided?'Apps':'Choose your sources'}</b>
          <small style={{color:colors.textSecondary}}>{info.sources.length} enabled</small>
        </div>
        <div style={{display:'flex',gap:8}}>
          <input type="search" className="tool-search" style={{flex:1,minWidth:0}} aria-label="Find a source" placeholder="Search apps" value={search} onChange={e=>find(e.target.value)}/>
          <select aria-label="Filter apps" value={kind} onChange={e=>filter(e.target.value)}
            style={{maxWidth:'48%',borderRadius:20,padding:'0 10px',minHeight:44,background:colors.cardSurface,color:colors.ink,border:'1px solid '+colors.cardBorder}}>
            {['All','Payments','Shopping','Subscriptions','Messages'].map(k=><option key={k} value={k}>{k==='All'?'All apps':k}</option>)}
          </select>
        </div>
        <section aria-label="Notification sources" style={{...card,gap:0,padding:'0 16px'}}>
          {!visible.length&&<p>No matching apps</p>}
          {visible.map((name,index)=>{
            const on=info.sources.includes(name),installed=info.installed.includes(name),open=expanded===name;
            const disabled=busy||(!on&&(!info.granted||!installed));
            return <div key={name} style={{borderTop:index?'1px solid '+colors.cardBorder:'none'}}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <button type="button" aria-expanded={open} onClick={()=>expand(open?'':name)}
                  style={{display:'flex',flex:1,minWidth:0,alignItems:'center',gap:12,textAlign:'left',color:'inherit',padding:'12px 0',minHeight:68}}>
                  <span aria-hidden="true" style={{display:'grid',placeItems:'center',borderRadius:13,width:36,height:36,flexShrink:0,background:colors.primaryTint,color:colors.primary,fontWeight:700}}>{name[0]}</span>
                  <span style={{display:'grid',gap:3,overflowWrap:'anywhere'}}>
                    <b style={{fontSize:16,fontWeight:600}}>{name}</b>
                    <small style={{color:colors.textSecondary}}>{!installed?'Not installed':on&&!info.granted?'Access paused':sourceType(name)}</small>
                  </span>
                </button>
                <button type="button" role="switch" aria-label={name} aria-checked={on} disabled={disabled} onClick={()=>toggle(name,on)}
                  style={{width:52,height:48,flexShrink:0,display:'grid',placeItems:'center',opacity:disabled ? 0.45 : 1,padding:0}}>
                  <span aria-hidden="true" style={{display:'block',width:46,height:26,borderRadius:16,background:on?colors.primary:colors.textTertiary,position:'relative'}}>
                    <span style={{position:'absolute',top:3,left:on?23:3,width:20,height:20,borderRadius:'50%',background:on?colors.onPrimary:'#fff',transition:'left 150ms ease'}}/>
                  </span>
                </button>
              </div>
              {open&&<div style={{...stack,paddingBottom:14}}>
                <small>{sourceType(name)==='Shopping'?'Orders and refunds go to Purchases.':sourceType(name)==='Subscriptions'?'Billing alerts go to Subscriptions.':name.endsWith('Messages')?'Payment messages go to Review inbox. SMS access is separate.':'Payments go to UPI activity.'}</small>
                <small>Last alert saved · {info.last[name]?time(info.last[name]):'None recorded'}</small>
                <button style={{...action,color:colors.danger}} disabled={busy} onClick={()=>{
                  if(window.confirm('Disconnect '+name+' and delete its pending native alerts and last capture time? Review inbox, saved transactions and permission history stay.'))change(()=>forgetSource(name));
                }}>Disconnect and delete pending alerts</button>
              </div>}
            </div>;
          })}
        </section>
        <small>Tap an app name for details. Turning off a switch keeps saved alerts.</small>
        {allSources.some(n=>!info.available.includes(n))&&<details>
          <summary>Additional sources need an APK upgrade</summary>
          <p>{allSources.filter(n=>!info.available.includes(n)).join(', ')}</p>
        </details>}
      </>}
      {info&&<details style={card}>
        <summary>Automation status</summary>
        <button style={action} disabled={busy} onClick={()=>change(async()=>{})}>Refresh status</button>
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
      </details>}
      <details style={card}>
        <summary>Permission history</summary>
        <small>Last 100 events on this phone. Android access times show when the app noticed a change. Earlier permission dates are unknown.</small>
        {info?.history.slice().reverse().map((e,i)=><div key={i}>{e.source} · {e.action}<br/><small>{time(e.at)}</small></div>)}
      </details>
      <details style={card}>
        <summary>Capture settings</summary>
        {info?.sources.length>0&&<button style={action} disabled={busy} onClick={()=>change(()=>selectSources([]))}>Disconnect all</button>}
        <div className="au-actions"><button onClick={()=>go('purchases')}>Purchases</button><button onClick={()=>go('subscriptions')}>Subscriptions</button></div>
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
