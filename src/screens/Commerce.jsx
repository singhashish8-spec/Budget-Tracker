import MerchantMark from '../components/MerchantMark';
import {dueLabel} from '../domain/presentation';
import {PageHeader} from '../components/TopBar';
import {useState,useEffect} from 'react';
import {registerPlugin} from '@capacitor/core';
import {useApp} from '../state/useApp';
import {colors} from '../theme/tokens';
import {fmtInr} from '../utils/currency';
import PlanningTools from './PlanningTools';
import {subscriptionAlerts,receipt,isShopping,stores as supportedStores} from '../domain/commerce.js';
import {forecast,breakdown,categories,shoppingStats} from '../domain/billing.js';
import {storeEvent,summary,chooseLink,classify,assignZepto} from '../services/commerce.js';
import {clearBillEvents} from '../db/repo';
import {paired} from '../services/shell.js';

const reader=registerPlugin('BillReader');
const grid={display:'grid',gap:12,gridTemplateColumns:'minmax(0,1fr)',overflowWrap:'anywhere'};
const card={...grid,padding:16,background:colors.cardSurface,borderRadius:18};
const button={color:colors.primary,border:'1px solid currentColor',borderRadius:14,padding:12,minHeight:46};
const input={...button,color:colors.ink,background:colors.bgApp,width:'100%',boxSizing:'border-box'};
const money=p=>fmtInr(p/100);
const date=t=>new Date(t).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});

function Line({row,run}){
  return <div style={{...grid,gap:6,paddingBlock:10,borderTop:'1px solid '+colors.divider}}>
    <div className="slip-header"><MerchantMark name={row.name}/><b>{row.name} · {row.paise?money(row.paise):'No amount'}</b></div>
    <small>{date(row.at)} · {row.status==='Refund'?(row.id?'Credit recorded':row.pending?'Refund notice · check credit':'Refund · credit unverified'):row.status} · {row.source}</small>
    <span>{row.id?(row.linked?'Linked payment':'Ledger payment'):'Evidence only · excluded from spend'}</span>
        {row.cod&&<small>Pay on delivery · {row.linked?'Payment linked':'Confirm an existing payment after delivery. Use order history for split payments.'}</small>}
    {row.match&&<small>Matched by · {row.match}</small>}
    {row.identity&&<small>Merchant identified by · {row.identity}</small>}
    {row.manual&&run&&<button style={button} onClick={()=>run(()=>assignZepto(row.id,false))}>Undo {row.name} label</button>}
    {row.order&&<small>Order {row.order}</small>}
    <small>{[row.app,row.bank,row.account&&'A/c …'+row.account,row.vpa,row.ref&&'Ref '+row.ref].filter(Boolean).join(' · ')}</small>
    {!!row.products?.length&&<details><summary>{row.products.length} receipt {row.products.length===1?'line':'lines'}</summary>
      {row.products.map((p,i)=><p key={i}>{p.label}{p.quantity?' × '+p.quantity:''} · {money(p.paise)}<br/> {run&&categories.includes(p.category)?
        <select style={input} aria-label={'Category for '+p.label} value={p.category} onChange={e=>{
          const value=e.target.value;
          run(()=>classify(p.label,value));
        }}>{categories.map(x=><option key={x}>{x}</option>)}</select>:<small>{p.category}</small>}</p>)}
      {row.products.reduce((n,p)=>n+p.paise,0)!==row.paise&&<small>Partial breakdown. Check fees and discounts against the original.</small>}
    </details>}
    {row.eventKey&&run&&<button style={button} onClick={()=>run(()=>chooseLink(row.eventKey,''))}>Unlink receipt</button>}
  </div>;
}
function Lines({rows,run}){return rows.map((r,i)=><Line key={r.id||r.key||i} row={r} run={run}/>);}

