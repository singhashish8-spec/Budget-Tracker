import { buildReportHtml } from './reportHtml.js';
import { encodeSnapshot } from './snapshot.js';
import { zipSync, strToU8 } from 'fflate';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { gatherData } from './backup';
import { formatErrors } from './errorLog';
import { buildTransactionsCsv } from './csvFormat';

// Bundles everything exportable into one file via a browser-side zip
// (fflate) rather than a server-side library (archiver is Node-only and
// can't run in the WebView): the CSV, the HTML report, the full JSON backup,
// and every warranty document (bills, warranty cards, PDFs) — which live in
// the database as base64 data URLs and are otherwise only viewable one at a
// time inside the app.
const CSV_BOM = String.fromCharCode(0xfeff);

// buildCsvText used to carry its own independent copy of the formula-
// injection guard and cell formatting — which is exactly how a
// negative-amount bug (every expense turned into a text cell, silently
// undercounting a spreadsheet SUM() of the column) shipped here and in
// exportReport.js at once, unnoticed in either place. Now shared.
function buildCsvText(txns, categories) {
  return buildTransactionsCsv(txns, categories, CSV_BOM);
}

const EXT_BY_MIME = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function extFor(mime) {
  return EXT_BY_MIME[mime] || (mime || '').split('/')[1] || 'bin';
}

// A data: URL ("data:image/jpeg;base64,...") to raw bytes, for zipping —
// documents are stored this way so they ride along in the JSON backup too.
function dataUrlToBytes(dataUrl) {
  const b64 = String(dataUrl || '').split(',')[1] || '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// Filesystem-safe name: strip anything that isn't alphanumeric/space/dash,
// so a product name with slashes or emoji can't produce a bad path.
function safeName(s, fallback) {
  const cleaned = String(s ?? '').replace(/[^a-zA-Z0-9 _-]/g, '').trim();
  return cleaned || fallback;
}

export async function exportAllAsZip() {
  const data = await gatherData();
  const csv = buildCsvText(data.transactions, data.categories);
  const html = buildReportHtml(data.transactions, data.categories);
  const json = await encodeSnapshot(data);

  const stamp = new Date().toISOString().slice(0, 10);
  const files = {
    [`transactions-${stamp}.csv`]: strToU8(csv),
    [`report-${stamp}.html`]: strToU8(html),
    [`backup-${stamp}.json`]: strToU8(json),
    // The on-device error log. Carries no financial content by construction
    // (see services/errorLog.js) — it exists so a problem can be handed over
    // as text instead of a screenshot of a scrolling list.
    [`diagnostics-${stamp}.txt`]: strToU8(formatErrors()),
  };

  // Every warranty document, grouped under documents/<product>/ so a
  // household with several products doesn't get one flat pile of bills.
  const warrantyById = Object.fromEntries((data.warranties ?? []).map((w) => [w.id, w]));
  const usedNames = new Set();
  for (const doc of data.warrantyDocuments ?? []) {
    if (!doc?.data) continue;
    const product = safeName(warrantyById[doc.warranty_id]?.product, 'Unlinked');
    const docName = safeName(doc.name, 'Document');
    let path = `documents/${product}/${docName}.${extFor(doc.mime)}`;
    let n = 1;
    while (usedNames.has(path)) path = `documents/${product}/${docName}-${++n}.${extFor(doc.mime)}`;
    usedNames.add(path);
    try {
      files[path] = dataUrlToBytes(doc.data);
    } catch {
      // A corrupt data URL costs only itself, not the whole export.
    }
  }

  const zipped = zipSync(files, { level: 6 });

  // Filesystem.writeFile expects base64 for binary content.
  let binary = '';
  for (let i = 0; i < zipped.length; i++) binary += String.fromCharCode(zipped[i]);
  const base64 = btoa(binary);

  const filename = `budget-tracker-export-${stamp}.zip`;
  const result = await Filesystem.writeFile({
    path: filename,
    data: base64,
    directory: Directory.Cache,
  });
  await Share.share({ title: filename, url: result.uri });
}
