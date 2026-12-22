export function upiRef(text) {
  return String(text||'').match(/(?:\bUPI\/(?:DR|CR)\/|\bUPI[ /:#-]+|\b(?:UPI\s*)?(?:UTR|RRN|ref(?:erence)?|txn|transaction)\s*(?:no\.?|number|id)?[\s.:#-]+)(\d{12})\b/i)?.[1] || '';
}
