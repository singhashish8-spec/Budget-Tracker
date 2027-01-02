import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {memoryKey} from './learned.js';
import {settings,learn,recall,merchant,movement,route,understand,compare,audit,reconcile,receipt,cashEntries,wallet,anomaly,forecast,ask,health} from './intelligence.js';
const cases=(name,rows,fn)=>{assert.ok(rows.length>=15);rows.forEach((row,i)=>test(name+' '+(i+1),()=>fn(...row)));};
const at=+new Date(2027,0,10,12),base={id:'a',source:'sms',merchant:'Corner Shop',type:'expense',amount:100,occurred_at:at,sms_address:'BANK'};
const debit='A/c XX1234 debited by Rs.100. Avl Bal INR 19,850.25';
const multi='A/c XX1234 debited INR 500 and INR 100. Bal Rs.900';
const next={...base,id:'b',occurred_at:at+1000};
cases('understanding',[
 [debit,100],['Avl. Bal. INR 19850 after debit of INR 500',500],['Credited INR 5,000.00 to A/c XX1234 Bal INR 5262.37',5000],
 ['Dr INR 100.00 - AU A/c X1234 UPI/DR/123456789012/Store Bal INR 262.37',100],
 ['Payment failed Rs.500'],['A/c XX1234 debited Avl Bal INR 1999'],['Paid ₹50 to Tea',50],['Rs 300 spent at shop',300],
 ['A/c XX1234 INR 500 debited. Bal INR 19850',500],['Rs 1200 credited',1200],['OTP for Rs.500 debited'],['AvlBal Rs.123'],
 ['A/c debited by 125.25. Avl Bal Rs.500',125.25],['2,500.00 INR debited from account',2500],['Rs 0 debited'],['Rs 1.12 debited',1.12]
],(s,n)=>assert.equal(understand(s).amount,n));
const ref={ref:'abc'},a={...base,...ref};
cases('sources',[
 [next,'Possible duplicate'],[{...next,ref:'ABC'},'Reference match'],[{...next,ref:'x'},'Unrelated'],
 [{...next,ref:'abc',amount:101},'Conflict'],[{...next,ref:'abc',type:'income'},'Conflict'],
 [{...next,merchant:'B'},'Unrelated'],[{...next,occurred_at:at+300001},'Unrelated'],
 [{...next,occurred_at:at-300000},'Possible duplicate'],[{...next,amount:99.99},'Unrelated'],
 [{...next,source:'csv',...ref},'Reference match'],[{...next,source:'notification',...ref},'Reference match'],
 [{...next,upiInfo:{ref:'ABC'}},'Reference match'],[base,'Unrelated'],[null,'Unrelated'],
 [{...next,type:'income'},'Unrelated'],[{...next,merchant:'CORNER SHOP'},'Possible duplicate']
],(b,result)=>assert.equal(compare(a,b),result));
cases('confidence',[[0,'Review'],[74,'Review'],[75,'Provisional'],[94,'Provisional'],[95,'Automatic'],[99,'Automatic'],
 [debit,96],[multi,60],['Rs 20 debited and credited',55],['OTP Rs.100',0],['Rs.50 debited',96],
 ['Failed payment ₹19',0],['Debited by 500. Bal Rs.600',80],['Rs.10 debited Rs.10',96],['₹50 credited',96],['Bal Rs.300',0]],
 (s,n)=>assert.equal(typeof s==='number'?route(s):understand(s).score,n));
