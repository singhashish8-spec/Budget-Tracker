import {sourceName} from './providers.js';

export function permitted(item,enabled){
  const source=sourceName(item);
  return !!source&&enabled.includes(source);
}

// Collapse concurrent polling. A foreground clipboard request must still run once.
export function serialCapture(run){
  let active=null,full=false;
  function dispatch(only=false){
    if(active){
      if(only==='upi'||active.upi)return active.then(()=>dispatch(only));
      if(!only)full=true;
      return active;
    }
    active=Promise.resolve().then(async()=>{
      try{
        let result=await run(only);
        if(full&&only)result=await run(false);
        return result;
      }finally{active=null;full=false;}
    });
    active.upi=only==='upi';
    return active;
  }
  return dispatch;
}

export function retryDelay(failures){
  return 12000*2**Math.min(4,failures);
}

export const journalKey='local.automation.v1';
export function captureJournal(previous,stats,at){
  const count=n=>Number.isSafeInteger(n)&&n>=0?n:0;
  const clean=r=>({at:count(r.at),failed:r.failed===true,read:count(r.read),linked:count(r.linked),
    review:count(r.review),ignored:count(r.ignored),bills:count(r.bills)});
  const rows=Array.isArray(previous)?previous.filter(Boolean).slice(0,19).map(clean):[];
  return [clean({...stats,at}),...rows];
}

export function captureAdvice(info,failed){
  if(!info.granted)return 'Restore notification access in Android settings to resume capture.';
  if(!info.sources.length)return 'Choose a source to start capture.';
  if(!info.connected)return 'Listener disconnected. Reconnect and refresh status.';
  if(info.failed||failed)return 'Last check failed. Retry saved alerts. Check Activity before entering a payment manually.';
  if(info.dropped)return 'Some alerts expired or overflowed. Compare Activity with your statement for gaps.';
  return 'Listener connected. A quiet source does not prove that all payments were captured.';
}
