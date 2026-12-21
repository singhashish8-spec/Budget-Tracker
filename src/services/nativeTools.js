import { paired, readBatch, resetCapture } from './shell.js';
import { registerPlugin, Capacitor } from '@capacitor/core';

// Bridges NativeToolsPlugin.java (bank/UPI notification capture, native PDF
// export via PrintManager, and add-to-calendar). Every method is a no-op-safe
// wrapper on non-Android platforms so callers never need their own platform
// checks.
const NativeTools = registerPlugin('NativeTools');

function onAndroid() {
  return Capacitor.getPlatform() === 'android';
}

export async function isNotificationAccessEnabled() {
  if (!onAndroid()) return false;
  try {
    const res = await NativeTools.isNotificationAccessEnabled();
    return !!res?.enabled;
  } catch {
    return false;
  }
}

export async function openNotificationSettings() {
  if (!onAndroid()) return;
  await NativeTools.openNotificationSettings();
}

export async function getCapturedNotifications(amazonPay=false) {
  if (!onAndroid()) return [];
  try {
    const res = paired() ? await readBatch() : await NativeTools.getCaptured();
    const stores = new Set(['in.amazon.mShop.android.shopping','com.flipkart.android','com.zeptoconsumerapp','com.grofers.customerapp']);
    return (res?.items ?? []).filter(item => (!stores.has(item.package) || (paired() && item.package==='com.zeptoconsumerapp')) || (amazonPay && item.package==='in.amazon.mShop.android.shopping'));
  } catch {
    if(paired())throw Error("Alert read failed");
    return [];
  }
}

// Loads `html` into a hidden WebView and hands it to Android's PrintManager —
// its "Save as PDF" virtual printer is backed by android.graphics.pdf.PdfDocument,
// so this yields a real PDF via the OS print dialog, not a JS library.
export async function printHtmlAsPdf(html, jobName = 'Budget Tracker report') {
  if (!onAndroid()) throw new Error('PDF export needs the Android app');
  await NativeTools.printHtml({ html, jobName });
}

export async function addToCalendar({ title, notes = '', at }) {
  if (!onAndroid()) throw new Error('Calendar needs the Android app');
  await NativeTools.addToCalendar({ title, notes, at });
}

// The original Android listener is controlled by the system permission.
// Drain old alerts on explicit toggle so they cannot enter a new review session.
export async function clearCapturedNotifications() {
  if (paired()) await resetCapture();
  else if (onAndroid()) await NativeTools.getCaptured();
}
