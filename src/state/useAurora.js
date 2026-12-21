import {useState,useEffect,useMemo} from 'react';
import {useApp} from './useApp';
import {setSetting} from '../db/repo';
import {summary} from '../services/commerce';
import {defaults,evidenceMap,preferences} from '../domain/aurora';

export function useAurora(){
  const {state,set,showToast}=useApp();
  const prefs=state.aurora||defaults;
  function save(patch,undo=false){
    const next=preferences({...prefs,...patch});
    set({aurora:next,auroraUndo:undo?null:prefs});
    setSetting('local.aurora',JSON.stringify(next)).catch(()=>showToast('Changes only apply this session. Storage failed.','error'));
  }
  return {prefs,save,undo:state.auroraUndo?()=>save(state.auroraUndo,true):null};
}
export function useEvidence(){
  const {state}=useApp();
  const [data,update]=useState(null);
  useEffect(()=>{
    let active=true;
    summary(state.txns).then(result=>{if(active)update(result);}).catch(()=>{if(active)update({error:true});});
    return ()=>{active=false;};
  },[state.txns,state.billRevision]);
  return useMemo(()=>({data,map:evidenceMap(data)}),[data]);
}