const key=memoryKey(base),template=understand(multi,'BANK').template;
const rules=learn(learn([],'alias',key,'Cafe'),'slot',template,'1');
cases('corrections',[
 [multi,'BANK',100],[multi,'OTHER',500],[multi,'',500],[multi.replace('100','325'),'BANK',325],
 [multi.replace('500','300'),'BANK',100],[multi.replace('debited','credited'),'BANK',500],
 [multi.replace('and','plus'),'BANK',500],[multi,'BANK',500,[]],[multi,'BANK',500,learn(rules,'slot',template,'')],
 [multi,'BANK',500,learn(rules,'slot',template,'0')],[multi,'BANK',500,learn(rules,'slot',template,'7')],
 [multi,'BANK',100,settings(JSON.stringify(rules))],[multi,'bank',100],[multi.replace('XX1234','XX4444'),'BANK',100],
 [multi.replace('900','4,999'),'BANK',100],[debit,'BANK',100]
],(s,bank,n,r=rules)=>assert.equal(understand(s,bank,r).amount,n));
cases('audit',[
 [{},[debit],false],[{amount:19850.25},[debit],true],[{amount:1},[debit],true],[{type:'income'},[debit],true],
 [{amount:1,source:'manual'},[debit],false],[{amount:1,source:'csv'},[debit],false],[{amount:1,hasLinks:true},[debit],false],
 [{amount:1,adjustment:'Duplicate'},[debit],false],[{},[],false],[{},[multi],false],[{},['failed'],false],
 [{amount:2},[debit,debit],false],[{},['Rs 500 credited'],true],[{},['Rs 100.01 debited'],true],
 [{amount:99},[debit],false,learn([],'keep','a','9900 expense')],[{},['Rs 100 debited'],false]
],(t,b,expected,r)=>assert.equal(!!audit({...base,...t},b,r).patch,expected));
cases('offline',[
 ['[]',0],['{}',0],['null',0],['false',0],['not JSON',0],['[null]',0],['[{}]',0],['[1]',0],
 [JSON.stringify(rules),2],[JSON.stringify(learn(rules,'alias',key,'')),1],[JSON.stringify(learn(rules,'kind','x','Salary')),3],
 [JSON.stringify(learn(rules,'invalid','x','test')),2],[JSON.stringify(learn(rules,'keep','a','100')),3],
 [JSON.stringify(learn(rules,'alias',key,'New')),2],[JSON.stringify(learn(rules,'kind','','New')),2],
 [JSON.stringify(learn([],'alias','x','  ')),0]
],(raw,count)=>{assert.equal(settings(raw).length,count);assert.equal(health([base],{a:[debit]},settings(raw),[],[]).rows.length,1);});
test('offline engine has no network or tracking calls',()=>assert.doesNotMatch(readFileSync(new URL('./intelligence.js',import.meta.url),'utf8'),/fetch\(|XMLHttpRequest|WebSocket|sendBeacon/));
cases('movement',[
 ['ATM withdrawal','Cash withdrawal'],['Cash at ATM','Cash withdrawal'],['Credit card payment','Card settlement'],['CC bill','Card settlement'],
 ['SIP','Investment'],['Mutual fund','Investment'],['internal transfer','Own transfer'],['self-transfer','Own transfer'],
 ['Salary','Salary',true],['payroll','Salary',true],['refunded','Refund',true],['chargeback','Reversal',true],
 ['paid back','Repayment',true],['Store','Purchase'],['Store','Income',true],['refund','Purchase']
],(s,n,income)=>assert.equal(movement({...base,type:income?'income':'expense'},s),n));
const bal={...base,balance:100000,accountKey:'B'};
cases('accounts',[
 [{balance:90000},0],[{balance:80000},-10000],[{balance:100000},10000],[{balance:110000,type:'income'},0],
 [{balance:0,amount:1000},0],[{balance:89999,amount:100.01},0],[{balance:99999,amount:0.01},0],
 [{balance:1,accountKey:'A'}],[{balance:1,accountKey:''}],[{balance:null}],[{balance:1,adjustment:'Duplicate'}],
 [{balance:1,occurred_at:at}],[{balance:1,occurred_at:0}],[{balance:120000,type:'income'},10000],
 [{balance:100000,type:'income'},-10000],[{balance:95000,amount:50},0]
],(p,gap)=>assert.equal(reconcile([{...next,accountKey:'B',...p},bal])[0]?.gap,gap));
cases('merchants',[
 ['SWIGGY BANGALORE','Swiggy'],['bundl technologies','Swiggy'],['Zomato online','Zomato'],['amazon.in','Amazon'],
 ['AMZN SELLER SERVICES','Amazon'],['Amazon Seller Services','Amazon'],['Zepto Mumbai','Zepto'],['Zeptonic','Zeptonic'],
 ['Corner Shop','Cafe'],[' Corner  SHOP ','Cafe'],['Corner shop','Corner shop',{type:'income'}],['Corner Shop','Corner Shop',{vpa:'a@bank'}],
 ['Unknown','Unknown'],['Cash','Cash'],['Shop','Swiggy',{detectedMerchant:'Swiggy'}],['Shop','Shop']
],(s,n,p)=>assert.equal(merchant({...base,merchant:s,...p},rules),n));
cases('items',[
 [[],0,0],[[],100,100],[[1],1,0],[[100,200],300,0],[[100,-30],70,0],[[99,1],200,100],
 [[150],100,-50],[[0],0,0],[[125,125,10],260,0],[[null],10,10],[[1.5],10,10],[[100],undefined,null],
 [[100,200,-100],210,10],[[100,0],100,0],[[120,120,120],300,-60],[[19999,1],20000,0]
],(values,paise,gap)=>{
 const r=receipt({paise,products:values.map((v,i)=>({paise:v,category:i%2?'Fees':'Food'}))});
 assert.equal(r.gap,gap);assert.equal(r.lines.length,values.length);assert.equal(r.groups.reduce((s,g)=>s+g[1],0),r.total);
});
cases('cash',[
 ['120 breakfast and 50 parking',-17000],['₹15 tea',-1500],['Rs.100 dinner',-10000],['INR 2.40 bus',-240],
 ['1.01 chai;2 toast',-301],['3 tea\n4 milk',-700],['1 a AND 2 b',-300],['1000 lunch',-100000],
 ['0 coffee'],['-10 tea'],['tea'],[''],['1 tea and missing'],['3.145 tea'],['123'],['0.01 tea',-1]
],(s,n)=>{
 if(n==null)assert.throws(()=>cashEntries(s,at));
 else{const rows=cashEntries(s,at);assert.equal(wallet(rows),n);assert.equal(wallet([...rows,{...base,kind:'Cash withdrawal'}]),10000+n);}
});
const spike='Over 3× usual amount',burst='Four or more payments in an hour',rise='Recurring amount increased';
cases('anomalies',[
 [0,1000,''],[1,400,''],[2,400,''],[3,300,''],[3,301,spike],[4,301,spike],[5,299,''],
 [3,100,burst,500],[2,100,'',500],[4,100,burst,60000],[3,100,'',3600000],
 [1,120,rise,4000000,'EMI'],[1,90,'',4000000,'EMI'],[2,101,rise,4000000,'Subscription'],
 [1,100,'',500,'Renewal'],[3,501,spike,500,'Subscription']
],(count,amount,n,gap=4000000,note='')=>assert.equal(anomaly({...base,amount,note},Array.from({length:count},(_,i)=>({...base,occurred_at:at-gap*(count-i)}))),n));
cases('monthly forecast',[
 [1,310000],[10,31000],[31,10000],[20,15500],[10,32000,{},1000],[10,0,{kind:'Own transfer'}],
 [10,0,{kind:'Cash withdrawal'}],[10,0,{kind:'Duplicate'}],[10,0,{kind:'Card settlement'}],
 [10,10000,{kind:'Investment'}],[10,10000,{merchant:'rent'}],[10,15500,{netPaise:5000}],
 [10,-10000,{type:'income'}],[10,0,{occurred_at:+new Date(2026,11,31)}],[10,0,{occurred_at:+new Date(2027,1,1)}],
 [10,-10000,{type:'income',kind:'Refund'}]
],(day,out,patch,due)=>assert.equal(forecast([{...base,occurred_at:+new Date(2027,0,1),...patch}],new Date(2027,0,day,12),due).savings+out,0));
const ledger=[{...base,name:'Corner Shop',category:'Food',upiInfo:{app:'BHIM'},items:'chai'}, {...next,type:'income',merchant:'Salary',amount:500},
 {...base,id:'c',merchant:'Bus',amount:50,occurred_at:+new Date(2026,11,15)}];
cases('ask',[
 ['How much did I spend on food last month?',0,0],['spent on food',10000,0],['received this month',0,50000],
 ['through BHIM',10000,0],['weekends',10000,50000],['paid to Corner Shop',10000,0],['salary',0,50000],
 ['over ₹100',0,50000],['below 100',5000,0],['last month',5000,0],['chai',10000,0],
 ['all',15000,50000],['received last month',0,0],['BHIM above ₹500',0,0],['over 50 under 500',10000,0],
 ['bus',5000,0],['how much did I spend on food this month?',10000,0]
],(q,out,n)=>{const r=ask(ledger,q,new Date(at+10000));assert.deepEqual([r.spent,r.received],[out,n]);});
cases('health repair candidates',[
 [{...ref},'Reference match'],[{...ref,amount:150},'Conflict'],[{ref:'def'}],[{},'Possible duplicate'],
 [{merchant:'Other'}],[{hasLinks:true}],[{amount:100.01}],[{type:'income'}],[{occurred_at:at+360000}],
 [{source:'csv'},'Possible duplicate'],[{source:'notification',...ref},'Reference match'],[{upiInfo:{ref:'abc'}},'Reference match'],
 [{...ref,type:'income'},'Conflict'],[{...ref,hasLinks:true}],[{...ref,merchant:'Other'},'Reference match'],[{amount:1999}]
],(p,n)=>{
 const rows=[a,{...next,...p}],copy=structuredClone(rows);
 const result=health(rows,{a:[debit],b:[debit]},[],[],[]);
 assert.equal(result.pairs[0]?.result,n);assert.deepEqual(rows,copy);
});
cases('learning centre',[
 ['alias','Cafe'],['kind','Salary'],['slot','0'],['keep','100 expense'],['alias','Tea'],['alias','  Bus  '],
 ['kind','Own transfer'],['kind','Investment'],['slot','1'],['slot','2'],['keep','110 income'],['alias','नमस्ते'],
 ['kind','Repayment'],['kind','Reversal'],['alias','Test & Co.'],['kind','Cash withdrawal']
],(mode,v)=>{
 const before=learn([],mode,'a','old'),after=learn(before,mode,'a',v);
 assert.equal(recall(before,mode,'a'),'old');assert.equal(after.length,1);
 assert.equal(recall(settings(JSON.stringify(after)),mode,'a'),v.trim());
 assert.equal(recall(after,mode,'b'),undefined);assert.deepEqual(learn(after,mode,'a',''),[]);
});
test('zero balance and bank balance are distinguished',()=>{
 assert.equal(understand('Debited Rs 100. Bal Rs 0.00').balance,0);
 assert.equal(understand(debit).balance,1985025);
 assert.doesNotMatch(understand(debit).merchant,/Rs\.100/);
});
test('different account suffix blocks an amount repair',()=>{
 const result=audit({...base,amount:5,upiInfo:{masked:'9999'}},[debit]);
 assert.equal(result.warning,'Different account endings');assert.ok(!result.patch);
});
test('itemised order and payment conflict blocks automatic repair',()=>{
 const r=health([{...base,amount:1}],{a:[debit]},[],[{id:'a',paise:5000,products:[{label:'Milk',paise:5000}]}],[]);
 assert.equal(r.rows[0].check.warning,'Receipt and payment amounts differ');
 assert.equal(r.rows[0].check.patch,null);assert.equal(ask(r.rows,'milk').spent,100);
});
test('same reference with conflicting provider IDs is not a match',()=>{
 assert.equal(compare({...a,upiInfo:{transactionId:'OLD'}},{...next,...ref,upiInfo:{transactionId:'NEW'}}),'Conflict');
});
test('balance labels after the amount do not override a payment',()=>{
  const r=understand('INR 19,850 available balance. Debited INR 500');
  assert.equal(r.amount,500);assert.equal(r.balance,1985000);
  assert.equal(understand('INR 500 debited Bal INR 19,850').amount,500);
});
test('offline workflows operate with network access disabled',async t=>{
  let attempts=0;
  t.mock.method(globalThis,'fetch',()=>{attempts++;throw Error('offline');});
  const flows=[
    ()=>understand(debit).amount===100,
    ()=>compare(a,{...next,...ref})==='Reference match',
    ()=>understand(multi,'BANK').status==='Review',
    ()=>understand(multi,'BANK',rules).learned,
    ()=>audit({...base,amount:3},[debit]).patch.amount===100,
    ()=>settings(JSON.stringify(rules)).length===2,
    ()=>movement(base,'self transfer')==='Own transfer',
    ()=>reconcile([bal,{...next,accountKey:'B',balance:90000}])[0].gap===0,
    ()=>merchant(base,rules)==='Cafe',
    ()=>receipt({products:[{paise:5}]}).total===5,
    ()=>wallet(cashEntries('20 tea',at))===-2000,
    ()=>!!anomaly({...next,amount:500},[base,base,base]),
    ()=>forecast([base],new Date(at)).spent===10000,
    ()=>ask([base],'paid to Corner Shop').spent===10000,
    ()=>health([base],{a:[debit]},rules,[],[]).rows.length===1,
    ()=>learn(rules,'alias',key,'').length===1
  ];
  for(const [i,flow] of flows.entries())await t.test('device-only path '+(i+1),()=>assert.ok(flow()));
  assert.equal(attempts,0);
});
test('unrepresentable alerts never enter the posting queue',()=>{
  assert.equal(understand('Rs.1234567890123456 debited from A/c XX1234 towards TEST').unsupported,true);
  assert.equal(understand('Rs.321.45 debited from A/c XX1234 via UPI to SHOP Ref 512345678901').status,'Automatic');
});
