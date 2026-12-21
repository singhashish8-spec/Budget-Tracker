import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS, pendingMigrations } from './schema.js';
import { restoreBackup } from './restore.js';

function fixture(t, through = Infinity) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  for (const m of MIGRATIONS) if (m.version <= through) for (const stmt of m.statements) sql.exec(stmt);
  const connection = {
    query: (stmt, args = []) => ({ values: sql.prepare(stmt).all(...args) }),
    beginTransaction: () => sql.exec('BEGIN'),
    commitTransaction: () => sql.exec('COMMIT'),
    rollbackTransaction: () => sql.exec('ROLLBACK'),
    run(stmt, values, nested) {
      assert.equal(nested, false);
      sql.prepare(stmt).run(...values);
    },
  };
  return { sql, connection };
}

const row = { id: 'a', merchant: 'Test', amount: 123, type: 'expense', date: '1 Jan', created_at: 1 };
const backup = { app: 'Budget Tracker', backupVersion: 3, transactions: [row] };

test('legacy replay merges once and preserves local lock settings', async t => {
  const { sql, connection } = fixture(t);
  sql.exec("INSERT INTO settings VALUES ('appLock', '1')");
  for (let i = 0; i < 2; i++) await restoreBackup(connection, { ...backup, settings: [{key:'appLock', value:'0'}, {key:'rcsCaptureEnabled', value:'1'}, {key:'clipboardCaptureEnabled', value:'1'}] });
  assert.equal(sql.prepare('SELECT sum(amount) s FROM transactions').get().s, 123);
  assert.equal(sql.prepare("SELECT value FROM settings WHERE key='appLock'").get().value, '1');
  assert.equal(sql.prepare('SELECT count(*) n FROM settings').get().n, 1);
  assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
});

test('late constraint failure restores overwritten rows and removes partial inserts', async t => {
  const { sql, connection } = fixture(t);
  await restoreBackup(connection, backup);
  await assert.rejects(restoreBackup(connection, { ...backup, transactions: [
    { ...row, amount: 456 }, { ...row, id: 'b' }, { ...row, id: 'c', category_id: 'missing' },
  ] }), /FOREIGN KEY/);
  assert.equal(sql.prepare('SELECT sum(amount) s FROM transactions').get().s, 123);
  assert.equal(sql.isTransaction, false);
});

test('reject unknown versions and ambiguous rows before merging', async t => {
  const { connection } = fixture(t);
  for (const bad of [{ backupVersion: 999 }, { transactions: [row,row] }, { transactions: [{...row, amount:null}] }]) {
    await assert.rejects(restoreBackup(connection, {...backup, ...bad}), /Invalid/);
  }
});

test('schema 13 upgrade preserves rupees, rolls back interruption and accepts legacy writes', t => {
  const { sql } = fixture(t, 13);
  const add = id => sql.prepare("INSERT INTO transactions (id,merchant,date,amount,type,created_at) VALUES (?, 'Test','Jan',123,'expense',1)").run(id);
  add('before');
  const migrate = () => MIGRATIONS.find(m => m.version === 14).statements.forEach(stmt => sql.exec(stmt));
  sql.exec('BEGIN');
  migrate();
  sql.exec('ROLLBACK');
  migrate();
  add('after');
  const prior = sql.prepare("SELECT * FROM transactions WHERE id='before'").get();
  assert.equal(prior.amount, 123);
  assert.equal(prior.amount_paise, 12300);
  assert.equal(sql.prepare('SELECT count(*) n FROM transactions').get().n, 2);
});

test('version 4 restores exact amounts and rejects inconsistent data', async t => {
  const { sql, connection } = fixture(t);
  const data = { ...backup, backupVersion: 4, transactionUnit: 'INR_PAISA',
    transactions: [{ ...row, amount: 123.45, amount_paise: 12345 }] };
  for (let i = 0; i < 2; i++) await restoreBackup(connection, JSON.parse(JSON.stringify(data)));
  const result = sql.prepare('SELECT amount, amount_paise, typeof(amount_paise) unit FROM transactions').get();
  assert.deepEqual([result.amount, result.amount_paise, result.unit], [123.45, 12345, 'integer']);
  await assert.rejects(restoreBackup(connection, { ...data, transactionUnit: 'INR' }));
  data.transactions[0].amount_paise = 123;
  await assert.rejects(restoreBackup(connection, data));
  assert.equal(sql.prepare('SELECT sum(amount_paise) s FROM transactions').get().s, 12345);
});

