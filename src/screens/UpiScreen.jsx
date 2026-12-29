import UpiSync from '../components/UpiSync';
import {displayName} from '../domain/listDisplay.js';
import {PageHeader} from '../components/TopBar';
import { compatible } from '../domain/reconciliation.js';
import { paired, acknowledge, shellStatus } from '../services/shell.js';
import { useEffect, useState } from 'react';
import { useApp } from '../state/useApp';
import { colors } from '../theme/tokens';
import { fmtInr } from '../utils/currency';
import { paymentName,merchantDisplay, upiCategory, upiBreakdown, paymentEvidence, paymentTime,upiApps,upiCsv,upiHistory,upiMatches } from '../domain/upi.js';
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
  const candidate={...item,editing,merchant,app,bank:bank.trim(),ref,occurredAt:paymentTime(item)};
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
    {matches.map(t=><button key={t.id} style={button} disabled={t.amount!==item.amount||!compatible(t,candidate)} onClick={()=>save(candidate,t.id)}>
      {t.amount!==item.amount?'Amount conflict':!compatible(t,candidate)?'Account or app conflict':'Link without adding'} · {date(t)} · {t.merchant} · {amount(t)} · {t.bank||t.account||t.source}
    </button>)}
    {!exact && <button style={button} onClick={()=>save(candidate,editing?item.id:'')}>{editing?'Save labels':matches.length?'Record a separate payment':'Confirm payment'}</button>}
    <button style={button} onClick={skip}>{editing?'Cancel':'Skip'}</button>
  </fieldset>;
}

