import { Capacitor, registerPlugin } from '@capacitor/core';
const shell=registerPlugin('BudgetShell');
export const paired=()=>Capacitor.isPluginAvailable('BudgetShell');
export function validShell(s) {
  return s?.bridge===2 && Number.isInteger(s.code) && s.code>=8 &&
    typeof s.version==='string' && typeof s.granted==='boolean' &&
    Array.isArray(s.available) && Array.isArray(s.sources) &&
    s.available.every(v=>typeof v==='string') && s.sources.every(v=>s.available.includes(v));
}
export async function shellStatus(){
  if(!paired()) return null;
  const state=await shell.getCapabilities();
  if(!validShell(state)) throw Error('Unsupported Android bridge');
  return state;
}
let generation=0;
export const captureGeneration=()=>generation;
export async function selectSources(sources){
  if(!paired()) return;
  const state=await shellStatus();
  if(!sources.every(x=>state.available.includes(x))) throw Error('Check selected sources');
  generation++;
  await shell.selectSources({sources,confirmed:true});
}
export const resetCapture=()=>{generation++;return shell.resetCapture();};
export const readBatch=()=>shell.readBatch();
export async function acknowledge(eventId){
  if(eventId) await shell.acknowledge({ids:[eventId]});
}
export const forgetSource=source=>{generation++;return shell.forgetSource({source});};
export const reconnectListener=()=>shell.reconnect();
