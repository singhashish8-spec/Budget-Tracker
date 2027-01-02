import {eligibleSms} from '../domain/smsBatch.js';
import ReceiptQueue from '../components/ReceiptQueue';
import {renewalHolds} from '../domain/billing.js';
import {summary} from '../services/commerce.js';
import { compareLoan, eligibleDebit, loanDate, suggestedDebit } from '../domain/loans.js';
import { compatible, kinds, prefix } from '../domain/reconciliation.js';
import { shoppingReview } from '../domain/shopping.ts';
import { outlook, simulate } from '../domain/outlook.js';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state/useApp';
import { colors } from '../theme/tokens';
import { fmtInr } from '../utils/currency';
import { newId } from '../utils/id';
import { transactionPaise } from '../domain/money.ts';
import { paydayPlan } from '../domain/payday.ts';
import { instalment, iso, merchants, merchantSuggestions, receiptHint, orderRows, validDay } from '../domain/planning';
import * as repo from '../db/repo';

const field={padding:12,borderRadius:10,background:colors.bgApp,color:colors.ink,width:'100%',minWidth:0};
const stack={display:'grid',gap:12,gridTemplateColumns:'minmax(0,1fr)',overflowWrap:'anywhere'};
const today=()=>iso(new Date());
const money=p=>fmtInr(p/100);
function Button({children,onClick,disabled}) {
  return <button disabled={disabled} onClick={onClick} style={{padding:12,color:colors.primary,border:'1px solid',borderRadius:12,opacity:disabled?0.5:1}}>{children}</button>;
}
function Input({label,value,change,type='text'}) {
  return <label>{label}<input style={field} type={type} value={value} onChange={e=>change(e.target.value)} /></label>;
}
function Select({value,change,options,label}) {
  return <label>{label}<select style={field} value={value} onChange={e=>change(e.target.value)}>
    <option value="">Select…</option>{options.map(([id,name])=><option key={id} value={id}>{name}</option>)}
  </select></label>;
}
const describe=t=>[t.id,iso(new Date(t.occurred_at||t.sms_date||t.created_at))+' · '+t.merchant+' · '+fmtInr(t.amount)+' · '+(t.account||t.source)+(t.upiInfo?.ref?' · '+t.upiInfo.ref:'')];
export default function PlanningTools({section,receipts=[]}) {
  const {state,set,showToast,reloadData,go}=useApp();
  const [data,update]=useState(null);
  const [preview,showBatch]=useState(false);
  const [report,reportBatch]=useState('');
  const [busy,block]=useState(false);
  async function refresh(){
    const records=await repo.reviewRows('emi.payment.');
    const rows=['inbox','payday'].includes(section)?await repo.reviewRows('local.review.'):[];
    const sms=await repo.getSetting('local.reviewSms')==='1';
    const shop=section==='orders'?JSON.parse(await repo.getSetting('local.shop','{"enabled":[],"orders":[]}')):null;
    const links=section==='inbox'?await repo.reviewRows(prefix):[];
    const bills=section==='inbox'?await summary(state.txns):null;
    update({records,rows,sms,shop,links,receipts:bills});
  }
  useEffect(()=>{ refresh().catch(()=>showToast('Could not load records','error')); },[section,state.txns,state.billRevision]); // eslint-disable-line react-hooks/exhaustive-deps
  async function run(fn){
    if (busy) return;
    block(true);
    try { await fn(); if (section==='emi') await reloadData(); await refresh(); }
    catch (e) {showToast(e.message?.length<85?e.message:'Check the entry and try again','error');}
    finally {block(false);}
  }
  if (state.privacy) return <p>Turn off Hide balances to review amounts.</p>;
  if (!data) return <p>Loading records…</p>;
  const props={...data,run,state};
  const batch=section==='inbox'?eligibleSms(data.rows,state.txns,state.captureQueue):[];
  async function acceptBatch(){
    const fresh=eligibleSms(await repo.reviewRows('local.review.'),await repo.listTransactions(),state.captureQueue);
    const allowed=new Map(fresh.map(r=>[r.id,r]));
    let count=0;
    for(const row of batch){
      const current=allowed.get(row.id);
      if(!current||JSON.stringify(row)!==JSON.stringify(current))continue;
      try{await repo.decideReview(current,'post');count++;}
      catch{ /* One stale or conflicting entry stays pending for individual review. */ }
    }
    showBatch(false);
    reportBatch(`${count} posted · ${batch.length-count} skipped. See Activity for posted payments.`);
    await reloadData();
  }
  return <fieldset disabled={busy} style={{...stack,padding:14,background:colors.cardSurface,border:0,borderRadius:16,minWidth:0}}>
    {section==='inbox' && <>
      <b>Pending SMS payments</b>
      <small>Turning review off applies to future messages. Accept earlier payments here. Possible duplicates, transfers, pay-later items and app alerts stay separate.</small>
      {report&&<p role="status">{report}</p>}
      <Button disabled={!batch.length} onClick={()=>showBatch(!preview)}>{preview?'Cancel':'Accept all eligible ('+batch.length+')'}</Button>
      {preview&&batch.length>0&&<div style={stack}>
        <small>Check the original SMS amounts below. Individual edits are excluded. You can undo each posting under Decisions and undo.</small>
        <div style={{...stack,maxHeight:'35vh',overflowY:'auto'}}>
          {batch.map(r=><div key={r.id}>{iso(new Date(r.occurredAt))} · {r.merchant}<br/>{r.type==='income'?'+':'−'}{fmtInr(r.amount)} {r.upiInfo?.ref||r.upiInfo?.transactionId}</div>)}
        </div>
        <Button onClick={()=>run(acceptBatch)}>Confirm {batch.length} SMS payments</Button>
      </div>}
      <ReceiptQueue data={data} run={run}/>
      <Corrections {...props}/>
      <label><input type="checkbox" checked={data.sms} onChange={()=>run(()=>repo.setSetting('local.reviewSms',data.sms?'0':'1'))}/> Review future SMS before posting</label>
      <small>SMS access is separate. Pay-later messages always need review. Pending items and undo history stay on this device and are excluded from backups.</small>
      <Button onClick={()=>go('upi')}>UPI activity · {state.captureQueue.filter(x=>x.app).length} app alerts</Button>
      <Button onClick={()=>go('csvImport')}>Import statement</Button>
      {!state.captureQueue.length && !data.rows.some(r=>!r.action) && <p>No pending items from SMS or notifications</p>}
      {[...state.captureQueue.filter(x=>!x.app),...data.rows.filter(r=>!r.action)].map(r=><Candidate key={r.id} row={r} txns={state.txns} decide={(item,action,link)=>run(async()=>{
        if (!r.key) await repo.enqueueReview([r]);
        await repo.decideReview(item,action,link);
        if (!r.key) set({captureQueue:state.captureQueue.filter(x=>x.id!==r.id)});
        await reloadData();
      })}/>)}
      <details><summary>Decisions and undo</summary>{data.rows.filter(r=>r.action).reverse().map(r=><div key={r.id} style={stack}>
        <span>{r.source} · {r.merchant} · {fmtInr(r.amount)} · {r.action}</span>
        <Button onClick={()=>run(async()=>{await repo.decideReview(r,'undo');await reloadData();})}>{r.action==='post'?'Undo and remove posted entry':'Undo decision'}</Button>
        <Button onClick={()=>run(()=>repo.removeReviewKey(r.key))}>Forget decision and keep ledger</Button>
      </div>)}</details>
    </>}
    {section==='emi' && <Emi {...props}/>}
    {section==='payday' && <Payday {...props}/>}
    {section==='orders' && <Orders {...props} receipts={receipts}/>}
  </fieldset>;
}
function Candidate({row,txns,decide}){
  const [merchant,rename]=useState(row.merchant);
  const [amount,edit]=useState(String(row.amount));
  const [link,choose]=useState('');
  const matches=txns.filter(t=>t.type===row.type && t.amount===Number(amount)&&compatible(row.upiInfo,t.upiInfo));
  const [rememberPosition,remember]=useState(null);
  const item={...row,merchant,amount:Number(amount),rememberPosition};
  let valid=false;
  try { valid=transactionPaise(amount)>0 && !!merchant.trim(); } catch { /* incomplete */ }
  return <div className="review-record" style={stack}>
    <b>{row.source} · {row.account} · {row.type} · {iso(new Date(row.occurredAt||row.postedAt))}</b>
    <small>{row.reason||'Verify the payment before posting'}</small>
    {row.upiInfo&&<small>{[row.upiInfo.app,row.upiInfo.bank,row.upiInfo.masked&&'••'+row.upiInfo.masked,row.upiInfo.ref&&'Ref '+row.upiInfo.ref,row.upiInfo.transactionId&&'ID '+row.upiInfo.transactionId].filter(Boolean).join(' · ')||'UPI details unavailable'}</small>}
    <Input label="Merchant" value={merchant} change={rename}/>
    <Input label="Amount (₹)" value={amount} change={v=>{edit(v);remember(null);}}/>
    {row.choices&&<fieldset><legend>Payment amount in message order</legend>
      {row.choices.values.map((value,i)=><label key={i} style={{display:'block',padding:8}}>
        <input type="radio" name={'amount-'+row.id} checked={rememberPosition===i}
          onChange={()=>{edit(String(value));remember(i);}}/> {i+1} · {fmtInr(value)}
      </label>)}
      <small>Choosing a position remembers it for this sender and message pattern when posting separately. Edit the amount manually to skip learning. Forget patterns in Financial Health.</small>
      {rememberPosition!=null&&<Button onClick={()=>remember(null)}>Use once</Button>}
    </fieldset>}
    {!!matches.length && <><Select label="Possible matches by amount" value={link} change={choose} options={matches.map(describe)}/>
      <Button disabled={!valid||!link} onClick={()=>decide(item,'merge',link)}>Merge with selected payment</Button></>}
    <Button disabled={!valid} onClick={()=>decide(item,'post')}>{matches.length?'Confirm as a separate transaction':'Confirm transaction'}</Button>
    <Button onClick={()=>decide(row,'ignore')}>Ignore</Button>
  </div>;
}

