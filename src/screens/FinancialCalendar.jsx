import {useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useApp} from '../state/useApp';
import {useAurora,useEvidence} from '../state/useAurora';
import {merchantOf} from '../domain/aurora';
import {displayName} from '../domain/listDisplay';
import {transactionPaise} from '../domain/money.ts';
import {instalment} from '../domain/planning';
import {forecast} from '../domain/billing';
import {outlook} from '../domain/outlook';
import {aggregate,balanceAt,dates,day,dayKey,layers,month,period,records,shift,summarise} from '../domain/calendar';
import {warrantyList} from '../state/selectors';
import {getSetting,setSetting,reviewRows} from '../db/repo';
import {fmtInr} from '../utils/currency';
import {select} from '../services/haptics';
import MerchantMark from '../components/MerchantMark';
import PaymentDetails from '../components/PaymentDetails';
import '../theme/calendar.css';

const units=['Year','Month','Week','Day'],modes=['Calendar','Heatmap','Timeline'];
const short=d=>d.toLocaleDateString('en-IN',{day:'numeric',month:'short'});
const full=d=>d.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
const money=p=>p==null?'—':(p<0?'−':'')+fmtInr(Math.abs(p)/100);
const tiny=p=>{
  const n=p/100;
  if(n<1000)return String(Math.round(n));
  const [factor,suffix]=n>=1e7?[1e7,'Cr']:n>=1e5?[1e5,'L']:[1000,'k'];
  return +(n/factor).toFixed(n/factor<10?1:0)+suffix;
};
const key='local.calendar.v1';
const defaults={unit:'Month',mode:'Calendar',cycle:false,hidden:[],scope:'All',entries:[],snapshots:{},salary:0,buffer:0,account:null,dayLimit:0};
const types=['Expense','Income','Schedule payment','Reminder','Note','Planned purchase','Card due','Investment','Subscription','Expected income'];
const kinds={'Schedule payment':'Bills',Reminder:'Notes',Note:'Notes','Planned purchase':'Purchases','Card due':'Card dues',Investment:'Investments',Subscription:'Subscriptions','Expected income':'Income'};
function schedule(state,plans,proof,prefs,today,start,end){
  const events=[...prefs.entries],first=month(start<today?start:today);
  const last=end>month(today,1)?end:month(today,1);
  const todayKey=dayKey(today);
  for(let d=first;d<last;d=month(d,1)){
    const ym=dayKey(d).slice(0,7);
    if(state.salaryDay){
      const date=dayKey(month(d,0,state.salaryDay));
      const amount=date>todayKey?prefs.salary:0;
      events.push({date,kind:'Payday',label:'Payday',route:'payday',amount,cash:amount});
    }
    for(const r of state.reminders){
      const anchor=new Date(r.start_at||r.created_at||today);
      const offset=(d.getFullYear()-anchor.getFullYear())*12+d.getMonth()-anchor.getMonth();
      if(offset<0||(r.term_count>0&&offset>=r.term_count)||(r.cadence==='yearly'&&offset%12))continue;
      const date=dayKey(month(d,0,r.due_day||1));
      if(r.paid_for===ym)continue;
      let amount=transactionPaise(r.amount||0);
      const kind=r.kind==='emi'?'EMIs':r.kind==='subscription'?'Subscriptions':/credit card|card due/i.test(r.label)?'Card dues':/\bSIP\b/i.test(r.label)?'Investments':'Bills';
      if(kind==='EMIs'){
        const item=instalment(r,ym,proof,state.txns);
        if(!item||item.outstanding===0)continue;
        amount=item.outstanding;
      }
      events.push({date,kind,label:r.label,route:kind==='EMIs'?'emi':'reminders',amount,cash:amount==null?null:-amount});
    }
  }
  for(const w of warrantyList(state.warranties,state.txns))if(w.expireDate)events.push({date:dayKey(new Date(w.expireDate)),kind:'Warranties',label:w.product+' warranty ends',route:'warranty',cash:0});
  for(const r of forecast(plans,+today,Math.min(366,Math.ceil((last-today)/86400000)))){
    const date=dayKey(new Date(r.at));
    if(events.some(e=>e.date===date&&e.label.toLowerCase()===r.name.toLowerCase()&&e.amount===r.price))continue;
    events.push({date,label:r.name,kind:'Subscriptions',route:'subscriptions',cash:-r.price,amount:r.price,estimate:true});
  }
  return events;
}

