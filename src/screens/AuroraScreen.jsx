import FinancialCalendar from './FinancialCalendar';
import {modes} from '../domain/presentation';
import {PageHeader} from '../components/TopBar';
import {useState} from 'react';
import {Screen,Card} from '../components/ui';
import Amount from '../components/Amount';
import PaymentDetails from '../components/PaymentDetails';
import PlanningTools from './PlanningTools';
import {useApp} from '../state/useApp';
import {useAurora,useEvidence} from '../state/useAurora';
import {defaults,shortcuts,flip,groupMerchants,merchantOf,matchActivity} from '../domain/aurora';
import {billRow,homeTotals,warrantyList,inWindow} from '../state/selectors';
import {paymentTime} from '../domain/upi';
import {forecast} from '../domain/billing';
import {iso} from '../domain/planning';
import {fmt} from '../utils/currency';

function Customise(){
  const {prefs:p,save,undo}=useAurora();
  const {setThemeMode}=useApp();
  function move(i,j){
    const blocks=p.blocks.slice();
    blocks.splice(j,0,blocks.splice(i,1)[0]);
    save({blocks});
  }
  return <>
    <Card><b>Display mode</b>
      <div className="mode-rail">{Object.keys(modes).map(mode=><button key={mode} aria-pressed={p.mode===mode} onClick={()=>save({mode})}>{mode}</button>)}</div>
      <small className="au-hint">{modes[p.mode]}. Your custom card sizes take priority.</small>
    </Card>
    <Card><b>Home shortcuts</b>
      {p.tools.map((key,i)=><label key={i} className="au-actions">Slot {i+1}
        <select value={key} onChange={e=>save({tools:p.tools.map((v,j)=>j===i?e.target.value:v===e.target.value?key:v)})}>
          {Object.entries(shortcuts).map(([id,[name]])=><option key={id} value={id}>{name}</option>)}
        </select></label>)}
    </Card>
    <Card><b>Dashboard order</b>
      {p.blocks.map((name,i)=><div className="au-actions layout-block" key={name}><b>{name==='Merchants'?'Recent activity':name}</b>
        <select aria-label={name+' card size'} value={p.sizes[name]||'Medium'} onChange={e=>save({sizes:{...p.sizes,[name]:e.target.value}})}>
          {['Small','Medium','Large'].map(size=><option key={size}>{size}</option>)}
        </select>
        <button onClick={()=>save({hidden:flip(p.hidden,name)})}>{p.hidden.includes(name)?'Show':'Hide'}</button>
        <button aria-label={'Move '+name+' up'} disabled={!i} onClick={()=>move(i,i-1)}>↑</button>
        <button aria-label={'Move '+name+' down'} disabled={i===p.blocks.length-1} onClick={()=>move(i,i+1)}>↓</button>
      </div>)}
    </Card>
    <Card><b>Display on this device</b>
      {[['start','Open on',['home','transactions','insights']],['density','List density',['Compact','Relaxed']],['size','Merchant text',['Standard','Large']]].map(([key,label,options])=>
        <label className="au-actions" key={key}>{label}<select value={p[key]} onChange={e=>save({[key]:e.target.value})}>{options.map(v=><option key={v} value={v}>{v==='transactions'?'Activity':v}</option>)}</select></label>)}
      <label><input type="checkbox" checked={p.amoled} onChange={e=>{if(e.target.checked)setThemeMode('dark');save({amoled:e.target.checked});}}/> Black background in dark mode</label>
      <div className="au-actions">
        <button onClick={()=>save(Object.fromEntries(['mode','sizes','tools','blocks','hidden','density','size','amoled','start'].map(k=>[k,defaults[k]])))}>Reset layout</button>
        {undo&&<button onClick={undo}>Undo</button>}
      </div>
    </Card>
  </>;
}