function LoanComparison({loan,month}){
  const [values,setValues]=useState({principal:'',rate:'',extra:'',fee:''});
  const [limit,show]=useState(12);
  const labels={principal:'Opening principal (₹)',rate:'Annual interest rate (%)',extra:'Extra principal payment (₹, optional)',fee:'Prepayment fee (₹, optional)'};
  let result,error;
  if(values.principal&&values.rate){
    try{
      result=compareLoan({principal:transactionPaise(values.principal),rate:transactionPaise(values.rate),
        emi:transactionPaise(loan.amount),month,day:Number(loan.due_day),
        extra:transactionPaise(values.extra||'0'),fee:transactionPaise(values.fee||'0')});
    }catch(e){error=/^(Check|EMI)/.test(e.message)?e.message:'Use non-negative numbers with up to two decimals.';}
  }
  return <details>
    <summary>Principal, interest and early repayment</summary>
    <div style={stack}>
      <small>Enter the balance before interest for {month}. Assumes a fixed annual rate divided by 12, constant EMI of {fmtInr(loan.amount)} and extra principal paid at the start of that month. Estimates exclude other charges. Check your lender statement.</small>
      <small>This preview does not change payments, reminders or balances. Inputs clear when you leave or change month.</small>
      {Object.entries(labels).map(([key,label])=><Input key={key} label={label} value={values[key]} change={v=>{show(12);setValues({...values,[key]:v});}}/>)}
      {error&&<span role="alert">{error}</span>}
      {result&&<>
        <b>Current schedule · {result.base.rows.length} instalments</b>
        <span>Interest {money(result.base.interest)} · Ends {result.base.rows.at(-1).due}</span>
        {result.base!==result.revised&&<>
          <b>{result.months} fewer instalments</b>
          <span>Revised interest {money(result.revised.interest)} · {result.revised.rows.length?'Ends '+result.revised.rows.at(-1).due:'Full principal paid upfront'}</span>
          <span>{result.saved<0?'Extra cost after fee':'Savings after fee'} · {money(Math.abs(result.saved))}</span>
        </>}
        {result.revised.rows.length>0&&<b>Estimated payment breakdown</b>}
        {result.revised.rows.slice(0,limit).map(r=><div key={r.due}>
          <b>{r.due} · {money(r.payment)}</b><br/>
          <small>Principal {money(r.capital)} · Interest {money(r.charge)} · Balance {money(r.balance)}</small>
        </div>)}
        {limit<result.revised.rows.length&&<Button onClick={()=>show(limit+12)}>Show more months</Button>}
      </>}
    </div>
  </details>;
}

