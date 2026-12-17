import { protectBackup, readPortableFile } from './portable.js';
import { encodeSnapshot, decodeSnapshot } from './snapshot.js';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import * as repo from '../db/repo';

// "Easy Google Drive backup" without OAuth: we serialize all app data to a
// JSON file and open the native share sheet, where "Save to Drive" is one tap.
// This is a manual backup (user taps "Back up") — genuinely automatic
// background sync would require a Google OAuth client + the Drive API, which
// needs a Google Cloud project set up under the user's own account. See
// README "Backup".

export async function gatherData() {
  const [categories, transactions, budgets, reminders, goals, netWorthItems, warranties, warrantyDocuments, warrantyClaims, envelopes, merchantRules, smsIgnores, settings, eventBudgets, csvProfiles] = await Promise.all([
    repo.listCategories(),
    repo.listTransactions(),
    repo.listBudgets(),
    repo.listReminders(),
    repo.listGoals(),
    repo.listNetWorthItems(),
    repo.listWarranties(),
    repo.listWarrantyDocuments(),
    repo.listWarrantyClaims(),
    repo.listEnvelopes(),
    repo.listMerchantRules(),
    repo.listSmsIgnores(),
    repo.listSettingsForBackup(),
    repo.listEventBudgets(),
    repo.listCsvProfiles(),
  ]);
  return {
    app: 'Budget Tracker',
    backupVersion: 4,
    transactionUnit: 'INR_PAISA',
    exportedAt: new Date().toISOString(),
    categories,
    transactions,
    budgets,
    reminders,
    goals,
    netWorthItems,
    warranties,
    warrantyDocuments,
    warrantyClaims,
    envelopes,
    merchantRules,
    // The scan high-water mark + settings so a restore doesn't re-import. The
    // SMS log itself is deliberately NOT backed up: it can be hundreds of rows
    // (which made restore freeze), and it's no longer needed for de-dup — the
    // import guard skips any message whose time+amount+direction already exists.
    smsIgnores,
    settings,
    eventBudgets,
    csvProfiles,
  };
}

export async function backupToDrive(password = '') {
  const data = await gatherData();
  const plain = await encodeSnapshot(data);
  const json = password ? await protectBackup(plain, password) : plain;
  const filename = `budget-tracker-${password ? 'protected' : 'backup'}-${new Date().toISOString().slice(0, 10)}.json`;
  const result = await Filesystem.writeFile({
    path: filename,
    data: json,
    directory: Directory.Cache,
    encoding: 'utf8',
  });
  await Share.share({
    title: 'Budget Tracker backup',
    text: 'Save this to Google Drive to back up your data',
    url: result.uri,
  });
}

// Decode and validate before showing the merge preview.
export async function previewBackup(file, password) {
  const text = await readPortableFile(file, password);
  return (await decodeSnapshot(text)).data;
}

export async function restoreFromFile(file, password) {
  return repo.importBackup(await previewBackup(file, password));
}

export async function mergePreview(data) {
  return repo.importBackup(data);
}
