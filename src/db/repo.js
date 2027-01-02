import {settings as coachSettings,learn,storageKey} from '../domain/intelligence.js';
import {listFiles,saveFile,readFile,removeFiles} from './attachments.js';
import { prefix, reconcileRows, relationship, combine, compatible } from '../domain/reconciliation.js';
import { upiApps, upiHistory, upiRef } from '../domain/upi.js';
import { stageStatement } from '../services/csvImport.js';
import {memoryKey} from '../domain/learned.js';
import { atomic } from './atomic.js';
import { transactionPaise, exactRupees } from '../domain/money.ts';
import { restoreBackup } from './restore.js';
import { getDb, persist } from './sqlite';
import { newId } from '../utils/id';
import { logError } from '../services/errorLog';

// Thin data-access layer over the SQLite tables. Screens/state never touch
// getDb()/raw SQL directly — everything funnels through here so the storage
// backend (native SQLite vs. web jeep-sqlite) stays swappable.

export async function listCategories() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM categories ORDER BY sort_order ASC, label ASC`);
  return res.values ?? [];
}

export async function addCategory({ label, mono, color }) {
  const db = await getDb();
  const id = newId('cat');
  await db.run(
    `INSERT INTO categories (id, label, mono, color, is_builtin, sort_order) VALUES (?,?,?,?,0,999)`,
    [id, label, mono, color],
  );
  await persist();
  return id;
}

export async function listTransactions() {
  const db = await getDb();
  // Order by when the transaction actually happened — the date the user chose
  // for a hand-entered row, the SMS timestamp for an imported one — falling
  // back to when it was recorded, so backdated or re-imported entries land in
  // the right place rather than jumping to the top.
  const res = await db.query(`SELECT * FROM transactions ORDER BY COALESCE(occurred_at, sms_date, created_at) DESC`);
  const {rows}=await financialRows(db,res.values??[]);
  return rows;
}

async function financialRows(db,transactions) {
  const settings=(await db.query("SELECT key,value FROM settings WHERE key GLOB 'reconcile.v1.*' OR key GLOB 'upi.label.*'")).values??[];
  const labels=new Map(),links=[];
  for(const {key,value} of settings){
    if(key.startsWith(prefix)) links.push(JSON.parse(value));
    else labels.set(key.slice(10),JSON.parse(value));
  }
  const rows=transactions.map(t=>({...t,cat:t.category_id,amount_paise:transactionPaise(t.amount),upiInfo:labels.get(t.id)}));
  return {...reconcileRows(rows,links),links};
}

export async function reconcilePayment(kind, original, other) {
  await atomic(await getDb(),async db=>{
    const {rows,links,issues}=await financialRows(db,(await db.query('SELECT * FROM transactions')).values??[]);
    if(issues.length) throw Error('Remove stale links before reconciling.');
    const target=relationship(kind, original, other);
    const check=reconcileRows(rows,[...links,target]);
    if(check.issues.length) throw Error('Payment changed, already linked or exceeds the original amount.');
    await db.run('INSERT INTO settings(key,value) VALUES (?,?)',[prefix+other.id,JSON.stringify(target)]);
  });
  await persist();
}

export async function undoReconciliation(item) {
  await atomic(await getDb(),async db=>{
    const key=prefix+item.other;
    const current=(await db.query('SELECT value FROM settings WHERE key=?',[key])).values?.[0];
    if(!current || Object.entries(JSON.parse(current.value)).some(([k,v])=>item[k]!==v)) throw Error('Refresh before undoing this link.');
    await db.run('DELETE FROM settings WHERE key=?',[key]);
  });
  await persist();
}

async function ensureUnlinked(db,id){
  const links=(await db.query("SELECT value FROM settings WHERE key GLOB 'reconcile.v1.*'")).values??[];
  if(links.some(r=>{const l=JSON.parse(r.value);return l.original===id||l.other===id;}))
    throw Error('Undo the link in Review inbox before changing this payment.');
}

async function checkReference(db,item,link){
  const info=item.upiInfo;
  if(!info)return;
  const existing=(await db.query("SELECT t.id,s.value FROM transactions t LEFT JOIN settings s ON s.key='upi.label.'||t.id WHERE t.type=? AND (s.value IS NOT NULL OR t.id=?)",[item.type,link||''])).values??[];
  if(info.ref){
    if(existing.some(t=>t.id!==link && t.value && JSON.parse(t.value).ref===info.ref)) throw Error('Reference already recorded. Merge instead.');
    const raw=(await db.query('SELECT t.id,l.raw_sms FROM sms_log l JOIN transactions t ON t.id=l.txn_id WHERE t.type=? AND l.raw_sms LIKE ?',[item.type,'%'+info.ref+'%'])).values??[];
    if(raw.some(t=>t.id!==link&&upiRef(t.raw_sms)===info.ref))throw Error('Reference already recorded. Merge instead.');
  }
  if(link){
    const old=existing.find(t=>t.id===link)?.value;
    const raw=(await db.query('SELECT raw_sms FROM sms_log WHERE txn_id=?',[link])).values??[];
    const ref=raw.map(t=>upiRef(t.raw_sms)).find(Boolean)||'';
    return {old:old??null,value:JSON.stringify(combine(combine(JSON.parse(old||'{}'),{ref}),{...info,sources:[item.source]}))};
  }
}

async function insertTransactionRow(db, txn) {
  const signature=!txn.cat&&memoryKey(txn);
  const learned=signature?(await db.query('SELECT category_id FROM merchant_rules WHERE signature = ?',[signature])).values?.[0]?.category_id:null;
  const id = txn.id || newId('txn');
  await db.run(
    `INSERT INTO transactions (id, merchant, account, date, amount, amount_paise, category_id, type, source, created_at, note, sms_address, sms_date, method, occurred_at, warranty_months, business, gst_rate)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      txn.merchant,
      txn.account ?? null,
      txn.date,
      Math.abs(txn.amount),
      transactionPaise(Math.abs(txn.amount)),
      txn.cat ?? learned ?? null,
      txn.type === 'income' ? 'income' : 'expense',
      txn.source ?? 'manual',
      Date.now(),
      txn.note ?? null,
      txn.smsAddress ?? null,
      txn.smsDate ?? null,
      txn.method ?? null,
      txn.occurredAt ?? txn.smsDate ?? null,
      txn.warranty_months ? Math.round(Number(txn.warranty_months)) : null,
      txn.business ? 1 : 0,
      txn.gst_rate == null || txn.gst_rate === '' ? null : Math.round(Number(txn.gst_rate)),
    ],
  );
  return id;
}