function Emi({records,state,run}){
  const loans=state.reminders.filter(r=>r.kind==='emi');
  const [id,choose]=useState(loans[0]?.id||'');
  const [month,period]=useState(today().slice(0,7));
  const [date,when]=useState(today());
  const [amount,edit]=useState('');
  const [txn,link]=useState('');
  const [closed,close]=useState(false);
  const loan=loans.find(x=>x.id===id);
  const row=loan && validDay(month+'-01') && instalment(loan,month,records,state.txns);
  const options=state.txns.filter(t=>eligibleDebit(t)&&!records.some(p=>p.txn===t.id));
  const suggested=options.filter(t=>suggestedDebit(t,loan,row));
  const changeMonth=v=>{period(v);link('');close(false);edit('');};
  const payment=options.find(t=>t.id===txn);
  const history=records.filter(p=>p.loan===id).sort((a,b)=>b.month.localeCompare(a.month));
  if (!loans.length) return <p>Create a Loan / EMI in Reminders to record payments.</p>;
  return <>
    <Select label="Loan" value={id} change={v=>{choose(v);link('');close(false);edit('');}} options={loans.map(r=>[r.id,r.label])}/>
    <Input label="Instalment month" type="month" value={month} change={changeMonth}/>
    {loan&&validDay(month+'-01')&&<details>
      <summary>Payment calendar · previous 3 and next 8 months</summary>
      <div style={stack}>
        <small>Past due dates with missing evidence need review. A missing record does not prove a missed payment.</small>
        {Array.from({length:12},(_,i)=>loanDate(month,i-3,1).slice(0,7)).map(m=>{
          const entry=instalment(loan,m,records,state.txns);
          if(!entry)return null;
          return <Button key={m} onClick={()=>changeMonth(m)}>{entry.due} · {entry.status}
            {entry.outstanding>0?' · '+money(entry.outstanding)+(entry.due<today()?' past due · verify':' remaining'):''}</Button>;
        })}
      </div>
    </details>}
    {!row?<p>Choose a month within the loan schedule.</p>:<>
      <b>{row.due} · {row.status}</b>
      <span>Recorded {money(row.paid)} of {money(row.expected)}</span>
      {row.status!=='Closed'&&!history.some(p=>p.closed&&p.month===month)&&<LoanComparison key={id+month} loan={loan} month={month}/>}
      {!!row.outstanding && <>
        {!!suggested.length&&<small>Possible EMI payments within seven days of the due date. Verify before recording.</small>}
        {suggested.map(t=><Button key={t.id} onClick={()=>link(t.id)}>Select {describe(t)[1]}</Button>)}
        <Select label="Existing expense or leave blank for manual evidence" value={txn} change={link} options={options.map(describe)}/>
        {!txn && <><Input label="Payment date" type="date" value={date} change={when}/><Input label="Payment amount (₹)" value={amount} change={edit}/></>}
        <label><input type="checkbox" checked={closed} onChange={e=>close(e.target.checked)}/> Loan closed after this instalment</label>
        <small>Records evidence only. No additional expense is posted. This does not switch off reminder alarms.</small>
        <Button onClick={()=>run(async()=>{
          if (txn && !payment) throw Error('Choose a current expense');
          const paise=transactionPaise(payment?payment.amount:amount);
          const paidOn=payment?iso(new Date(payment.occurred_at||payment.sms_date||payment.created_at)):date;
          if (!validDay(paidOn)||paidOn>today()||!paise||paise>row.outstanding) throw Error('Check payment date and remaining amount');
          if (closed && (paise!==row.outstanding || history.some(x=>x.month>month))) throw Error('Settle this month and check later payments first');
          await repo.setSetting('emi.payment.'+newId(),JSON.stringify({loan:id,month,date:paidOn,due:row.due,expected:row.expected,paise,txn,closed}));
          edit('');link('');close(false);
        })}>Record payment</Button>
      </>}
    </>}
    <b>Payment history</b>
    {!history.length && <span>No confirmed payments recorded.</span>}
    {history.map(p=><div key={p.key} style={stack}>
      <span>Due {p.due} · {money(p.paise)} on {p.date} · {p.txn?'Linked':'Manual'} {p.closed?'· Closed':''}</span>
      <Button onClick={()=>run(()=>repo.removeReviewKey(p.key))}>Remove evidence only</Button>
    </div>)}
  </>;
}

