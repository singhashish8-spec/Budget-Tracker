import {useMemo} from 'react';
import {useApp} from './useApp';
import {setSetting} from '../db/repo';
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
  const {evidence:data}=useApp();
  return useMemo(()=>({data,map:evidenceMap(data)}),[data]);
}