// Write SMS evidence with the payment. A failed insert must not leave a
// payment without its duplicate protection on the next scan.
export async function addSmsPayment(txn,bodies) {
  const id=await atomic(await getDb(),async db=>{
    if(txn.upiInfo)await checkReference(db,txn);
    const key=await insertTransactionRow(db,txn.upiInfo?{...txn,method:'upi'}:txn);
    if(txn.upiInfo)await db.run('INSERT INTO settings(key,value) VALUES (?,?)',['upi.label.'+key,JSON.stringify(txn.upiInfo)]);
    for(const body of bodies)await db.run('INSERT INTO sms_log (id,raw_sms,txn_id,created_at) VALUES (?,?,?,?)',[newId('sms'),body,key,Date.now()]);
    return key;
  });
  await persist();
  return id;
}

export async function addTransaction(txn) {
  const db = await getDb();
  const id = txn.upiInfo ? await atomic(db,async conn=>{
    await checkReference(conn,txn);
    const key=await insertTransactionRow(conn,{...txn,method:'upi'});
    await conn.run('INSERT INTO settings(key,value) VALUES (?,?)',['upi.label.'+key,JSON.stringify(txn.upiInfo)]);
    return key;
  }) : await insertTransactionRow(db, txn);
  await persist();
  return id;
}

// Bulk-delete transactions by id (used by the duplicate cleanup). Orphaned
// sms_log rows are left in place — their bodies still serve de-dup.
// Delete many transactions at once. Batches into `IN (...)` statements so a
// 500-row cleanup is a couple of database round-trips instead of 500 — the old
// one-await-per-row version was slow enough on a phone to look frozen. `onProgress`
// (optional) is called with the running deleted-count so the UI can show a bar.
export async function deleteTransactions(ids, onProgress) {
  if (!ids || !ids.length) return 0;
  const db = await getDb();
  const CHUNK = 200; // well under SQLite's ~999 bound-variable limit
  let done = 0;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK);
    const placeholders = slice.map(() => '?').join(',');
    // sms_log.txn_id has a foreign key to transactions(id) — deleting a row a
    // message still points at throws "FOREIGN KEY constraint failed" (code 787).
    // Detach the messages first (keep the body as de-dup memory so they can't be
    // re-imported), then the delete is safe.
    await db.run(`UPDATE sms_log SET txn_id = NULL WHERE txn_id IN (${placeholders})`, slice);
    await atomic(db,async conn=>{
      const attached=await conn.query("SELECT 1 FROM settings WHERE key GLOB 'local.receipt.*' LIMIT 1");
      if(attached.values.length)for(const id of slice)await removeFiles(conn,id);
      await conn.run(`DELETE FROM transactions WHERE id IN (${placeholders})`,slice);
    });
    done += slice.length;
    onProgress?.(done, ids.length);
  }
  await persist();
  return ids.length;
}

export async function setTransactionNote(id, note) {
  const db = await getDb();
  await db.run(`UPDATE transactions SET note = ? WHERE id = ?`, [note || null, id]);
  await persist();
}

// Edit an existing transaction. Only the fields present in `patch` change, so
// callers can update one thing without having to resend the whole row.
// `source` is deliberately not editable — it records where the row came from.
const EDITABLE_TXN_FIELDS = {
  merchant: (v) => String(v),
  amount: (v) => Math.abs(v),
  type: (v) => (v === 'income' ? 'income' : 'expense'),
  method: (v) => (v == null ? null : String(v)),
  business: (v) => (v ? 1 : 0),
  gst_rate: (v) => (v == null || v === '' ? null : Math.round(Number(v))),
  note: (v) => (v ? String(v) : null),
  date: (v) => String(v),
  occurred_at: (v) => (v == null ? null : Number(v)),
  category_id: (v) => (v == null ? null : String(v)),
  warranty_months: (v) => (v == null ? null : Math.round(Number(v))),
};

export async function updateTransaction(id, patch) {
  const sets = [];
  const values = [];
  for (const [key, coerce] of Object.entries(EDITABLE_TXN_FIELDS)) {
    if (patch[key] === undefined) continue;
    if (key === 'amount') {
      sets.push('amount_paise = ?');
      values.push(transactionPaise(coerce(patch[key])));
    }
    sets.push(`${key} = ?`);
    values.push(coerce(patch[key]));
  }
  if (!sets.length) return;
  const db = await getDb();
  if (patch.amount!==undefined||patch.type!==undefined) await ensureUnlinked(db,id);
  await db.run(`UPDATE transactions SET ${sets.join(', ')} WHERE id = ?`, [...values, id]);
  await persist();
}

export async function deleteTransaction(id) {
  const db = await getDb();
  await ensureUnlinked(db,id);
  // Detach any stored SMS rows first (keep the body as de-dup memory) so the
  // foreign key from sms_log.txn_id doesn't block the delete — see code 787.
  await db.run(`UPDATE sms_log SET txn_id = NULL WHERE txn_id = ?`, [id]);
  await atomic(db,async conn=>{
    await conn.run("DELETE FROM settings WHERE key=?",['upi.label.'+id]);
    await removeFiles(conn,id);
    await conn.run('DELETE FROM transactions WHERE id=?',[id]);
  });
  await persist();
}