async function platform(t) {
  const { registerHooks } = await import('node:module');
  // Only substitute the platform boundary. Run the production SQL and exporter.
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (name === './sqlite') return { shortCircuit: true, url:
        'data:text/javascript,export const getDb=()=>globalThis.testLedgerDb,persist=()=>{}' };
      if (name.startsWith('.') && !name.endsWith('.js') && !name.endsWith('.ts')) return next(name + '.js', context);
      return next(name, context);
    },
  });
  t.after(() => { hooks.deregister(); delete globalThis.testLedgerDb; });
  const repo = await import('./repo.js');
  const { gatherData, restoreFromFile } = await import('../services/backup.js');
  function fresh() {
    const { sql, connection } = fixture(t);
    globalThis.testLedgerDb = {
      ...connection,
      query: (stmt, args = []) => ({ values: sql.prepare(stmt).all(...args) }),
      run: (stmt, values, nested = false) => connection.run(stmt, values, nested),
    };
    return sql;
  }
  return { repo, gatherData, restoreFromFile, fresh };
}

test('real repository insert, edit, JSON export, fresh restore and replay', async t => {
  const { repo, gatherData, restoreFromFile, fresh } = await platform(t);
  const source = fresh();
  await repo.addTransaction({ ...row, amount: 123.45 });
  assert.equal(source.prepare('SELECT amount_paise p FROM transactions').get().p, 12345);
  await repo.updateTransaction('a', { amount: 0.09 });
  assert.equal(source.prepare('SELECT amount_paise p FROM transactions').get().p, 9);
  source.exec("INSERT INTO categories (id,label,mono,color) VALUES ('food','Food','FD','green')");
  await repo.upsertBudget('food', 123.45);
  await repo.setEnvelope('food', '2026-12', 12.34);
  const goal = await repo.addGoal({ label: 'Reserve', targetAmount: 10.01 });
  await repo.addToGoal(goal, 0.1);
  await repo.addToGoal(goal, 0.2);
  await repo.addEventBudget({ label: 'Trip', budgetAmount: 99.99, startsAt: 1, endsAt: 2 });
  const json = JSON.stringify(await gatherData());
  const destination = fresh();
  for (let n = 0; n < 2; n++) await restoreFromFile({ text: async () => json });
  assert.equal((await repo.listBudgets())[0].limit, 123.45);
  assert.equal((await repo.listEnvelopes())[0].assigned, 12.34);
  const [restored] = await repo.listGoals();
  assert.equal(restored.saved_amount, 0.3);
  assert.equal(restored.target_amount, 10.01);
  assert.equal((await repo.listEventBudgets())[0].budget_amount, 99.99);
  const txns = await repo.listTransactions();
  assert.equal(txns.length, 1);
  assert.equal(txns[0].amount, 0.09);
  assert.equal(destination.prepare('SELECT amount_paise p FROM transactions').get().p, 9);

  // Force a failure after the new half is inserted.
  destination.exec("CREATE TRIGGER stop_split BEFORE UPDATE ON transactions BEGIN SELECT RAISE(ABORT, 'stop'); END");
  await assert.rejects(repo.splitPostedTransaction('a', 9), /stop/);
  assert.equal((await repo.listTransactions()).length, 1);
  destination.exec('DROP TRIGGER stop_split');
  await repo.splitPostedTransaction('a', 9);
  await assert.rejects(repo.splitPostedTransaction('a', 9), /changed/);
  assert.deepEqual((await repo.listTransactions()).map(t => t.amount_paise).sort(), [4, 5]);
  await assert.rejects(repo.addTransactions([{ ...row, id: 'new' }, row]), /UNIQUE/);
  assert.equal((await repo.listTransactions()).length, 2);
  assert.equal(destination.prepare('SELECT SUM(amount_paise) total FROM transactions').get().total, 9);
});

test('cancellation during the final write rolls back before a retry', async t => {
  const { sql, connection } = fixture(t);
  const controller = new AbortController();
  const interrupted = { ...connection, run(...args) {
    connection.run(...args);
    controller.abort();
  } };
  await assert.rejects(restoreBackup(interrupted, backup, undefined, controller.signal), /restore-timeout/);
  assert.equal(sql.isTransaction, false);
  assert.equal(sql.prepare('SELECT count(*) n FROM transactions').get().n, 0);
  await restoreBackup(connection, backup);
  assert.equal(sql.prepare('SELECT count(*) n FROM transactions').get().n, 1);
});

