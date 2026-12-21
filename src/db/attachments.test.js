import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {listFiles,readFile,saveFile,removeFiles} from './attachments.js';

function fixture(t){
  const sql=new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  sql.exec("CREATE TABLE transactions(id TEXT PRIMARY KEY);CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT);INSERT INTO transactions VALUES ('a'),('a.b'),('*')");
  return {
    query:(stmt,args=[])=>({values:sql.prepare(stmt).all(...args)}),
    run:(stmt,args)=>sql.prepare(stmt).run(...args),
    beginTransaction:()=>sql.exec('BEGIN'),
    commitTransaction:()=>sql.exec('COMMIT'),
    rollbackTransaction:()=>sql.exec('ROLLBACK')
  };
}
const doc={name:'Sample.pdf',mime:'application/pdf',data:'data:application/pdf;base64,'+'A'.repeat(610000)};
test('private receipts round-trip across SQLite chunks and never appear in exportable settings',async t=>{
  const db=fixture(t);
  await saveFile(db,'a','f1',doc);
  const [info]=await listFiles(db,'a');
  assert.equal((await readFile(db,'a',info)).data,doc.data);
  assert.equal(db.query("SELECT * FROM settings WHERE key NOT GLOB 'local.*'").values.length,0);
  await assert.rejects(readFile(db,'a.b',info));
  db.run("DELETE FROM settings WHERE key LIKE ?",['%.001']);
  await assert.rejects(readFile(db,'a',info));
});
test('attachment cleanup cannot cross payment boundaries and invalid writes roll back',async t=>{
  const db=fixture(t);
  for(const id of ['a','a.b','*'])await saveFile(db,id,'doc',doc);
  await removeFiles(db,'*');
  await removeFiles(db,'a');
  assert.equal((await listFiles(db,'a.b')).length,1);
  await assert.rejects(saveFile(db,'missing','x',doc));
  await assert.rejects(saveFile(db,'a','*',doc));
  await assert.rejects(saveFile(db,'a','x',{...doc,mime:'text/html'}));
  for(let i=0;i<4;i++)await saveFile(db,'a','f'+i,doc);
  await assert.rejects(saveFile(db,'a','extra',doc));
  await removeFiles(db,'a','f1');
  assert.equal((await listFiles(db,'a')).length,3);
});
