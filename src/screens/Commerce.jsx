import {useState,useEffect} from 'react';
import {registerPlugin} from '@capacitor/core';
import {useApp} from '../state/useApp';
import {colors} from '../theme/tokens';
import {fmtInr} from '../utils/currency';
import {receipt} from '../domain/commerce.js';
import {storeEvent,summary} from '../services/commerce.js';
import {clearBillEvents} from '../db/repo';
import {paired} from '../services/shell.js';

const reader=registerPlugin('BillReader');
const grid={display:'grid',gap:12,gridTemplateColumns:'minmax(0,1fr)',overflowWrap:'anywhere'};
const card={...grid,padding:16,background:colors.cardSurface,borderRadius:18};
const button={color:colors.primary,border:'1px solid currentColor',borderRadius:14,padding:12,minHeight:46};
const input={...button,color:colors.ink,background:colors.bgApp,width:'100%',boxSizing:'border-box'};
const money=p=>fmtInr(p/100);
const date=t=>new Date(t).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});

function Line({row}){
  return <div style={{...grid,gap:6,paddingBlock:10,borderTop:'1px solid '+colors.divider}}>
    <b>{row.name} · {row.paise?money(row.paise):'No amount'}</b>
    <small>{date(row.at)} · {row.status} · {row.source}</small>
    <span>{row.id?(row.linked?'Linked payment':'Ledger payment'):'Evidence only · excluded from spend'}</span>
    {row.order&&<small>Order {row.order}</small>}
    <small>{[row.app,row.bank,row.account&&'A/c …'+row.account,row.ref&&'Ref '+row.ref].filter(Boolean).join(' · ')}</small>
    {!!row.products?.length&&<details><summary>{row.products.length} receipt lines</summary>
      {row.products.map((p,i)=><p key={i}>{p.label} · {money(p.paise)}<br/><small>{p.category}</small></p>)}
      {row.products.reduce((n,p)=>n+p.paise,0)!==row.paise&&<small>Partial breakdown. Check fees and discounts against the original.</small>}
    </details>}
  </div>;
}
function Lines({rows}){return rows.map((r,i)=><Line key={r.id||r.key||i} row={r}/>);}

