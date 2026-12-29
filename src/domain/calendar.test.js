import test from 'node:test';
import assert from 'node:assert/strict';
import {period,dates,day,dayKey,month,aggregate,records,balanceAt,summarise} from './calendar.js';
test('calendar cycles clamp paydays without date drift',()=>{
 const d=day('2028-02-29');
 assert.equal(dayKey(month(d,0,31)),'2028-02-29');
 const c=period(d,'Month',32);
 assert.equal(dayKey(c.start),'2028-02-29');
 assert.equal(dayKey(c.end),'2028-03-31');
 assert.equal(dayKey(period(d,'Week').start),'2028-02-28');
 assert.equal(dates(period(d,'Year').start,period(d,'Year').end).length,366);
 assert.equal(dayKey(period(day('2026-12-04'),'Month',7).start),'2026-11-07');
});
test('linked refunds, duplicates, transfers and settlements are not double-counted',()=>{
 const expense={type:'expense',amount:100,merchant:'Cafe',created_at:+day('2026-12-15')};
 const rows=records([expense,{...expense,adjustment:'Duplicate'},{...expense,adjustment:'Transfer'},
 {...expense,amount:40,merchant:'Credit card payment'},{...expense,amount:35,adjustment:'Refund',netPaise:2000},
 {...expense,type:'income',amount:15,adjustment:'Refund',linkedTo:'x',netPaise:0},
 {...expense,type:'income',amount:30,merchant:'Refund'},{...expense,type:'income',amount:1000}],[]);
 const totals=aggregate(rows);
 assert.equal(totals.spend,12000);assert.equal(totals.income,100000);assert.equal(totals.net,91000);
 assert.equal(totals.cash,87000);
});
test('reverse only recorded payments, project only open plans, require a balance',()=>{
 const events=[{date:'2026-12-29',t:{},cash:-4500},{date:'2026-12-30',cash:-700},{date:'2026-12-31',cash:1000},{done:true,date:'2026-12-31',cash:-1000}];
 assert.equal(balanceAt(events,null,'2026-12-30','2026-12-31'),null);
 assert.equal(balanceAt(events,5000,'2026-12-30','2026-12-28'),9500);
 assert.equal(balanceAt(events,5000,'2026-12-30','2026-12-31'),5300);
 const stats=summarise([{date:day('2026-12-25'),spend:0},{date:day('2026-12-26'),spend:4300}]);
 assert.equal(stats.average,2150);assert.equal(stats.weekend,4300);assert.equal(stats.zero,1);
});
