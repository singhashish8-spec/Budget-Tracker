import { atomic } from './atomic.js';
import { transactionPaise } from '../domain/money.ts';

// Old bundles may update only rupees. Never round or replace the original column.
export async function repairPaise(connection){
  const rows=(await connection.query('SELECT id,amount,amount_paise FROM transactions WHERE amount_paise IS NULL OR amount != amount_paise / 100.0')).values??[];
  if(!rows.length)return 0;
  await atomic(connection,async db=>{
    for(const t of rows){
      const value=transactionPaise(t.amount);
      await db.run('UPDATE transactions SET amount_paise=? WHERE id=? AND amount=?',[value,t.id,t.amount]);
    }
  });
  return rows.length;
}