function Rail({items,value,onPick,label}){
  return <div role="group" aria-label={label} className="fc-rail">{items.map(x=><button key={x} aria-pressed={value===x} onClick={()=>onPick(x)}>{x}</button>)}</div>;
}
function Totals({sums}){
  return <div className="fc-totals">{[['Income',sums.income],['Expenses',sums.spend],['Net',sums.net]].map(([name,n])=><div key={name}>
    <small>{name}</small><strong className={name==='Expenses'||n<0?'fc-out':n>0?'fc-in':''}>{money(n)}</strong>
  </div>)}</div>;
}
function EntryForm({date,today,onSave,busy}){
  const [type,pick]=useState(date>today?'Planned purchase':'Expense');
  const actual=['Expense','Income'].includes(type);
  const note=['Note','Reminder'].includes(type);
  return <form className="fc-form" onSubmit={e=>{
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    onSave(type,String(data.get('label')).trim(),note?'0':String(data.get('amount')),data.get('business')==='on');
  }}>
    <label>Entry type<select value={type} onChange={e=>pick(e.target.value)}>{types.map(x=><option key={x} disabled={date>today&&['Expense','Income'].includes(x)}>{x}</option>)}</select></label>
    <label>{actual?'Merchant or payer':'Description'}<input name="label" maxLength={120} required/></label>
    {!note&&<label>{actual?'Amount (₹)':'Expected amount (₹)'}<input name="amount" inputMode="decimal" required/></label>}
    <label><input type="checkbox" name="business"/> Business</label>
    <small>{actual?'Adds a recorded payment.':'Saved on this device only. Calendar reminders do not send notifications.'}</small>
    <button className="fc-main" disabled={busy}>Save entry</button>
  </form>;
}
function Sheet({children,close,title}){
  const ref=useRef(null);
  useEffect(()=>{
    const el=ref.current;
    el.showModal();
    return ()=>el.close();
  },[]);
  return createPortal(<dialog ref={ref} className="fc fc-sheet" aria-label={title} onCancel={close} onClick={e=>{if(e.target===ref.current)close();}}>
    <div><header><b>{title}</b><button aria-label="Close day" onClick={close}>×</button></header>{children}</div>
  </dialog>,document.body);
}

