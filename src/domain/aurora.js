import {merchantDisplay,paymentTime} from './upi.js';
import {net} from './reconciliation.js';
import {transactionPaise} from './money.ts';
import {iso} from './planning.js';

export const shortcuts={
  purchases:['Shopping','box'],subscriptions:['Subscriptions','calendar'],payday:['Payday','cash'],calendar:['Calendar','calendar'],
  upi:['UPI','bank'],budgets:['Budgets','pie'],emi:['Loans','coin'],goals:['Goals','trendUp'],inbox:['Review','receipt'],reminders:['Bills','calendar'],stories:['Recap','forecast']
};
export const profiles=['Personal','Family','Office','Project','Reimbursable'];
export const blocks=['Shortcuts','Merchants','Quick add','Review'];
export const defaults={tools:Object.keys(shortcuts).slice(0,4),blocks,hidden:[],pins:[],archives:[],stars:[],tags:{},queries:[],start:'home',density:'Comfortable',size:'Standard',amoled:false};
export function preferences(value){
  const out={...defaults};
  if(!value||typeof value!=='object')return out;
  for(const k of ['stars','archives','pins','queries','hidden']){
    if(Array.isArray(value[k]))out[k]=value[k].filter(x=>typeof x==='string');
  }
  for(const [key,keys] of [['blocks',blocks],['tools',Object.keys(shortcuts)]]){
    if(Array.isArray(value[key])&&value[key].length===4&&new Set(value[key]).size===4&&value[key].every(v=>keys.includes(v)))out[key]=value[key];
  }
  if(value.tags&&typeof value.tags==='object')out.tags=Object.fromEntries(Object.entries(value.tags).filter(([,v])=>profiles.includes(v)));
  if(['transactions','home','insights'].includes(value.start))out.start=value.start;
  if(value.density==='Compact')out.density=value.density;
  if(value.size==='Large')out.size=value.size;
  out.amoled=value.amoled===true;
  return out;
}
export const flip=(list,key)=>list.includes(key)?list.filter(x=>x!==key):[key,...list];
export function evidenceMap(data){
  const map=new Map();
  for(const r of data?.orders||[])if(r.id)map.set(r.id,{...r,kind:'Shopping'});
  for(const p of data?.plans||[])for(const r of p.rows)if(r.id)map.set(r.id,{...r,name:p.name,kind:'Subscriptions'});
  return map;
}
export function merchantOf(t,map){
  return map.get(t.id)?.name||merchantDisplay(t.merchant)||'Unlabelled';
}
export function groupMerchants(rows,map,prefs,archived=false){
  const groups=new Map();
  const hidden=new Set(prefs.archives);
  for(const t of rows){
    const name=merchantOf(t,map),key=name.toLowerCase();
    if(hidden.has(key)!==archived)continue;
    const group=groups.get(key)||{name,key,latest:t,count:0,spent:0,received:0};
    if(paymentTime(t)>paymentTime(group.latest))group.latest=t;
    group.count++;
    group[t.type==='income'?'received':'spent']+=transactionPaise(net(t));
    groups.set(key,group);
  }
  const pinned=new Set(prefs.pins);
  return [...groups.values()].sort((a,b)=>Number(pinned.has(b.key))-Number(pinned.has(a.key))||paymentTime(b.latest)-paymentTime(a.latest));
}
export function matchActivity(rows,map,prefs,query='',scope='All',now=new Date(),categories=[]){
  const labels=new Map(categories.map(c=>[c.id,c.label]));
  let q=query.trim().toLowerCase();
  const last=/\blast month\b/.test(q),thisMonth=/\bthis month\b/.test(q);
  const above=q.match(/\b(above|over|below|under)\s*₹?\s*([\d,]+(?:\.\d{1,2})?)/);
  const weekday=q.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  const month=q.match(/\bin (january|february|march|april|may|june|july|august|september|october|november|december)\b/);
  const outflow=/\b(expenses?|money sent to)\b/.test(q);
  q=q.replace(above?.[0]||'','').replace(weekday?.[0]||'','').replace(month?.[0]||'','')
    .replace(/\b(last month|this month|transactions?|expenses?|payments?|purchases?|money sent to)\b/g,' ').trim();
  const terms=q.replace(/(\d),(?=\d)/g,'$1').replace(/₹/g,'').split(/\s+/).filter(Boolean);
  const target=new Date(now.getFullYear(),now.getMonth()-Number(last),1);
  const stars=new Set(prefs.stars);
  return rows.filter(t=>{
    const evidence=map.get(t.id),info=t.upiInfo||{};
    if(scope==='Starred'&&!stars.has(String(t.id)))return false;
    if(scope==='UPI'&&!t.upiInfo&&t.method!=='upi')return false;
    if(['Shopping','Subscriptions'].includes(scope)&&evidence?.kind!==scope)return false;
    if(scope==='Bills'&&!['emi','bills','utilities'].includes(t.cat)&&!evidence?.order)return false;
    if(profiles.includes(scope)&&(prefs.tags[t.id]||(t.business?'Office':'Personal'))!==scope)return false;
    if(outflow&&t.type!=='expense')return false;
    if(above){
      const n=Number(above[2].replaceAll(',',''));
      if(['above','over'].includes(above[1])?t.amount<=n:t.amount>=n)return false;
    }
    const d=new Date(paymentTime(t));
    if((last||thisMonth)&&(d.getMonth()!==target.getMonth()||d.getFullYear()!==target.getFullYear()))return false;
    if(weekday&&d.getDay()!==['sun','mon','tue','wed','thu','fri','sat'].indexOf(weekday[1].slice(0,3)))return false;
    if(month&&d.getMonth()!==['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(month[1].slice(0,3)))return false;
    if(!terms.length)return true;
    const hay=[t.merchant,t.account,t.note,t.amount,t.method,t.cat,labels.get(t.cat),iso(d),info.app,info.bank,info.ref,info.payee,info.vpa,evidence?.name,evidence?.order,...(evidence?.products||[]).map(p=>p.label)].join(' ').toLowerCase();
    return terms.every(word=>hay.includes(word));
  });
}
