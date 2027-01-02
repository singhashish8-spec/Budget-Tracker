import {useEffect,useMemo,useRef,useState} from 'react';
import {PageHeader} from '../components/TopBar';
import {useApp} from '../state/useApp';
import * as repo from '../db/repo';
import {memoryKey} from '../domain/learned.js';
import {transactionPaise,parsePaise} from '../domain/money.ts';
import {storageKey,settings,learn,health,time,forecast,ask,cashEntries,receipt} from '../domain/intelligence.js';
import './money-health.css';

const money=p=>(p<0?'−':'')+'₹'+(Math.abs(p)/100).toLocaleString('en-IN',{maximumFractionDigits:2});
const date=t=>new Date(time(t)).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
const kinds=['Purchase','Income','Salary','Own transfer','Cash withdrawal','Card settlement','Investment','Refund','Reversal','Repayment'];
function List({rows,render}){
  const [limit,more]=useState(15);
  return rows.length?<>{rows.slice(0,limit).map(render)}{limit<rows.length&&<button onClick={()=>more(limit+20)}>Show more</button>}</>:<p>No entries here.</p>;
}
function Payment({t,save,fix,open}){
  const {check}=t,fact=check.facts[0];
  const [alias,name]=useState(t.name);
  const key=memoryKey(t);
  return <details>
    <summary><b>{t.name}</b> · {money(transactionPaise(t.amount))}<br/>
      <small>{date(t)} · {t.type} · {check.warning||t.kind}</small></summary>
    <p>{t.category} · {[...new Set([t.source,t.upiInfo?.app,...(t.upiInfo?.sources||[])])].filter(Boolean).join(' + ')}</p>
    {t.upiInfo?.ref&&<p>UPI ref {t.upiInfo.ref}</p>}
    {check.facts.map((f,i)=><div key={i}><p>{f.reason} · {f.score}/100 · {f.status}</p>
      <p>{t.bodies[i]}</p></div>)}
    {check.patch&&<button onClick={()=>fix(t,check.patch)}>Review correction to {check.patch.type} {money(transactionPaise(check.patch.amount))}</button>}
    {check.warning&&<button onClick={()=>save('keep',t.id,transactionPaise(t.amount)+' '+t.type)}>Keep recorded payment</button>}
    {fact?.template&&!t.hasLinks&&t.bodies.length===1&&t.source==='sms'&&fact.values.map((value,i)=><button key={i} onClick={()=>fix(t,{amount:value,type:t.type},[fact.template,String(i)])}>Review amount {i+1} · {money(transactionPaise(value))} and remember pattern</button>)}
    <button onClick={()=>open(t.id)}>Open transaction</button>
    {!t.hasLinks&&<label>Movement in Health<select value={t.kind} onChange={e=>save('kind',t.id,e.target.value)}>
      {kinds.filter(k=>t.type==='income'?!['Purchase','Investment','Cash withdrawal','Card settlement'].includes(k):!['Income','Salary','Refund','Repayment','Reversal'].includes(k)).map(k=><option key={k}>{k}</option>)}
    </select></label>}
    {key&&<label>Merchant alias for this payment direction<input value={alias} maxLength={80} onChange={e=>name(e.target.value)}/>
      <button disabled={!alias.trim()} onClick={()=>save('alias',key,alias)}>Remember alias</button></label>}
  </details>;
}