export default function FinancialCalendar(){
  const {state,go,addManualTransaction,showToast}=useApp();
  const {prefs:appearance,save:layout}=useAurora();
  const {data,map}=useEvidence();
  const [prefs,update]=useState(defaults),[ready,loaded]=useState(false);
  const [proof,loans]=useState([]),[pending,hold]=useState(true);
  const [current,tick]=useState(()=>dayKey(new Date()));
  const [focus,move]=useState(current),[selected,open]=useState(null);
  const [form,editing]=useState(false),[detail,inspect]=useState(null);
  const [busy,working]=useState(false),[error,warn]=useState('');
  const gesture=useRef({}),writes=useRef(Promise.resolve());
  useEffect(()=>{
    let active=true;
    Promise.all([getSetting(key,'{}'),reviewRows('emi.payment.'),reviewRows('local.review.')]).then(([raw,items,review])=>{
      if(!active)return;
      const value=JSON.parse(raw);
      if(value.entries&&!Array.isArray(value.entries))throw Error();
      update({...defaults,...value});loans(items);hold(review.some(r=>!r.action));loaded(true);
    }).catch(()=>warn('Could not load local plans. Reopen Calendar to retry.'));
    const timer=setInterval(()=>tick(dayKey(new Date())),30000);
    const touch=gesture.current;
    return ()=>{active=false;clearTimeout(touch.timer);clearInterval(timer);};
  },[]);
  const {unit,mode,scope,hidden}=prefs;
  const today=day(current);
  const pay=prefs.cycle?state.salaryDay:0;
  const {start,end}=period(day(focus),unit,pay);
  const from=dayKey(start),to=dayKey(end);
  const original=useMemo(()=>records(state.txns,state.categories),[state.txns,state.categories]);
  const payments=original.filter(e=>(scope==='All'||Boolean(e.t.business)===(scope==='Business'))&&!hidden.includes(e.kind));
  const planned=useMemo(()=>{
    try{return schedule(state,data?.plans||[],proof,prefs,day(current),day(from),day(to));}
    catch{return null;}
  },[state,data,proof,prefs,current,from,to]);
  const all=[...original,...(planned||[])];
  const filtered=[...payments,...(planned||[]).filter(e=>!hidden.includes(e.kind)&&(scope==='All'||Boolean(e.business)===(scope==='Business')))];
  const index=new Map();
  for(const e of filtered){
    if(!index.has(e.date))index.set(e.date,[]);
    index.get(e.date).push(e);
  }
  function info(date){
    const id=dayKey(date),events=index.get(id)||[];
    return {date,id,events,...aggregate(events)};
  }
  const days=dates(start,end).map(info);
  const shown=days.flatMap(d=>d.events);
  const sums=aggregate(shown);
  const elapsed=days.filter(d=>d.id<=current);
  const stats=summarise(elapsed);
  const previous=period(shift(start,-1),unit,pay);
  const last=dates(previous.start,previous.end).slice(0,elapsed.length).map(info);
  const change=summarise(elapsed.slice(0,last.length)).total-summarise(last).total;
  const highest=stats.peak?.spend||1;
  const old=selected?info(day(selected)):null;
  const until=selected||current;
  const first=dayKey(period(day(until),'Month',pay).start);
  const mtd=aggregate(payments.filter(e=>e.date>=first&&e.date<=until));
  const previousDay=period(shift(day(first),-1),'Month',pay);
  const count=dates(day(first),shift(day(until),1)).length;
  const recorded=prefs.snapshots[until];
  const priorSpend=summarise(dates(previousDay.start,previousDay.end).slice(0,count).map(info)).total;
  const insights=useMemo(()=>{
    try{return outlook(state);}catch{return null;}
  },[state]);
  const healthy=!!planned&&!!data&&!data.error;
  const unresolved=pending||state.captureQueue.length>0;
  const base=prefs.account?.date===current&&prefs.account.count===original.length&&prefs.account.cash===aggregate(original).cash?prefs.account.value:null;
  function balance(id){
    if(base===null||!healthy||day(id)>shift(today,365)||all.some(e=>!e.t&&e.cash===null&&e.date>=current&&e.date<=id))return null;
    return balanceAt(all,base,current,id);
  }
  const horizon=dayKey(shift(end,-1)),ending=balance(horizon);
  const ahead=days.filter(d=>d.id>=current);
  const daily=!unresolved&&ahead.length&&ahead[0].id===current&&ending!==null?Math.max(0,Math.floor((base-prefs.buffer-aggregate(all.filter(e=>!e.t&&e.date>=current&&e.date<=horizon)).due)/ahead.length)):null;
  const low=base!==null&&healthy?ahead.find(d=>{const n=balance(d.id);return n!==null&&n<prefs.buffer;}):null;
  const budgets=state.budgets.filter(b=>b.period===(pay?'cycle':'month')||(!pay&&!b.period));
  const limit=budgets.reduce((n,b)=>n+transactionPaise(b.limit||0),0);
  const used=original.filter(e=>e.date>=from&&e.date<to&&budgets.some(b=>b.cat===e.t.cat)).reduce((n,e)=>n+e.spend,0);
  const upcoming=shown.filter(e=>!e.t&&!e.done&&e.date>=current&&e.cash<0);
  function save(patch){
    const next={...prefs,...patch};
    update(next);
    writes.current=writes.current.then(()=>setSetting(key,JSON.stringify(next))).catch(()=>warn('Changes could not be saved. Check storage and retry.'));
    return writes.current;
  }
  function jump(n){
    select();move(dayKey(n<0?shift(start,-1):end));
  }
  function choose(id,add=false){
    select();inspect(null);warn('');editing(add);open(id);
  }
  function close(){open(null);editing(false);inspect(null);}
  async function add(type,label,raw,business){
    if(busy)return;
    working(true);warn('');
    try{
      if(!label)throw Error('Enter a description.');
      const amount=transactionPaise(raw);
      if(amount<0||(!amount&&!['Reminder','Note'].includes(type)))throw Error('Enter a positive amount.');
      if(type==='Income'||type==='Expense'){
        if(selected>current)throw Error('Choose a plan for future dates.');
        await addManualTransaction({merchant:label,type:type.toLowerCase(),amount:amount/100,business,occurredAt:selected===current?Date.now():+new Date(selected+'T12:00:00')});
      }else{
        const entry={id:crypto.randomUUID(),date:selected,label,kind:kinds[type],amount,business,cash:type==='Expected income'?amount:-amount};
        await save({entries:[...prefs.entries,entry]});
      }
      editing(false);
      if(hidden.length||scope!=='All')showToast('Saved. Check layers if hidden.');
    }catch(err){warn(err.message||'Could not save entry');}
    finally{working(false);}
  }
  function settings(e){
    e.preventDefault();
    try{
      const inputs=new FormData(e.currentTarget);
      const read=name=>{const p=transactionPaise(String(inputs.get(name)||0));if(p<0)throw Error();return p;};
      const snapshots={...prefs.snapshots};
      if(inputs.get('cash')){
        snapshots[current]={value:read('cash'),at:Date.now(),due:aggregate(all.filter(e=>!e.t&&e.date>=current&&e.date<dayKey(month(today,1)))).due};
      }else delete snapshots[current];
      save({snapshots,salary:read('salary'),buffer:read('buffer'),dayLimit:read('dayLimit'),account:inputs.get('cash')?{date:current,value:read('cash'),count:original.length,cash:aggregate(original).cash}:null});
      warn('');showToast('Calendar estimates updated');
    }catch{warn('Enter non-negative amounts with up to two decimal places.');}
  }
  if(state.privacy||state.locked)return <p>Turn off Hide balances and unlock the app to view Calendar.</p>;
  if(!ready)return <p>{error||'Loading calendar…'}</p>;
  const title=unit==='Year'?String(start.getFullYear()):unit==='Day'?full(start):unit==='Month'&&!pay?start.toLocaleDateString('en-IN',{month:'long',year:'numeric'}):short(start)+' – '+short(shift(end,-1))+' '+shift(end,-1).getFullYear();
  const pad=(start.getDay()+6)%7;
  function rows(d){
    return d.events.map((e,i)=>{
      const t=e.t;
      const label=t?displayName(merchantOf(t,map)):e.label;
      const notes=t?[e.category,t.upiInfo?.app||map.get(t.id)?.app,t.business?'Business':null,t.adjustment||e.kind,new Date(e.when).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'})]:[e.kind,e.done?'Done':e.cash===null?'Check evidence':e.estimate?'Estimated':e.id?'Personal plan':'Scheduled'];
      return <div key={t?.id||e.id||i} className="fc-record">
        <button className="fc-row" onClick={()=>{if(t){if(!selected)choose(d.id);inspect(detail===t.id?null:t.id);}else if(e.route){close();go(e.route);}else if(!selected)choose(d.id);}}>
          {t?<MerchantMark name={label}/>:<span className="fc-dot" aria-hidden="true"/>}
          <span><b>{label}</b><small>{[...new Set(notes.filter(Boolean))].join(' · ')}</small></span>
          {!!e.amount&&<strong className={e.kind==='Refunds'?'fc-gold':e.cash>0?'fc-in':e.t?'':'fc-gold'}>{(t?t.type==='income':e.cash>0)?'+':'−'}{money(e.amount)}</strong>}
        </button>
        {selected&&detail===t?.id&&t&&<PaymentDetails txn={t} evidence={data}/>}
        {selected&&e.id&&<div className="fc-inline">
          <button onClick={()=>save({entries:prefs.entries.map(v=>v.id===e.id?{...v,done:!v.done}:v)})}>{e.done?'Reopen':'Mark done'}</button>
          <button onClick={()=>{if(window.confirm('Remove this calendar entry?'))save({entries:prefs.entries.filter(v=>v.id!==e.id)});}}>Remove</button>
        </div>}
      </div>;
    });
  }

  function cell(d){
    const intensity=d.spend?Math.ceil(4*Math.sqrt(d.spend/highest)):0;
    const over=prefs.dayLimit>0&&d.spend>prefs.dayLimit;
    const incoming=d.income||d.refund||d.events.some(e=>e.t&&e.kind==='Refunds');
    const scheduled=d.events.some(e=>!e.t&&!e.done);
    const expected=d.events.reduce((n,e)=>!e.t&&!e.done&&e.cash>0?n+e.cash:n,0);
    const value=d.spend||d.income||d.due||expected||d.refund;
    const projected=unit==='Week'?balance(d.id):null;
    return <button key={d.id} className="fc-cell" data-level={mode==='Heatmap'?intensity:0} data-over={over}
      aria-label={full(d.date)+', spending '+money(d.spend)+', income '+money(d.income)+', '+d.events.length+' entries'}
      aria-current={d.id===current?'date':undefined}
      onPointerDown={()=>{
        clearTimeout(gesture.current.timer);
        gesture.current.timer=setTimeout(()=>{gesture.current.held=true;choose(d.id,true);},550);
      }}
      onContextMenu={e=>e.preventDefault()}
      onClick={e=>{if(e.detail&&(gesture.current.held||gesture.current.swiped))return;choose(d.id);}}>
      <b>{d.date.getDate()}</b>
      <span className={d.spend?'':d.income?'fc-in':'fc-gold'}>{value?(d.spend?'':d.income||expected&&!d.due?'+':'')+tiny(value):' '}</span>
      <i>{!!incoming&&<em className="fc-in"/>}{scheduled&&<em className="fc-gold"/>}{!!over&&<em className="fc-out"/>}</i>
      {projected!==null&&<small>{tiny(projected)}</small>}
    </button>;
  }
  return <div className="fc" data-density={appearance.density}>
    <Rail items={units} value={unit} label="Calendar range" onPick={u=>save({unit:u})}/>
    <div className="fc-nav">
      <button aria-label={'Previous '+unit.toLowerCase()} onClick={()=>jump(-1)}>‹</button>
      <b aria-live="polite">{title}</b>
      <button aria-label={'Next '+unit.toLowerCase()} onClick={()=>jump(1)}>›</button>
    </div>
    <section className="fc-summary">
      <Totals sums={sums}/>
      <small>Scheduled items are excluded.</small>
      {sums.refund>0&&<small>Net includes {money(sums.refund)} in unlinked refunds.</small>}
      {hidden.length+Number(scope!=='All')>0&&<small>Showing filtered records</small>}
    </section>
    <Rail items={modes} value={mode} label="Calendar layout" onPick={m=>save({mode:m})}/>
    <div className="fc-inline">
      <select aria-label="Calendar period" value={pay?'cycle':'month'} onChange={e=>save({cycle:e.target.value==='cycle',unit:'Month'})}>
        <option value="month">Calendar month</option><option disabled={!state.salaryDay} value="cycle">Salary cycle</option>
      </select>
      <details className="fc-layers">
        <summary>Layers{hidden.length?' · '+(layers.length-hidden.length):''}</summary>
        <div>
          <Rail label="Spending scope" items={['All','Personal','Business']} value={scope} onPick={v=>save({scope:v})}/>
          <div className="fc-checks">{layers.map(k=><label key={k}><input type="checkbox" checked={!hidden.includes(k)} onChange={()=>save({hidden:hidden.includes(k)?hidden.filter(x=>x!==k):[...hidden,k]})}/>{k}</label>)}</div>
          <button onClick={()=>save({hidden:[],scope:'All'})}>Show all</button>
          <Rail label="Calendar spacing" items={['Compact','Relaxed']} value={appearance.density} onPick={density=>layout({density})}/>
        </div>
      </details>
      <button className="fc-today" onClick={()=>{move(current);if(unit==='Year')save({unit:'Month'});}}>Today</button>
    </div>
    {error&&!selected&&<p role="alert">{error}</p>}
    <div className="fc-swipe" key={from+unit+mode}
      onPointerDownCapture={e=>{gesture.current.x=e.clientX;gesture.current.y=e.clientY;gesture.current.held=false;gesture.current.swiped=false;}}
      onPointerMove={e=>{const g=gesture.current;if(Math.abs(g.x-e.clientX)+Math.abs(g.y-e.clientY)>10)clearTimeout(g.timer);}}
      onPointerLeave={()=>clearTimeout(gesture.current.timer)}
      onPointerCancel={()=>clearTimeout(gesture.current.timer)}
      onPointerUpCapture={e=>{
        const g=gesture.current;clearTimeout(g.timer);
        const dx=e.clientX-g.x;
        if(!g.held&&Math.abs(dx)>64&&Math.abs(dx)>1.6*Math.abs(e.clientY-g.y)){
          g.swiped=true;jump(dx<0?1:-1);
        }
      }}>
      {mode==='Timeline'||unit==='Day'?<>
        {days.filter(d=>d.events.length||unit==='Day').map(d=><section key={d.id}>
          <button className="fc-date" onClick={()=>choose(d.id)}><b>{full(d.date)}</b><small>{d.spend?money(d.spend)+' spent':'View day'} ›</small></button>
          {rows(d)}
          {!d.events.length&&<button onClick={()=>choose(d.id,true)}>Add an entry</button>}
        </section>)}
        {!shown.length&&unit!=='Day'&&<p>No matching entries for this period.</p>}
      </>:unit==='Year'?<div className="fc-year">
        {Array.from({length:12},(_,i)=>{
          const date=month(start,i),list=days.filter(d=>d.date.getMonth()===i);
          return <button key={i} onClick={()=>{move(dayKey(date));save({unit:'Month',cycle:false});}}>
            <b>{date.toLocaleDateString('en-IN',{month:'short'})}</b>
            <span>{money(summarise(list).total)}</span>
            <span className="fc-mini">{list.map((d,j)=><i key={d.id} style={!j?{gridColumn:(date.getDay()+6)%7+1}:undefined} data-level={d.spend?Math.ceil(4*Math.sqrt(d.spend/highest)):0}/>)}</span>
          </button>;
        })}
      </div>:<>
        <div className="fc-grid">
          {['Mo','Tu','We','Th','Fr','Sa','Su'].map(w=><small key={w}>{w}</small>)}
          {Array.from({length:pad},(_,i)=><span key={i}/>)}
          {days.map(cell)}
        </div>
        <div className="fc-key"><span>Daily spend · ₹</span><span className="fc-in">● Received</span><span className="fc-gold">● Planned</span>{prefs.dayLimit>0&&<span className="fc-out">● Over limit</span>}</div>
        {mode==='Heatmap'&&<div className="fc-scale">Less {[0,1,2,3,4].map(i=><i key={i} data-level={i}/>)} More</div>}
        <small>Tap a date for details or hold to add. Figures are rounded. Income or plans appear on days without spending.</small>
        {unit==='Week'&&<small>Last line shows estimated closing funds when available.</small>}
      </>}
    </div>
    <button className="fc-main" onClick={()=>choose(current>=from&&current<to?current:from,true)}>＋ Add on {short(current>=from&&current<to?today:start)}</button>
    {!!upcoming.length&&<section className="fc-panel">
      <div className="fc-between"><b>Upcoming payments</b><strong className="fc-gold">{money(upcoming.reduce((n,e)=>n-e.cash,0))}</strong></div>
      {upcoming.slice(0,4).map((e,i)=><button key={i} className="fc-between" onClick={()=>choose(e.date)}><span>{short(day(e.date))} · {e.label}</span>{money(-e.cash)}</button>)}
      {upcoming.length>4&&<button onClick={()=>save({mode:'Timeline'})}>View all {upcoming.length} in timeline</button>}
    </section>}
    <section className="fc-panel">
      <b>Spending patterns</b>
      {!elapsed.length?<small>No elapsed days yet.</small>:<>
        <div className="fc-stats">
          <span>Daily average<b>{money(stats.average)}</b></span>
          <span>No recorded spend<b>{stats.zero} of {elapsed.length} days</b></span>
          <span>Weekday average<b>{money(stats.weekday)}</b></span>
          <span>Weekend average<b>{money(stats.weekend)}</b></span>
        </div>
        {stats.peak&&<button className="fc-between" onClick={()=>choose(stats.peak.id)}>Highest · {short(stats.peak.date)}<b>{money(stats.peak.spend)} ›</b></button>}
        <small>First {last.length} days vs previous {unit.toLowerCase()} · {change>0?'+':''}{money(change)} spending</small>
        {unit==='Month'&&<details><summary>Compare by week</summary>
          {Array.from({length:Math.ceil(last.length/7)},(_,i)=>{
            const a=i*7,b=Math.min(a+7,last.length);
            return <p key={a}>Days {a+1}–{b} · {money(summarise(elapsed.slice(a,b)).total)} vs {money(summarise(last.slice(a,b)).total)}</p>;
          })}
        </details>}
      </>}
      {unit==='Month'&&limit>0&&<div>Budgeted categories · {money(Math.abs(limit-used))} {used>limit?'over budget':'remaining'} across all records</div>}
      {current>=from&&current<to&&insights?.unusual.map((r,i)=><small key={i}>Unusual this month · {r.label} {money(r.amount)} vs typical {money(r.typical)}</small>)}
      <small>Net uses recorded income less spending plus unlinked refunds. Linked refunds reduce the original purchase. Transfers and card settlements are excluded from spending. Review uncertain matches before relying on totals.</small>
      <button onClick={()=>go('inbox')}>Review payment matches →</button>
    </section>

    <section className="fc-panel">
      <b>Cash outlook</b>
      {ending!==null&&current>=from&&current<to&&<small>Estimated net change by period end · {money(aggregate(all.filter(e=>e.t&&e.date>=from&&e.date<=current)).cash+ending-base)}</small>}
      {!healthy&&<small>Estimates paused. Check scheduled items and renewal data.</small>}
      {unresolved&&<small>Pending reviews are excluded. Daily allowance is paused until they are resolved.</small>}
      {base===null&&<small>Enter today’s cleared balance to estimate other dates.</small>}
      {ending!==null&&<div className="fc-between">Estimated close · {short(shift(end,-1))}<b>{money(ending)}</b></div>}
      {daily!==null&&<div className="fc-between">Daily allowance through {short(shift(end,-1))}<b>{money(daily)}</b></div>}
      {low&&<button className="fc-out" onClick={()=>choose(low.id)}>Below your buffer on {short(low.date)} ›</button>}
      <details>
        <summary>Balance and planning settings</summary>
        <form className="fc-form" key={current+String(base)} onSubmit={settings}>
          <label>Cleared balance today (₹)<input name="cash" inputMode="decimal" placeholder="Leave blank to turn off" defaultValue={base===null?'':base/100}/></label>
          <label>Reserve to protect (₹)<input name="buffer" inputMode="decimal" defaultValue={prefs.buffer/100}/></label>
          <label>Daily spending limit (₹)<input name="dayLimit" inputMode="decimal" defaultValue={prefs.dayLimit/100}/></label>
          {state.salaryDay?<label>Expected salary on payday (₹)<input name="salary" inputMode="decimal" defaultValue={prefs.salary/100}/></label>:<small>Set a salary day in Settings to enable salary cycles and expected pay.</small>}
          <button className="fc-main">Save estimates</button>
        </form>
      </details>
      <small>Saving a balance keeps a local snapshot for that day. Clear the field and save to remove today’s snapshot.</small>
      <small>All accounts and layers combined. Reconfirm cash after payments and each new day. Closing estimates include remaining plans and expected pay for up to 365 days. Allowance excludes future income and reserves unpaid commitments through period end. Unplanned purchases and overdue items are excluded.</small>
      <small>Personal plans, notes and calendar settings stay on this phone and are excluded from backups.</small>
      <button onClick={()=>go('payday')}>Check funds until payday →</button>
    </section>
    {old&&<Sheet title={full(old.date)} close={close}>
      <Totals sums={old}/>
      {recorded&&<div className="fc-stats">
        <span>Balance entered at {new Date(recorded.at).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'})}<b>{money(recorded.value)}</b></span>
        <span>Due by month end at that time<b>{money(recorded.due)}</b></span>
      </div>}
      {balance(old.id)!==null&&<div className="fc-between">Estimated {old.id<current?'past balance':'closing funds'}<b>{money(balance(old.id))}</b></div>}
      {old.id<=current&&<>
        <small>{pay?'Cycle':'Month'} through this day · {money(mtd.spend)} spent vs {money(priorSpend)} in the previous period.</small>
        {old.id<current&&<small>Past balances reverse recorded cash movements from today’s figure. Historical plans show their current status. Saved balance snapshots preserve the remaining scheduled total as entered.</small>}
      </>}
      {error&&<p role="alert">{error}</p>}
      <button className="fc-main" onClick={()=>editing(!form)}>{form?'Cancel':'＋ Add payment, plan or note'}</button>
      {form&&<EntryForm date={old.id} today={current} onSave={add} busy={busy}/>}
      {rows(old)}
      {!old.events.length&&!form&&<small>No matching entries on this day.</small>}
    </Sheet>}
  </div>;
}
