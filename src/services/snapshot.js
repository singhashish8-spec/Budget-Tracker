import { validateBackup } from '../db/restore.js';

const collections = [
  'transactions', 'budgets', 'goals', 'reminders', 'netWorthItems', 'warranties',
  'warrantyClaims', 'warrantyDocuments', 'envelopes', 'eventBudgets', 'csvProfiles',
  'merchantRules', 'smsIgnores',
];

async function digest(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
}

export async function encodeSnapshot(data) {
  validateBackup(data);
  return JSON.stringify({ ...data, snapshotSha256: await digest(data) });
}

export async function decodeSnapshot(text) {
  const { snapshotSha256, ...data } = JSON.parse(text);
  if (snapshotSha256 !== undefined && snapshotSha256 !== await digest(data)) {
    throw new Error('Snapshot checksum mismatch');
  }
  validateBackup(data);
  const count = collections.reduce((n, key) => n + (data[key]?.length ?? 0), 0);
  const when = data.exportedAt == null ? 0 : Date.parse(data.exportedAt);
  if (!Number.isFinite(when)) throw new Error('Invalid snapshot timestamp');
  return { data, count, when, checked:snapshotSha256!==undefined, exportedAt: data.exportedAt ?? null };
}