export async function addTransactions(txns, onProgress) {
  await atomic(await getDb(), async db => {
    const statement = txns.filter(t => t.source === 'csv');
    if (statement.length) {
      const result = await db.query('SELECT id, occurred_at, sms_date, created_at, type, amount FROM transactions');
      const current = result.values ?? [];
      const refreshed = stageStatement(statement, current);
      if (refreshed.some((row, i) => row.reviewedMatches !== statement[i].reviewedMatches)) {
        throw Object.assign(new Error('Statement matches changed'), { code: 'CSV_CHANGED', current });
      }
    }
    let done = 0;
    for (const t of txns) {
      if(t.upiInfo?.ref){
        await checkReference(db,t);
        const id=await insertTransactionRow(db,{...t,method:'upi'});
        await db.run('INSERT INTO settings(key,value) VALUES (?,?)',['upi.label.'+id,JSON.stringify(t.upiInfo)]);
      }else await insertTransactionRow(db, t);
      onProgress?.(++done, txns.length);
    }
  });
  await persist();
}

// Read the original inside the write transaction. A stale double tap cannot
// split the same posted amount twice. Odd paise stay with the original.
export async function splitPostedTransaction(id, expectedPaise) {
  await atomic(await getDb(), async db => {
    const result = await db.query('SELECT * FROM transactions WHERE id = ?', [id]);
    await ensureUnlinked(db,id);
    const original = result.values?.[0];
    if (!original || transactionPaise(original.amount) !== expectedPaise || expectedPaise < 2) {
      throw new Error('Transaction changed. Refresh before splitting.');
    }
    const half = Math.floor(expectedPaise / 2);
    const rest = expectedPaise - half;
    await insertTransactionRow(db, {
      ...original, merchant: original.merchant + ' (Split)', id: undefined,
      amount: half / 100, cat: original.category_id, source: 'manual',
      note: 'Split from original transaction',
      occurredAt: original.occurred_at ?? original.sms_date ?? original.created_at,
    });
    await db.run('UPDATE transactions SET amount = ?, amount_paise = ? WHERE id = ?', [rest / 100, rest, id]);
  });
  await persist();
}

export async function assignCategory(ids,category,signature){
  await atomic(await getDb(),async db=>{
    for(const id of ids)await db.run('UPDATE transactions SET category_id = ? WHERE id = ?',[category,id]);
    if(signature)await db.run('INSERT INTO merchant_rules (signature, category_id) VALUES (?,?) ON CONFLICT(signature) DO UPDATE SET category_id = excluded.category_id',[signature,category]);
  });
  await persist();
}

export async function setTransactionCategory(id, categoryId) {
  const db = await getDb();
  await db.run(`UPDATE transactions SET category_id = ? WHERE id = ?`, [categoryId, id]);
  await persist();
}

export async function listBudgets() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM budgets`);
  return (res.values ?? []).map((b) => ({
    cat: b.category_id,
    limit: b.monthly_limit,
    // Rows created before periods existed have no value here and fall back to
    // the calendar month, which is how they already behaved.
    period: b.period || 'month',
    startsAt: b.starts_at ?? null,
    endsAt: b.ends_at ?? null,
  }));
}

export async function upsertBudget(categoryId, monthlyLimit, { period = 'month', startsAt = null, endsAt = null } = {}) {
  const db = await getDb();
  await db.run(
    `INSERT INTO budgets (category_id, monthly_limit, period, starts_at, ends_at) VALUES (?,?,?,?,?)
     ON CONFLICT(category_id) DO UPDATE SET
       monthly_limit = excluded.monthly_limit,
       period = excluded.period,
       starts_at = excluded.starts_at,
       ends_at = excluded.ends_at`,
    [categoryId, exactRupees(monthlyLimit), period, startsAt, endsAt],
  );
  await persist();
}

export async function deleteBudget(categoryId) {
  const db = await getDb();
  await db.run(`DELETE FROM budgets WHERE category_id = ?`, [categoryId]);
  await persist();
}

export async function getSetting(key, fallback = null) {
  const db = await getDb();
  const res = await db.query(`SELECT value FROM settings WHERE key = ?`, [key]);
  const row = res.values?.[0];
  return row ? row.value : fallback;
}

export async function setSetting(key, value) {
  const db = await getDb();
  await db.run(
    `INSERT INTO settings (key, value) VALUES (?,?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, String(value)],
  );
  await persist();
}

// All settings rows, for backup. Excludes the app-lock preference so a restore
// can never lock the user out on a device whose biometrics aren't set up.
export async function listSettingsForBackup() {
  const db = await getDb();
  const res = await db.query(`SELECT key, value FROM settings WHERE key NOT GLOB 'local.*' AND (key NOT GLOB 'upi.label.*' OR substr(key,11) IN (SELECT id FROM transactions)) AND key NOT IN ('appLock', 'rcsCaptureEnabled', 'clipboardCaptureEnabled')`);
  return res.values ?? [];
}

// ── reminders (bills) ──