export default function MoneyHealth(){
  const {state,evidence,goBack,go,reloadData,openCategorySheet,addManualTransactions,setMerchantCategory}=useApp();
  const [data,setData]=useState(null),[error,fail]=useState(''),[query,search]=useState(''),[cash,enter]=useState(''),[due,plan]=useState('');
  const [pending,confirm]=useState(null),[busy,block]=useState(false),active=useRef(false);
  const [page,select]=useState('Check');
  useEffect(()=>{
    let live=true;
    Promise.all([repo.listSmsTextByTxn(),repo.getSetting(storageKey,'[]'),repo.reviewRows('reconcile.v1.')])
      .then(([texts,raw,links])=>{if(live)setData({texts,rules:settings(raw),links});})
      .catch(()=>{if(live)fail('Could not read saved evidence. Reopen Financial Health.');});
    return ()=>{live=false;};
  },[state.txns]);
  const model=useMemo(()=>data?health(state.txns,data.texts,data.rules,evidence?.orders||[],state.categories):null,[data,state.txns,evidence,state.categories]);
  async function run(action){
    if(active.current)return;
    active.current=true;block(true);fail('');
    try{await action();}catch(e){fail(e.message||'Check your entry and try again.');}
    finally{active.current=false;block(false);confirm(null);}
  }
  async function write(mode,key,value){
    const rules=learn(data.rules,mode,key,value);
    await repo.setSetting(storageKey,JSON.stringify(rules));
    setData(d=>({...d,rules}));
  }
  const save=(...args)=>run(()=>write(...args));
  function fix(t,patch,pattern){
    confirm({label:t.name+' · '+date(t)+' · '+t.type+' '+money(transactionPaise(t.amount))+' → '+patch.type+' '+money(transactionPaise(patch.amount))+
      (pattern?' · Use this amount position in future matching messages from this sender.':''),
      action:async()=>{
        await repo.repairPayment(t,patch);
        await reloadData();
        if(pattern)await write('slot',...pattern);
      }});
  }
  const payment=t=><Payment key={t.id} t={t} fix={fix} save={save} open={openCategorySheet}/>;
  let results,projection,entries;
  if(model){
    try{results=ask(model.rows,query);}catch{results=null;}
    try{projection=forecast(model.rows,new Date(),parsePaise(due||'0'));}catch{projection=null;}
    try{entries=cashEntries(cash,Date.now());}catch{entries=null;}
  }
  const issues=model?.rows.filter(t=>t.check.warning)||[];
  const gaps=model?.balances.filter(b=>b.gap)||[];
  return <div className="money-health insights-list">
    <PageHeader title="Financial Health" back={goBack}/>
    {error&&<p role="alert">{error}</p>}
    {!model&&!error&&<p>Checking saved messages…</p>}
    {pending&&<div className="health-confirm" role="dialog" aria-label="Confirm change">
      <b>Confirm change</b><p>{pending.label}</p>
      <button disabled={busy} onClick={()=>run(pending.action)}>Confirm</button>
      <button disabled={busy} onClick={()=>confirm(null)}>Cancel</button>
    </div>}
    {model&&<fieldset disabled={busy||!!pending}>
      <nav>{['Check','Ask','Forecast','Cash','Receipts','Learning'].map(p=><button key={p} aria-pressed={page===p} onClick={()=>select(p)}>{p}</button>)}</nav>
      {page==='Check'&&<>
        <section><h2>{issues.length} payments to check</h2>
          <p>{model.rows.length} records · {gaps.length} balance gaps · {model.alerts.length} unusual payments</p>
          <p>Scores describe matching rules, not probabilities. Review scores below 95 before posting. Only saved evidence is available.</p>
          <button onClick={()=>go('inbox')}>Review inbox</button>
          <List rows={issues} render={payment}/>
        </section>
        <section><h2>Possible overlaps · {model.pairs.length}</h2>
          <List rows={model.pairs} render={({row,twin,result})=><details key={row.id}><summary>{result} · {row.name}</summary>
            {[twin,row].map(t=><p key={t.id}>{date(t)} · {t.source} · {t.name} · {t.type} {money(transactionPaise(t.amount))}</p>)}
            {result==='Reference match'&&<button onClick={()=>confirm({label:'Exclude '+row.name+' '+money(transactionPaise(row.amount))+' from totals as a duplicate of '+twin.name+'?',action:async()=>{await repo.reconcilePayment('duplicate',twin,row);await reloadData();}})}>Review duplicate link</button>}
          </details>}/>
          {data.links.map(link=><button key={link.key} onClick={()=>confirm({label:'Undo '+link.kind+' link for '+money(link.amount)+'?',action:async()=>{await repo.undoReconciliation(link);await reloadData();}})}>Undo {link.kind} · {money(link.amount)}</button>)}
        </section>
        <section><h2>Account checks</h2><p>Estimated from consecutive reported balances for the same sender and account ending. Missing messages can leave gaps.</p>
          <List rows={[...model.balances].reverse()} render={b=><p key={b.id}>{b.account} · {b.gap?'Gap '+money(b.gap):'Matched'}<br/>Expected {money(b.expected)} · Reported {money(b.actual)}</p>}/>
        </section>
        <section><h2>Unusual activity</h2><List rows={model.alerts} render={({row,warning})=><div key={row.id}>{warning}{payment(row)}</div>}/></section>
      </>}
      {page==='Ask'&&<section><h2>Ask your money</h2>
        <input type="search" aria-label="Ask your money" placeholder="Food last month" value={query} onChange={e=>search(e.target.value)}/>
        {['Spent on food last month','Paid through BHIM above ₹500','Received this month','Weekends'].map(q=><button key={q} onClick={()=>search(q)}>{q}</button>)}
        <p>Search merchant, category, item, payment app, amount or month. Totals use linked ledger amounts.</p>
        {results?<><b>{results.matches.length} records · Out {money(results.spent)} · In {money(results.received)}</b><List rows={results.matches} render={payment}/></>:<p>Check the amount in your question.</p>}
      </section>}
      {page==='Forecast'&&<section><h2>Month-end estimate</h2>
        <label>Unpaid fixed commitments this month (₹)<input inputMode="decimal" value={due} onChange={e=>plan(e.target.value)}/></label>
        {projection&&!due.includes('-')?<><h2>{money(projection.savings)} projected surplus</h2>
          <p>Income so far {money(projection.income)} · Outflows {money(projection.spent)}</p>
          <p>Remaining estimate {money(projection.remaining)} · Daily room {money(projection.daily)}</p>
          <p>{projection.early?'Early estimate. ':''}Projects this month’s variable spending rate over the remaining days and adds unpaid commitments. Excludes own transfers, ATM withdrawals and card settlements. Investments count once.</p>
        </>:<p>Enter a positive amount with up to two decimal places.</p>}
      </section>}
      {page==='Cash'&&<section><h2>{money(model.cash)} tracked cash</h2>
        <p>Detected ATM withdrawals plus cash received, less cash payments. Check withdrawal labels in Ask. This estimate starts at zero.</p>
        <input aria-label="Cash expenses" value={cash} placeholder="120 breakfast and 50 parking" onChange={e=>enter(e.target.value)}/>
        {entries?<><p>{entries.map(t=>t.merchant+' '+money(transactionPaise(t.amount))).join(' · ')}</p>
          <button onClick={()=>confirm({label:'Record '+entries.length+' cash expenses?',action:async()=>{await addManualTransactions(entries);enter('');}})}>Record expenses</button></>:cash&&<p>Use an amount followed by a name. Separate payments with “and”.</p>}
        <List rows={model.rows.filter(t=>t.method==='cash'||t.kind==='Cash withdrawal')} render={payment}/>
      </section>}
      {page==='Receipts'&&<section><h2>Item breakdown</h2><p>Only itemised receipts can be split. Lines do not create new payments.</p>
        <List rows={(evidence?.orders||[]).filter(o=>o.products?.length)} render={(o,i)=>{
          const r=receipt(o);
          return <details key={o.id||i}><summary>{o.name} · {money(r.total)}</summary>
            {r.groups.map(([k,v])=><p key={k}>{k} · {money(v)}</p>)}
            {r.lines.map((l,j)=><small key={j}>{l.label} · {money(l.paise)}<br/></small>)}
            <p>{r.gap==null?'Unknown total':r.gap?'Unexplained difference '+money(r.gap):'Matches receipt total'}</p></details>;
        }}/>
      </section>}
      {page==='Learning'&&<section><h2>Personal learning centre</h2>
        <p>Aliases and movement labels affect Health views. Amount positions apply to future matching SMS. Forgetting a rule preserves posted payments.</p>
        {data.rules.map(r=><details key={r.mode+r.key}><summary>{r.mode} · {r.mode==='slot'?'Amount '+(Number(r.value)+1):r.value}</summary>
          <p>{model.rows.find(t=>t.id===r.key)?.merchant||r.key}</p>
          <button onClick={()=>save(r.mode,r.key,'')}>Forget rule</button></details>)}
        <h2>Category rules</h2>
        {Object.entries(state.merchantRules).map(([key,id])=><details key={key}><summary>{key} · {state.categories.find(c=>c.id===id)?.label}</summary>
          <button onClick={()=>run(()=>setMerchantCategory(key,null))}>Forget category</button></details>)}
      </section>}
    </fieldset>}
  </div>;
}
