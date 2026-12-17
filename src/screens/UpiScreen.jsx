import { paired, acknowledge, selectSources } from '../services/shell.js';
import { useEffect, useState } from 'react';
import { useApp } from '../state/useApp';
import { colors } from '../theme/tokens';
import { fmtInr } from '../utils/currency';
import { paymentTime,upiApps,upiCsv,upiHistory,upiMatches } from '../domain/upi.js';
import { addMoney } from '../domain/money.ts';
import * as repo from '../db/repo';

const grid={display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:10,overflowWrap:'anywhere'};
const card={...grid,background:colors.cardSurface,borderRadius:16,padding:14};
const field={background:colors.bgApp,color:colors.ink,padding:12,borderRadius:10,border:'1px solid '+colors.divider,width:'100%',minWidth:0};
const button={color:colors.primary,padding:10,borderRadius:12,border:'1px solid currentColor'};
const date=t=>new Date(paymentTime(t)).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
const amount=t=>(t.type==='expense'?'−':'+')+fmtInr(t.amount);
const label=t=>[t.app||'Unknown app',t.bank||'Unknown bank'].join(' · ');
function AppChoice({value,change,blank}){
  return <select aria-label="Payment app" style={field} value={value} onChange={e=>change(e.target.value)}>
    <option value="">{blank}</option>{upiApps.map(a=><option key={a}>{a}</option>)}
  </select>;
}
function Review({item,history,txns,save,skip,busy,editing}){
  const [app,choose]=useState(item.app||'');
  const [bank,change]=useState(item.bank||'');
  const [merchant,rename]=useState(item.merchant);
  const [ref,setRef]=useState(item.ref||'');
  const candidate={...item,merchant,app,bank:bank.trim(),ref,occurredAt:paymentTime(item)};
  const known=new Map(history.map(t=>[t.id,t]));
  const matches=editing?[]:upiMatches(candidate,txns.map(t=>known.get(t.id)||t));
  const exact=matches.some(t=>ref && t.ref===ref);
  return <fieldset disabled={busy} style={{...card,border:0,minWidth:0}}>
    <b>{editing?'Edit UPI labels':'Review '+item.source} · {amount(item)} · {date(item)}</b>
    {editing?<span>{merchant}</span>:<input aria-label="Payee" style={field} value={merchant} onChange={e=>rename(e.target.value)}/>}
    <AppChoice value={app} change={choose} blank="Unknown app"/>
    <input aria-label="Bank name" placeholder="Bank name, if known" maxLength={60} style={field} value={bank} onChange={e=>change(e.target.value)}/>
    <input aria-label="UPI reference" placeholder="12-digit UPI reference, if known" readOnly={!!item.ref} inputMode="numeric" maxLength={12} style={field} value={ref} onChange={e=>setRef(e.target.value)}/>
    {matches.length>0 && <strong>{exact?'Reference already recorded':'Possible overlap — check before posting'}</strong>}
    {matches.map(t=><button key={t.id} style={button} disabled={t.amount!==item.amount} onClick={()=>save(candidate,t.id)}>
      {t.amount!==item.amount?'Amount conflict':'Link without adding'} · {date(t)} · {t.merchant} · {amount(t)} · {t.bank||t.account||t.source}
    </button>)}
    {!exact && <button style={button} onClick={()=>save(candidate,editing?item.id:'')}>{editing?'Save labels':matches.length?'Record a separate payment':'Confirm payment'}</button>}
    <button style={button} onClick={skip}>{editing?'Cancel':'Skip'}</button>
  </fieldset>;
}