export async function listReminders() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM reminders ORDER BY due_day ASC`);
  return res.values ?? [];
}

export async function addReminder({ label, amount, dueDay, kind = null, cadence = null, termCount = null, startAt = null }) {
  const db = await getDb();
  const id = newId('rem');
  await db.run(
    `INSERT INTO reminders (id, label, amount, due_day, paid_for, created_at, kind, cadence, term_count, start_at) VALUES (?,?,?,?,NULL,?,?,?,?,?)`,
    [id, label, exactRupees(amount), dueDay, Date.now(), kind, cadence, termCount ? Math.round(termCount) : null, startAt ? Math.round(startAt) : null],
  );
  await persist();
  return id;
}

// Partial update over an allowlist of columns, so callers can patch just the
// fields they changed (e.g. only the type) without clobbering the rest.
export async function updateReminder(id, patch) {
  const cols = {
    label: (v) => String(v),
    amount: exactRupees,
    dueDay: (v) => Math.round(v),
    kind: (v) => (v == null ? null : String(v)),
    cadence: (v) => (v == null ? null : String(v)),
    termCount: (v) => (v == null ? null : Math.round(v)),
    startAt: (v) => (v == null ? null : Math.round(v)),
  };
  const dbCol = { label: 'label', amount: 'amount', dueDay: 'due_day', kind: 'kind', cadence: 'cadence', termCount: 'term_count', startAt: 'start_at' };
  const sets = [];
  const values = [];
  for (const [key, cast] of Object.entries(cols)) {
    if (patch[key] !== undefined) {
      sets.push(`${dbCol[key]} = ?`);
      values.push(cast(patch[key]));
    }
  }
  if (!sets.length) return;
  const db = await getDb();
  await db.run(`UPDATE reminders SET ${sets.join(', ')} WHERE id = ?`, [...values, id]);
  await persist();
}

export async function setReminderPaid(id, paidFor) {
  const db = await getDb();
  await db.run(`UPDATE reminders SET paid_for = ? WHERE id = ?`, [paidFor, id]);
  await persist();
}

export async function deleteReminder(id) {
  const db = await getDb();
  await db.run(`DELETE FROM reminders WHERE id = ?`, [id]);
  await persist();
}

// ── savings goals ──

export async function listGoals() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM goals ORDER BY created_at ASC`);
  return res.values ?? [];
}

export async function addGoal({ label, targetAmount, targetDate = null }) {
  const db = await getDb();
  const id = newId('goal');
  await db.run(
    `INSERT INTO goals (id, label, target_amount, saved_amount, created_at, target_date) VALUES (?,?,?,0,?,?)`,
    [id, label, exactRupees(targetAmount), Date.now(), targetDate ? Math.round(targetDate) : null],
  );
  await persist();
  return id;
}

export async function addToGoal(id, amount) {
  const db = await getDb();
  await db.run(`UPDATE goals SET saved_amount = (CAST(ROUND(saved_amount * 100) AS INTEGER) + ?) / 100.0 WHERE id = ?`, [transactionPaise(amount), id]);
  await persist();
}

// Rename a goal, change its target, or correct the amount saved (the running
// total was previously add-only, so a mistyped contribution was permanent).
export async function updateGoal(id, { label, targetAmount, savedAmount, targetDate }) {
  const sets = [];
  const values = [];
  if (label !== undefined) {
    sets.push('label = ?');
    values.push(String(label));
  }
  if (targetAmount !== undefined) {
    sets.push('target_amount = ?');
    values.push(exactRupees(targetAmount));
  }
  if (savedAmount !== undefined) {
    sets.push('saved_amount = ?');
    values.push(Math.max(0, exactRupees(savedAmount)));
  }
  // Passing null clears the deadline; a number sets it.
  if (targetDate !== undefined) {
    sets.push('target_date = ?');
    values.push(targetDate === null ? null : Math.round(targetDate));
  }
  if (!sets.length) return;
  const db = await getDb();
  await db.run(`UPDATE goals SET ${sets.join(', ')} WHERE id = ?`, [...values, id]);
  await persist();
}

export async function deleteGoal(id) {
  const db = await getDb();
  await db.run(`DELETE FROM goals WHERE id = ?`, [id]);
  await persist();
}

// ── net worth (assets / liabilities) ──

export async function listNetWorthItems() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM net_worth_items ORDER BY created_at ASC`);
  return res.values ?? [];
}

export async function addNetWorthItem({ kind, label, amount, category = null, quantity = null, unit = null }) {
  const db = await getDb();
  const id = newId('nw');
  await db.run(
    `INSERT INTO net_worth_items (id, kind, label, amount, created_at, category, quantity, unit) VALUES (?,?,?,?,?,?,?,?)`,
    [id, kind, label, exactRupees(amount), Date.now(), category, quantity == null || quantity === '' ? null : Number(quantity), unit],
  );
  await persist();
  return id;
}

export async function deleteNetWorthItem(id) {
  const db = await getDb();
  await db.run(`DELETE FROM net_worth_items WHERE id = ?`, [id]);
  await persist();
}

// ── warranties ──

export async function listWarranties() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM warranties ORDER BY purchase_at DESC`);
  return res.values ?? [];
}

const WARRANTY_FIELDS = {
  product: (v) => String(v),
  brand: (v) => (v == null || v === '' ? null : String(v)),
  amount: (v) => (v == null || v === '' ? null : exactRupees(v)),
  purchaseAt: (v) => Math.round(Number(v)),
  warrantyMonths: (v) => Math.round(Number(v)),
  extendedMonths: (v) => (v == null || v === '' ? null : Math.round(Number(v))),
  store: (v) => (v == null || v === '' ? null : String(v)),
  serial: (v) => (v == null || v === '' ? null : String(v)),
  photo: (v) => (v == null || v === '' ? null : String(v)),
  txnId: (v) => (v == null || v === '' ? null : String(v)),
  reminderId: (v) => (v == null || v === '' ? null : String(v)),
  note: (v) => (v == null || v === '' ? null : String(v)),
};
const WARRANTY_COL = {
  product: 'product', brand: 'brand', amount: 'amount', purchaseAt: 'purchase_at',
  warrantyMonths: 'warranty_months', extendedMonths: 'extended_months', store: 'store',
  serial: 'serial', photo: 'photo', txnId: 'txn_id', reminderId: 'reminder_id', note: 'note',
};

