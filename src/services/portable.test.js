import test from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { protectBackup, openBackup, readPortableFile } from './portable.js';

test('portable backups use fresh randomness and reject wrong passwords or changed content', async () => {
  const input = JSON.stringify({merchant:'Synthetic ₹123'});
  const password = 'test-only-secret';
  const sealed = await protectBackup(input,password);
  assert.notEqual(sealed, await protectBackup(input,password));
  assert.ok(!sealed.includes('Synthetic'));
  assert.equal(await openBackup(sealed,password),input);
  await assert.rejects(openBackup(sealed,'wrong'));
  const changed = JSON.parse(sealed);
  changed.data = (changed.data.startsWith('A') ? 'B' : 'A') + changed.data.slice(1);
  await assert.rejects(openBackup(JSON.stringify(changed),password));
  await assert.rejects(protectBackup(input,'short'));
});

test('ZIP restore reads exactly one embedded backup and ignores documents', async () => {
  const name = 'backup-2026-12-17.json';
  const data = strToU8('{"transactions":[]}');
  const from = entries => readPortableFile(new File([zipSync(entries)],'archive.zip'));
  assert.equal(await from({[name]:data, 'documents/receipt.json':strToU8('wrong')}),'{"transactions":[]}');
  await assert.rejects(from({'report.html':data}));
  await assert.rejects(from({[name]:data,'backup-2026-12-18.json':data}));
});
