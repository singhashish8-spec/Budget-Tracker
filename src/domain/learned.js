export function memoryKey(t){
  if(!t||t.adjustment||t.bnpl||/^Pay-later \(/.test(t.note||''))return '';
  const direction=t.type==='income'?'income':'expense';
  const address=String(t.upiInfo?.vpa||t.vpa||'').trim().toLowerCase();
  if(/^[\w.-]+@[\w.-]+$/.test(address))return 'learn:'+direction+':upi:'+address;
  const name=String(t.merchant||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
  if(name.length<3||!/[\p{L}]/u.test(name)||/^(?:unknown|cash|payment|transfer|upi|credit|debit|refund|income|money received|bank transfer|upi payment|other|expense|merchant|unidentified billing|payment received)$/.test(name))return '';
  return 'learn:'+direction+':name:'+name;
}
