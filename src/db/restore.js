import { prefix, reconcileRows } from '../domain/reconciliation.js';
import { validDay } from '../domain/planning.js';
import { atomic } from './atomic.js';
import { transactionPaise, exactRupees } from '../domain/money.ts';
import { newId } from '../utils/id.js';

export function validateBackup(data) {
  if (data?.app !== 'Budget Tracker' || !Array.isArray(data.transactions) ||
      ![1, 2, 3, 4].includes(data.backupVersion ?? 1) ||
      (data.backupVersion === 4 && data.transactionUnit !== 'INR_PAISA')) {
    throw new Error('Invalid or unsupported Budget Tracker backup');
  }
  for (const key of ['categories', 'budgets', 'goals', 'reminders', 'netWorthItems',
    'warranties', 'warrantyClaims', 'warrantyDocuments', 'envelopes', 'eventBudgets',
    'csvProfiles', 'merchantRules', 'settings', 'smsIgnores']) {
    if (data[key] !== undefined && (!Array.isArray(data[key]) || data[key].some(row =>
      !row || (typeof row !== 'object' && !(key === 'smsIgnores' && typeof row === 'string'))))) {
      throw new Error('Invalid backup collection: ' + key);
    }
  }
  const settingsKeys=new Set();
  for(const kv of data.settings??[]){
    if(typeof kv.key!=='string'||!kv.key||settingsKeys.has(kv.key))throw Error('Invalid or duplicate setting');
    settingsKeys.add(kv.key);
    if(kv.key==='accounts'){
      const accounts=JSON.parse(kv.value);
      if(!accounts||typeof accounts!=='object'||Array.isArray(accounts))throw Error('Invalid accounts');
    }
  }
  const links=(data.settings??[]).filter(kv=>String(kv.key).startsWith(prefix)).map(kv=>{
    const link=JSON.parse(kv.value);
    if(!link||typeof link.other!=='string'||typeof link.original!=='string'||kv.key!==prefix+link.other) throw Error('Invalid reconciliation');
    return link;
  });
  if(links.length && reconcileRows(data.transactions,links).issues.length) throw Error('Invalid reconciliation');
  for (const b of data.budgets ?? []) exactRupees(b.monthly_limit ?? b.limit);
  for (const g of data.goals ?? []) {
    exactRupees(g.target_amount);
    exactRupees(g.saved_amount ?? 0);
  }
  for (const e of data.envelopes ?? []) exactRupees(e.assigned ?? 0);
  for (const e of data.eventBudgets ?? []) exactRupees(e.budget_amount);
  for (const r of data.reminders ?? []) exactRupees(r.amount);
  for (const n of data.netWorthItems ?? []) exactRupees(n.amount);
  for (const w of data.warranties ?? []) if (w.amount != null) exactRupees(w.amount);
  for (const c of data.warrantyClaims ?? []) if (c.cost != null) exactRupees(c.cost);
  for (const kv of data.settings ?? []) {
    if(String(kv.key).startsWith('bill.event.')){
      const e=JSON.parse(kv.value);
      if(!e||['bank','account','vpa'].some(k=>e[k]!=null&&(typeof e[k]!=='string'||e[k].length>120))||
        ['alias','tier'].some(k=>e[k]!=null&&(typeof e[k]!=='string'||e[k].length>40))||
        ['trialEnd','through','retry','due'].some(k=>e[k]!=null&&!Number.isFinite(e[k]))||!Number.isFinite(e.at)||!Number.isSafeInteger(e.paise)||e.paise<0||
        !['name','cycle','source','order','ref','status'].every(k=>typeof e[k]==='string'&&e[k].length<=100)||
        !Array.isArray(e.products)||e.products.length>150||e.products.some(p=>!p||typeof p.label!=='string'||
        (p.quantity!=null&&(!Number.isInteger(p.quantity)||p.quantity<1||p.quantity>999))||
        typeof p.category!=='string'||!Number.isSafeInteger(p.paise)))throw Error('Invalid billing details');
    }
    if (String(kv.key).startsWith('upi.label.')) {
      const info=JSON.parse(kv.value);
      if (!info || (info.masked && (typeof info.masked!=='string'||!/^\d{4}$/.test(info.masked))) ||
          (info.sources!=null&&(!Array.isArray(info.sources)||info.sources.length>12||info.sources.some(k=>typeof k!=='string'||k.length>40))) ||
          typeof info.app!=='string' || info.app.length>60 ||
          typeof info.bank!=='string' || info.bank.length>60 || typeof info.ref!=='string' ||
          (info.ref && !/^\d{12}$/.test(info.ref))) throw Error('Invalid UPI metadata');
    }
    if (!String(kv.key).startsWith('emi.payment.')) continue;
    const item=JSON.parse(kv.value);
    if (!item || typeof item.loan!=='string' || !item.loan || !validDay(item.date) ||
      !validDay(item.due) || item.month!==item.due.slice(0,7) ||
      !Number.isSafeInteger(item.paise) || item.paise<=0 || !Number.isSafeInteger(item.expected) ||
      item.expected<item.paise || typeof item.closed!=='boolean' || typeof item.txn!=='string') {
      throw Error('Invalid instalment evidence');
    }
  }
  const ids = new Set();
  for (const t of data.transactions) {
    if (typeof t?.id!=='string'||!t.id.trim() || ids.has(t.id) || !['expense', 'income'].includes(t.type) ||
        !Number.isFinite(t.amount) || t.amount < 0 ||
        (data.backupVersion === 4
          ? transactionPaise(t.amount) !== t.amount_paise
          : !Number.isSafeInteger(t.amount))) {
      throw new Error('Invalid or duplicate backup transaction');
    }
    ids.add(t.id);
  }
}

