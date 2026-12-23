// Keep the bank RRN separate from the provider's transaction identifier.
export function upiRef(text) {
  const s=String(text||'');
  const bank=s.match(/\b(?:UTR|RRN|(?:UPI[\s/.-]*)?ref(?:erence)?)(?:[\s.:#/-]*(?:no|num(?:ber)?|id))?[\s.:#=/-]+(\d{12})(?![\w-])/i);
  return bank?.[1] || s.match(/\b(?:UPI[\s/:#-]+(?:(?:DR|CR)[\s/:#-]+)?|(?:UPI\s*)?(?:txn|transaction|trans)[\s.:-]*(?:no|number|id|ref)?[\s.:#=/-]+)(\d{12})(?![\w-])/i)?.[1] || '';
}

export function providerId(text){
  const id=String(text||'').match(/\b(?:UPI[\s./:-]*)?(?:txn|transaction|trans)[\s.:-]*(?:id|no|number)[\s.:#=-]+([a-z0-9][a-z0-9_-]{7,63})(?![\w@-])/i)?.[1];
  return id && /\d/.test(id) && id!==upiRef(text) ? id : '';
}