export async function addWarranty(input) {
  const db = await getDb();
  const id = newId('war');
  await db.run(
    `INSERT INTO warranties (id, product, brand, amount, purchase_at, warranty_months, extended_months, store, serial, photo, txn_id, reminder_id, note, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      WARRANTY_FIELDS.product(input.product),
      WARRANTY_FIELDS.brand(input.brand),
      WARRANTY_FIELDS.amount(input.amount),
      WARRANTY_FIELDS.purchaseAt(input.purchaseAt),
      WARRANTY_FIELDS.warrantyMonths(input.warrantyMonths),
      WARRANTY_FIELDS.extendedMonths(input.extendedMonths),
      WARRANTY_FIELDS.store(input.store),
      WARRANTY_FIELDS.serial(input.serial),
      WARRANTY_FIELDS.photo(input.photo),
      WARRANTY_FIELDS.txnId(input.txnId),
      WARRANTY_FIELDS.reminderId(input.reminderId),
      WARRANTY_FIELDS.note(input.note),
      Date.now(),
    ],
  );
  await persist();
  return id;
}

export async function updateWarranty(id, patch) {
  const sets = [];
  const values = [];
  for (const [key, cast] of Object.entries(WARRANTY_FIELDS)) {
    if (patch[key] !== undefined) {
      sets.push(`${WARRANTY_COL[key]} = ?`);
      values.push(cast(patch[key]));
    }
  }
  if (!sets.length) return;
  const db = await getDb();
  await db.run(`UPDATE warranties SET ${sets.join(', ')} WHERE id = ?`, [...values, id]);
  await persist();
}

export async function deleteWarranty(id) {
  const db = await getDb();
  // Take the paperwork and history with it — orphaned rows would otherwise sit
  // in the database forever, carrying the largest payload in the app (files).
  await db.run(`DELETE FROM warranty_documents WHERE warranty_id = ?`, [id]);
  await db.run(`DELETE FROM warranty_claims WHERE warranty_id = ?`, [id]);
  await db.run(`DELETE FROM warranties WHERE id = ?`, [id]);
  await persist();
}

// ── warranty documents (bills, warranty cards, PDFs) ──

export async function listWarrantyDocuments() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM warranty_documents ORDER BY created_at ASC`);
  return res.values ?? [];
}

export async function addWarrantyDocument({ warrantyId, name, mime, data }) {
  const db = await getDb();
  const id = newId('wdoc');
  await db.run(
    `INSERT INTO warranty_documents (id, warranty_id, name, mime, data, created_at) VALUES (?,?,?,?,?,?)`,
    [id, warrantyId, name || 'Document', mime || 'image/jpeg', data, Date.now()],
  );
  await persist();
  return id;
}

export async function deleteWarrantyDocument(id) {
  const db = await getDb();
  await db.run(`DELETE FROM warranty_documents WHERE id = ?`, [id]);
  await persist();
}

// ── warranty claims & service visits ──

export async function listWarrantyClaims() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM warranty_claims ORDER BY raised_at DESC`);
  return res.values ?? [];
}

export async function addWarrantyClaim({ warrantyId, raisedAt, kind, issue, status, cost, note }) {
  const db = await getDb();
  const id = newId('wclm');
  await db.run(
    `INSERT INTO warranty_claims (id, warranty_id, raised_at, kind, issue, status, cost, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    [id, warrantyId, Math.round(raisedAt || Date.now()), kind || 'claim', String(issue), status || 'open',
     cost == null || cost === '' ? null : exactRupees(cost), note || null, Date.now()],
  );
  await persist();
  return id;
}

export async function updateWarrantyClaim(id, patch) {
  const cols = { issue: 'issue', status: 'status', cost: 'cost', note: 'note', kind: 'kind', raisedAt: 'raised_at' };
  const sets = [];
  const values = [];
  for (const [key, col] of Object.entries(cols)) {
    if (patch[key] !== undefined) {
      sets.push(`${col} = ?`);
      const v = patch[key];
      values.push(key === 'cost' ? (v == null || v === '' ? null : exactRupees(v)) : key === 'raisedAt' ? (v == null || v === '' ? null : Math.round(Number(v))) : v == null ? null : String(v));
    }
  }
  if (!sets.length) return;
  const db = await getDb();
  await db.run(`UPDATE warranty_claims SET ${sets.join(', ')} WHERE id = ?`, [...values, id]);
  await persist();
}

export async function deleteWarrantyClaim(id) {
  const db = await getDb();
  await db.run(`DELETE FROM warranty_claims WHERE id = ?`, [id]);
  await persist();
}

// ── zero-based envelopes ──

export async function listEnvelopes() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM envelopes`);
  return res.values ?? [];
}

// One row per category per month. Assigning again just overwrites the amount.
export async function setEnvelope(categoryId, periodKey, assigned) {
  const db = await getDb();
  const amt = exactRupees(assigned);
  await db.run(
    `INSERT INTO envelopes (id, category_id, period_key, assigned, created_at) VALUES (?,?,?,?,?)
     ON CONFLICT(category_id, period_key) DO UPDATE SET assigned = excluded.assigned`,
    [newId('env'), categoryId, periodKey, amt, Date.now()],
  );
  await persist();
}

export async function clearEnvelope(categoryId, periodKey) {
  const db = await getDb();
  await db.run(`DELETE FROM envelopes WHERE category_id = ? AND period_key = ?`, [categoryId, periodKey]);
  await persist();
}

// ── pattern preferences (confirm / dismiss) ──

export async function listPatternPrefs() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM pattern_prefs`);
  return res.values ?? [];
}

export async function setPatternPref(signature, status) {
  const db = await getDb();
  await db.run(
    `INSERT INTO pattern_prefs (signature, status) VALUES (?,?)
     ON CONFLICT(signature) DO UPDATE SET status = excluded.status`,
    [signature, status],
  );
  await persist();
}

export async function clearPatternPref(signature) {
  const db = await getDb();
  await db.run(`DELETE FROM pattern_prefs WHERE signature = ?`, [signature]);
  await persist();
}

// ── merchant → category rules ──

