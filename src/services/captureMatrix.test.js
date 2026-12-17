import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSms } from './smsParse.js';

// Synthetic stress matrix. Report coverage separately from precision.
// No claim about real banks follows from repeated template variations.
test('600 synthetic alerts: 300 posted, 300 non-payment controls', t => {
  let correct = 0, posted = 0, positive = 0;
  for (let i = 0; i < 50; i++) {
    const amount = (123456 + i * 137) / 100;
    const figure = amount.toLocaleString('en-IN', {minimumFractionDigits: 2});
    const money = ['Rs.', 'INR ', '₹'][i % 3] + figure;
    const ref = 600000000000 + i;
    const cases = [
      ['expense', money + ' debited from A/c XX1234 to VPA shop@ybl. Ref ' + ref],
      ['income', money + ' credited to A/c XX1234 by NEFT. Ref ' + ref],
      ['expense', 'Avl Bal Rs.24,999 after debit of ' + money + ' at STORE'],
      ['expense', 'You spent ' + money + ' on your card XX1234 at MARKET'],
      ['income', 'A/c XX5678 credited with ' + money + ' via UPI. Ref ' + ref],
      ['expense', money + ' paid to MERCHANT via UPI. Ref ' + ref],
      [null, 'EMI of ' + money + ' will be debited on 15-Jan-27. Maintain balance.'],
      [null, 'Your card transaction of ' + money + ' was declined.'],
      [null, 'Payment of ' + money + ' failed. Please retry.'],
      [null, 'Your credit card bill of ' + money + ' is due by 18-Jan-27. Pay now.'],
      [null, '123456 is the OTP for your transaction of ' + money + '. Do not share.'],
      [null, 'Customer has requested ' + money + ' via UPI. Approve in your app.'],
    ];
    for (const [expected, text] of cases) {
      const actual = parseSms(text);
      if (expected) positive++;
      else assert.equal(actual, null, text);
      if (!actual) continue;
      posted++;
      if (actual.amount === amount && actual.type === expected) correct++;
    }
  }
  t.diagnostic(`Correct: ${correct}, posted: ${posted}, positive controls: ${positive}`);
  assert.ok(correct / posted >= 0.99);
  assert.equal(correct, positive);
});
