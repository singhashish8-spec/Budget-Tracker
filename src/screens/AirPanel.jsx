import { useEffect,useState } from 'react';
import {air,checkAir} from '../services/air.js';
import {colors} from '../theme/tokens';

export default function AirPanel(){
  const [info,show]=useState(null);
  const [busy,block]=useState(false);
  const [message,say]=useState('');
  useEffect(()=>{air.status().then(show).catch(()=>say('Update service unavailable.'));},[]);
  const style={padding:14,borderRadius:14,minHeight:48,color:colors.primary,border:'1px solid currentColor'};
  async function check(){
    block(true);
    try{
      const result=await checkAir();
      show(await air.status());
      say(result.updated?'Signature and compatibility verified.':result.empty?'No release on this channel yet.':'No newer compatible release.');
    }catch{say('Could not download or verify the update. Check your connection and free space. Your existing version is unchanged.');}
    finally{block(false);}
  }
  return <div style={{display:'grid',gap:12,marginBlock:16}}>
    <b>Signed air updates · Web {info?.version||import.meta.env.VITE_APP_VERSION}</b>
    <span>Schema 14 · {info?.freeMB??'…'} MB free</span>
    {info?.freeMB<64&&<strong>Free up storage before updating. Keep your backup.</strong>}
    {info?.reason&&!info.next&&<span>{info.reason}</span>}
    {info?.checked>0&&<small>Last checked {new Date(info.checked).toLocaleString('en-IN')}</small>}
    {info?.next&&<strong>Web {info.next} is downloaded. Save your edits, swipe Budget Tracker away from Recents and open it again. No install button is needed.</strong>}
    <button style={style} disabled={busy||!!info?.next} onClick={check}>{busy?'Verifying…':'Check for air updates'}</button>
    <span role="status">{message}</span>
    {info?.version&&!info.next&&info.version!==(info.embedded||'1.9.0')&&<details>
      <summary>Recovery options</summary>
      <p>Restoring removes your current web update. You will need a newer release to update again.</p>
      <button style={style} disabled={busy} onClick={()=>{
      if(window.confirm('Return to web '+(info.embedded||'1.9.0')+'? This update cannot be installed again. Saved records stay. Unsaved edits will be lost.'))air.restore().catch(()=>say('Could not restart.'));
    }}>Restore built-in web version</button></details>}
  </div>;
}
