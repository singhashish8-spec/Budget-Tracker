import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetRows, goalRow, canAssign, envelopeRows, toBeAssigned } from './selectors.js';

const cats = [{ id: 'food' }, { id: 'travel' }];
const previous = { category_id: 'food', period_key: '2025-12', assigned: 1000 };
const current = { category_id: 'travel', period_key: '2026-01', assigned: 300 };
const period = '2026-01';

test('carried money stays available only inside its envelope', () => {
  assert.equal(envelopeRows([], cats, [previous], period)[0].available, 1000);
  assert.equal(toBeAssigned([], cats, [previous], period).unassigned, 0);
});

test('existing over-allocation is visible instead of funded by rollover', () => {
  assert.equal(toBeAssigned([], cats, [previous, current], period).unassigned, -300);
});

test('previous overspending stays in its envelope and does not reduce income twice', () => {
  const txns = [
    { type: 'expense', cat: 'food', amount: 1200, occurred_at: +new Date(2025, 11, 31) },
    { type: 'income', amount: 500, occurred_at: +new Date(2026, 0, 1) },
  ];
  assert.deepEqual(toBeAssigned(txns, cats, [previous, current], period),
    { income: 500, assigned: 300, carried: -200, unassigned: 200 });
});

test('prevent spending the same allocation twice but permit correcting old entries', () => {
  assert.equal(canAssign(1000, 0, 0), false);
  assert.equal(canAssign(500, 300, 200), true);
  assert.equal(canAssign(501, 300, 200), false);
  assert.equal(canAssign(200, 300, -300), true);
});

test('carry across gaps beyond 12 months and recalculate backdated edits', () => {
  const old = { ...previous, period_key: '2023-12' };
  const expense = { type: 'expense', cat: 'food', amount: 200, occurred_at: +new Date(2024, 0, 1) };
  const rows = () => envelopeRows([expense], cats, [old], period);
  assert.equal(rows()[0].carried, 800);
  expense.amount = 1200;
  assert.equal(rows()[0].carried, -200);
  expense.amount = 1000;
  assert.deepEqual(rows(), []);
});

test('separate current spending from prior and future entries', () => {
  const spend = month => ({ type: 'expense', cat: 'food', amount: 100, occurred_at: +new Date(2026, month, 1) });
  const [row] = envelopeRows([spend(-1), spend(0), spend(1)], cats,
    [previous, { ...previous, period_key: '2026-02' }], period);
  assert.deepEqual([row.carried, row.spent, row.available], [900, 100, 800]);
});

test('ten and twenty paise exactly consume a thirty paise allocation', () => {
  const expenses = [0.1, 0.2].map(amount => ({ type: 'expense', cat: 'food', amount, occurred_at: +new Date(2026, 0, 1) }));
  const [row] = envelopeRows(expenses, cats, [{ ...previous, assigned: 0.3 }], period);
  assert.equal(row.available, 0);
  assert.equal(row.overspent, false);
  assert.equal(canAssign(0.3, 0.1, 0.2), true);
  assert.equal(canAssign(0.31, 0.1, 0.2), false);
});

test('last-day budget and goal retain the last paisa', () => {
  const now = new Date(2026, 0, 31, 12);
  const expenses = [0.10, 0.20].map(amount => ({ type: 'expense', cat: 'food', amount, occurred_at: +now }));
  const [row] = budgetRows(expenses, cats, [{ cat: 'food', limit: 0.31 }], { now });
  assert.equal(row.spent, 0.30);
  assert.equal(row.perDay, 0.01);
  assert.equal(goalRow({ target_amount: 0.31, saved_amount: 0.30 }, now).remaining, 0.01);
});
