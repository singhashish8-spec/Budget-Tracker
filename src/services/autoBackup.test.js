import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { encodeSnapshot, decodeSnapshot } from './snapshot.js';

const legacy = { app: 'Budget Tracker', backupVersion: 3, transactions: [],
  exportedAt: '2026-01-01T00:00:00Z', envelopes: [{ category_id: 'food', period_key: '2026-01', assigned: 10 }] };

test('snapshot accepts legacy envelopes and detects malformed or altered files', async () => {
  assert.equal((await decodeSnapshot(JSON.stringify(legacy))).count, 1);
  const encoded = await encodeSnapshot(legacy);
  await assert.rejects(decodeSnapshot(encoded.replace('"assigned":10', '"assigned":11')), /checksum/);
  for (const bad of [{ backupVersion: 999 }, { goals: {} }, { exportedAt: 'invalid' }, { transactions: [null] }]) {
    await assert.rejects(decodeSnapshot(JSON.stringify({ ...legacy, ...bad })));
  }
});

test('automatic rotation, corrupt primary fallback, failed writes, clear and empty snapshots', async t => {
  const storage = new Map();
  let snapshot = legacy;
  let truncate = false;
  const key = f => f.directory + '/' + f.path;
  globalThis.mockFiles = {
    readFile: f => ({ data: storage.get(key(f)) }),
    writeFile(f) {
      if (f.directory !== 'Data') storage.set('unexpected external write',true);
      storage.set(key(f), truncate && f.path.includes('autobackup') ? '{' : f.data);
    },
    deleteFile: f => storage.delete(key(f)),
  };
  globalThis.mockGather = () => snapshot;
  const mocks = {
    '@capacitor/filesystem': "export const Filesystem=globalThis.mockFiles, Directory={Data:'Data',Documents:'Documents',External:'External'}, Encoding={UTF8:'utf8'}",
    './backup': 'export const gatherData=globalThis.mockGather',
    './errorLog': 'export const logError=()=>{}',
  };
  const hooks = registerHooks({ resolve(name, context, next) {
    if (Object.hasOwn(mocks, name)) return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(mocks[name]) };
    return next(name, context);
  } });
  t.after(() => { hooks.deregister(); delete globalThis.mockFiles; delete globalThis.mockGather; });
  const { writeAutoBackup, readAutoBackup, clearAutoBackup,inspectSnapshots,previewSnapshot } = await import('./autoBackup.js');
  assert.equal((await writeAutoBackup()).ok, true);
  snapshot = { ...legacy, exportedAt: '2026-02-01T00:00:00Z' };
  truncate = true;
  assert.equal((await writeAutoBackup()).ok, false);
  assert.equal(storage.has('unexpected external write'),false);
  const fallback = await readAutoBackup();
  assert.equal(fallback.previous, true);
  const status=await inspectSnapshots();
  assert.equal(status[0].unavailable,true);
  assert.equal(status[1].checked,true);
  assert.equal(status[1].data,undefined);
  await assert.rejects(previewSnapshot(false));
  assert.deepEqual(await previewSnapshot(true),legacy);
  assert.equal(fallback.exportedAt, legacy.exportedAt);
  truncate = false;
  await writeAutoBackup();
  const path = 'Documents/budget-tracker-autobackup.json';
  storage.set(path, JSON.stringify({...legacy,exportedAt:'2026-04-01T00:00:00Z'}));
  const external=await readAutoBackup();
  assert.equal(external.external,true);
  assert.equal(external.checked,false);
  storage.set(path, JSON.stringify({ ...legacy, backupVersion: 999, exportedAt: '2026-05-01T00:00:00Z' }));
  assert.equal((await readAutoBackup()).exportedAt, snapshot.exportedAt);
  snapshot = { ...legacy, envelopes: [], exportedAt: '2026-03-01T00:00:00Z' };
  await writeAutoBackup();
  assert.equal(await readAutoBackup(), null);
  await Promise.all([writeAutoBackup(), clearAutoBackup()]);
  assert.equal(storage.size, 0);
});
