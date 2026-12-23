import {useState} from 'react';
import {useApp} from '../state/useApp';
import {paired,shellStatus} from '../services/shell.js';
import {upiApps} from '../domain/upi.js';
import {colors} from '../theme/tokens';

export default function UpiSync({inHistory=false}){
  const {state,go,checkCaptures}=useApp();
  const [busy,block]=useState(false);
  const [result,report]=useState('');
  const [settings,configure]=useState(false);
  if(!paired()||state.privacy)return null;
  async function sync(){
    if(busy)return;
    block(true);configure(false);report('');
    try{
      const status=await shellStatus();
      const names=status.sources.filter(name=>upiApps.includes(name));
      if(!status.granted||!names.length||!state.rcsCaptureEnabled){
        configure(true);
        report(!status.granted?'Allow notification access first.':'Enable your payment apps in Connected apps.');
        return;
      }
      const stats=await checkCaptures('upi');
      if(!stats){report('Could not check payment alerts. Retry when unlocked.');return;}
      report(names.join(' · ')+' — '+stats.read+' new alerts · '+stats.linked+' linked · '+stats.pending+' awaiting review'+
        (stats.ignored?' · '+stats.ignored+' unrecognised':'')+
        (!status.connected?' · Listener disconnected. Check Connected apps.':''));
      configure(!status.connected);
    }catch{report('Could not check Android notification access.');configure(true);}
    finally{block(false);}
  }
  const style={minHeight:44,borderRadius:22,padding:'0 14px',color:colors.primary,background:colors.primaryTint,fontWeight:600};
  return <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
    <button type="button" style={style} onClick={sync} disabled={busy||state.processing}>{busy?'Checking…':'Sync UPI'}</button>
    <small role="status" style={{flex:result?'1 1 100%':'1 1 130px',lineHeight:1.5}}>{result||'Payment app notifications'}</small>
    {configure&&<button style={style} onClick={()=>go('connections')}>Connected apps →</button>}
    {!!result&&!inHistory&&<button style={style} onClick={()=>go('upi')}>UPI activity →</button>}
  </div>;
}
