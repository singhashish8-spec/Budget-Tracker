import { net } from '../domain/reconciliation.js';
import { fmtInr } from '../utils/currency.js';
import { categoryLabel } from './csvFormat.js';
import { addMoney } from '../domain/money.ts';

function escHtml(x) {
  return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

export function buildReportHtml(txns, categories) {
  const spend = txns.filter((t) => t.type === 'expense').reduce((a, t) => addMoney(a, net(t)), 0);
  const income = txns.filter((t) => t.type === 'income').reduce((a, t) => addMoney(a, net(t)), 0);
  const rows = txns
    .map(
      (t) =>
        `<tr><td>${escHtml(t.date)}</td><td>${escHtml(t.merchant)+(t.adjustment?" · "+escHtml(t.adjustment):"")}</td><td>${escHtml(categoryLabel(categories, t.cat))}</td><td style="text-align:right">${t.type === 'income' ? '+' : '−'}${escHtml(fmtInr(net(t)))}</td></tr>`,
    )
    .join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Budget Tracker report</title><style>body{font-family:sans-serif;color:#1B1F23;padding:32px;max-width:720px;margin:0 auto}h1{font-size:22px;margin:0 0 4px}table{width:100%;border-collapse:collapse;font-size:13px;margin-top:16px}td,th{padding:8px 6px;border-bottom:1px solid #E7E2D9;text-align:left}.sum{display:flex;gap:24px;font-size:14px}</style></head><body><h1>Budget Tracker</h1><div class="sum"><div>Income <b>${fmtInr(income)}</b></div><div>Spent <b>${fmtInr(spend)}</b></div><div>Net <b>${fmtInr(addMoney(income, -spend))}</b></div></div><table><tr><th>Date</th><th>Merchant</th><th>Category</th><th style="text-align:right">Amount</th></tr>${rows}</table></body></html>`;
}
