import { budgetRows, envelopeRows, homeTotals, topCategories } from '../src/state/selectors.js';
import { performance } from 'node:perf_hooks';
const now = new Date(2026, 11, 17);
const categories = Array.from({length: 12}, (_, i) => ({id: String(i), label: 'Category ' + i}));
const budgets = categories.map(c => ({cat:c.id,limit: 50000}));
const rows = Array.from({length:100000}, (_,i) => ({
  cat:String(i % 12), merchant:'Merchant ' + i, type:i % 70 ? 'expense':'income',
  amount: (10000 + i % 4777) / 100, occurred_at:+new Date(2017, i % 120, i % 28 + 1)
}));
const window = {start:new Date(2026,11,1), end:new Date(2027,0,1)};
for (const [name,run] of Object.entries({
  home: () => [homeTotals(rows, window), topCategories(rows, categories)],
  budgets: () => budgetRows(rows, categories, budgets, {now}),
  envelopes: () => envelopeRows(rows, categories, [], '2026-12'),
  search: () => rows.filter(r => r.merchant.toLowerCase().includes('999')),
})) {
  run();
  const durations = Array.from({length:20}, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  }).sort((a,b) => a-b);
  console.log(name, 'p95', durations[18].toFixed(2), 'ms');
}
