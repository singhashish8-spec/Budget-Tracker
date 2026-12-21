import {Capacitor,registerPlugin} from '@capacitor/core';
import {LATEST_SCHEMA_VERSION} from '../db/schema.js';
import {shellStatus} from './shell.js';

export const air=registerPlugin('AirUpdates');
export const hasAir=()=>Capacitor.isPluginAvailable('AirUpdates');
let checking;
export function checkAir(){
  if(!checking) checking=air.check().finally(()=>{checking=null;});
  return checking;
}
let started=false;
export async function confirmBoot(){
  if(!hasAir()||started)return;
  const shell=await shellStatus();
  if(![11,12].includes(shell?.code)||shell.bridge!==2||LATEST_SCHEMA_VERSION!==14)return;
  await air.ready({version:import.meta.env.VITE_APP_VERSION,schema:LATEST_SCHEMA_VERSION});
  started=true;
  const status=await air.status();
  if(!status.next&&!status.reason&&Date.now()-status.checked>6*3600000)await checkAir();
}
