import { upiRef } from '../domain/reference.js';
import { reasonForReview } from '../domain/reconciliation.js';
import { transactionPaise } from '../domain/money.ts';
// Non-AI CSV import: a plain client-side parser + column mapping, so a bank
// statement can be imported without sending anything to a third party. The
// mapping the user picks is remembered per bank name (csv_bank_profiles) so
// re-importing the same bank's export later skips straight to the preview.

const DELIMITERS = [',', ';', '\t'];

// Detects the delimiter that splits the first non-empty line into the most
// (and a consistent number of) columns — handles the common , ; and tab
// exports without asking the user to pick one.
export function detectDelimiter(text) {
  const firstLine = (text.split(/\r?\n/).find((l) => l.trim().length > 0) || '');
  let best = ',';
  let bestCount = 0;
  for (const d of DELIMITERS) {
    const count = firstLine.split(d).length;
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

// A small hand-rolled CSV parser (quoted fields, escaped "" quotes, CRLF/LF)
// rather than pulling in a dependency for something this contained.
export function parseCsv(text, delimiter = ',') {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      inQuotes = true;
    } else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c === '\r') {
      // ignored — the following \n closes the row
    } else {
      field += c;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  // Drop fully blank trailing rows a trailing newline produces.
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// Accepts DD/MM/YYYY, DD-MM-YYYY (Indian convention), YYYY-MM-DD, and 2-digit
// years, falling back to the JS Date parser for anything else (e.g. "12 Jun
// 2026"). Returns a timestamp, or null if nothing could be read.
function checkedDate(year, month, day) {
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 &&
    date.getDate() === day ? date.getTime() : null;
}

export function parseDateFlexible(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return checkedDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return checkedDate(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/);
  if (m) return checkedDate(2000 + +m[3], +m[2], +m[1]);
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

// Strips currency symbols/commas/whitespace, treats parenthesised numbers and
// a leading '-' as negative (the two common ways statements mark a debit).
export function parseAmount(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return null;
  const bracketed = s.startsWith('(') && s.endsWith(')');
  if (bracketed) s = s.slice(1,-1).trim();
  const match = /^([+-]?)\s*[₹$]?\s*([+-]?)\s*([\d,]+(?:\.\d{1,2})?)$/.exec(s);
  if (!match || (match[1] && match[2])) return null;
  const sign = match[1] || match[2];
  if (bracketed && sign) return null;
  const whole = match[3].split('.')[0];
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})$/.test(whole)) return null;
  try {
    const amount = transactionPaise(match[3].replaceAll(',', '')) / 100;
    return bracketed || sign === '-' ? -amount : amount;
  } catch {
    return null;
  }
}

// A remembered column mapping is only trustworthy if the file's actual
// header row still looks like it did when the mapping was saved — if the
// bank reorders or inserts a column, the old indices silently point at the
// wrong data instead of erroring (this is exactly how a reference-number
// column once got imported as the amount, with the direction flipped).
// Case/whitespace-loose, so a merely differently-formatted header (not
// reordered) still counts as matching.
function normalizeHeaderCell(s) {
  return String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function headerMatchesRememberedProfile(mapping, headerRow) {
  if (!mapping.hasHeader || !mapping.headerLabels || !headerRow) return true; // nothing recorded to check against
  const cols = ['dateCol', 'merchantCol', 'amountCol', 'debitCol', 'creditCol'];
  for (const col of cols) {
    const idx = mapping[col];
    if (idx == null) continue;
    const remembered = mapping.headerLabels[idx];
    if (remembered == null) continue; // this column wasn't part of the saved mapping
    if (normalizeHeaderCell(headerRow[idx]) !== normalizeHeaderCell(remembered)) return false;
  }
  return true;
}

// Turns parsed CSV rows + a column mapping into the same shape UploadScreen's
// AI path produces, so both feed the existing ReviewImportScreen unchanged.
// mapping: { hasHeader, dateCol, merchantCol, typeMode: 'signed'|'debitCredit',
//            amountCol, debitCol, creditCol }
export function rowsToTransactions(rows, mapping, sourceLabel) {
  const start = mapping.hasHeader ? 1 : 0;
  const stamp = Date.now();
  const out = [];
  for (let i = start; i < rows.length; i++) {
    const row = rows[i];
    const occurredAt = parseDateFlexible(row[mapping.dateCol]);
    const merchant = String(row[mapping.merchantCol] ?? '').trim();
    if (!occurredAt || !merchant) continue;

    let amount = null;
    let type = null;
    if (mapping.typeMode === 'debitCredit') {
      const debit = parseAmount(row[mapping.debitCol]);
      const credit = parseAmount(row[mapping.creditCol]);
      if (credit<0 || debit<0 || (debit && credit) || (debit == null && String(row[mapping.debitCol] ?? '').trim())
        || (credit == null && String(row[mapping.creditCol] ?? '').trim())) continue;
      if (credit) {
        amount = Math.abs(credit);
        type = 'income';
      } else if (debit) {
        amount = Math.abs(debit);
        type = 'expense';
      }
    } else {
      const raw = parseAmount(row[mapping.amountCol]);
      if (raw != null && raw !== 0) {
        amount = Math.abs(raw);
        type = raw < 0 ? 'expense' : 'income';
      }
    }
    if (!amount || !type) continue;

    const ref=/\bUPI\b/i.test(merchant)?upiRef(merchant):'';
    out.push({
      ...(ref?{upiInfo:{ref,bank:'',app:''}}:{}),
      id: `csv${stamp}-${i}`,
      merchant: merchant.slice(0, 64),
      account: sourceLabel ? `CSV · ${sourceLabel}` : 'CSV import',
      date: new Date(occurredAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      occurredAt,
      amount,
      cat: null,
      type,
    });
  }
  return out;
}

// Same local day, direction and amount is a review signal only. Keep each
// separate statement row so the owner can include equal but distinct purchases.
export function stageStatement(candidates, stored) {
  function key(t) {
    const date = new Date(t.occurredAt ?? t.occurred_at ?? t.sms_date ?? t.created_at);
    return [date.getFullYear(), date.getMonth(), date.getDate(), t.type, Math.round(t.amount * 100)].join('/');
  }
  const existing = new Map(), refs=new Map();
  const refKey=t=>t.upiInfo?.ref?t.type+'|'+t.upiInfo.ref:'';
  for (const entry of stored) {
    const ref=refKey(entry);
    if(ref) refs.set(ref,entry.id);
    const id = key(entry);
    if (!existing.has(id)) existing.set(id, []);
    existing.get(id).push(entry.id);
  }
  for (const [id, ids] of existing) existing.set(id, JSON.stringify(ids.sort()));
  const seen = new Set(), seenRefs=new Set();
  return candidates.map(t => {
    const id = key(t);
    const ref=refKey(t);
    const blocked=!!ref && (refs.has(ref)||seenRefs.has(ref));
    if(ref)seenRefs.add(ref);
    const reason = blocked?'Reference already recorded':reasonForReview(t.merchant)?reasonForReview(t.merchant):existing.has(id) ? 'Matches a recorded amount and date'
      : seen.has(id) ? 'Similar row in this file' : '';
    seen.add(id);
    return { ...t, source: 'csv', reviewedMatches: existing.get(id) ?? '[]', blocked, reason, included: !reason };
  });
}
