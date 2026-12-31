import {memoryKey} from '../domain/learned.js';
export default function MemoryScope({txn,control}){
  const key=memoryKey(txn);
  if(!key)return null;
  return <label style={{display:'block',marginBlock:8,fontSize:13}}>
    Match by {key.includes(':upi:')?'UPI address':'merchant name'} · {txn.type==='income'?'incoming':'outgoing'}
    <select key={txn.id} ref={control} defaultValue="future" style={{display:'block',width:'100%',background:'var(--c-bgApp)',color:'var(--c-ink)',padding:10,borderRadius:12}}>
      <option value="once">This payment only</option>
      <option value="future">Remember for future payments</option>
      <option value="all">Replace all matching past and future categories</option>
    </select>
  </label>;
}