export default function Commerce(){
  const {state,goBack,go,checkCaptures}=useApp();
  const shopping=state.screen==='purchases';
  const [data,load]=useState(null),[text,write]=useState(''),[msg,say]=useState('');
  const [day,choose]=useState(new Date().toLocaleDateString('sv-SE'));
  const [busy,block]=useState(false);
  const [name,identify]=useState('');
  const [cycle,period]=useState('');
  useEffect(()=>{
    let live=true;
    summary(state.txns).then(v=>{if(live)load(v);}).catch(()=>{if(live)say('Unable to load billing details.');});
    return ()=>{live=false;};
  },[state.txns,state.billRevision]);
  async function run(fn){
    block(true);say('');
    try{await fn();}catch(e){say(e.message||'Unable to read the receipt.');}finally{block(false);}
  }
  const plans=data?.plans||[];
  const upcoming=plans.filter(p=>p.next>Date.now()).sort((a,b)=>a.next-b.next);
  const preview=text.trim()?receipt((name?name+' ':'')+text,new Date(day+'T12:00').getTime(),'Receipt'):null;
  if(preview&&name.trim()&&preview.name==='Unidentified billing')preview.name=name.trim();
  if(preview&&cycle)preview.cycle=cycle;
  return <div style={{flex:1,overflowY:'auto',padding:'calc(env(safe-area-inset-top, 0px) + 74px) 16px 120px'}}>
    <div style={grid}>
      <button style={{...button,justifySelf:'start'}} onClick={goBack}>Back</button>
      <h2>{shopping?'Purchases':'Subscriptions'}</h2>
      {state.privacy?<p>Turn off Hide balances to view this section.</p>:<>
        {data&&<section style={card}>
          <small>{shopping?'ZEPTO · CONFIRMED SPEND':'SUBSCRIPTIONS · RECORDED SPEND'}</small>
          <strong style={{fontSize:30}}>{money(shopping?data.orders.reduce((n,r)=>n+(r.id?r.paise:0),0):plans.reduce((n,p)=>n+p.total,0))}</strong>
          {shopping?<span>Orders and invoices never add a second expense.</span>:<>
            <span>{plans.length} services · {money(upcoming.reduce((n,p)=>n+p.annual,0))} estimated per year</span>
            <b>Upcoming renewals</b>
            {!upcoming.length&&<small>No upcoming dates identified.</small>}
            {upcoming.map(p=><div key={p.name}>{p.name} · {date(p.next)}{p.estimated?' (estimate)':''}</div>)}
          </>}
        </section>}
        {paired()&&<>
          <button style={button} onClick={()=>go('connections')}>Connected apps</button>
          <button style={button} disabled={busy} onClick={()=>run(async()=>{await checkCaptures(true);load(await summary(state.txns));})}>Check saved alerts</button>
        </>}
        <button style={button} onClick={()=>go('upi')}>Review payments</button>
        {msg&&<p role="status">{msg}</p>}
        <details style={card}><summary>Import a receipt</summary>
          <div style={{...grid,marginTop:12}}>
            <small>Use one receipt at a time. Check the date and extracted fields before saving. Structured details enter your backups. The original stays on your device.</small>
            {paired()&&<button style={button} disabled={busy} onClick={()=>run(async()=>{const x=await reader.pick();if(x.text)write(x.text);})}>{busy?'Reading…':'Scan PDF, image or text file'}</button>}
            <textarea rows={5} style={input} value={text} maxLength={80000} placeholder="Paste receipt text" onChange={e=>write(e.target.value)}/>
            <input style={input} aria-label="Receipt date" type="date" value={day} onChange={e=>choose(e.target.value)}/>
            <input style={input} placeholder="Service name if missing" maxLength={50} value={name} onChange={e=>identify(e.target.value)}/>
            <select style={input} value={cycle} aria-label="Billing interval" onChange={e=>period(e.target.value)}>
              {['','Weekly','Monthly','Yearly'].map(x=><option key={x} value={x}>{x||'Detect interval'}</option>)}
            </select>
            {preview?<><Line row={preview}/><b>{preview.cycle}</b></>:text&&<small>Include a service name and billing details. Remove sensitive codes.</small>}
            <button style={button} disabled={busy||!preview||!day} onClick={()=>run(async()=>{
              await storeEvent(preview);write('');identify('');period('');say('Details saved in '+(preview.name==='Zepto'?'Purchases':'Subscriptions')+'.');
            })}>Save receipt details</button>
          </div>
        </details>
        {data&&(shopping?<section style={card}>
          <b>Orders and payments</b>
          {!data.orders.length&&<p>Allow Zepto in Connected apps or import a Zepto receipt.</p>}
          <Lines rows={[...data.orders].sort((a,b)=>b.at-a.at)}/>
        </section>:<>
          {!plans.length&&<p>Allow Google Play billing alerts or import a subscription receipt. Transactions from supported services appear here automatically.</p>}
          {plans.map(p=><details key={p.name} style={card}>
            <summary><b>{p.name}</b> · {p.cycle||'Interval unknown'} · {money(p.price)}</summary>
            <p>{p.count} payments · {money(p.total)} net paid</p>
            <p>Latest event · {p.status}{p.changed?' · Price changed':''}</p>
            {p.next>0&&<p>{p.estimated?'Estimated renewal':'Receipt date for renewal'} · {date(p.next)}{p.next<Date.now()?' · Verify status':''}</p>}
            <Lines rows={p.rows}/>
          </details>)}
          {!!data.extras.length&&<section style={card}><b>One-time purchases</b><Lines rows={data.extras}/></section>}
          {!!data.unmatched.length&&<section style={card}><b>Unidentified billing</b><Lines rows={data.unmatched}/></section>}
        </>)}
        <small>Grouped by service. Predictions can be wrong. Check your provider for current access and cancellation.</small>
        <button style={{...button,color:colors.danger}} disabled={busy} onClick={()=>run(async()=>{
          if(window.confirm('Delete all saved order and subscription receipt details? Ledger payments and previous backups remain.'))await clearBillEvents();
        })}>Clear imported billing details</button>
      </>}
    </div>
  </div>;
}
