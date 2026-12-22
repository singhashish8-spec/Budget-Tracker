import {availableRelease} from './airRelease.js';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {LATEST_SCHEMA_VERSION} from '../db/schema.js';
import {shellStatus} from './shell.js';

export const air=registerPlugin('AirUpdates');
export const hasAir=()=>Capacitor.isPluginAvailable('AirUpdates');

export async function previewAir(status){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),12000);
  try{
    const response=await fetch('https://raw.githubusercontent.com/singhashish8-spec/Budget-Tracker/air-android-11/release.json',
      {cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal});
    if(!response.ok) throw Error('Announcement unavailable');
    return availableRelease(await response.json(),status);
  }finally{clearTimeout(timer);}
}

let checking;
export function downloadAir({version,sha256}){
  if(!checking) checking=air.check({version,sha256}).finally(()=>{checking=null;});
  return checking;
}
let started=false;
export async function confirmBoot(){
  if(!hasAir()||started)return;
  const shell=await shellStatus();
  if(![11,12,13].includes(shell?.code)||shell.bridge!==2||LATEST_SCHEMA_VERSION!==14)return;
  await air.ready({version:import.meta.env.VITE_APP_VERSION,schema:LATEST_SCHEMA_VERSION});
  started=true;
}
