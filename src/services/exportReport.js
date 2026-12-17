import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { buildReportHtml } from './reportHtml.js';
import { printHtmlAsPdf } from './nativeTools';
import { buildTransactionsCsv } from './csvFormat';

// csvCell/csvNumber/buildCsv used to be defined here directly, duplicating
// zipExport.js's independent copy of the same logic — which is exactly how
// a negative-amount formula-guard bug (every expense amount turned into a
// text cell, so a spreadsheet's own SUM() silently skipped it) shipped in
// both places at once. Now shared from ./csvFormat.
export function buildCsv(txns, categories) {
  return buildTransactionsCsv(txns, categories);
}

async function writeAndShare(filename, data) {
  const result = await Filesystem.writeFile({
    path: filename,
    data,
    directory: Directory.Cache,
    encoding: 'utf8',
  });
  await Share.share({ title: filename, url: result.uri });
}

export async function exportCsv(txns, categories) {
  const csv = buildCsv(txns, categories);
  await writeAndShare(`budget-tracker-${Date.now()}.csv`, csv);
}



// True on-device PDF rendering needs a dedicated library; this exports a
// self-contained HTML report instead (shareable, opens/prints-to-PDF in any
// browser) rather than pulling in a heavy PDF dependency for an MVP feature.
export async function exportHtmlReport(txns, categories) {
  const html = buildReportHtml(txns, categories);
  await writeAndShare(`budget-tracker-report-${Date.now()}.html`, html);
}

// A real PDF via Android's native PrintManager (its "Save as PDF" virtual
// printer is backed by android.graphics.pdf.PdfDocument) — an alternative to
// the HTML report above for anyone who specifically wants a .pdf file.
export async function exportPdfReport(txns, categories) {
  const html = buildReportHtml(txns, categories);
  await printHtmlAsPdf(html, `Budget Tracker report ${new Date().toLocaleDateString('en-IN')}`);
}
