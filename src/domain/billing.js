export const categories=['Dairy','Groceries','Snacks','Personal care','Household','Health','Electronics','Other'];
export function breakdown(rows){
  const totals=new Map();
  for(const row of rows){
    if(!row.id||!row.linked||row.paise<=0||!row.products.length)continue;
    if(row.products.reduce((n,p)=>n+p.paise,0)!==row.paise)continue;
    for(const p of row.products)totals.set(p.category,(totals.get(p.category)||0)+p.paise);
  }
  return [...totals].sort((a,b)=>b[1]-a[1]);
}

// The first date is supplied by the receipt or derived from payment history.
// Keep the billing day through February and short months.
export function forecast(plans,now=Date.now(),windowDays=30){
  const end=new Date(now);
  end.setDate(end.getDate()+windowDays);
  const calendar=[];
  for(const plan of plans){
    if(!(plan.next>=now)||!plan.price)continue;
    const first=new Date(plan.next);
    for(let i=0;i<60;i++){
      const d=new Date(first);
      if(plan.cycle==='Weekly')d.setDate(first.getDate()+7*i);
      else if(plan.cycle==='Monthly'||plan.cycle==='Yearly'){
        d.setDate(1);
        d.setMonth(first.getMonth()+i*(plan.cycle==='Monthly'?1:12));
        const anchor=plan.anchor||first.getDate();
        d.setDate(Math.min(anchor,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));
      }else if(i)break;
      if(d>=end)break;
      calendar.push({name:plan.name,at:d.getTime(),price:plan.price,estimate:plan.estimated||i>0});
    }
  }
  return calendar.sort((a,b)=>a.at-b.at);
}

export function pairBills(bills,payments,choices){
  const decisions=new Map(choices.map(c=>[c.key.slice('bill.choice.'.length),c.id]));
  const proposals=[],links=new Map(),review=[];
  const byAmount=new Map();
  for(const p of payments){
    if(!byAmount.has(p.paise))byAmount.set(p.paise,[]);
    byAmount.get(p.paise).push(p);
  }
  for(const e of bills){
    if(e.pending||['Returned','Notice','Cancelled','Failed','Paused','Expired','Trial'].includes(e.status)||!e.paise)continue;
    const key=e.key;
    const pool=(byAmount.get(e.status==='Refund'?-e.paise:e.paise)||[]).filter(p=>
      (!e.ref||!p.ref||e.ref===p.ref)&&(!p.name||p.name==='Unidentified billing'||p.name===e.name));
    const exact=pool.filter(p=>e.ref&&p.ref===e.ref);
    const candidates=exact.length?exact:pool.filter(p=>Math.abs(p.at-e.at)<=3*86400000);
    const requested=decisions.get(key);
    const auto=e.cod||e.status==='Refund'?[]:candidates.filter(p=>p.name===e.name&&p.name!=='Unidentified billing'&&
      (e.source==='Receipt'&&e.order?new Date(p.at).toDateString()===new Date(e.at).toDateString():Math.abs(p.at-e.at)<900000));
    const hits=requested!=null?candidates.filter(p=>p.id===requested):exact.length?exact:auto;
    const mode=requested!=null?'Your selection':exact.length?'Same UPI reference':'Merchant, amount and time';
    review.push({event:e,candidates,requested});
    if(hits.length===1)proposals.push({id:hits[0].id,event:e,mode,rank:requested!=null?3:exact.length?2:1});
  }
  for(const {id,event,mode,rank} of proposals){
    const prior=links.get(id);
    if(!prior||prior.rank<rank)links.set(id,{event,mode,rank});
    else if(prior.rank===rank)links.set(id,{event:null,rank});
  }
  const used=new Set();
  for(const [id,pair] of links){
    if(!pair.event)links.delete(id);
    else used.add(pair.event);
  }
  return {links,review:review.filter(r=>!used.has(r.event)&&r.event.key).map(r=>({
    ...r,candidates:r.candidates.filter(p=>!links.has(p.id))
  }))};
}

export function shoppingStats(rows){
  const stores=new Map(),items=new Map();
  for(const row of rows){
    if(!row.id)continue;
    const store=stores.get(row.name)||{name:row.name,count:0,paid:0,credited:0};
    stores.set(row.name,store);
    if(row.paise<0){store.credited-=row.paise;continue;}
    store.count++;
    store.paid+=row.paise;
    if(!row.linked||row.products.reduce((sum,p)=>sum+p.paise,0)!==row.paise)continue;
    const seen=new Set();
    for(const p of row.products){
      if(!categories.includes(p.category)||p.paise<=0)continue;
      const key=p.label.trim().toLowerCase();
      const item=items.get(key)||{label:p.label,count:0,min:p.paise,max:p.paise};
      if(!seen.has(key))item.count++;
      seen.add(key);
      item.min=Math.min(item.min,p.paise);
      item.max=Math.max(item.max,p.paise);
      items.set(key,item);
    }
  }
  return {stores:[...stores.values()],repeats:[...items.values()].filter(i=>i.count>1).sort((a,b)=>b.count-a.count)};
}