export async function listMerchantRules() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM merchant_rules`);
  return res.values ?? [];
}

export async function setMerchantRule(signature, categoryId) {
  const db = await getDb();
  await db.run(
    `INSERT INTO merchant_rules (signature, category_id) VALUES (?,?)
     ON CONFLICT(signature) DO UPDATE SET category_id = excluded.category_id`,
    [signature, categoryId],
  );
  await persist();
}

export async function deleteMerchantRule(signature) {
  const db = await getDb();
  await db.run(`DELETE FROM merchant_rules WHERE signature = ?`, [signature]);
  await persist();
}

// Apply a rule to transactions already recorded, so setting a category also
// clears the existing "needs review" flags for that merchant. Matches on the
// normalized merchant name (lower-cased, trimmed) — the same signature.
export async function categorizeByMerchant(signature, categoryId) {
  const db = await getDb();
  await db.run(`UPDATE transactions SET category_id = ? WHERE TRIM(LOWER(merchant)) = ?`, [categoryId, signature]);
  await persist();
}

// ── SMS log ──

export async function listSmsLog(limit = 20) {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM sms_log ORDER BY created_at DESC LIMIT ?`, [limit]);
  return res.values ?? [];
}

// Every sms_log row, for backup. This is the SMS de-duplication memory; if a
// restore doesn't bring it back, the next scan re-imports every message and
// doubles all SMS transactions — so it MUST be included in backups.
export async function listAllSmsLog() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM sms_log`);
  return res.values ?? [];
}

// All raw SMS bodies we've already turned into transactions — used for exact
// de-duplication so the same physical message is never imported twice.
export async function listImportedSmsBodies() {
  const db = await getDb();
  const res = await db.query(`SELECT raw_sms FROM sms_log`);
  return (res.values ?? []).map((r) => r.raw_sms);
}

export async function addSmsLog({ rawSms, txnId }) {
  const db = await getDb();
  const id = newId('sms');
  await db.run(`INSERT INTO sms_log (id, raw_sms, txn_id, created_at) VALUES (?,?,?,?)`, [id, rawSms, txnId, Date.now()]);
  await persist();
  return id;
}

export async function getRawSmsForTxn(txnId) {
  const db = await getDb();
  const res = await db.query(`SELECT raw_sms FROM sms_log WHERE txn_id = ? LIMIT 1`, [txnId]);
  return res.values?.[0]?.raw_sms ?? null;
}

// txn_id → [raw_sms, …] (oldest first) for every stored message. Backs the
// Transactions "show full message" view. Reads from the app's own sms_log copy,
// which persists even after the phone's SMS are deleted, until a Reset.
export async function listSmsTextByTxn() {
  const db = await getDb();
  const res = await db.query(`SELECT txn_id, raw_sms FROM sms_log WHERE txn_id IS NOT NULL ORDER BY created_at ASC`);
  const map = {};
  for (const r of res.values ?? []) {
    if (r.txn_id == null) continue;
    (map[r.txn_id] = map[r.txn_id] || []).push(r.raw_sms);
  }
  return map;
}

// Every message behind a transaction, oldest first. More than one means texts
// were merged as duplicates — the UI shows them so a wrong merge can be undone.
export async function listSmsForTxn(txnId) {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM sms_log WHERE txn_id = ? ORDER BY created_at ASC`, [txnId]);
  return res.values ?? [];
}

// Re-point a merged message at a new transaction of its own ("this wasn't a
// duplicate"), leaving the original transaction with the messages that remain.
export async function reassignSmsLog(logId, txnId) {
  const db = await getDb();
  await db.run(`UPDATE sms_log SET txn_id = ? WHERE id = ?`, [txnId, logId]);
  await persist();
}

// ── SMS ignore list (messages the user chose never to import again) ──

export async function listSmsIgnores() {
  const db = await getDb();
  const res = await db.query(`SELECT signature FROM sms_ignores`);
  return (res.values ?? []).map((r) => r.signature);
}

export async function addSmsIgnore(signature) {
  const db = await getDb();
  await db.run(`INSERT OR IGNORE INTO sms_ignores (signature, created_at) VALUES (?,?)`, [signature, Date.now()]);
  await persist();
}

// ── event budgets (festivals, weddings, temporary named budgets) ──