export default function Commerce(){
  const {state,set,goBack,go,checkCaptures}=useApp();
  const [initialReceipt]=useState(state.receiptStart);
  useEffect(()=>{
    if(state.receiptStart){
      set({receiptStart:null});
      document.getElementById('receipt-import')?.scrollIntoView({block:'center'});
    }
  },[state.receiptStart,set]);
  const shopping=state.screen==='purchases';
  const [data,load]=useState(null),[text,write]=useState(''),[msg,say]=useState('');
  const [day,choose]=useState(new Date(initialReceipt||Date.now()).toLocaleDateString('sv-SE'));
  const [busy,block]=useState(false);
  const [alias,setAlias]=useState('');
  const [name,identify]=useState('');
  const [query,search]=useState('');
  useEffect(()=>{
    if(!state.commerceQuery)return;
    if(!state.privacy&&state.commerceQuery.route===state.screen){
      if(!data&&!msg)return;
      search(state.commerceQuery.value);
      document.getElementById('commerce-search')?.scrollIntoView({block:'start'});
    }
    set({commerceQuery:null});
  },[state.commerceQuery,state.screen,state.privacy,data,msg,set]);
  const [term,setTerm]=useState('');
  const [store,selectStore]=useState('');
  const [selected,pick]=useState('');
  const candidates=(data?.available||[]).filter(p=>[p.merchant,p.ref,p.bank,p.app,p.paise/100,date(p.at)].join(' ').toLowerCase().includes(term.trim().toLowerCase()));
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
  const calendar=forecast(plans);
  const alerts=subscriptionAlerts(plans);
  const [historyOpen,openHistory]=useState(false);
  const {stores,repeats}=shoppingStats(data?.orders||[]);
  const split=breakdown(data?.orders||[]);
  const review=(data?.review||[]).filter(x=>(isShopping(x.event.name))===shopping);
  const matches=r=>[r.name,r.alias,r.tier,r.order,r.merchant,r.bank,r.ref,r.app,...(r.products||[]).map(p=>p.label)].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  const preview=text.trim()?receipt((name?name+' ':'')+text,new Date(day+'T12:00').getTime(),'Receipt'):null;
  if(preview&&name.trim()&&preview.name==='Unidentified billing')preview.name=name.trim();
  if(preview&&!shopping&&!isShopping(preview.name)&&alias.trim())preview.alias=alias.trim();
  if(preview&&cycle)preview.cycle=cycle;
  return <div style={{flex:1,overflowY:'auto',padding:'calc(env(safe-area-inset-top, 0px) + 14px) 16px 120px'}}>
    <div style={grid}>
      <PageHeader back={goBack} title={shopping?'Purchases':'Subscriptions'}/>
      {state.privacy?<p>Turn off Hide balances to view this section.</p>:<>
        {!data&&!msg&&!state.privacy&&<div role="status" className="au-hint">Loading records…</div>}
        {shopping&&data&&<details style={card}>
          <summary>Missing a purchase?</summary>
          <small>Choose the existing debit from Activity. This labels it with the selected store without adding an expense. Only select a payment you recognise.</small>
          <select style={input} aria-label="Store for existing payment" value={store} onChange={e=>{selectStore(e.target.value);pick('');}}>
            <option value="" disabled>Choose store…</option>
            {supportedStores.map(s=><option key={s}>{s}</option>)}
          </select>
          <input style={input} placeholder="Find payment by name, amount or reference" value={term} onChange={e=>{setTerm(e.target.value);pick('');}}/>
          <select style={input} disabled={!store} aria-label={'Existing '+store+' payment'} value={selected} onChange={e=>pick(e.target.value)}>
            <option value="">Choose payment…</option>
            {candidates.slice(0,100).map(p=><option key={p.id} value={p.id}>{date(p.at)} · {p.merchant} · {money(p.paise)} · {p.ref||p.app||p.source}</option>)}
          </select>
          {candidates.length>100&&<small>Showing the 100 most recent matches. Narrow your search.</small>}
          {!candidates.length&&<small>No unassigned payment found. Check Activity and Review inbox.</small>}
          <button style={button} disabled={!store||!selected||busy} onClick={()=>run(async()=>{
            await assignZepto(selected,true,store);selectStore('');pick('');setTerm('');search('');say(store+' label saved. Spending unchanged.');
          })}>Show in Shopping</button>
        </details>}
        {!!review.length&&<details open style={card}><summary>Review receipt links · {review.length}</summary>
          <small>Choose a recorded payment. Linking only changes the association. Verify merchant, time and amount.</small>
          {review.map(({event:e,candidates,requested})=><section style={grid} key={e.key}>
            <Line row={e}/>
            {requested!=null&&<button style={button} disabled={busy} onClick={()=>run(()=>chooseLink(e.key,null))}>Resume automatic matching</button>}
            {!candidates.length&&<small>No available payment with matching amount, direction and compatible reference.</small>}
            {candidates.map(p=><button style={button} key={p.id} disabled={busy} onClick={()=>run(()=>chooseLink(e.key,p.id))}>
              Link {p.merchant} · {money(p.paise)} · {new Date(p.at).toLocaleString('en-IN')} {p.app} {p.bank} {p.ref}
            </button>)}
          </section>)}
        </details>}
        {data&&<section style={card}>
          <small>{shopping?'SHOPPING · NET RECORDED SPEND':'SUBSCRIPTIONS · RECORDED SPEND'}</small>
          <strong style={{fontSize:30}}>{money(shopping?data.orders.reduce((n,r)=>n+(r.id?r.paise:0),0):plans.reduce((n,p)=>n+p.total,0))}</strong>
          {shopping?<>
            <span>Orders and invoices never add a second expense.</span>
            {stores.map(store=><div key={store.name}>
              <b>{store.name} · {money(store.paid-store.credited)}</b><br/>
              <small>{store.count} payments · Paid {money(store.paid)} · Credits {money(store.credited)}</small>
            </div>)}
            {!!repeats.length&&<details><summary>Repeat purchases</summary>
              <small>Per-item prices use explicit counts only. Other entries compare whole lines. Discounts and refunds are separate.</small>
              {repeats.map(item=><p key={item.label+!!item.unit}>{item.label} · {item.count} bills · {money(item.min)} to {money(item.max)}{item.unit?' each':' per line'}</p>)}
            </details>}
            <details onToggle={e=>openHistory(e.currentTarget.open)}><summary>Order history, split payments and refunds</summary>
              <p>Review CSV orders against existing payments. These allocations are tracked separately and do not change the total above.</p>
              {historyOpen&&<PlanningTools section="orders" receipts={data.orders}/>}
            </details>
            {!!split.length&&<details><summary>Spending by product category</summary>
              <small>Only fully itemised, linked purchases. Refunds are shown separately.</small>
              {split.map(([key,value])=><p key={key}>{key} · {money(value)}</p>)}
            </details>}
            <small>Change a product category to apply it to all receipts with the same label.</small>
          </>:<>
            {!!alerts.length&&<section style={grid} aria-label="Subscription reminders">
              <b>Needs attention</b>
              {alerts.map(a=><span key={a.name+a.label}>{a.name} · {a.label}{a.at?' · '+date(a.at):''}</span>)}
            </section>}
            <span>{plans.length} plans · {money(upcoming.reduce((n,p)=>n+p.annual,0))} estimated per year</span>
            <b>Next 30 days · {money(calendar.reduce((n,r)=>n+r.price,0))} projected</b>
            <small>Includes repeat charges. Estimates never add money to your ledger.</small>
            {calendar.map(r=><div className="renewal-row" key={r.name+r.at}>
              <MerchantMark name={r.name}/><span><b>{r.name}</b><small>{dueLabel(r.at)} · {date(r.at)}</small></span>
              <strong>{money(r.price)}{r.estimate?' (estimate)':''}</strong>
            </div>)}
            <b>Later renewals</b>
            {!upcoming.some(p=>!calendar.some(c=>c.name===p.name))&&<small>No later dates identified.</small>}
            {upcoming.filter(p=>!calendar.some(c=>c.name===p.name)).map(p=><div key={p.name}>{p.name} · {date(p.next)}{p.estimated?' (estimate)':''}</div>)}
          </>}
        </section>}
        {paired()&&<>
          <button style={button} onClick={()=>go('connections')}>Connected apps</button>
          <button style={button} disabled={busy} onClick={()=>run(async()=>{await checkCaptures(true);load(await summary(state.txns));})}>Check saved alerts</button>
        </>}
        <button style={button} onClick={()=>go('upi')}>Review payments</button>
        {msg&&<p role="status">{msg}</p>}
        <details id="receipt-import" open={!!initialReceipt} style={card}><summary>Import a receipt</summary>
          <div style={{...grid,marginTop:12}}>
            <small>Use one receipt at a time. Check the date and extracted fields before saving. Structured details enter your backups. The original stays on your device.</small>
            {paired()&&<button style={button} disabled={busy} onClick={()=>run(async()=>{const x=await reader.pick();if(x.text)write(x.text);})}>{busy?'Reading…':'Scan PDF, image or text file'}</button>}
            <textarea rows={5} style={input} value={text} maxLength={80000} placeholder="Paste receipt text" onChange={e=>write(e.target.value)}/>
            <input style={input} aria-label="Receipt date" type="date" value={day} onChange={e=>choose(e.target.value)}/>
            <input style={input} placeholder="Service name if missing" maxLength={50} value={name} onChange={e=>identify(e.target.value)}/>
            {!shopping&&<label>Account nickname (optional)
              <input style={input} maxLength={40} value={alias} onChange={e=>setAlias(e.target.value)} placeholder="Personal or Family"/>
              <small>Use the same nickname on each receipt for this account. Avoid email addresses.</small>
            </label>}
            <select style={input} value={cycle} aria-label="Billing interval" onChange={e=>period(e.target.value)}>
              {['','Weekly','Monthly','Yearly'].map(x=><option key={x} value={x}>{x||'Detect interval'}</option>)}
            </select>
            {preview?<><Line row={preview}/><b>{preview.cycle}</b></>:text&&<small>Include a service name and billing details. Remove sensitive codes.</small>}
            <button style={button} disabled={busy||!preview||!day} onClick={()=>run(async()=>{
              await storeEvent(preview);setAlias('');write('');identify('');period('');say('Details saved in '+(isShopping(preview.name)?'Purchases':'Subscriptions')+'.');
            })}>Save receipt details</button>
          </div>
        </details>
        <input id="commerce-search" aria-label="Search purchases and subscriptions" style={input} type="search" placeholder="Search service, item, order or payment" value={query} onChange={e=>search(e.target.value)}/>
        {data&&query.trim()&&!(shopping?data.orders.some(matches):plans.some(p=>matches(p)||p.rows.some(matches))||data.extras.some(matches)||data.unmatched.some(matches))&&
          <button className="au-btn" onClick={()=>search('')}>No matches · Clear search</button>}
        {data&&(shopping?<section style={card}>
          <b>Orders and payments</b>
          {!data.orders.length&&<p>Connect a supported shopping app or import a receipt from {supportedStores.join(', ')}.</p>}
          <Lines run={run} rows={data.orders.filter(matches).sort((a,b)=>b.at-a.at)}/>
        </section>:<>
          {!plans.length&&<p>Allow Google Play billing alerts or import a subscription receipt. Transactions from supported services appear here automatically.</p>}
          {plans.filter(p=>matches(p)||p.rows.some(matches)).map(p=><details key={p.name} style={card}>
            <summary className="plan-summary"><MerchantMark name={p.name}/><span><b>{p.name}</b>{p.tier?' · '+p.tier:''} · {p.cycle||'Interval unknown'} · {money(p.price)}
              {p.next>0&&<small>{p.estimated?'Estimated renewal':'Renewal'} · {dueLabel(p.next)} · {date(p.next)}</small>}
            </span></summary>
            {!!p.through&&<p>Access through {date(p.through)}</p>}
            {!!p.trialEnd&&<p>Trial ends {date(p.trialEnd)}</p>}
            {!!p.retry&&<p>Retry scheduled for {date(p.retry)}</p>}
            <p>{p.count} payments · {money(p.total)} net paid</p>
            <p>Latest event · {p.status}{p.changed?' · Previous charge '+money(p.prior):''}</p>
            {p.next>0&&<p>{p.estimated?'Estimated renewal':'Receipt date for renewal'} · {date(p.next)}{p.next<Date.now()?' · Verify status':''}</p>}
            <Lines run={run} rows={p.rows}/>
          </details>)}
          {!!data.extras.length&&<section style={card}><b>One-time purchases</b><Lines run={run} rows={data.extras.filter(matches)}/></section>}
          {!!data.unmatched.length&&<section style={card}><b>Unidentified billing</b><Lines run={run} rows={data.unmatched.filter(matches)}/></section>}
        </>)}
        {!shopping&&<small>Check your provider for current access and cancellation. Renewal dates may be estimates.</small>}
        <details style={card}><summary>Manage imported receipts</summary>
        <small>Clears shopping and subscription details, links and category rules. Recorded payments stay in your ledger.</small>
        <button style={{...button,color:colors.danger}} disabled={busy} onClick={()=>run(async()=>{
          if(window.confirm('Delete all saved order and subscription receipt details? Category rules and receipt links will also be cleared. Ledger payments and previous backups remain.'))await clearBillEvents();
        })}>Clear imported billing details</button>
        </details>
      </>}
    </div>
  </div>;
}