function History(){
  const {state,openCategorySheet}=useApp();
  const {prefs,save}=useAurora();
  const {map,data}=useEvidence();
  const [query,search]=useState('');
  const [opened,expand]=useState(null);
  const key=state.merchantKey;
  const rows=state.txns.filter(t=>merchantOf(t,map).toLowerCase()===key).sort((a,b)=>paymentTime(b)-paymentTime(a));
  const archived=prefs.archives.includes(key);
  const [g]=groupMerchants(rows,map,prefs,archived);
  if(!g)return <p>{data?'No records for this merchant.':'Loading history…'}</p>;
  return <>
    <Card><h2>{g.name}</h2>
      <div>All-time spend <Amount>{fmt(g.spent/100)}</Amount></div>
      <div>Income <Amount>{fmt(g.received/100)}</Amount> · {g.count} {g.count===1?'record':'records'}</div>
      <div className="au-actions">
        <button onClick={()=>save({pins:flip(prefs.pins,key)})}>{prefs.pins.includes(key)?'Unpin':'Pin merchant'}</button>
        <button onClick={()=>save({archives:flip(prefs.archives,key)})}>{archived?'Unarchive':'Archive'}</button>
      </div>
      <small>Totals include adjustments. Archiving only hides the merchant from active lists.</small>
    </Card>
    <input className="au-btn" type="search" aria-label="Search merchant history" placeholder="Search this history" value={query} onChange={e=>search(e.target.value)}/>
    {data?.error&&<p>Linked receipts unavailable</p>}
    {matchActivity(rows,map,prefs,query,'All',new Date(),state.categories).map(t=>
      <Card key={t.id}>
        <button className="au-actions" aria-expanded={opened===t.id} onClick={()=>expand(opened===t.id?null:t.id)}>
          <span>{new Date(paymentTime(t)).toLocaleDateString('en-IN')} · {t.upiInfo?.app||t.method||t.source}</span>
          <Amount>{t.type==='income'?'+':'−'}{fmt(t.amount)}</Amount>
          <small>{t.adjustment||'View details'} ›</small>
        </button>
        {opened===t.id&&<>
          <PaymentDetails txn={t} evidence={data}/>
          {!state.privacy&&t.note&&<p>{t.note}</p>}
          <button className="au-btn" onClick={()=>openCategorySheet(t.id)}>Edit record</button>
        </>}
      </Card>)}
  </>;
}

function Month({recap}){
  const {state,go,openCategorySheet}=useApp();
  const {map,data}=useEvidence();
  const [start,select]=useState(()=>new Date(new Date().getFullYear(),new Date().getMonth(),1));
  const date=(offset,day=1)=>new Date(start.getFullYear(),start.getMonth()+offset,day);
  const end=date(1),rows=inWindow(state.txns,{start,end});
  const {spend,income}=homeTotals(rows,{start,end});
  const prior=homeTotals(state.txns,{start:date(-1),end:start}).spend;
  const top=groupMerchants(rows,map,defaults).filter(g=>g.spent).sort((a,b)=>b.spent-a.spent).slice(0,5);
  const events=rows.map(t=>({at:new Date(paymentTime(t)),label:merchantOf(t,map),t}));
  function add(at,label,route){
    if(at>=start&&at<end)events.push({at,label,route});
  }
  if(!recap){
    if(state.salaryDay)add(date(0,Math.min(date(1,0).getDate(),state.salaryDay)),'Payday · planned','payday');
    for(const r of state.reminders)if(!billRow(r,start).periodStatus)add(date(0,Math.min(date(1,0).getDate(),r.due_day||1)),r.label+' · scheduled bill','reminders');
    for(const w of warrantyList(state.warranties,state.txns))add(w.expireDate,w.product+' · warranty ends','warranty');
    const today=new Date().setHours(0,0,0,0);
    if(end>today)for(const r of forecast(data?.plans||[],today,Math.ceil((end-today)/86400000)))add(new Date(r.at),r.name+' · expected renewal','subscriptions');
  }
  events.sort((a,b)=>a.at-b.at);
  return <>
    <div className="au-actions"><button aria-label="Previous month" onClick={()=>select(date(-1))}>‹</button>
      <b>{start.toLocaleDateString('en-IN',{month:'long',year:'numeric'})}</b>
      <button aria-label="Next month" onClick={()=>select(date(1))}>›</button></div>
    <Card>Recorded spending <Amount>{fmt(spend)}</Amount>
      <small>Scheduled items are excluded.</small>
      {recap&&<>
        <div>Income <Amount>{fmt(income)}</Amount></div>
        <div>Previous month’s spending <Amount>{fmt(prior)}</Amount></div>
        <b>Top merchants by spend</b>
        {top.map(g=><div key={g.key}>{g.name} · <Amount>{fmt(g.spent/100)}</Amount></div>)}
      </>}
    </Card>
    {!recap&&data?.error&&<p>Renewal dates unavailable</p>}
    {!events.length&&<p>No entries this month</p>}
    {events.map(({at,label,t,route},i)=><div key={t?.id||i}>
      {(!i||iso(at)!==iso(events[i-1].at))&&<h4>{at.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'})}</h4>}
      <button className="au-btn au-actions" style={{width:'100%'}} onClick={()=>t?openCategorySheet(t.id):go(route)}>
        {label}{t&&<Amount>{t.type==='income'?'+':'−'}{fmt(t.amount)}</Amount>}
      </button>
    </div>)}
  </>;
}
export default function AuroraScreen(){
  const {state,goBack}=useApp();
  const route=state.screen;
  return <Screen className={route==='calendar'?'fc-scroll':undefined}>
    <PageHeader back={goBack} title={{merchant:'Merchant history',customise:'Customise Home',stories:'Monthly recap',calendar:'Calendar',payday:'Until payday',emi:'Loans'}[route]}/>
    {route==='customise'?<Customise/>:route==='merchant'?<History/>:route==='calendar'?<FinancialCalendar/>:route==='stories'?<Month recap/>:<PlanningTools section={route}/>}
  </Screen>;
}
