import test from 'node:test';
import assert from 'node:assert/strict';
import { billRow } from './selectors.js';

const emi = { kind: 'emi', term_count: 12, due_day: 31, start_at: +new Date(2024, 0, 1), amount: 500 };
test('expired schedule cannot prove any payments', () => {
  const row = billRow(emi, new Date(2026, 0, 1));
  assert.equal(row.scheduled, 12);
  assert.equal(row.paid, undefined);
  assert.match(row.typeText, /history unknown/i);
  assert.equal(row.periodStatus, 'Schedule ended');
});
test('clamp instalments in February without shifting March', () => {
  const count = (month, day) => billRow(emi, new Date(2024, month, day)).scheduled;
  assert.deepEqual([count(1, 28), count(1, 29), count(2, 30), count(2, 31)], [1, 2, 2, 3]);
});
test('a manual marker confirms one month only', () => {
  const row = billRow({ ...emi, paid_for: '2024-02' }, new Date(2024, 1, 20));
  assert.equal(row.paymentNote, 'Marked paid Feb 2024');
  assert.equal(row.scheduled, 1);
  assert.equal(billRow(emi, new Date(2023, 11, 1)).periodStatus, 'Upcoming');
});