function MoneyReview({state,day}){
  const {txns,budgets,categories,salaryDay,netWorthItems}=state;
  const data=useMemo(()=>{
    try{if(day!==today())return null;return outlook({txns,budgets,categories,salaryDay,netWorthItems});}
    catch{return null;}
  },[txns,budgets,categories,salaryDay,netWorthItems,day]);
  if(!data)return <small>Check recorded amounts before viewing the monthly summary.</small>;
  const {month,over,risks,unusual,monthly,worth}=data;
  return <details>
    <summary>Monthly summary and spending alerts · {over.length+risks.length+unusual.length}</summary>
    <div style={{...stack,marginTop:12}}>
      <b>Recorded this calendar month</b>
      <span>Income {money(month.income)} · Spending {money(month.expense)}</span>
      <span>Net {money(month.income-month.expense)}</span>
      {over.map((r,i)=><b key={i}>{r.label} · Over budget by {fmtInr(r.spent-r.limit)}</b>)}
      {risks.map((r,i)=><span key={i}>{r.label} · At this pace, {fmtInr(r.over)} over budget by period end</span>)}
      {unusual.map((r,i)=><span key={i}>{r.label} · {money(r.amount)} versus usual {money(r.typical)}</span>)}
      <small>Shows up to three payments at least twice the merchant median from three or more purchases in the previous three months. Budget alerts use each budget’s own dates.</small>
      <b>Savings outlook</b>
      {monthly===null?<span>Needs recorded income and spending in each of the last three full months.</span>:
        <span>If the three-month average continues, next month’s {monthly<0?'deficit':'surplus'} would be {money(Math.abs(monthly))}.</span>}
      <span>{worth===null?'Add assets and debts in Insights to see net worth.':'Recorded net worth · '+money(worth)}</span>
      <small>Recorded history may be incomplete. Forecasts and net worth do not increase your payday allowance.</small>
    </div>
  </details>;
}