export default function UpiScreen(){
  const {state,set,goBack,showToast,reloadData,toggleRcsCapture,checkCaptures}=useApp();
  const [history,load]=useState([]);
  const [apps,enable]=useState([]);
  const [rows,stage]=useState([]);
  const [edit,select]=useState(null);
  const [filter,choose]=useState('');
  const [search,find]=useState('');
  const [busy,block]=useState(false);
  const [limit,more]=useState(50);
  useEffect(()=>{
    let active=true;
    Promise.all([repo.listSmsTextByTxn(),repo.reviewRows('upi.label.'),repo.getSetting('local.upiApps','[]')])
      .then(([texts,labels,prefs])=>{if(active){load(upiHistory(state.txns,texts,labels));enable(JSON.parse(prefs));}})
      .catch(()=>showToast('Could not read UPI history','error'));
    return ()=>{active=false;};
  },[state.txns,showToast]);
  useEffect(()=>{
    if (!apps.length || !state.rcsCaptureEnabled || state.locked || state.privacy) return;
    const timer=setInterval(()=>{ if(!document.hidden) checkCaptures(true); },5000);
    return ()=>clearInterval(timer);
  },[apps.length,state.rcsCaptureEnabled,state.locked,state.privacy,checkCaptures]);
  const alerts=state.captureQueue.filter(t=>t.app && apps.includes(t.app));
  const item=edit||rows[0]||alerts[0];
  const shown=history.filter(t=>(!filter||t.app===filter) && [t.merchant,label(t),t.ref].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const sum=type=>fmtInr(shown.reduce((s,t)=>t.type===type?addMoney(s,t.amount):s,0));
  async function run(fn){
    if(busy)return;
    block(true);
    try {await fn();}
    catch(e){showToast(/^(Check |Reference |Different |Choose )/.test(e.message)?e.message:'Could not save. Check Activity before retrying.','error');}
    finally {block(false);}
  }
  async function skip(saved=false){
    if(edit)select(null);
    else if(rows.length)stage(rows.slice(1));
    else {
      if(item.eventId && !saved) await repo.skipAlert(item.eventId);
      set({captureQueue:state.captureQueue.filter(t=>t.id!==item.id)});
      await acknowledge(item.eventId);
    }
  }
  return <div data-upi-scroll="" style={{flex:1,overflowY:'auto',padding:'calc(env(safe-area-inset-top, 0px) + 72px) 16px 110px'}}>
    <div style={grid}>
      <div style={{display:'flex',alignItems:'center',gap:14}}><button style={button} onClick={goBack}>Back</button><h2>UPI activity</h2></div>
      {state.privacy?<p>Turn off Hide balances to see payments.</p>:<>
        <small>Confirmed records on this device. Some apps and banks omit payment details. Unknown labels can be edited.</small>
        <details style={card}><summary>Connect payment alerts</summary>
          <p>Android notification access exposes all notifications. Only selected apps are checked for UPI payments here. Check new payments here before they count. Alerts refresh while this screen is open and on resume. {paired() ? 'Selected payment alerts are encrypted on this phone for review for up to 7 days (300 alerts). Google Messages payments go to Review inbox. Turning a source off deletes its queued alerts. Android may miss alerts.' : 'Unconfirmed alerts can be lost on restart. Revoke access in Android settings to stop background collection.'}</p>
          <fieldset disabled={busy} style={{...grid,border:0}}>
            {(paired()?[...upiApps,"Google Messages"]:upiApps).map(a=><label key={a}><input type="checkbox" checked={apps.includes(a)} onChange={()=>run(async()=>{
              const next=apps.includes(a)?apps.filter(x=>x!==a):[...apps,a];
              await repo.setSetting('local.upiApps',JSON.stringify(next));
              if(paired() && state.rcsCaptureEnabled) {
                try { await selectSources(next); }
                catch(e){await repo.setSetting('local.upiApps',JSON.stringify(apps));throw e;}
                if(!next.length) set({rcsCaptureEnabled:false});
              }
              enable(next);
              set({captureQueue:state.captureQueue.filter(t=>!t.app||next.includes(t.app))});
            })}/> {a}</label>)}
            <button style={button} onClick={toggleRcsCapture}>{state.rcsCaptureEnabled?'Turn off bank and UPI alerts':'Enable bank and UPI alerts'}</button>
            {state.rcsCaptureEnabled && <button style={button} onClick={()=>checkCaptures(true)}>Check new alerts</button>}
          </fieldset>
        </details>
        <details style={card}><summary>Import UPI history</summary>
          <p>Choose a CSV of successful payments only. Use negative amounts for money sent and positive amounts for money received. App, bank and reference may be blank.</p>
          <code>Date,Merchant,Amount,App,Bank,Reference<br/>2026-12-01,Store,-450,PhonePe,HDFC Bank,123456789012</code>
          <input aria-label="UPI statement" type="file" accept=".csv" disabled={busy||!!rows.length||!!edit} onChange={e=>{
            const file=e.target.files[0];e.target.value='';
            if(file)run(async()=>{
              if(file.size>2000000)throw Error('Choose a CSV under 2 MB');
              stage(upiCsv(await file.text()));
            });
          }}/>
        </details>
        {item && <>
          <span>{rows.length+alerts.length} awaiting review</span>
          <Review key={edit?.id||rows.length||item.id} item={item} editing={!!edit} history={history} txns={state.txns} busy={busy} skip={()=>run(()=>skip())}
            save={(candidate,link)=>run(async()=>{await repo.applyUpi(candidate,link);await skip(true);await reloadData();})}/>
          {!!rows.length && <button style={button} disabled={busy} onClick={()=>stage([])}>Discard remaining CSV rows</button>}
        </>}
        <AppChoice value={filter} change={choose} blank="All payment apps"/>
        <input type="search" style={field} placeholder="Search merchant, bank or reference" value={search} onChange={e=>find(e.target.value)}/>
        <div style={card}><b>{shown.length} confirmed · Sent {sum('expense')}</b><b>Received {sum('income')}</b></div>
        {!shown.length && <p>No matching UPI records. Import a statement or enable alerts above.</p>}
        {shown.slice(0,limit).map(t=><div key={t.id} style={card}>
          <b>{t.merchant} · {amount(t)}</b>
          <span>{label(t)}</span>
          <small>{date(t)} · {t.source}{t.ref?' · Ref …'+t.ref.slice(-4):''}</small>
          {!item && <button style={button} onClick={e=>{select(t);e.currentTarget.closest('[data-upi-scroll]').scrollTop=0;}}>Edit labels</button>}
        </div>)}
        {shown.length>limit && <button style={button} onClick={()=>more(limit+50)}>Show more</button>}
      </>}
    </div>
  </div>;
}
