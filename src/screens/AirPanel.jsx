import {useEffect, useState} from 'react';
import {air, previewAir, downloadAir} from '../services/air.js';
import notes from '../releaseNotes.json';
import {Icon} from '../components/ui';

export default function AirPanel(){
  const [info, show] = useState(null);
  const [offer, setOffer] = useState(null);
  const [phase, set] = useState('loading');
  const [error, warn] = useState('');
  const [checked, stamp] = useState(0);
  const busy = ['loading','checking','downloading','restarting'].includes(phase);
  const ready = !!info?.next;
  const low = info?.freeMB < 64;
  const installed = info?.version || import.meta.env.VITE_APP_VERSION;
  const time = checked || info?.checked;
  const version = info?.next || offer?.version || installed;
  const changes = offer?.version === version ? offer.changes : notes.version === version ? notes.changes : [];
  useEffect(()=>{
    let active=true;
    air.status().then(s=>{if(active){show(s);set('idle');}}).catch(()=>{
      if(active){set('idle');warn('Update service unavailable. Try again.');}
    });
    return ()=>{active=false;};
  },[]);

  async function check(){
    warn(''); set('checking'); setOffer(null);
    try {
      const current=await air.status();
      show(current);
      if(current.next){set('idle');return;}
      const release=await previewAir(current);
      stamp(Date.now());
      setOffer(release);
      set(release?'offer':'current');
    } catch {set('idle');warn('Couldn’t check for updates. Check your connection and try again.');}
  }
  async function download(){
    set('downloading'); warn('');
    try {
      await downloadAir(offer);
      const status=await air.status();
      show(status);
      if(!status.next) throw Error();
    } catch {
      setOffer(null);
      warn('Couldn’t confirm the download. Check for updates again before continuing.');
    } finally {set('idle');}
  }
  async function restart(){
    set('restarting'); warn('');
    try {await air.restart({version:info.next});}
    catch {set('idle');warn('Restart failed. Close the app from Recents and reopen it.');}
  }
  const title=({loading:'Loading…',checking:'Checking for updates…',downloading:'Downloading and verifying…',
    restarting:'Restarting…',current:'You’re up to date'})[phase] ||
    (ready?'Ready to restart':offer?'Update available':'Air updates');
  return <section className="air-panel">
    <div role="status" aria-live="polite">
      <div className="air-mark"><Icon name={ready||phase==='current'?'check':'shield'} size={30}/></div>
      <h2>{title}</h2>
      <p>Web {installed}{(ready||offer)&&<> → {version}</>}{offer&&!ready&&' · '+(offer.size/1048576).toFixed(1)+' MB'}</p>
      {busy&&<progress aria-label={title}/>}
      {info?.reason&&!ready&&<p>{info.reason}</p>}
      {ready&&<p>{info.restartSupported?'Save your edits first. You can also finish updating the next time the app starts.':'Close Budget Tracker from Recents and reopen it. One-tap restart requires the RC6 APK.'}</p>}
      {low&&!ready&&<p>Free up space until at least 64 MB is available.</p>}
    </div>
    {changes.length>0&&<div className="air-notes"><strong>What’s new in {version}</strong>
      <ul>{changes.map((line,i)=><li key={i}>{line}</li>)}</ul></div>}
    {error&&<p role="alert">{error}</p>}
    {!busy&&(ready ? info.restartSupported&&<button className="air-main" onClick={restart}>Restart now</button> :
      offer ? <button className="air-main" disabled={low} onClick={download}>Download and update</button> :
      <button className="air-main" onClick={check}>Check for updates</button>)}
    {!busy&&offer&&!ready&&<button onClick={()=>{setOffer(null);set('idle');}}>Not now</button>}
    {time>0&&<small>Last checked {new Date(time).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}</small>}
    {info&&!ready&&installed!==(info.embedded||'1.9.0')&&<details>
      <summary>Recovery options</summary>
      <p>Restoring removes the current update. Only a newer release can be installed afterwards.</p>
      <button disabled={busy} onClick={()=>{
        if(window.confirm('Restore web '+(info.embedded||'1.9.0')+'? Saved records stay. Unsaved edits will be lost.'))
          air.restore().catch(()=>warn('Could not restore the built-in version.'));
      }}>Restore built-in web version</button>
    </details>}
  </section>;
}