test('migration planner distinguishes fresh, old, current, invalid and future databases', async t => {
  const { sql } = fixture(t, 0);
  const db = { query: stmt => ({ values: sql.prepare(stmt).all() }) };
  assert.equal((await pendingMigrations(db))[0].version, 1);
  sql.exec('CREATE TABLE transactions (id TEXT PRIMARY KEY)');
  await assert.rejects(pendingMigrations(db), /missing/);
  sql.exec("CREATE TABLE schema_meta (key TEXT, value TEXT); INSERT INTO schema_meta VALUES ('schema_version','13')");
  assert.equal((await pendingMigrations(db))[0].version, 14);
  sql.exec("UPDATE schema_meta SET value='14'");
  assert.deepEqual(await pendingMigrations(db), []);
  sql.exec("UPDATE schema_meta SET value='999'");
  await assert.rejects(pendingMigrations(db), /newer/);
  sql.exec("UPDATE schema_meta SET value='bad'");
  await assert.rejects(pendingMigrations(db), /invalid/);
  await assert.rejects(pendingMigrations({query() { throw new Error('disk error'); }}), /disk error/);
});

test('old backups cannot enable SMS capture or turn off device preferences', async t => {
  const { sql, connection } = fixture(t);
  const accounts = async sms => {
    await restoreBackup(connection, {...backup, settings: [{key: 'accounts', value: JSON.stringify({bank: true, sms})}]});
    return JSON.parse(sql.prepare("SELECT value FROM settings WHERE key='accounts'").get().value);
  };
  assert.deepEqual(await accounts(true), {bank: true, sms:false});
  sql.prepare("UPDATE settings SET value=? WHERE key='accounts'").run(JSON.stringify({sms:true}));
  assert.equal((await accounts(false)).sms, true);
});

test('18-month household reconciles through protected JSON and ZIP with attachment replay', async t => {
  const { repo, gatherData, restoreFromFile, fresh } = await platform(t);
  const { encodeSnapshot } = await import('../services/snapshot.js');
  const { protectBackup } = await import('../services/portable.js');
  const { buildReportHtml } = await import('../services/reportHtml.js');
  const { budgetRows, homeTotals, spendByCategory } = await import('../state/selectors.js');
  const { reconcile } = await import('../domain/ledger.ts');
  const { zipSync, strToU8 } = await import('fflate');
  const source = fresh();
  source.exec("INSERT INTO categories (id,label,mono,color) VALUES ('food','Food','FD','green')");
  await repo.upsertBudget('food',500.55);
  for (let i = 0; i < 18; i++) {
    const date = new Date(2025,6+i,10,12);
    const key = date.toISOString().slice(0,7);
    await repo.setEnvelope('food',key,500.55);
    for (const [suffix,amount,type] of [['a',123.45,'expense'],['b',0.10,'expense'],['c',0.20,'expense'],['d',1000,'income']]) {
      await repo.addTransaction({...row,id:key+suffix,occurredAt:+date,date:key+'-10',amount,type,cat:'food'});
    }
  }
  await repo.addGoal({label:'Reserve',targetAmount:200.01});
  const reminderId = await repo.addReminder({label:'Loan',amount:25.99,kind:'emi',termCount:18,dueDay:12});
  await repo.addNetWorthItem({kind:'liability',label:'Loan',amount:300.05});
  const warrantyId = await repo.addWarranty({product:'Sample',purchaseAt:1,warrantyMonths:24,
    txnId:'2025-07a',amount:123.45,reminderId});
  const data = 'data:application/pdf;base64,JVBERi0xLjQK';
  await repo.addWarrantyDocument({warrantyId,name:'sample.pdf',mime:'application/pdf',data});
  await repo.addWarrantyClaim({warrantyId,issue:'sample',cost:1.09});
  const snapshot = await encodeSnapshot(await gatherData());
  const password = 'synthetic only 23';
  const encrypted = await protectBackup(snapshot,password);
  const zip = zipSync({'backup-2026-12-17.json':strToU8(snapshot)});
  for (const file of [new File([encrypted],'protected.json'),new File([zip],'archive.zip')]) {
    const db = fresh();
    for (let n=0;n<2;n++) await restoreFromFile(file,password);
    const b = await gatherData();
    assert.equal(b.transactions.length,72);
    assert.equal(b.envelopes.length,18);
    assert.equal(b.reminders[0].amount,25.99);
    assert.equal(b.netWorthItems[0].amount,300.05);
    assert.equal(b.goals[0].target_amount,200.01);
    assert.equal(b.warranties[0].amount,123.45);
    assert.equal(b.warranties[0].txn_id,'2025-07a');
    assert.equal(b.warranties[0].reminder_id,reminderId);
    assert.equal(b.warrantyClaims[0].cost,1.09);
    assert.equal(b.warrantyDocuments.length,1);
    assert.equal(b.warrantyDocuments[0].warranty_id,warrantyId);
    assert.equal(b.warrantyDocuments[0].data,data);
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
    assert.equal(homeTotals(b.transactions).spend,2227.5);
    assert.equal(spendByCategory(b.transactions).food,2227.5);
    assert.equal(budgetRows(b.transactions,b.categories,b.budgets,{now:new Date(2026,11,17)})[0].spent,123.75);
    const journal = reconcile([{id:'bank',kind:'cash',opening:0}],b.transactions.map(x=>({
      id:x.id,account:'bank',amount:x.amount_paise,kind:x.type==='expense'?'purchase':'income'
    })));
    assert.equal(journal.cash,1577250);
    assert.equal(journal.expense,222750);
    assert.match(buildReportHtml(b.transactions,b.categories),/Spent <b>₹2,227\.5<\/b>/);
  }
});

