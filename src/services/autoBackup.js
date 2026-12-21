import { encodeSnapshot, decodeSnapshot } from './snapshot.js';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { gatherData } from './backup';
import { logError } from './errorLog';

// Android backup rules allow only the Data primary snapshot. The previous
// generation stays local. Other targets are best effort. A verified write
// cannot confirm that Android has uploaded a copy or will restore it.

const FILE = 'budget-tracker-autobackup.json';

const TARGETS = [
  // `cloud` = Android's backup agent picks this up (domain="file").
  { directory: Directory.Data, cloud: true, durable: false },
  // `durable` = outlives an uninstall on this device.
  { directory: Directory.Documents, cloud: false, durable: true },
  { directory: Directory.External, cloud: false, durable: false },
];

const PREVIOUS = 'budget-tracker-previous.json';
const files = [...TARGETS.map(t => ({ directory: t.directory, path: FILE })),
  { directory: Directory.Data, path: PREVIOUS }];

// Serialise writes and erasure so an older job cannot finish after a reset.
let pending = Promise.resolve();
function enqueue(task) {
  const result = pending.then(task);
  pending = result.catch(() => {});
  return result;
}
export function writeAutoBackup() { return enqueue(writeSnapshot); }
export function clearAutoBackup() { return enqueue(clearSnapshots); }

async function read(file) {
  const { data } = await Filesystem.readFile({ ...file, encoding: Encoding.UTF8 });
  return data;
}

async function verifiedWrite(file, data) {
  await Filesystem.writeFile({ ...file, data, encoding: Encoding.UTF8, recursive: true });
  if (await read(file) !== data) throw new Error('Snapshot read-back failed');
}

async function writeSnapshot() {
  const data = await gatherData();
  const json = await encodeSnapshot(data);
  const result = { ok: false, cloud: false, durable: false, at: null };

  for (const t of TARGETS.filter(target=>target.directory===Directory.Data)) {
    try {
      const file = { directory: t.directory, path: FILE };
      if (t.directory === Directory.Data) {
        let old;
        try {
          const text = await read(file);
          const prior = await decodeSnapshot(text);
          if (prior.count) old = text;
        } catch { /* missing or damaged primary must never displace the previous copy */ }
        if (old) await verifiedWrite({ ...file, path: PREVIOUS }, old);
      }
      await verifiedWrite(file, json);
      result.ok = true;
      result.at = Date.now();
      if (t.cloud) result.cloud = true;
      if (t.durable) result.durable = true;
    } catch (err) {
      // This location refused us (permissions / scoped storage). The others
      // are independent, so keep going rather than giving up entirely — but
      // record it: a snapshot silently failing to write is the difference
      // between "protected" and "believes they're protected", and the user has
      // no way to tell those apart from the UI.
      logError('autoBackup.write', err, `directory=${t.directory}`);
    }
  }
  // Every location refused. Settings shows "last backup" from the previous
  // successful run, so without this there is nothing anywhere saying the safety
  // net stopped working.
  if (!result.ok) logError('autoBackup.write', new Error('No backup location accepted the snapshot'), `targets=${TARGETS.length}`);
  return result;
}

export async function readAutoBackup() {
  await pending;
  let newest = null;
  for (const file of files) {
    try {
      const candidate = await decodeSnapshot(await read(file));
      if (!newest || candidate.when > newest.when) {
        newest = { ...candidate, external:file.directory!==Directory.Data, directory: file.directory, previous: file.path === PREVIOUS };
      }
    } catch { /* missing, malformed or incompatible copy — continue */ }
  }
  // A newer, intentionally empty backup supersedes older records.
  return newest?.count ? newest : null;
}

// Deletes every automatic snapshot we've written.
//
// Needed for a genuine "reset everything": wiping only the database leaves
// these files behind, and the very next launch spots one and offers to restore
// the data the user just asked to be rid of. Best-effort per location — a
// missing file is the desired end state, not an error.
async function clearSnapshots() {
  let removed = 0;
  for (const file of files) {
    try {
      await Filesystem.deleteFile(file);
      removed += 1;
    } catch {
      // Not present here, or not writable — either way nothing to clean up.
    }
  }
  return removed;
}

// Read and verify under the same queue as rotation. Do not retain document payloads in status.
export function inspectSnapshots(){
  return enqueue(async()=>{
    const results=[];
    for(const path of [FILE,PREVIOUS]){
      const previous=path===PREVIOUS;
      try{
        const text=await read({directory:Directory.Data,path});
        const {when,count,checked}=await decodeSnapshot(text);
        results.push({previous,when,count,checked});
      }catch{results.push({previous,unavailable:true});}
    }
    return results;
  });
}

export function previewSnapshot(previous){
  return enqueue(async()=>{
    const path=previous?PREVIOUS:FILE;
    return (await decodeSnapshot(await read({directory:Directory.Data,path}))).data;
  });
}