function Scenario({plan}){
  const [amount,edit]=useState('');
  const base=simulate(plan);
  let preview;
  try{if(amount)preview=simulate(plan,transactionPaise(amount));}catch{preview=null;}
  return <>
    <b>{money(base.daily)} per day until payday</b>
    <small>Includes today and excludes payday. Rounded down after all reserves.</small>
    <details><summary>Balance after each reserve</summary>
      <p>Cleared funds · {money(plan.cash)}</p>
      {base.timeline.map(h=><p key={h.id}>{h.label} · −{money(h.outstanding)} → {money(h.balance)}</p>)}
      <small>Balances exclude everyday spending and expected income.</small>
    </details>
    <Input label="Try a purchase (₹)" value={amount} change={edit}/>
    <small>This preview never posts an expense.</small>
    {amount&&<div role="status">{!preview?'Enter a positive amount with up to two decimal places.':
      preview.shortfall?'Shortfall after purchase · '+money(preview.shortfall):
      'After purchase · '+money(preview.remaining)+' left · '+money(preview.daily)+' per day'}</div>}
  </>;
}

function Payday({records,state,rows}){
  const [inputs,change]=useState({payday:'',cash:'',savings:'',buffer:'',extra:'',review:''});
  const [confirmed,confirm]=useState(null);
  const [now,setDay]=useState(today);
  const [subscriptions,updatePlans]=useState(null);
  const [reserved,reserve]=useState([]);
  useEffect(()=>{
    let live=true;
    summary(state.txns).then(data=>{if(live)updatePlans({plans:data.plans,txns:state.txns,revision:state.billRevision});})
      .catch(()=>{if(live)updatePlans({error:true});});
    return ()=>{live=false;};
  },[state.txns,state.billRevision]);
  const fresh=subscriptions?.txns===state.txns&&subscriptions?.revision===state.billRevision;
  const renewals=fresh?renewalHolds(subscriptions.plans,now,inputs.payday):[];
  useEffect(()=>{
    const refresh=()=>setDay(today());
    const timer=setInterval(refresh,30000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[]);
  const fields={payday:'Next salary date',cash:'Cleared spendable funds (₹)',savings:'Protected savings in these funds (₹)',buffer:'Safety buffer (₹)',extra:'Other unpaid commitments including overdue bills (₹)',review:'Uncertain payments (₹)'};
  const holds=renewals.filter(r=>reserved.includes(r.id));
  let result,warning='';
  try {
    if (!validDay(inputs.payday)||inputs.payday<=now || Date.parse(inputs.payday)-Date.parse(now)>366*86400000) throw Error('Choose a future salary date within one year.');
    for (const r of state.reminders.filter(r=>r.kind==='emi')){
      const d=new Date(now+'T12:00:00');
      d.setDate(1);
      for (;iso(d)<inputs.payday;d.setMonth(d.getMonth()+1)){
        const month=iso(d).slice(0,7);
        if (!r.start_at && month<iso(new Date(r.created_at)).slice(0,7)) continue;
        const row=instalment(r,month,records,state.txns);
        if (!row || row.due>=inputs.payday) continue;
        if (row.outstanding===null) throw Error('Review EMI evidence for '+r.label);
        if (row.outstanding) holds.push({id:r.id+'/'+month,label:r.label+' · '+row.due,kind:'commitment',outstanding:row.outstanding,due:row.due});
      }
    }
    for (const key of ['savings','buffer','extra']){
      holds.push({id:key,label:fields[key],kind:key==='extra'?'commitment':key,due:key==='extra'?now:undefined,outstanding:transactionPaise(inputs[key])});
    }
    result=paydayPlan({today:now,payday:inputs.payday,reconciled:now,cash:transactionPaise(inputs.cash),review:transactionPaise(inputs.review),holds});
  } catch(e){warning=e.message.startsWith('Review EMI')||e.message.startsWith('Choose')?e.message:'Fill every amount in rupees. Use 0 where none applies.';}
  const valid=confirmed && confirmed.subscriptions===subscriptions && confirmed.txns===state.txns && confirmed.reminders===state.reminders && confirmed.day===now && confirmed.records===records && !rows.some(x=>!x.action) && !state.captureQueue.length;
  return <>
    <MoneyReview state={state} day={now}/>
    <small>One-time estimate. Exclude expected income and credit limits. Scheduled EMIs from this month are reserved unless settled here. Include older arrears, subscriptions and other unpaid bills once in other commitments.</small>
    {Object.entries(fields).map(([key,label])=><Input key={key} label={label} type={key==='payday'?'date':'text'} value={inputs[key]} change={v=>{change({...inputs,[key]:v});confirm(null);}}/>)}
    {subscriptions?.error&&<small>Could not load subscription reminders. Include unpaid renewals manually.</small>}
    {!!renewals.length&&<details>
      <summary>Renewals before payday · {holds.filter(h=>reserved.includes(h.id)).length} selected</summary>
      <small>Select unpaid renewals to reserve. Omit those amounts from other commitments.</small>
      {renewals.map(r=><label style={{display:'block',paddingBlock:8}} key={r.id}>
        <input type="checkbox" checked={reserved.includes(r.id)} onChange={e=>{
          reserve(e.target.checked?[...reserved,r.id]:reserved.filter(id=>id!==r.id));confirm(null);
        }}/> {r.label} · {money(r.outstanding)}
      </label>)}
    </details>}
    {holds.filter(h=>h.outstanding).map(h=><span key={h.id}>{h.label} − {money(h.outstanding)}</span>)}
    {warning || (!fresh&&!subscriptions?.error?'Checking renewals…':rows.some(x=>!x.action)||state.captureQueue.length?'Resolve pending items in Review inbox.':result.available===null?'Review uncertain payments of '+money(result.review):<>
      <Button onClick={()=>confirm({subscriptions,txns:state.txns,reminders:state.reminders,records,day:now})}>I verified today’s balance and deductions</Button>
      {valid && <><b>{result.shortfall?'Shortfall':'Available'} {money(Math.abs(result.available))} · {result.days} days</b>
        <span>Verified {now} · {money(result.cash)} less {money(result.cash-result.available)}</span>
        <Scenario plan={result}/></>}
    </>)}
  </>;
}

function Orders({state,shop,run,receipts}){
  const {enabled,orders}=shop;
  const [preview,stage]=useState([]);
  const [selected,select]=useState('');
  const [payment,choose]=useState('');
  const [amount,edit]=useState('');
  const save=(next)=>repo.setSetting('local.shop',JSON.stringify(next));
  const linked=orders.filter(o=>enabled.includes(o.merchant));
  const eligible=state.txns.filter(t=>!['Duplicate','Own transfer'].includes(t.adjustment));
  const payments=eligible.map(t=>({id:t.id,kind:t.type==='expense'?'debit':'credit',amount:transactionPaise(t.amount)}));
  const links=linked.flatMap(o=>o.links||[]);
  const valid=links.filter(l=>payments.some(p=>p.id===l.payment && (p.kind==='credit')===!!l.refund &&
    p.amount>=links.filter(x=>x.payment===p.id).reduce((n,x)=>n+x.amount,0)));
  const rows=shoppingReview(new Set(enabled),{
    orders:linked.map(o=>({...o,alias:'personal',reference:o.ref})),events:[],payments,links:valid,
    claims:linked.filter(o=>o.requested).map(o=>({id:o.id,order:o.id,amount:o.requested,state:'requested'}))
  });
  const target=linked.find(o=>o.id===selected);
  const hint=receiptHint(target,receipts,links);
  const candidates=merchantSuggestions(enabled,eligible);
  const txn=eligible.find(t=>t.id===payment);
  const broken=links.length!==valid.length;
  return <>
    <small>Choose stores for local review. Suggestions refresh when recorded payments change. No sign-in or direct order access. Unchecking a store removes its imported orders and links. Your transactions stay intact. Orders are excluded from backups.</small>
    {merchants.map(m=><label key={m}><input type="checkbox" checked={enabled.includes(m)} onChange={()=>run(async()=>{
      if (enabled.includes(m) && orders.some(o=>o.merchant===m) && !window.confirm('Erase '+m+' order history and links?')) return;
      stage([]);select('');choose('');
      await save({enabled:enabled.includes(m)?enabled.filter(x=>x!==m):[...enabled,m],orders:orders.filter(o=>o.merchant!==m)});
    })}/> {m}</label>)}
    {!!enabled.length && <>
      <details><summary>{candidates.length} possible merchant payments</summary>
        {candidates.map(t=><p key={t.id}>{describe(t)[1]} · {t.type}</p>)}</details>
      <b>Import order history</b>
      <small>CSV headings and example in rupees. Use ordered, delivered, returned or cancelled. Refund means requested, pending proof of credit.</small>
      <code>merchant,reference,date,amount,status,refund<br/>Amazon,A1,2026-12-01,800,returned,150</code>
      <input aria-label="Order CSV" type="file" accept=".csv" onChange={e=>{
        const file=e.target.files[0];e.target.value='';stage([]);
        if (file) run(async()=>{
          if (file.size>2000000) throw Error('Choose a CSV under 2 MB');
          stage(orderRows(await file.text(),enabled));
        });
      }}/>
      {!!preview.length && <>
        <b>{preview.length} rows · {preview.filter(o=>orders.some(x=>x.id===o.id)).length} existing references skipped</b>
        <div style={{maxHeight:200,overflowY:'auto'}}>{preview.map(o=><p key={o.id}>{o.id} · {o.date} · {o.status} · {money(o.total)} · refund {money(o.requested)}</p>)}</div>
        <Button onClick={()=>run(async()=>{
          await save({enabled,orders:[...orders,...preview.filter(o=>!orders.some(x=>x.id===o.id))]});
          stage([]);
        })}>Import new orders only</Button><Button onClick={()=>stage([])}>Cancel</Button>
      </>}
      {broken?<b>Some linked payments changed. Unlink and review before using totals.</b>:
        enabled.map(m=>{
          const list=rows.filter(r=>r.order.merchant===m);
          const sum=k=>money(list.reduce((n,r)=>n+r[k],0));
          return <p key={m}>{m} · {list.length} orders · Paid {sum('paid')} · Credited {sum('credited')} · Pending {sum('pending')} · Net {list.some(r=>r.needsReview)?'Review':sum('net')}</p>;
        })}
      <Select label="Review an order" options={linked.map(o=>[o.id,o.id+' · '+o.date+' · '+money(o.total)])} value={selected} change={v=>{select(v);choose('');edit('');}}/>
      {target && <>
        {hint&&<small>{hint.message}</small>}
        {hint?.id&&!broken&&<Button onClick={()=>{choose(hint.id);edit(String(target.total/100));}}>Select receipt payment for review</Button>}
        <small>For cash on delivery, select an existing cash expense. For a split, allocate each payment separately.</small>
        <span>{target.status} · Refund requested {money(target.requested)}</span>
        {(target.links||[]).map(l=><Button key={l.id} onClick={()=>run(()=>save({enabled,orders:orders.map(o=>o.id===selected?{...o,links:o.links.filter(x=>x.id!==l.id)}:o)}))}>
          Unlink {l.refund?'credit':'purchase'} {money(l.amount)} · {state.txns.find(t=>t.id===l.payment)?.merchant||'missing'}
        </Button>)}
        <Select label="Recorded payment or refund" value={payment} change={v=>{choose(v);edit(String(state.txns.find(t=>t.id===v)?.amount??''));}}
          options={eligible.map(t=>[t.id,t.type+' · '+describe(t)[1]])}/>
        <Input label="Allocate to this order (₹)" value={amount} change={edit}/>
        <Button disabled={!txn||broken} onClick={()=>run(async()=>{
          const paise=transactionPaise(amount);
          const credit=txn.type==='income';
          const used=links.filter(l=>l.payment===payment).reduce((n,x)=>n+x.amount,0);
          const row=rows.find(r=>r.order.id===selected);
          if (!paise||used+paise>transactionPaise(txn.amount)||paise>(credit?Math.min(row.pending,row.net??0):target.total-row.paid)) throw Error('Allocation exceeds payment, order or refund');
          const item={id:newId(),order:selected,payment,amount:paise,refund:credit?selected:undefined};
          await save({enabled,orders:orders.map(o=>o.id===selected?{...o,links:[...(o.links||[]),item]}:o)});
          choose('');edit('');
        })}>Link without posting again</Button>
        <Button onClick={()=>run(async()=>{
          if (!window.confirm('Remove this order and links? Payments stay in Activity.')) return;
          await save({enabled,orders:orders.filter(o=>o.id!==selected)});select('');
        })}>Remove order</Button>
      </>}
    </>}
  </>;
}

function Corrections({links,run,state}){
  const {reloadData}=useApp();
  const [kind,selectKind]=useState('refund');
  const [first,selectFirst]=useState('');
  const [second,selectSecond]=useState('');
  const [search,filter]=useState('');
  const rows=state.txns;
  const index=new Map(rows.map(t=>[t.id,t]));
  const a=index.get(first),b=index.get(second);
  const originals=rows.filter(t=>(kind==='duplicate'||t.type==='expense') && !t.linkedTo &&
    (!t.adjustment||kind==='refund'&&t.adjustment==='Refund') && t.netPaise>0 &&
    [t.merchant,t.account,t.upiInfo?.ref,t.amount].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const others=a?rows.filter(t=>!t.adjustment && a.id!==t.id &&
    (kind==='duplicate'?t.type===a.type&&compatible(t.upiInfo,a.upiInfo):t.type==='income') &&
    (kind==='refund'?t.amount_paise<=a.netPaise:t.amount_paise===a.amount_paise)):[];
  const reset=()=>{selectFirst('');selectSecond('');};
  return <details>
    <summary style={{paddingBlock:14}}>Correct posted payments · {links.length} linked</summary>
    <div style={stack}>
      <small>Choose only payments you recognise. Amounts alone cannot prove a match. Both records stay in Activity. Refunds reduce spending in the original purchase period.</small>
      <Select label="Correction" options={Object.entries(kinds)} value={kind} change={v=>{selectKind(v);reset();}}/>
      <Input label="Find original by merchant, amount or reference" value={search} change={v=>{filter(v);reset();}}/>
      <Select label="Original payment" value={first} change={v=>{selectFirst(v);selectSecond('');}} options={originals.slice(0,200).map(describe)}/>
      {originals.length>200&&<small>Showing 200 most recent results. Narrow your search.</small>}
      {a&&<Select label={kind==='duplicate'?'Duplicate entry':'Recorded credit'} options={others.map(describe)} value={second} change={selectSecond}/>}
      {a&&!others.length&&<small>No eligible entry. Check the amount and payment direction.</small>}
      {a&&b&&<p>{kind==='duplicate'?'Exclude the extra entry':kind==='transfer'?'Exclude both sides from income and spending':'Reduce spending and exclude the credit from income'} · {money(b.amount_paise)}</p>}
      <Button disabled={!kind||!a||!b||!others.includes(b)} onClick={()=>run(async()=>{
        await repo.reconcilePayment(kind,a,b);reset();await reloadData();
      })}>Confirm correction</Button>
      {links.map(l=><div key={l.key} style={stack}>
        <b>{kinds[l.kind]} · {money(l.amount)}</b>
        <span>{index.get(l.original)?.merchant} ↔ {index.get(l.other)?.merchant}</span>
        {index.get(l.other)?.linkedTo!==l.original&&<small>Link is stale. Check both records.</small>}
        <Button onClick={()=>run(async()=>{await repo.undoReconciliation(l);reset();await reloadData();})}>Undo correction</Button>
      </div>)}
    </div>
  </details>;
}

