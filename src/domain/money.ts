// Canonical decimal INR text only. Strip currency and grouping at the input boundary.
// Keep this separate from schema 13, where 123 currently means 123 rupees.
export function parsePaise(text: string): number {
  if (typeof text !== 'string' || !/^-?\d{1,14}(?:\.\d{1,2})?$/.test(text)) {
    throw new TypeError('Expected rupees with at most two decimal places');
  }
  const [whole, fraction = ''] = text.split('.');
  const amount = Number(whole + fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount)) throw new RangeError('Amount exceeds safe paise range');
  return amount === 0 ? 0 : amount;
}

export function decimalRupees(paise: number): string {
  if (!Number.isSafeInteger(paise)) throw new RangeError('Expected safe integer paise');
  const digits = String(Math.abs(paise)).padStart(3, '0');
  return (paise < 0 ? '-' : '') + digits.slice(0, -2) + '.' + digits.slice(-2);
}

// The existing UI and older bundles still read numeric rupees. Reject values
// that cannot make an exact round trip through this compatibility field.
export function transactionPaise(rupees: string | number): number {
  const paise = parsePaise(String(rupees));
  if (paise < 0 || parsePaise(String(paise / 100)) !== paise) {
    throw new RangeError('Invalid transaction amount');
  }
  return paise;
}

export function enteredRupees(value: string | number): number {
  try {
    return transactionPaise(String(value).replace(/^\./, '0.').replace(/\.$/, '')) / 100;
  } catch {
    return 0;
  }
}

// Validate decimal precision before writing a rupee-denominated column.
export function exactRupees(value: string | number): number {
  return transactionPaise(value) / 100;
}

export function addMoney(a: number, b: number): number {
  const sum = Math.round(a * 100) + Math.round(b * 100);
  if (!Number.isSafeInteger(sum)) throw new RangeError('Invalid money total');
  return sum / 100;
}
