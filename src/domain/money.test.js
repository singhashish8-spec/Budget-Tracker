import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePaise, decimalRupees } from './money.ts';

test('canonical amounts retain paise without floating point multiplication', () => {
  assert.equal(parsePaise('123.45'), 12345);
  assert.equal(parsePaise('123'), 12300);
  assert.equal(parsePaise('0.1') + parsePaise('0.20'), 30);
  assert.equal(parsePaise('-0.01'), -1);
  for (const n of [0, 1, -1, 12345, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER]) {
    assert.equal(parsePaise(decimalRupees(n)), n);
  }
});

test('reject ambiguous units, extra precision and overflow', () => {
  for (const bad of [123, '', '1e2', '1,23', '0.005', '90071992547409.92']) {
    assert.throws(() => parsePaise(bad));
  }
  assert.throws(() => decimalRupees(1.1));
});

import { enteredRupees, transactionPaise } from './money.ts';
import { fmtInr } from '../utils/currency.js';
import { parseAmount } from '../services/csvImport.js';
import { parseQuickEntry } from '../services/quickAdd.js';
import { extractAmount } from '../services/smsParse.js';

test('manual, CSV, quick entry and SMS amounts agree with the INR export', () => {
  for (const amount of [enteredRupees('123.45'), parseAmount('₹123.45'),
    parseQuickEntry('₹123.45 lunch').amount, extractAmount('Rs.123.45 debited')]) {
    assert.equal(transactionPaise(amount), 12345);
    assert.equal(fmtInr(amount), '₹123.45');
  }
  assert.equal(enteredRupees('0.001'), 0);
  assert.equal(enteredRupees('.09'), 0.09);
});