test('a bank entry arriving during CSV review blocks the full batch until reviewed again', async t => {
  const { repo, fresh } = await platform(t);
  fresh();
  const { stageStatement } = await import('../services/csvImport.js');
  const sample = {...row,id:'csv',occurredAt:1700000000000,amount:12.34};
  const staged = stageStatement([{...sample,id:'first',amount:20},sample],[]);
  await repo.addTransaction({...sample,id:'bank',source:'sms'});
  await assert.rejects(repo.addTransactions(staged), {code:'CSV_CHANGED'});
  const saved = await repo.listTransactions();
  assert.equal(saved.length,1);
  const reviewed = stageStatement(staged,saved);
  assert.equal(reviewed[1].included,false);
  reviewed[1].included=true;
  await repo.addTransactions(reviewed);
  assert.equal((await repo.listTransactions()).length,3);
});

test('review post, merge, ignore, replay and undo preserve the original transaction',async t=>{
  const {repo,fresh,gatherData,restoreFromFile}=await platform(t);
  fresh();
  const item={...row,source:'sms',smsDate:1700000000000,rawSms:'sensitive'};
  await repo.enqueueReview([item,item]);
  const [pending]=await repo.reviewRows('local.review.');
  assert.equal(pending.rawSms,undefined);
  assert.equal((await repo.listTransactions()).length,0);
  await repo.decideReview(pending,'post');
  await assert.rejects(repo.decideReview(pending,'post'));
  const [saved]=await repo.listTransactions();
  assert.equal(saved.amount,123);
  await repo.decideReview(pending,'undo');
  assert.equal((await repo.listTransactions()).length,0);
  await repo.addTransaction({...row,id:'original'});
  await repo.decideReview(pending,'merge','original');
  await repo.decideReview(pending,'undo');
  await repo.decideReview(pending,'ignore');
  assert.equal((await repo.listTransactions()).length,1);
  await repo.setSetting('local.shop','private');
  await repo.setSetting('emi.payment.one',JSON.stringify({paise:12345,expected:12345,month:'2026-12',due:'2026-12-12',date:'2026-12-11',loan:'example',txn:'',closed:false}));
  const data=await gatherData();
  assert.ok(!data.settings.some(s=>s.key.startsWith('local.')));
  fresh();
  await restoreFromFile({text:async()=>JSON.stringify({...data,settings:[...data.settings,{key:'local.shop',value:'unsafe'}]})});
  assert.equal(await repo.getSetting('local.shop'),null);
  assert.equal((await repo.reviewRows('emi.payment.'))[0].paise,12345);
});

test('malformed early closure markers cannot enter via backup',async t=>{
  const {connection}=fixture(t);
  await assert.rejects(restoreBackup(connection,{...backup,settings:[{
    key:'emi.payment.bad',value:JSON.stringify({closed:true,loan:'sample',month:'2026-12'})
  }]}),/Invalid instalment/);
});