export async function restoreBackup(connection, data, logError, signal) {
  validateBackup(data);
  return atomic(connection, db => mergeRows(db, data, logError), signal);
}

async function mergeRows(db, data, logError) {
  const counts = { categories: 0, transactions: 0, budgets: 0, reminders: 0, goals: 0, netWorthItems: 0, eventBudgets: 0, csvProfiles: 0, warranties: 0, warrantyClaims: 0, envelopes: 0, merchantRules: 0 };
  // Kept so the document loop can report a representative cause once at the
  // end rather than logging an entry per failed row.
  let lastDocumentError = null;

  for (const c of data.categories ?? []) {
    await db.run(
      `INSERT OR REPLACE INTO categories (id, label, mono, color, is_builtin, sort_order) VALUES (?,?,?,?,?,?)`,
      [c.id, c.label, c.mono, c.color, c.is_builtin ?? 0, c.sort_order ?? 999],
    );
    counts.categories++;
  }
  for (const t of data.transactions ?? []) {
    await db.run(
      `INSERT OR REPLACE INTO transactions (id, merchant, account, date, amount, amount_paise, category_id, type, source, created_at, note, sms_address, sms_date, method, occurred_at, warranty_months, business, gst_rate)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [t.id, t.merchant, t.account ?? null, t.date, t.amount, transactionPaise(t.amount), t.category_id ?? t.cat ?? null, t.type === 'income' ? 'income' : 'expense', t.source ?? 'manual', t.created_at ?? Date.now(), t.note ?? null, t.sms_address ?? null, t.sms_date ?? null, t.method ?? null, t.occurred_at ?? null, t.warranty_months ?? null, t.business ?? 0, t.gst_rate ?? null],
    );
    counts.transactions++;
  }
  for (const b of data.budgets ?? []) {
    // Backup rows come from listBudgets()'s mapped shape (cat/limit/period/
    // startsAt/endsAt), not raw column names — accept both so an older backup
    // (raw columns) still restores.
    await db.run(
      `INSERT OR REPLACE INTO budgets (category_id, monthly_limit, period, starts_at, ends_at) VALUES (?,?,?,?,?)`,
      [
        b.category_id ?? b.cat ?? null,
        exactRupees(b.monthly_limit ?? b.limit),
        b.period ?? null,
        b.starts_at ?? b.startsAt ?? null,
        b.ends_at ?? b.endsAt ?? null,
      ],
    );
    counts.budgets++;
  }
  for (const r of data.reminders ?? []) {
    await db.run(
      `INSERT OR REPLACE INTO reminders (id, label, amount, due_day, paid_for, created_at, kind, cadence, term_count, start_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [r.id, r.label, exactRupees(r.amount), r.due_day, r.paid_for ?? null, r.created_at ?? Date.now(), r.kind ?? null, r.cadence ?? null, r.term_count ?? null, r.start_at ?? null],
    );
    counts.reminders++;
  }
  for (const g of data.goals ?? []) {
    await db.run(
      `INSERT OR REPLACE INTO goals (id, label, target_amount, saved_amount, created_at, target_date) VALUES (?,?,?,?,?,?)`,
      [g.id, g.label, exactRupees(g.target_amount), exactRupees(g.saved_amount ?? 0), g.created_at ?? Date.now(), g.target_date ?? null],
    );
    counts.goals++;
  }
  for (const n of data.netWorthItems ?? []) {
    await db.run(
      `INSERT OR REPLACE INTO net_worth_items (id, kind, label, amount, created_at, category, quantity, unit) VALUES (?,?,?,?,?,?,?,?)`,
      [n.id, n.kind, n.label, exactRupees(n.amount), n.created_at ?? Date.now(), n.category ?? null, n.quantity ?? null, n.unit ?? null],
    );
    counts.netWorthItems++;
  }
  for (const w of data.warranties ?? []) {
    if (!w.id || !w.product) continue;
    await db.run(
      `INSERT OR REPLACE INTO warranties (id, product, brand, amount, purchase_at, warranty_months, extended_months, store, serial, photo, txn_id, reminder_id, note, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [w.id, w.product, w.brand ?? null, w.amount ?? null, w.purchase_at ?? Date.now(), w.warranty_months ?? 0, w.extended_months ?? null, w.store ?? null, w.serial ?? null, w.photo ?? null, w.txn_id ?? null, w.reminder_id ?? null, w.note ?? null, w.created_at ?? Date.now()],
    );
    counts.warranties++;
  }
  for (const c of data.warrantyClaims ?? []) {
    if (!c.id || !c.warranty_id) continue;
    await db.run(
      `INSERT OR REPLACE INTO warranty_claims (id, warranty_id, raised_at, kind, issue, status, cost, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      [c.id, c.warranty_id, c.raised_at ?? Date.now(), c.kind ?? 'claim', c.issue ?? '', c.status ?? 'open', c.cost ?? null, c.note ?? null, c.created_at ?? Date.now()],
    );
    counts.warrantyClaims++;
  }
  for (const e of data.envelopes ?? []) {
    if (!e.category_id || !e.period_key) continue;
    await db.run(
      `INSERT OR REPLACE INTO envelopes (id, category_id, period_key, assigned, created_at) VALUES (?,?,?,?,?)`,
      [e.id ?? newId('env'), e.category_id, e.period_key, exactRupees(e.assigned ?? 0), e.created_at ?? Date.now()],
    );
    counts.envelopes++;
  }
  for (const m of data.merchantRules ?? []) {
    if (!m.signature || !m.category_id) continue;
    await db.run(
      `INSERT OR REPLACE INTO merchant_rules (signature, category_id) VALUES (?,?)`,
      [m.signature, m.category_id],
    );
    counts.merchantRules++;
  }
  for (const e of data.eventBudgets ?? []) {
    await db.run(
      `INSERT OR REPLACE INTO event_budgets (id, label, starts_at, ends_at, budget_amount, category_id, created_at) VALUES (?,?,?,?,?,?,?)`,
      [e.id, e.label, Math.round(e.starts_at), Math.round(e.ends_at), exactRupees(e.budget_amount), e.category_id ?? null, e.created_at ?? Date.now()],
    );
    counts.eventBudgets++;
  }
  for (const p of data.csvProfiles ?? []) {
    if (!p.name || !p.mapping) continue;
    const mapping = typeof p.mapping === 'string' ? p.mapping : JSON.stringify(p.mapping);
    await db.run(
      `INSERT OR REPLACE INTO csv_bank_profiles (name, mapping, created_at) VALUES (?,?,?)`,
      [p.name, mapping, p.created_at ?? Date.now()],
    );
    counts.csvProfiles++;
  }
  // Note: sms_log is intentionally NOT restored. It could be hundreds of rows
  // (which made restore freeze), and de-dup no longer depends on it — the SMS
  // import guard skips any message whose time+amount+direction already exists.
  for (const s of data.smsIgnores ?? []) {
    const sig = s.signature ?? s;
    if (!sig) continue;
    await db.run(`INSERT OR IGNORE INTO sms_ignores (signature, created_at) VALUES (?,?)`, [sig, Date.now()]);
  }
  // Documents last: they are by far the largest rows, and a restore that
  // dropped every transaction because one photo failed would be the worst
  // possible trade. Each is isolated so a bad one costs only itself.
  counts.documents = 0;
  counts.documentsSkipped = 0;
  for (const d of data.warrantyDocuments ?? []) {
    if (!d.id || !d.data) {counts.documentsSkipped++;continue;}
    try {
      await db.run(
      `INSERT OR REPLACE INTO warranty_documents (id, warranty_id, name, mime, data, created_at) VALUES (?,?,?,?,?,?)`,
      [d.id, d.warranty_id, d.name ?? 'Document', d.mime ?? 'image/jpeg', d.data, d.created_at ?? Date.now()],
      );
      counts.documents++;
    } catch (err) {
      if (err.message === 'restore-timeout') throw err;
      // A dropped document is a bill or warranty card the user can't get back.
      // Isolating the failure is right; hiding it is not — this count is now
      // reported by every restore path, and the failure is logged so there is a
      // record of WHY beyond a number. No document content is logged.
      counts.documentsSkipped++;
      lastDocumentError = err;
    }
  }
  if (counts.documentsSkipped > 0) {
    logError('importBackup.documents', lastDocumentError || new Error('Document could not be restored'), `${counts.documentsSkipped} of ${counts.documentsSkipped + counts.documents} skipped`);
  }

  // Restore settings (salary day, currency, theme, and crucially smsLastRead —
  // the scan high-water mark). appLock is intentionally excluded on export.
  for (const kv of data.settings ?? []) {
    if (!kv.key || String(kv.key).startsWith('local.') || ['appLock', 'rcsCaptureEnabled', 'clipboardCaptureEnabled'].includes(kv.key)) continue;
    let value = String(kv.value ?? '');
    // Capture permissions belong to this device. Restores preserve local SMS consent.
    if (kv.key === 'accounts') {
      const preferences = JSON.parse(value);
      const local = await db.query("SELECT value FROM settings WHERE key='accounts'");
      const localAccounts = JSON.parse(local.values?.[0]?.value || '{}');
      value = JSON.stringify({ ...preferences, sms: localAccounts.sms === true });
    }
    await db.run(
      `INSERT INTO settings (key, value) VALUES (?,?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [kv.key, value],
    );
  }
  // A merge can invalidate an existing link even when the incoming file has no links.
  const persisted=(await db.query("SELECT key,value FROM settings WHERE key GLOB 'reconcile.v1.*'")).values??[];
  if(persisted.length){
    const rows=(await db.query("SELECT t.id,t.type,t.amount,t.account,s.value AS info FROM transactions t LEFT JOIN settings s ON s.key='upi.label.'||t.id")).values??[];
    const result=reconcileRows(rows.map(t=>({...t,upiInfo:JSON.parse(t.info||'null')})),persisted.map(t=>JSON.parse(t.value)));
    if(result.issues.length)throw Error('Restore would invalidate existing payment links. Undo the links first.');
  }
  return counts;
}