export async function listEventBudgets() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM event_budgets ORDER BY starts_at DESC`);
  return res.values ?? [];
}

export async function addEventBudget({ label, startsAt, endsAt, budgetAmount, categoryId = null }) {
  const db = await getDb();
  const id = newId('evt');
  await db.run(
    `INSERT INTO event_budgets (id, label, starts_at, ends_at, budget_amount, category_id, created_at) VALUES (?,?,?,?,?,?,?)`,
    [id, label, Math.round(startsAt), Math.round(endsAt), exactRupees(budgetAmount), categoryId, Date.now()],
  );
  await persist();
  return id;
}

const EVENT_BUDGET_FIELDS = {
  label: (v) => String(v),
  startsAt: (v) => Math.round(v),
  endsAt: (v) => Math.round(v),
  budgetAmount: exactRupees,
  categoryId: (v) => (v == null ? null : String(v)),
};
const EVENT_BUDGET_COLS = { label: 'label', startsAt: 'starts_at', endsAt: 'ends_at', budgetAmount: 'budget_amount', categoryId: 'category_id' };

export async function updateEventBudget(id, patch) {
  const sets = [];
  const values = [];
  for (const [key, coerce] of Object.entries(EVENT_BUDGET_FIELDS)) {
    if (patch[key] === undefined) continue;
    sets.push(`${EVENT_BUDGET_COLS[key]} = ?`);
    values.push(coerce(patch[key]));
  }
  if (!sets.length) return;
  const db = await getDb();
  await db.run(`UPDATE event_budgets SET ${sets.join(', ')} WHERE id = ?`, [...values, id]);
  await persist();
}

export async function deleteEventBudget(id) {
  const db = await getDb();
  await db.run(`DELETE FROM event_budgets WHERE id = ?`, [id]);
  await persist();
}

// ── CSV bank profiles (remembered column mapping per bank, for CSV import) ──

export async function listCsvProfiles() {
  const db = await getDb();
  const res = await db.query(`SELECT * FROM csv_bank_profiles ORDER BY name ASC`);
  return (res.values ?? []).map((r) => ({ name: r.name, mapping: JSON.parse(r.mapping), created_at: r.created_at }));
}

export async function upsertCsvProfile(name, mapping) {
  const db = await getDb();
  await db.run(
    `INSERT INTO csv_bank_profiles (name, mapping, created_at) VALUES (?,?,?)
     ON CONFLICT(name) DO UPDATE SET mapping = excluded.mapping`,
    [name, JSON.stringify(mapping), Date.now()],
  );
  await persist();
}

export async function deleteCsvProfile(name) {
  const db = await getDb();
  await db.run(`DELETE FROM csv_bank_profiles WHERE name = ?`, [name]);
  await persist();
}

// ── restore from a backup file ──
// Idempotent: uses each row's original id with INSERT OR REPLACE, so restoring
// merges into whatever is already there (re-running a restore won't duplicate).
// This is the real recovery path after a reinstall wipes the local database.
export async function importBackup(data, signal) {
  const db = await getDb();
  const counts = await restoreBackup(db, data, logError, signal);
  await persist();
  return counts;
}

// Local inbox entries never contain raw notifications or SMS bodies.
export async function reviewRows(prefix) {
  const db = await getDb();
  return (await db.query('SELECT key, value FROM settings WHERE key GLOB ?', [prefix+'*'])).values
    .map(r => ({key:r.key, ...JSON.parse(r.value)}));
}

export async function enqueueReview(items) {
  await atomic(await getDb(), async db => {
    for (const t of items) {
      const {id,merchant,amount,type,source,account,cat,reason} = t;
      const occurredAt = t.occurredAt ?? t.postedAt ?? t.smsDate;
      const item = {id,merchant,amount,type,source,account,cat,reason,occurredAt,upiInfo:t.upiInfo,choices:t.choices};
      await db.run('INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)',
        ['local.review.'+id, JSON.stringify(item)]);
    }
  });
  await persist();
}

// Refresh only missing identifiers on the exact pending SMS. Never reopen a decision.
export async function fillReviewIds(id,info){
  const key='local.review.'+id;
  await atomic(await getDb(),async db=>{
    const row=(await db.query('SELECT value FROM settings WHERE key=?',[key])).values?.[0];
    if(!row)return;
    const entry=JSON.parse(row.value);
    if(entry.action||entry.source!=='sms'||entry.id!==id)return;
    const previous=entry.upiInfo||{};
    if(!compatible(previous,info))return;
    entry.upiInfo={...info,...previous,ref:previous.ref||info.ref,transactionId:previous.transactionId||info.transactionId};
    await db.run('UPDATE settings SET value=? WHERE key=?',[JSON.stringify(entry),key]);
  });
  await persist();
}

export async function decideReview(item, action, link) {
  const key = 'local.review.'+item.id;
  await atomic(await getDb(), async db => {
    const old = (await db.query('SELECT value FROM settings WHERE key=?',[key])).values[0];
    if (!old) throw Error('Refresh inbox');
    const entry = JSON.parse(old.value);
    if (action==='undo') {
      if (!entry.action) throw Error('Already undone');
      if (entry.action==='post') {
        const row = (await db.query('SELECT * FROM transactions WHERE id=?',[entry.link])).values[0];
        await ensureUnlinked(db,entry.link);
        if (!row || JSON.stringify(row)!==entry.snapshot) throw Error('Transaction changed. Review Activity.');
        if((await listFiles(db,entry.link)).length)throw Error('Remove private attachments before undoing this entry.');
        await db.run('DELETE FROM transactions WHERE id=?',[entry.link]);
      }
      if (entry.upiInfo && entry.action==='post') await db.run('DELETE FROM settings WHERE key=?',['upi.label.'+entry.link]);
      if(entry.evidence){
        const name='upi.label.'+entry.link;
        const current=(await db.query('SELECT value FROM settings WHERE key=?',[name])).values?.[0];
        if(current?.value!==entry.evidence.value)throw Error('UPI labels changed. Check Activity before undoing.');
        if(entry.evidence.old===null) await db.run('DELETE FROM settings WHERE key=?',[name]);
        else await db.run('UPDATE settings SET value=? WHERE key=?',[entry.evidence.old,name]);
        delete entry.evidence;
      }
      delete entry.action;
      delete entry.snapshot;
      delete entry.link;
    } else {
      if (entry.action || !['post','merge','ignore'].includes(action)) throw Error('Review already handled');
      entry.action=action;
      if (action!=='ignore') {
        if (!item.merchant.trim() || !transactionPaise(item.amount)) throw Error('Check merchant and amount');
        entry.amount=item.amount;
        entry.merchant=item.merchant.trim();
        if (action==='post') {
          if(entry.source==='sms'&&entry.choices&&item.rememberPosition!=null){
            const index=item.rememberPosition;
            if(!Number.isInteger(index)||entry.choices.values[index]!==item.amount)throw Error('Choose the payment amount again.');
            const raw=(await db.query('SELECT value FROM settings WHERE key=?',[storageKey])).values?.[0]?.value;
            const rules=learn(coachSettings(raw||'[]'),'slot',entry.choices.template,String(index));
            await db.run('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)',[storageKey,JSON.stringify(rules)]);
          }
          entry.link=newId('txn');
          if (entry.upiInfo) {
            await checkReference(db,entry);
            await db.run('INSERT INTO settings(key,value) VALUES (?,?)',['upi.label.'+entry.link,JSON.stringify(entry.upiInfo)]);
            entry.method='upi';
          }
          await insertTransactionRow(db,{...entry,id:entry.link,date:new Date(entry.occurredAt).toLocaleDateString('en-IN'),
            smsDate:entry.source==='sms'?entry.occurredAt:null});
          entry.snapshot=JSON.stringify((await db.query('SELECT * FROM transactions WHERE id=?',[entry.link])).values[0]);
        } else {
          const row=(await db.query('SELECT amount,type FROM transactions WHERE id=?',[link])).values[0];
          if (!row || row.type!==entry.type || row.amount!==entry.amount) throw Error('Payment changed');
          if(entry.upiInfo){
            const evidence=await checkReference(db,entry,link);
            if(evidence.old!==evidence.value) {
              entry.evidence=evidence;
              await db.run('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)',['upi.label.'+link,evidence.value]);
            }
          }
          entry.link=link;
        }
      }
    }
    await db.run('UPDATE settings SET value=? WHERE key=?',[JSON.stringify(entry),key]);
  });
  await persist();
}

export async function removeReviewKey(key) {
  if (!key.startsWith('emi.payment.') && !key.startsWith('local.')) throw Error('Invalid record');
  await (await getDb()).run('DELETE FROM settings WHERE key=?',[key]);
  await persist();
}

// Re-read inside the transaction so two open previews cannot post one UTR twice.
async function recordCapture(db,id) {
  if (id) await db.run('INSERT INTO settings(key,value) VALUES (?,?)',['local.capture.'+id,'{}']);
}
export async function skipAlert(id) {
  await recordCapture(await getDb(),id);
  await persist();
}
export async function applyUpi(item, link = '') {
  if (!transactionPaise(item.amount) || !['income','expense'].includes(item.type) ||
      !Number.isFinite(item.occurredAt) || !item.merchant?.trim() ||
      (item.app && !upiApps.includes(item.app)) || (item.ref && !/^\d{12}$/.test(item.ref)) ||
      (item.bank && item.bank.length>60)) throw Error('Check the payment details');
  await atomic(await getDb(), async db=>{
    await recordCapture(db,item.eventId);
    const labels=(await db.query("SELECT key,value FROM settings WHERE key GLOB 'upi.label.*'")).values??[];
    const txns=(await db.query('SELECT id,amount,type,method,merchant,account,source,sms_address FROM transactions WHERE type=?',[item.type])).values??[];
    const texts=Object.create(null);
    if (item.ref || link) {
      for (const r of (await db.query('SELECT txn_id,raw_sms FROM sms_log WHERE txn_id IS NOT NULL')).values??[])
        (texts[r.txn_id]??=[]).push(r.raw_sms);
    }
    const history=upiHistory(txns,texts,labels.map(l=>({...JSON.parse(l.value),key:l.key})));
    const previous=history.find(t=>t.id===link);
    if (item.ref && history.some(t=>t.ref===item.ref && t.id!==link)) throw Error('Reference already recorded. Link to that payment.');
    if (link && !txns.some(t=>t.id===link && t.amount===item.amount)) throw Error('Check amount and direction');
    if (previous?.ref && item.ref && previous.ref!==item.ref) throw Error('Different references. Keep the payments separate.');
    if (link && previous && !item.editing && !compatible(previous,item)) throw Error('Account or app conflict. Review the labels.');
    const id=link||newId('upi');
    if (!link) await insertTransactionRow(db,{...item,id,method:'upi',account:item.bank||item.app||'UPI',
      date:new Date(item.occurredAt).toLocaleDateString('en-IN'),smsDate:item.source==='sms'?item.occurredAt:null});
    const sources=[...new Set([...(Array.isArray(previous?.sources)?previous.sources:[]),previous?.source,item.editing?'edit':item.source].filter(Boolean))];
    const info={sources,transactionId:previous?.transactionId||item.transactionId||'',payee:item.source==='notification'&&!item.editing?item.merchant.slice(0,120):previous?.payee||'',masked:item.masked||previous?.masked||"",vpa:item.vpa||previous?.vpa||"",app:item.app||previous?.app||'',bank:item.bank||previous?.bank||'',ref:item.ref||previous?.ref||''};
    await db.run('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)',['upi.label.'+id,JSON.stringify(info)]);
  });
  await persist();
}

export async function clearBillEvents(){
  await (await getDb()).run("DELETE FROM settings WHERE key GLOB 'bill.event.*' OR key GLOB 'bill.choice.*' OR key GLOB 'bill.rule.*' OR key GLOB 'bill.merchant.*'");
  await persist();
  window.dispatchEvent(new Event('bill-change'));
}

// Limit the indexed lookup to the current bridge batch, independent of account age.
export async function captureReceipts(ids){
  const keys=[...new Set(ids.filter(Boolean))].map(id=>'local.capture.'+id);
  if(!keys.length)return new Set();
  const db=await getDb();
  const result=await db.query('SELECT key FROM settings WHERE key IN ('+keys.map(()=>'?').join(',')+')',keys);
  return new Set((result.values||[]).map(r=>r.key));
}

export async function listReceiptFiles(id){return listFiles(await getDb(),id);}
export async function readReceiptFile(id,info){return readFile(await getDb(),id,info);}
export async function saveReceiptFile(id,doc){
  await saveFile(await getDb(),id,newId('file'),doc);
  await persist();
}
export async function removeReceiptFile(id,key){
  await removeFiles(await getDb(),id,key);
  await persist();
}


export async function repairPayment(row,patch){
  const amount=exactRupees(patch.amount);
  if(amount<=0||!['expense','income'].includes(patch.type))throw Error('Check payment details');
  await atomic(await getDb(),async db=>{
    const {rows,issues}=await financialRows(db,(await db.query('SELECT * FROM transactions')).values??[]);
    const fresh=rows.find(t=>t.id===row.id);
    if(issues.length||!fresh||fresh.source!=='sms'||fresh.hasLinks||fresh.type!==row.type||
      transactionPaise(fresh.amount)!==transactionPaise(row.amount))throw Error('Payment changed or linked. Reopen Health.');
    const messages=(await db.query('SELECT raw_sms FROM sms_log WHERE txn_id=?',[row.id])).values??[];
    if(messages.length!==1||messages[0].raw_sms!==row.bodies[0])throw Error('Message changed. Reopen Health.');
    if(fresh.type!==patch.type&&fresh.upiInfo)await checkReference(db,{type:patch.type,upiInfo:fresh.upiInfo},row.id);
    await db.run('UPDATE transactions SET amount=?,amount_paise=?,type=? WHERE id=?',
      [amount,transactionPaise(amount),patch.type,row.id]);
  });
  await persist();
}