test('UPI SMS, notification and CSV link once, survive restore and keep distinct references',async t=>{
  const {repo,fresh,gatherData,restoreFromFile}=await platform(t);
  fresh();
  const entry={merchant:'Market',type:'expense',amount:450.25,occurredAt:1700000000000,source:'notification',app:'PhonePe',bank:'',ref:'123456789012'};
  await repo.addTransaction({...entry,source:'sms',date:'Nov',id:'sms1',smsAddress:'AX-HDFCBK'});
  await repo.addSmsLog({rawSms:'INR 450.25 debited via UPI Ref 123456789012',txnId:'sms1'});
  await assert.rejects(repo.applyUpi(entry),/already recorded/);
  await repo.applyUpi(entry,'sms1');
  await assert.rejects(repo.applyUpi({...entry,source:'csv'}),/already recorded/);
  await assert.rejects(repo.applyUpi({...entry,ref:'999999999999'},'sms1'),/Different/);
  await repo.applyUpi({...entry,ref:'999999999999'});
  const backup=await gatherData();
  fresh();
  await restoreFromFile({text:async()=>JSON.stringify(backup)});
  const labels=await repo.reviewRows('upi.label.');
  assert.equal(labels.find(l=>l.key==='upi.label.sms1').bank,'HDFC Bank');
  assert.equal((await repo.listTransactions()).length,2);
  await assert.rejects(repo.applyUpi(entry),/already recorded/);
});

test('native replay after commit cannot post twice, failed decisions can retry and receipts stay local', async t=>{
  const {repo,fresh,gatherData}=await platform(t);
  fresh();
  const payment={eventId:'event-1',merchant:'Market',type:'expense',amount:123.45,
    occurredAt:1700000000000,source:'notification',app:'PhonePe'};
  await assert.rejects(repo.applyUpi(payment,'missing'),/Check amount/);
  assert.equal((await repo.reviewRows('local.capture.')).length,0);
  await repo.applyUpi(payment);
  await assert.rejects(repo.applyUpi(payment),/UNIQUE/);
  await repo.skipAlert('event-2');
  assert.deepEqual(await repo.captureReceipts(['event-2','missing','event-2']),new Set(['local.capture.event-2']));
  assert.deepEqual(await repo.captureReceipts([]),new Set());
  await assert.rejects(repo.applyUpi({...payment,eventId:'event-2'}),/UNIQUE/);
  await repo.applyUpi({...payment,eventId:'event-3'});
  assert.equal((await repo.listTransactions()).length,2);
  assert.equal((await repo.reviewRows('local.capture.')).length,3);
  assert.equal((await gatherData()).settings.some(s=>s.key.startsWith('local.capture.')),false);
});

test('linked refund survives repeated merge and rejects an older conflicting ledger atomically',async t=>{
  const {connection,sql}=fixture(t);
  const debit={...row,amount:800.25,amount_paise:80025};
  const credit={...row,id:'b',type:'income',amount:150.15,amount_paise:15015};
  const link={kind:'refund',direction:'expense',original:'a',other:'b',gross:80025,amount:15015};
  const backup={app:'Budget Tracker',backupVersion:4,transactionUnit:'INR_PAISA',transactions:[debit,credit],settings:[{key:'reconcile.v1.b',value:JSON.stringify(link)}]};
  for(let i=0;i<2;i++)await restoreBackup(connection,backup);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM transactions').get().n,2);
  await assert.rejects(restoreBackup(connection,{...backup,transactions:[{...debit,amount:30,amount_paise:3000}],settings:[]}),/invalidate/);
  assert.equal(sql.prepare("SELECT amount_paise FROM transactions WHERE id='a'").get().amount_paise,80025);
});

test('repair old decimal and stale integer paise without changing rupees, twice',async t=>{
  const {connection,sql}=fixture(t);
  const {repairPaise}=await import('./paise.js');
  await restoreBackup(connection,{app:'Budget Tracker',transactions:[row,{...row,id:'b'}]});
  sql.exec("UPDATE transactions SET amount=0.29,amount_paise=NULL WHERE id='a';UPDATE transactions SET amount=234 WHERE id='b'");
  assert.equal(await repairPaise(connection),2);
  assert.equal(await repairPaise(connection),0);
  assert.deepEqual(sql.prepare('SELECT amount,amount_paise FROM transactions ORDER BY id').all().map(r=>[r.amount,r.amount_paise]),[[0.29,29],[234,23400]]);
});

test('ambiguous settings are rejected before writing and missing files counted',async t=>{
  const {sql,connection}=fixture(t);
  const pair={key:'currency',value:'INR'};
  await assert.rejects(restoreBackup(connection,{...backup,settings:[pair,pair]}),/duplicate setting/);
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM transactions').get().n,0);
  const result=await restoreBackup(connection,{...backup,warrantyDocuments:[{id:'empty'}]},()=>{});
  assert.equal(result.documentsSkipped,1);
});
