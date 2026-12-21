// Split base64 into small SQLite rows for Android cursor windows.
// Device-local settings are excluded by both backup and restore.
import {atomic} from './atomic.js';
const root=id=>'local.receipt.'+encodeURIComponent(id).replaceAll('*','%2A').replaceAll('.','%2E')+'.';
const chunk=256*1024;
export const receiptLimit=4;
export async function listFiles(db,id){
  const rows=await db.query("SELECT value FROM settings WHERE key GLOB ? ORDER BY key",[root(id)+'*.info']);
  return rows.values.map(r=>JSON.parse(r.value));
}
export async function saveFile(db,id,key,doc){
  if(!/^[a-zA-Z0-9_-]+$/.test(key)||!['application/pdf','image/jpeg'].includes(doc.mime)||
    !doc.data.startsWith('data:'+doc.mime+';base64,')||doc.data.length>4*1024*1024+64)throw Error('Unsupported receipt');
  await atomic(db,async conn=>{
    if(!(await conn.query('SELECT id FROM transactions WHERE id=?',[id])).values.length)throw Error('Payment missing');
    if((await listFiles(conn,id)).length>=receiptLimit)throw Error('Limit reached');
    const base=root(id)+key+'.';
    const info={key,mime:doc.mime,name:doc.name.slice(0,120),length:doc.data.length};
    await conn.run('INSERT INTO settings(key,value) VALUES (?,?)',[base+'info',JSON.stringify(info)]);
    for(let i=0;i<doc.data.length;i+=chunk){
      await conn.run('INSERT INTO settings(key,value) VALUES (?,?)',[base+String(i/chunk).padStart(3,'0'),doc.data.slice(i,i+chunk)]);
    }
  });
}
export async function readFile(db,id,info){
  if(!/^[a-zA-Z0-9_-]+$/.test(info.key))throw Error('Invalid file');
  const rows=await db.query('SELECT value FROM settings WHERE key GLOB ? ORDER BY key',[root(id)+info.key+'.[0-9]*']);
  const data=rows.values.map(r=>r.value).join('');
  if(data.length!==info.length||!data.startsWith('data:'+info.mime+';base64,'))throw Error('Incomplete file');
  return {...info,data};
}
export async function removeFiles(db,id,key){
  if(key!==undefined&&!/^[a-zA-Z0-9_-]+$/.test(key))throw Error('Invalid file');
  await db.run('DELETE FROM settings WHERE key GLOB ?',[root(id)+(key===undefined?'':key+'.')+'*']);
}