export default function UpiScreen(){
  const {state,set,go,goBack,showToast,reloadData,toggleRcsCapture,checkCaptures}=useApp();
  const [statementApp,selectApp]=useState('');
  const [history,load]=useState([]);
  const [apps,enable]=useState([]);
  const [rows,stage]=useState([]);
  const [edit,select]=useState(null);
  const [bankFilter,chooseBank]=useState('');
  const [filter,choose]=useState('');
  const [search,find]=useState('');
  const [busy,block]=useState(false);
  const [limit,more]=useState(50);
  useEffect(()=>{
    let active=true;
    Promise.all([repo.listSmsTextByTxn(),repo.reviewRows('upi.label.'),paired()?shellStatus().then(h=>JSON.stringify(h.sources)):repo.getSetting('local.upiApps','[]')])
      .then(([texts,labels,prefs])=>{if(active){load(upiHistory(state.txns,texts,labels));enable(JSON.parse(prefs));}})
      .catch(()=>showToast('Could not read UPI history','error'));
    return ()=>{active=false;};
  },[state.txns,showToast]);
  const alerts=state.captureQueue.filter(t=>t.app && apps.includes(t.app));
  const item=edit||rows[0]||alerts[0];
  const shown=history.filter(t=>t.adjustment!=='Duplicate').filter(t=>(!bankFilter||bankFilter===t.bank)&&(!filter||t.app===filter) && [t.merchant,t.detectedMerchant,merchantDisplay(t.merchant),label(t),t.ref,t.transactionId,t.masked,t.vpa].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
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
  return <div data-upi-scroll="" style={{flex:1,overflowY:'auto',padding:'calc(env(safe-area-inset-top, 0px) + 14px) 16px 110px'}}>
    <div style={grid}>
      <PageHeader back={goBack} title="UPI activity"/>
      {state.privacy?<p>Turn off Hide balances to see payments.</p>:<>
        <small>Confirmed records on this device. Some apps and banks omit payment details. Unknown labels can be edited.</small>
        {paired()?<>
          <button style={button} onClick={()=>go('connections')}>Manage connected apps</button>
          <UpiSync inHistory/>
          <small>Checks saved app notifications. For older payments, import an exported CSV below.</small>
        </>:<details style={card}><summary>Connect payment alerts</summary>
          <p>Only selected payment apps appear here. Revoke notification access in Android settings to stop background collection.</p>
          {upiApps.map(a=><label key={a}><input type="checkbox" disabled={busy} checked={apps.includes(a)} onChange={()=>run(async()=>{
            const next=apps.includes(a)?apps.filter(x=>x!==a):[...apps,a];
            await repo.setSetting('local.upiApps',JSON.stringify(next));
            enable(next);
            set({captureQueue:state.captureQueue.filter(t=>!t.app||next.includes(t.app))});
          })}/> {a}</label>)}
          <button style={button} onClick={toggleRcsCapture}>{state.rcsCaptureEnabled?'Turn off bank and UPI alerts':'Enable bank and UPI alerts'}</button>
          {state.rcsCaptureEnabled&&<button style={button} onClick={()=>checkCaptures(true)}>Check new alerts</button>}
        </details>}
        <details style={card}><summary>Import UPI history</summary>
          <p>Choose a CSV of completed payments. Include Date, Merchant and either signed Amount (negative for spending) or separate Debit and Credit columns. App, Bank, Reference and Status are optional. Account last 4 accepts only four digits. Review each row before saving. No notification access needed.</p>
          <code>Date,Merchant,Amount,App,Bank,Reference<br/>2026-12-01,Store,-450,PhonePe,HDFC Bank,123456789012</code>
          <small>Source app for rows missing an app name</small>
          <AppChoice value={statementApp} change={selectApp} blank="Use app from file"/>
          <input aria-label="UPI statement" type="file" accept=".csv" disabled={busy||!!rows.length||!!edit} onChange={e=>{
            const file=e.target.files[0];e.target.value='';
            if(file)run(async()=>{
              if(file.size>2000000)throw Error('Choose a CSV under 2 MB');
              stage(upiCsv(await file.text(),statementApp));
            });
          }}/>
        </details>
        {item && <>
          <span>{rows.length+alerts.length} awaiting review</span>
          <Review key={edit?.id||rows.length||item.id} item={item} editing={!!edit} history={history} txns={state.txns} busy={busy} skip={()=>run(()=>skip())}
            save={(candidate,link)=>run(async()=>{await repo.applyUpi({...candidate,cat:upiCategory(candidate,state.merchantRules)},link);await skip(true);await reloadData();})}/>
          {!!rows.length && <button style={button} disabled={busy} onClick={()=>stage([])}>Discard remaining CSV rows</button>}
        </>}
        <AppChoice value={filter} change={choose} blank="All payment apps"/>
        <select style={field} aria-label="Bank" value={bankFilter} onChange={e=>chooseBank(e.target.value)}>
          <option value="">All banks</option>
          {[...new Set(history.map(t=>t.bank).filter(Boolean))].sort().map(bank=><option key={bank}>{bank}</option>)}
        </select>
        <input type="search" style={field} placeholder="Search merchant, bank or reference" value={search} onChange={e=>find(e.target.value)}/>
        <div style={card}><b>{shown.length} confirmed · Sent {sum('expense')}</b><b>Received {sum('income')}</b></div>
        {!!shown.length&&<details style={card}>
          <summary>Compare payment apps and banks</summary>
          <small>Filtered bank movements. Includes refunds as credits and both sides of transfers.</small>
          {['app','bank'].map(key=><section key={key}>
            <h3>{key==='app'?'Payment apps':'Banks'}</h3>
            {upiBreakdown(shown,key).map(g=><p key={g.name}><b>{g.name} · {g.count}</b><br/>Sent {fmtInr(g.sent)} · Received {fmtInr(g.received)}</p>)}
          </section>)}
        </details>}
        {!shown.length && <p>No matching UPI records. Import a statement or enable alerts above.</p>}
        {shown.slice(0,limit).map(t=><div key={t.id} className="upi-record">
          <div className="upi-line"><b>{displayName(paymentName(t,t.detectedMerchant))}</b><strong className={t.type==='income'?'flow-in':''}>{amount(t)}</strong></div>
          {(t.detectedMerchant||merchantDisplay(t.merchant))!==t.merchant && <small>Original name · {t.merchant}</small>}
          <div style={{display:'flex',gap:8,flexWrap:'wrap',justifyContent:'space-between'}}><span>{label(t)}</span><small>{t.type==='income'?'Received':'Sent'}</small></div>
          <small>{paymentEvidence(t).sources} · {paymentEvidence(t).coverage}</small>
          {t.adjustment&&<small>{t.adjustment} · Bank movements shown at full value</small>}
          <small>{date(t)} · {t.source} · {new Date(paymentTime(t)).toLocaleTimeString('en-IN')}{t.ref?' · Ref '+t.ref:''}{t.transactionId?' · ID '+t.transactionId:''}{t.masked?' · A/c …'+t.masked:''}{t.vpa?' · '+t.vpa:''}</small>
          {!item && <button style={button} onClick={e=>{select(t);e.currentTarget.closest('[data-upi-scroll]').scrollTop=0;}}>Edit labels</button>}
        </div>)}
        {shown.length>limit && <button style={button} onClick={()=>more(limit+50)}>Show more</button>}
      </>}
    </div>
  </div>;
}
