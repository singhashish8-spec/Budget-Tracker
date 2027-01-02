import {settings as coachSettings,storageKey,understand} from '../domain/intelligence.js';
import {providerEvent,sourceName,sourceType} from '../domain/providers.js';
import {preferences} from '../domain/aurora';
import {serialCapture,retryDelay,permitted,captureJournal,journalKey} from '../domain/automation.js';
import {captureGeneration} from '../services/shell.js';
import { uniquePayment } from '../domain/paymentMatch.js';
import { combine, reasonForReview } from '../domain/reconciliation.js';
import {memoryKey} from '../domain/learned.js';
import {enrichTransactions} from '../domain/enrichment';
import {receipt,details} from '../domain/commerce.js';
import {summary,storeEvent} from '../services/commerce.js';
import { paired, shellStatus, acknowledge } from '../services/shell.js';
import { upiNotification, upiPackage, sourceBank, paymentApp, isUpi, upiHistory, upiMatches } from '../domain/upi.js';
import { AppStateContext } from './useApp.js';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import * as repo from '../db/repo';
import { resetDatabase } from '../db/sqlite';
import { checkLockAvailable, unlock as biometricUnlock } from '../services/appLock';
import { smsAvailable, ensureSmsPermission, hasSmsPermission, readNewTransactions } from '../services/smsReader';
import { smsSignature, parseSms, extractAmount, extractMerchant } from '../services/smsParse';
// Shown on an auto-imported recurring debit so the automatic category is
// explained rather than just appearing. Keyed by smsParse's `kind`.
const RECURRING_NOTE = {
  emi: 'Auto-detected: EMI / loan instalment',
  sip: 'Auto-detected: SIP / investment debit',
  subscription: 'Auto-detected: subscription renewal',
};
import { writeAutoBackup, readAutoBackup, clearAutoBackup } from '../services/autoBackup';
import { applyTheme, applyDisplay } from '../services/theme';
import { DEPTH_KEYS, detectDepthCapability, syncTilt, stopTilt, setTiltFrameRate } from '../services/depth';
import { logError } from '../services/errorLog';
import { FRAME_RATE_KEYS, detectRefreshRate } from '../services/frameRate';
import { setHapticLevel, success as hapticSuccess, error as hapticError } from '../services/haptics';
import * as notify from '../services/notify';
import { consumePendingShare, consumeShortcut, setSecureScreen } from '../services/appIntegration';
import { clearCapturedNotifications, isNotificationAccessEnabled, openNotificationSettings, getCapturedNotifications, addToCalendar as nativeAddToCalendar } from '../services/nativeTools';
import { readClipboardText } from '../services/clipboardCapture';




const DEFAULT_ACCOUNTS = { bank: true, card: true, upi: true, sms: false, cash: false, invest: true, loans: false };

// Shown as the transaction's "account" line so a hand-entered row reads the
// same way an SMS-derived one does.
// An automatic restore must never be able to hang the app. Documents can be
// several megabytes of base64 crossing the native bridge, so the work is real —
// but unbounded is not an option when the alternative is a screen the user
// cannot leave.
const RESTORE_TIMEOUT_MS = 45000;

const METHOD_LABELS = { cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank transfer' };

const initialState = {
  loading: true,
  loadError: null,
  onboarded: false,
  obStep: 1,
  accounts: DEFAULT_ACCOUNTS,
  screen: 'onboarding',
  categories: [],
  txns: [],
  budgets: [],
  reminders: [],
  goals: [],
  netWorthItems: [],
  warranties: [],
  warrantyDocs: [],
  warrantyClaims: [],
  envelopes: [],
  eventBudgets: [],
  csvProfiles: [],
  // Bank/UPI notification capture (also the only route to RCS, which never
  // reaches content://sms) and clipboard capture, each opt-in and off by
  // default. captureQueue holds money-looking items from either source,
  // pending the user's confirm/ignore — same shape regardless of source.
  rcsCaptureEnabled: false,
  clipboardCaptureEnabled: false,
  captureQueue: [],
  // Zero-based budgeting is an opt-in mode: a different way of thinking about
  // money from the plain category limits, so it never replaces them silently.
  zeroBased: false,
  patternPrefs: [],
  // merchant signature → category_id: "payments here always go in this category".
  merchantRules: {},
  smsLog: [],
  search: '',
  filter: 'all',
  sheetFor: null,
  addSheetOpen: false,
  budgetSheetOpen: false,
  processing: false,
  procTitle: '',
  procSub: '',
  // { done, total } drives the progress bar in ProcessingOverlay; null = the
  // work has no known total yet, so an indeterminate sweeping bar shows.
  procProgress: null,
  toast: '',
  // 'success' | 'error' | 'none' — showToast's tone, so Toast.jsx can render
  // an error distinctly instead of the same neutral pill as everything else.
  toastTone: 'success',
  currency: 'INR',
  themeMode: 'system', // 'system' | 'light' | 'dark'
  themeAccent: 'indigo',
  themeSurface: 'aurora', // any SURFACES key in services/theme.js
  motionPref: 'on', // 'on' (full) | 'reduced' | 'off'
  // How much the glass/spatial skins are allowed to spend: 'max' | 'balanced' |
  // 'off'. Chosen automatically from the device on first run, overridable in
  // Settings. Inert for the flat skins, which cost the same at every tier.
  depth: 'balanced',
  // Cap for JS-driven animation (the count-up figure and the tilt highlight).
  // 'auto' follows the display. Can only ever cap, never raise — see
  // services/frameRate.js.
  frameRate: 'auto',
  hapticLevel: 'full', // 'full' | 'light' | 'off'
  // Files handed in by another app's share sheet, waiting to be filed against
  // a product. Held here so the Warranties screen can pick them up.
  pendingShare: [],
  notifPermission: false,
  // Hide-balances: when true every amount rendered through <Amount> frosts over.
  privacy: false,
  taxRegime: 'new',
  tax80cInvested: 0,
  salaryDay: 0, // 0 = not set (use calendar month); 1-31 = pay day; 32 = last day of month
  // Any single expense at or above this triggers the cooling-off prompt, even
  // when no budgets are set. 0 disables the large-purchase check. Default ₹5,000.
  impulseThreshold: 5000,
  disabledCats: [],
  customPatterns: [],
  appLock: false,
  locked: false,
  menuOpen: false,
  // Screens visited on the way here, so Android's back gesture has somewhere to
  // return to. Without this the gesture had no history and simply closed the app.
  navStack: [],
  // Money-mentioning messages the parser couldn't interpret. Surfaced to the
  // user rather than dropped, so nothing goes missing silently.
  smsUnmatched: [],
  // A snapshot found on disk when the database came up empty — offered as
  // recovery instead of sending the user through onboarding again.
  recoverable: null,
  // { at, durable } for the last automatic snapshot, shown in Settings so the
  // user can see whether they're actually protected.
  lastAutoBackup: null,
  // The subject of the drill-down dashboard, e.g. { kind: 'category', id: 'food' }.
  // One reusable detail screen renders whatever is set here.
  detail: null,
};

function reducer(state, action) {
  switch (action.type) {
    case 'SET':
      return { ...state, ...action.payload };
    case 'GO': {
      if (action.screen === state.screen) {
        return { ...state, sheetFor: null, addSheetOpen: false, menuOpen: false };
      }
      // Returning to a screen already in the stack unwinds to it rather than
      // stacking a loop (home → settings → home shouldn't need two backs).
      const idx = state.navStack.indexOf(action.screen);
      const navStack = idx >= 0 ? state.navStack.slice(0, idx) : [...state.navStack, state.screen];
      return { ...state, screen: action.screen, navStack, sheetFor: null, addSheetOpen: false, menuOpen: false };
    }
    case 'BACK': {
      if (!state.navStack.length) return state;
      const navStack = state.navStack.slice(0, -1);
      const screen = state.navStack[state.navStack.length - 1];
      return { ...state, screen, navStack, sheetFor: null, addSheetOpen: false, menuOpen: false };
    }
    case 'OPEN_DETAIL': {
      // Always push (detail subjects vary), so back returns where we came from.
      const navStack = [...state.navStack, state.screen];
      return { ...state, screen: 'detail', detail: action.subject, navStack, sheetFor: null, addSheetOpen: false, menuOpen: false };
    }
    default:
      return state;
  }
}

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const toastTimer = useRef(null);
  const set = useCallback((payload) => dispatch({ type: 'SET', payload }), []);

  useEffect(() => {
    (async () => {
      try {
        const [
          categories,
          txns,
          budgets,
          reminders,
          goals,
          netWorthItems,
          warranties,
          warrantyDocs,
          warrantyClaims,
          envelopes,
          eventBudgets,
          csvProfiles,
          patternPrefs,
          smsLog,
          merchantRulesList,
          onboardedFlag,
          accountsJson,
          appLockFlag,
          currency,
          taxRegime,
          tax80cInvested,
          disabledCatsJson,
          customPatternsJson,
          salaryDayStr,
          impulseThresholdStr,
          zeroBasedStr,
          themeModeStr,
          themeAccentStr,
          themeSurfaceStr,
          motionPrefStr,
          depthStr,
          frameRateStr,
          hapticLevelStr,
          privacyStr,
          rcsCaptureEnabledStr,
          clipboardCaptureEnabledStr,
        ] = await Promise.all([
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
          repo.listEventBudgets(),
          repo.listCsvProfiles(),
          repo.listPatternPrefs(),
          repo.listSmsLog(),
          repo.listMerchantRules(),
          repo.getSetting('onboarded', '0'),
          repo.getSetting('accounts', null),
          repo.getSetting('appLock', '0'),
          repo.getSetting('currency', 'INR'),
          repo.getSetting('taxRegime', 'new'),
          repo.getSetting('tax80cInvested', '0'),
          repo.getSetting('disabledCats', null),
          repo.getSetting('customPatterns', null),
          repo.getSetting('salaryDay', '0'),
          repo.getSetting('impulseThreshold', '5000'),
          repo.getSetting('zeroBased', '0'),
          repo.getSetting('themeMode', 'system'),
          repo.getSetting('themeAccent', 'indigo'),
          repo.getSetting('themeSurface', 'aurora'),
          repo.getSetting('motionPref', 'on'),
          // null (not '') on purpose — "never chosen" has to be
          // distinguishable from a stored choice so the first run can
          // auto-detect without overriding someone who picked deliberately.
          repo.getSetting('depth', null),
          repo.getSetting('frameRate', 'auto'),
          repo.getSetting('hapticLevel', 'full'),
          repo.getSetting('privacy', '0'),
          repo.getSetting('rcsCaptureEnabled', '0'),
          repo.getSetting('clipboardCaptureEnabled', '0'),
        ]);
        const onboarded = onboardedFlag === '1';
        let aurora=preferences();
        try { aurora=preferences(JSON.parse(await repo.getSetting('local.aurora','{}'))); } catch { /* use defaults */ }
        const appLock = appLockFlag === '1';
        const nativeState=paired()?await shellStatus().catch(()=>null):null;
        const consent=onboarded && nativeState?.decided===false;
        const captureEnabled = paired() ? !!nativeState?.granted&&!!nativeState.sources.length : rcsCaptureEnabledStr === '1' && await isNotificationAccessEnabled();
        // First run on this device picks the effects tier by sniffing the
        // hardware, then stores it so the guess is made once rather than
        // re-litigated on every launch — and so a later manual choice sticks.
        let resolvedDepth = depthStr;
        if (!DEPTH_KEYS.includes(resolvedDepth)) {
          resolvedDepth = detectDepthCapability();
          repo.setSetting('depth', resolvedDepth).catch(() => { /* a guess isn't worth failing a boot over */ });
        }
        set({
          categories,
          txns,
          budgets,
          reminders,
          goals,
          netWorthItems,
          warranties,
          warrantyDocs,
          warrantyClaims,
          envelopes,
          eventBudgets,
          csvProfiles,
          patternPrefs,
          smsLog,
          merchantRules: Object.fromEntries((merchantRulesList || []).map((r) => [r.signature, r.category_id])),
          onboarded,
          accounts: accountsJson ? JSON.parse(accountsJson) : DEFAULT_ACCOUNTS,
          aurora,screen: consent?'connections':onboarded?aurora.start:'onboarding',
          navStack:consent?['home']:[],
          appLock,
          locked: onboarded && appLock,
          currency,
          taxRegime,
          tax80cInvested: Number(tax80cInvested) || 0,
          disabledCats: disabledCatsJson ? JSON.parse(disabledCatsJson) : [],
          customPatterns: customPatternsJson ? JSON.parse(customPatternsJson) : [],
          salaryDay: Number(salaryDayStr) || 0,
          impulseThreshold: impulseThresholdStr == null ? 5000 : Number(impulseThresholdStr) || 0,
          zeroBased: zeroBasedStr === '1',
          themeMode: themeModeStr || 'system',
          themeAccent: themeAccentStr || 'indigo',
          themeSurface: themeSurfaceStr || 'aurora',
          motionPref: motionPrefStr || 'on',
          depth: resolvedDepth,
          frameRate: FRAME_RATE_KEYS.includes(frameRateStr) ? frameRateStr : 'auto',
          hapticLevel: hapticLevelStr || 'full',
          privacy: privacyStr === '1',
          rcsCaptureEnabled: captureEnabled,
          clipboardCaptureEnabled: clipboardCaptureEnabledStr === '1',
          loading: false,
        });
        // Re-apply from the authoritative (DB) values in case the cache differed.
        applyTheme({ mode: themeModeStr || 'system', accent: themeAccentStr || 'indigo', surface: themeSurfaceStr || 'aurora' });
        applyDisplay({ motion: motionPrefStr || 'on', privacy: privacyStr === '1', depth: resolvedDepth });
        setHapticLevel(hapticLevelStr || 'full');
        // Screenshots and the recents preview follow hide-balances.
        setSecureScreen(appLock || privacyStr === '1');

        // Database came up empty (wiped by a reinstall, most likely). Before
        // sending the user through onboarding and losing everything, see
        // whether an automatic snapshot is sitting on disk to offer back.
        if (!onboarded && txns.length === 0) {
          try {
            const found = await readAutoBackup();
            if (found && found.count > 0) {
              // The database came up empty — a known issue where an app update
              // can reset it. Instead of a recovery prompt that could hang,
              // restore the latest snapshot automatically and silently, then
              // reload into a clean state. A once-per-launch guard avoids any
              // reload loop if the restore somehow doesn't stick.
              let alreadyTried = false;
              try { alreadyTried = sessionStorage.getItem('bt-autorestore') === '1'; } catch { /* no sessionStorage */ }
              if (alreadyTried || found.external || !found.checked) {
                set({ recoverable: found }); // fall back to the manual prompt
              } else {
                try { sessionStorage.setItem('bt-autorestore', '1'); } catch { /* ignore */ }
                set({ processing: true, procTitle: 'Restoring your data', procSub: 'Just a moment…' });
                // Cancel at a SQL boundary and wait for rollback before offering retry.
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), RESTORE_TIMEOUT_MS);
                try {
                  await repo.importBackup(found.data, controller.signal);
                  await repo.setSetting('onboarded', '1');
                  window.location.reload();
                  return;
                } catch (err) {
                  // Fall back to the manual prompt, which lets the user retry
                  // or start fresh instead of staring at a spinner. Logged
                  // because this is the automatic-recovery path: the user sees
                  // a prompt, not an error, so without a record there is no
                  // evidence anywhere that the restore failed or why.
                  logError('bootstrap.autoRestore', err, `snapshotRows=${found.count}`);
                  set({ processing: false, procTitle: '', procSub: '', recoverable: found });
                  return;
                } finally {
                  clearTimeout(timer);
                }
              }
            }
          } catch {
            /* nothing recoverable — onboarding proceeds as normal */
          }
        }
      } catch (err) {
        // A failed read or migration does not establish corruption. Leave the
        // original database intact until the user explicitly chooses reset.
        logError('bootstrap.dbOpen', err);
        set({ loading: false, processing: false, loadError: err?.message || 'Could not open the local database' });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recovery when the database can't be opened (e.g. a restored-but-
  // undecryptable DB): wipe it and reload the app to start clean.
  const resetApp = useCallback(async () => {
    if (paired()) await clearCapturedNotifications();
    else await clearCapturedNotifications().catch(()=>{});
    await resetDatabase();
    window.location.reload();
  }, []);

  // Erase everything and start over. Deliberately stronger than resetApp: the
  // automatic snapshots have to go too, otherwise the next launch finds one and
  // offers back the very data the user asked to be rid of.
  const factoryReset = useCallback(async () => {
    try { await clearAutoBackup(); } catch { /* best effort — the DB wipe matters more */ }
    if (paired()) await clearCapturedNotifications();
    else await clearCapturedNotifications().catch(()=>{});
    await resetDatabase();
    window.location.reload();
  }, []);

  // Re-read all table-backed data into state (used after a restore-from-backup).
  const reloadData = useCallback(async () => {
    const [categories, txns, budgets, reminders, goals, netWorthItems, warranties, warrantyDocs, warrantyClaims, envelopes, eventBudgets, csvProfiles, patternPrefs, smsLog, merchantRulesList] = await Promise.all([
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
      repo.listEventBudgets(),
      repo.listCsvProfiles(),
      repo.listPatternPrefs(),
      repo.listSmsLog(),
      repo.listMerchantRules(),
    ]);
    set({ categories, txns, budgets, reminders, goals, netWorthItems, warranties, warrantyDocs, warrantyClaims, envelopes, eventBudgets, csvProfiles, patternPrefs, smsLog, merchantRules: Object.fromEntries((merchantRulesList || []).map((r) => [r.signature, r.category_id])) });
  }, [set]);

  // Refs so the once-registered lifecycle listener always sees current values.
  const appLockRef = useRef(state.appLock);
  const onboardedRef = useRef(state.onboarded);
  const smsOnRef = useRef(state.accounts.sms);
  const autoScanRef = useRef(null); // set to scanSms after it's defined below
  const checkCapturesRef = useRef(null); // set to checkCaptures after it's defined below
  const scanInFlightRef = useRef(false); // guards against concurrent scans (auto-sync + manual)
  useEffect(() => {
    appLockRef.current = state.appLock;
    onboardedRef.current = state.onboarded;
    smsOnRef.current = state.accounts.sms;
  }, [state.appLock, state.onboarded, state.accounts.sms]);

  // Bug 1 fix: auto-sync SMS silently on app resume (so new messages get
  // picked up without a manual tap), and re-lock on background. The silent
  // scan never prompts and is bounded by a timeout, so it can't freeze the UI.
  useEffect(() => {
    const handle = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) {
        if (appLockRef.current && onboardedRef.current) set({ locked: true });
        return;
      }
      if(paired()) shellStatus().then(info=>{
        const current=backStateRef.current;
        const allowed=info.granted?info.sources:[];
        set({rcsCaptureEnabled:allowed.length>0,
          captureQueue:current.captureQueue.filter(c=>!c.eventId||allowed.includes(c.app))});
        if(current.rcsCaptureEnabled&&!allowed.length)showToast('Notification capture paused. Review Connected apps.');
      }).catch(()=>set({rcsCaptureEnabled:false,captureQueue:backStateRef.current.captureQueue.filter(c=>!c.eventId)}));
      if (appLockRef.current || backStateRef.current.locked) return;
      if (onboardedRef.current && smsOnRef.current) autoScanRef.current?.({ silent: true });
      if (onboardedRef.current) checkCapturesRef.current?.();
    });
    return () => {
      handle.then((h) => h.remove()).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Measure the display's real refresh rate once, so Settings can show what the
  // panel actually does and grey out the rates it can't reach. Deferred until
  // after load: taking 24 animation frames during startup would be competing
  // with the very work it's trying to measure.
  useEffect(() => {
    if (state.loading) return;
    detectRefreshRate().catch(() => { /* measurement is best-effort */ });
  }, [state.loading]);

  // Keep the tilt loop's frame cap in step with the setting.
  useEffect(() => {
    setTiltFrameRate(state.frameRate);
  }, [state.frameRate]);

  // Device-tilt engine for the glass/spatial skins. Only ever runs when the
  // current skin actually consumes it, the top tier is selected, and motion is
  // allowed — syncTilt owns all three checks so the conditions live in one
  // place. Stopped entirely while the app is backgrounded: a gyroscope left
  // streaming behind a locked screen is pure battery drain for no pixels.
  useEffect(() => {
    if (state.loading) return undefined;
    const opts = { surface: state.themeSurface, depth: state.depth, motion: state.motionPref };
    syncTilt(opts);
    const handle = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) syncTilt(opts);
      else stopTilt();
    });
    return () => {
      stopTilt();
      handle.then((h) => h.remove()).catch(() => {});
    };
  }, [state.loading, state.themeSurface, state.depth, state.motionPref]);

  // Files shared in from another app, and launcher shortcuts. Checked on every
  // resume as well as at launch, because the activity is singleTask: a share
  // arriving while the app is already open comes through onNewIntent, not a
  // fresh start, and would otherwise be missed.
  useEffect(() => {
    if (state.loading || !state.onboarded) return undefined;

    const pickUp = async () => {
      try {
        const files = await consumePendingShare();
        if (files.length) {
          set({ pendingShare: files, screen: 'warranty' });
          showToastRef.current?.(`${files.length} file${files.length === 1 ? '' : 's'} shared in — pick a product`);
        }
        const shortcut = await consumeShortcut();
        if (shortcut === 'add') set({ addSheetOpen: true,addKind:'expense' });
        else if (shortcut === 'warranty') set({ screen: 'warranty' });
      } catch {
        /* nothing shared, or an older APK without the plugin */
      }
    };

    pickUp();
    const handle = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) pickUp();
    });
    return () => {
      handle.then((h) => h.remove()).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.loading, state.onboarded]);

  // Reminders are rebuilt from scratch whenever the underlying data changes.
  useEffect(()=>{
    const refresh=()=>set({billRevision:Date.now()});
    window.addEventListener('bill-change',refresh);
    return ()=>window.removeEventListener('bill-change',refresh);
  },[set]);

  // Android wipes scheduled alarms on reboot and some manufacturers drop them
  // under battery optimisation, so rescheduling on every open is what keeps the
  // set alive — a reminder you can't trust is worse than no reminder.
  useEffect(() => {
    if (state.loading || !state.onboarded) return;
    let cancelled = false;
    (async () => {
      const allowed = await notify.hasNotificationPermission();
      if (cancelled) return;
      set({ notifPermission: allowed });
      if (!allowed) return;
      await notify.registerActions();
      const plans=await summary(state.txns).then(x=>x.plans).catch(()=>[]);
      if (!cancelled) await notify.syncSchedule({ plans, warranties: state.warranties, reminders: state.reminders });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.loading, state.onboarded, state.warranties, state.reminders,state.txns,state.billRevision]);

  const showToastRef = useRef(null);
  // A toast is the app's "that worked" announcement, so it carries the matching
  // haptic. Hooking it here rather than at each of the ~16 call sites means
  // every confirmation in the app is felt as well as seen, and new ones get it
  // for free — haptic coverage was patchy precisely because it was opt-in per
  // screen. `tone` lets a failure announce itself differently ('error') or a
  // purely informational toast stay silent ('none').
  const showToast = useCallback(
    (msg, tone = 'success') => {
      if (tone === 'error') hapticError();
      else if (tone !== 'none') hapticSuccess();
      clearTimeout(toastTimer.current);
      set({ toast: msg, toastTone: tone });
      toastTimer.current = setTimeout(() => set({ toast: '' }), 2200);
    },
    [set],
  );
  // The share/shortcut effect runs before showToast is defined, so it reaches
  // it through this ref rather than being reordered around a hook boundary.
  showToastRef.current = showToast;

  const go = useCallback((screen) => dispatch({ type: 'GO', screen }), []);
  const goBack = useCallback(() => dispatch({ type: 'BACK' }), []);
  // Open the reusable drill-down dashboard for a subject, e.g.
  // openDetail({ kind: 'category', id: 'food' }).
  const openDetail = useCallback((subject) => dispatch({ type: 'OPEN_DETAIL', subject }), []);

  // Android back gesture / button. Capacitor raises this for the swipe too.
  // Nothing listened for it before, so the gesture had no history to walk and
  // Android just closed the app. Unwind the most recent thing first: an open
  // sheet, then the drawer, then the screen stack — and only exit from Home.
  const backStateRef = useRef(state);
  useEffect(() => {
    backStateRef.current = state;
  }, [state]);
  useEffect(() => {
    const handle = CapacitorApp.addListener('backButton', () => {
      const s = backStateRef.current;
      // Back must never slip past the lock screen — leave the app instead.
      if (s.locked||s.shield) return CapacitorApp.exitApp();
      if(s.receiptPreview)return set({receiptPreview:null});
      if (s.sheetFor) return set({ sheetFor: null });
      if (s.menuOpen) return set({ menuOpen: false });
      if (s.addSheetOpen) return set({ addSheetOpen: false });
      if (s.budgetSheetOpen) return set({ budgetSheetOpen: false });
      if (s.navStack.length) return dispatch({ type: 'BACK' });
      if (s.screen !== 'home' && s.onboarded) return dispatch({ type: 'GO', screen: 'home' });
      CapacitorApp.exitApp();
    });
    return () => {
      handle.then((h) => h.remove()).catch(() => {});
    };
  }, [set]);
  const goReview = useCallback(() => set({ screen: 'transactions', filter: 'review', search:'', scope:'All', activityView:'Timeline', sheetFor: null, addSheetOpen: false }), [set]);
  const openMenu = useCallback(() => set({ menuOpen: true }), [set]);
  const closeMenu = useCallback(() => set({ menuOpen: false }), [set]);

  const toggleAccount = useCallback(
    (key) => {
      const next = { ...state.accounts, [key]: !state.accounts[key] };
      set({ accounts: next });
      repo.setSetting('accounts', JSON.stringify(next));
    },
    [state.accounts, set],
  );

  const setCurrency = useCallback(
    (code) => {
      set({ currency: code });
      repo.setSetting('currency', code);
    },
    [set],
  );

  const setThemeMode = useCallback(
    (mode) => {
      set({ themeMode: mode });
      repo.setSetting('themeMode', mode);
      applyTheme({ mode, accent: backStateRef.current.themeAccent, surface: backStateRef.current.themeSurface });
    },
    [set],
  );

  const setThemeAccent = useCallback(
    (accent) => {
      set({ themeAccent: accent });
      repo.setSetting('themeAccent', accent);
      applyTheme({ mode: backStateRef.current.themeMode, accent, surface: backStateRef.current.themeSurface });
    },
    [set],
  );

  const setThemeSurface = useCallback(
    (surface) => {
      set({ themeSurface: surface });
      repo.setSetting('themeSurface', surface);
      applyTheme({ mode: backStateRef.current.themeMode, accent: backStateRef.current.themeAccent, surface });
    },
    [set],
  );

  const setMotionPref = useCallback(
    (pref) => {
      set({ motionPref: pref });
      repo.setSetting('motionPref', pref);
      applyDisplay({ motion: pref });
    },
    [set],
  );

  // Cap for JS-driven animation. Never raises anything — a display cannot be
  // made to refresh faster from a web bundle (see services/frameRate.js).
  const setFrameRate = useCallback(
    (key) => {
      const next = FRAME_RATE_KEYS.includes(key) ? key : 'auto';
      set({ frameRate: next });
      repo.setSetting('frameRate', next);
      setTiltFrameRate(next);
    },
    [set],
  );

  // Effects tier for the glass/spatial skins.
  const setDepth = useCallback(
    (level) => {
      const next = DEPTH_KEYS.includes(level) ? level : 'balanced';
      set({ depth: next });
      repo.setSetting('depth', next);
      applyDisplay({ depth: next });
    },
    [set],
  );

  // Hide-balances: flip the privacy blur on every amount. Persisted so it holds
  // across launches, and applied via the same display layer as motion.
  const togglePrivacy = useCallback(() => {
    const next = !backStateRef.current.privacy;
    set({ privacy: next });
    repo.setSetting('privacy', next ? '1' : '0');
    setSecureScreen(next || appLockRef.current);
    applyDisplay({ privacy: next });
  }, [set]);

  // Salary day: 0 = calendar month; 1-31 = pay day; 32 = last day of month.
  // Feeds the budget cycle (#6) and "return by next salary" (#3).
  const setSalaryDay = useCallback(
    (day) => {
      const d = Math.max(0, Math.min(32, Number(day) || 0));
      set({ salaryDay: d });
      repo.setSetting('salaryDay', String(d));
    },
    [set],
  );

  // Cooling-off threshold: any single spend at or above this pops the warning,
  // independent of budgets. 0 turns the large-purchase check off entirely.
  const setImpulseThreshold = useCallback(
    (amount) => {
      const n = Math.max(0, Math.round(Number(amount) || 0));
      set({ impulseThreshold: n });
      repo.setSetting('impulseThreshold', String(n));
    },
    [set],
  );

  const setHapticPref = useCallback(
    (levelKey) => {
      set({ hapticLevel: levelKey });
      setHapticLevel(levelKey);
      repo.setSetting('hapticLevel', levelKey);
    },
    [set],
  );

  const clearPendingShare = useCallback(() => set({ pendingShare: [] }), [set]);

  const askNotificationPermission = useCallback(async () => {
    const ok = await notify.ensureNotificationPermission();
    set({ notifPermission: ok });
    return ok;
  }, [set]);

  // Onboarding category selection: toggling a category into disabledCats
  // hides it from the category pickers (categorize sheet, budget chips)
  // without deleting it, so past transactions keep their category.
  const toggleCategoryEnabled = useCallback(
    (id) => {
      const disabled = state.disabledCats.includes(id)
        ? state.disabledCats.filter((x) => x !== id)
        : [...state.disabledCats, id];
      set({ disabledCats: disabled });
      repo.setSetting('disabledCats', JSON.stringify(disabled));
    },
    [state.disabledCats, set],
  );

  const setTaxRegime = useCallback(
    (regime) => {
      set({ taxRegime: regime });
      repo.setSetting('taxRegime', regime);
    },
    [set],
  );

  const setTax80cInvested = useCallback(
    (amount) => {
      const n = Math.max(0, Math.round(amount) || 0);
      set({ tax80cInvested: n });
      repo.setSetting('tax80cInvested', String(n));
    },
    [set],
  );

  const toggleAppLock = useCallback(async () => {
    if (!state.appLock) {
      const { available, reason } = await checkLockAvailable();
      if (!available) {
        showToast(reason || 'App lock isn’t available on this device', 'error');
        return;
      }
    }
    const next = !state.appLock;
    const verification = await biometricUnlock();
    if (!verification.success) {
      if (!verification.cancelled) showToast('Device authentication failed', 'error');
      return;
    }
    try {
      await repo.setSetting('appLock', next ? '1' : '0');
      appLockRef.current = next;
      set({ appLock: next, locked: false });
      await setSecureScreen(next || backStateRef.current.privacy);
      showToast(next ? 'App lock turned on' : 'App lock turned off');
    } catch {
      showToast('Could not save app lock settings', 'error');
    }
  }, [state.appLock, set, showToast]);

  const unlockApp = useCallback(async () => {
    const res = await biometricUnlock();
    if (res.success) {
      set({ locked: false });
    } else if (!res.cancelled) {
      showToast(res.message || 'Couldn’t verify — try again', 'error');
    }
    return res;
  }, [set, showToast]);

  // ── automatic snapshots ──
  // Rewrite the snapshot shortly after anything changes. Debounced so a burst
  // of SMS imports produces one write, not dozens.
  //
  // writeAutoBackup() itself always captures a fully current snapshot (it
  // reads straight from the DB via gatherData(), not from this component's
  // state) — but this effect only *fires* when something in its dependency
  // array changes. It used to list only txns/budgets/reminders/goals/
  // netWorthItems, so a session spent only editing warranties, envelopes,
  // event budgets, or CSV bank profiles never scheduled a new snapshot at
  // all — a reinstall right after could restore an older snapshot missing
  // that entire session's work, with nothing at the time suggesting
  // anything was wrong.
  useEffect(() => {
    if (state.loading || !state.onboarded) return undefined;
    let cancelled=false,retry;
    const save=async(attempt=0)=>{
      if(cancelled)return;
      try {
        const res = await writeAutoBackup();
        if(cancelled)return;
        if(res.ok){
          set({backupFailed:false,lastAutoBackup:{at:res.at,durable:res.durable,cloud:res.cloud}});
          return;
        }
      }catch{ /* Report failure without persisting raw errors. */ }
      if(cancelled)return;
      set({backupFailed:true});
      if(attempt<2)retry=setTimeout(()=>save(attempt+1),attempt?120000:30000);
    };
    const t=setTimeout(save,4000);
    return ()=>{cancelled=true;clearTimeout(t);clearTimeout(retry);};
  }, [
    state.loading,
    state.onboarded,
    state.txns,
    state.budgets,
    state.reminders,
    state.goals,
    state.netWorthItems,
    state.warranties,
    state.warrantyDocs,
    state.warrantyClaims,
    state.envelopes,
    state.eventBudgets,
    state.csvProfiles,
    state.merchantRules,
    state.billRevision,
    set,
  ]);

  // Restore the snapshot found at startup. importBackup merges on original
  // ids, so running it more than once can't duplicate anything.
  const restoreFound = useCallback(async () => {
    const found = state.recoverable;
    if (!found) return;
    set({ processing: true, procTitle: 'Restoring your data', procSub: 'One moment…' });
    try {
      const counts = await repo.importBackup(found.data);
      await repo.setSetting('onboarded', '1');
      await reloadData();
      set({ onboarded: true, screen: 'home', recoverable: null, processing: false });
      // "Your data is back" was said regardless of what actually came back. If
      // documents were dropped, say so — a partial restore that announces
      // success is how someone finds out months later that the bill is gone.
      if (counts?.documentsSkipped > 0) {
        showToast(`Your data is back, but ${counts.documentsSkipped} document${counts.documentsSkipped === 1 ? '' : 's'} couldn’t be restored`, 'error');
      } else {
        showToast('Your data is back');
      }
    } catch (err) {
      set({ processing: false });
      showToast(err?.message || 'Couldn’t restore that backup', 'error');
    }
  }, [state.recoverable, set, showToast, reloadData]);

  const dismissRecovery = useCallback(() => set({ recoverable: null }), [set]);

  const obNext = useCallback(() => set({ obStep: Math.min(3, state.obStep + 1) }), [state.obStep, set]);
  const obBack = useCallback(() => set({ obStep: Math.max(1, state.obStep - 1) }), [state.obStep, set]);

  const finishOnboarding = useCallback(async () => {
    await repo.setSetting('onboarded', '1');
    await repo.setSetting('accounts', JSON.stringify(state.accounts));
    set({ onboarded: true, screen: paired()?'connections':'home', navStack:paired()?['home']:[] });
  }, [state.accounts, set]);

  const addCategory = useCallback(
    // color defaults to the same grey every custom category used to be
    // hardcoded to, so a caller that doesn't pass one (there was only ever
    // one before this) keeps its exact previous behaviour.
    async (label, color = '#8A8577') => {
      const name = label.trim();
      if (!name) return;
      const mono = name.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'NC';
      const id = await repo.addCategory({ label: name, mono, color });
      const categories = await repo.listCategories();
      set({ categories });
      showToast(`Category "${name}" added`);
      return id;
    },
    [set, showToast],
  );

  const openCategorySheet = useCallback((txnId) => set({ sheetFor: { id: txnId } }), [set]);
  const closeCategorySheet = useCallback(() => set({ sheetFor: null }), [set]);

  const categorizeTxn = useCallback(async (txnId, catId, scope='once')=>{
    const row=state.txns.find(t=>t.id===txnId);
    if(!row)return;
    const key=scope==='once'||!catId?'':memoryKey(row);
    const ids=key&&scope==='all'?state.txns.filter(t=>memoryKey(t)===key).map(t=>t.id):[txnId];
    try{
      await repo.assignCategory(ids,catId,key);
      const [txns,rules]=await Promise.all([repo.listTransactions(),repo.listMerchantRules()]);
      set({txns,merchantRules:Object.fromEntries(rules.map(r=>[r.signature,r.category_id]))});
      if(key)showToast('Category remembered for future payments');
      return true;
    }catch{showToast('Could not confirm category. Check before retrying.','error');return false;}
  },[state.txns,set,showToast]);
  const setTxnCategory = useCallback(async(catId,scope)=>{
    if(state.sheetFor&&await categorizeTxn(state.sheetFor.id,catId,scope))set({sheetFor:null});
  },[state.sheetFor,categorizeTxn,set]);

  // A single hand-entered transaction (the "+" button). Cash leaves no SMS
  // trail, so this is the only way it can ever be recorded.
  const addManualTransaction = useCallback(
    async ({ merchant, amount, type, method, cat, note, occurredAt, warranty_months = null, business = false, gst_rate = null }) => {
      const when = occurredAt || Date.now();
      await repo.addTransaction({
        merchant,
        account: method ? METHOD_LABELS[method] || 'Added by you' : 'Added by you',
        date: new Date(when).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        amount,
        cat: cat ?? null,
        type,
        source: 'manual',
        note: note ?? null,
        method: method ?? null,
        occurredAt: when,
        // Was silently dropped before: the add-spend sheet collects a warranty
        // duration, but it never made it past this function into the row.
        warranty_months,
        business,
        gst_rate,
      });
      set({ txns: await repo.listTransactions() });
      showToast(type === 'income' ? 'Money in added' : 'Spend added');
    },
    [set, showToast],
  );

  const addManualTransactions = useCallback(
    async (txnList, onProgress) => {
      await repo.addTransactions(txnList, onProgress);
      const txns = await repo.listTransactions();
      set({ txns });
    },
    [set],
  );

  const addBudget = useCallback(
    async (catId, limit, opts) => {
      await repo.upsertBudget(catId, limit, opts);
      const budgets = await repo.listBudgets();
      set({ budgets, budgetSheetOpen: false });
      showToast('Budget saved');
    },
    [set, showToast],
  );

  // ── bill reminders ──
  const addReminder = useCallback(
    async ({ label, amount, dueDay, kind = null, cadence = null, termCount = null, startAt = null }) => {
      const id = await repo.addReminder({ label, amount, dueDay, kind, cadence, termCount, startAt });
      set({ reminders: await repo.listReminders() });
      showToast(`"${label}" added to reminders`);
      // Returned so the caller can attach a warranty to the bill/EMI it just made.
      return id;
    },
    [set, showToast],
  );

  const toggleReminderPaid = useCallback(
    async (id, monthKey) => {
      const r = state.reminders.find((x) => x.id === id);
      const alreadyPaid = r?.paid_for === monthKey;
      await repo.setReminderPaid(id, alreadyPaid ? null : monthKey);
      set({ reminders: await repo.listReminders() });
    },
    [state.reminders, set],
  );

  const deleteReminder = useCallback(
    async (id) => {
      await repo.deleteReminder(id);
      set({ reminders: await repo.listReminders() });
    },
    [set],
  );

  // ── warranties ──
  const addWarranty = useCallback(
    async (input) => {
      const id = await repo.addWarranty(input);
      set({ warranties: await repo.listWarranties() });
      showToast(`"${input.product}" warranty saved`);
      // Returned so the caller can drop straight into the new product's
      // dashboard, where the bills and documents actually get attached.
      return id;
    },
    [set, showToast],
  );

  const editWarranty = useCallback(
    async (id, patch) => {
      await repo.updateWarranty(id, patch);
      set({ warranties: await repo.listWarranties() });
    },
    [set],
  );

  const deleteWarranty = useCallback(
    async (id) => {
      await repo.deleteWarranty(id);
      set({ warranties: await repo.listWarranties(), warrantyDocs: await repo.listWarrantyDocuments(), warrantyClaims: await repo.listWarrantyClaims() });
    },
    [set],
  );

  const addWarrantyDocument = useCallback(
    async (warrantyId, { name, mime, data }) => {
      await repo.addWarrantyDocument({ warrantyId, name, mime, data });
      set({ warrantyDocs: await repo.listWarrantyDocuments() });
    },
    [set],
  );

  const removeWarrantyDocument = useCallback(
    async (id) => {
      await repo.deleteWarrantyDocument(id);
      set({ warrantyDocs: await repo.listWarrantyDocuments() });
    },
    [set],
  );

  const addWarrantyClaim = useCallback(
    async (warrantyId, claim) => {
      await repo.addWarrantyClaim({ warrantyId, ...claim });
      set({ warrantyClaims: await repo.listWarrantyClaims() });
      showToast('Saved to this product\u2019s history');
    },
    [set, showToast],
  );

  const editWarrantyClaim = useCallback(
    async (id, patch) => {
      await repo.updateWarrantyClaim(id, patch);
      set({ warrantyClaims: await repo.listWarrantyClaims() });
    },
    [set],
  );

  const removeWarrantyClaim = useCallback(
    async (id) => {
      await repo.deleteWarrantyClaim(id);
      set({ warrantyClaims: await repo.listWarrantyClaims() });
    },
    [set],
  );

  const assignToEnvelope = useCallback(
    async (categoryId, periodKey, amount) => {
      await repo.setEnvelope(categoryId, periodKey, amount);
      set({ envelopes: await repo.listEnvelopes() });
    },
    [set],
  );

  const clearEnvelope = useCallback(
    async (categoryId, periodKey) => {
      await repo.clearEnvelope(categoryId, periodKey);
      set({ envelopes: await repo.listEnvelopes() });
    },
    [set],
  );

  const setZeroBased = useCallback(
    (on) => {
      set({ zeroBased: !!on });
      repo.setSetting('zeroBased', on ? '1' : '0');
    },
    [set],
  );

  // ── event budgets (festivals, weddings, temporary named budgets) ──
  const addEventBudget = useCallback(
    async ({ label, startsAt, endsAt, budgetAmount, categoryId = null }) => {
      await repo.addEventBudget({ label, startsAt, endsAt, budgetAmount, categoryId });
      set({ eventBudgets: await repo.listEventBudgets() });
      showToast(`"${label}" event budget added`);
    },
    [set, showToast],
  );

  const editEventBudget = useCallback(
    async (id, patch) => {
      await repo.updateEventBudget(id, patch);
      set({ eventBudgets: await repo.listEventBudgets() });
      showToast('Event budget updated');
    },
    [set, showToast],
  );

  const deleteEventBudget = useCallback(
    async (id) => {
      await repo.deleteEventBudget(id);
      set({ eventBudgets: await repo.listEventBudgets() });
      showToast('Event budget removed');
    },
    [set, showToast],
  );

  // ── CSV bank profiles (remembered column mapping, for CSV import) ──
  const saveCsvProfile = useCallback(
    async (name, mapping) => {
      await repo.upsertCsvProfile(name, mapping);
      set({ csvProfiles: await repo.listCsvProfiles() });
    },
    [set],
  );

  const deleteCsvProfile = useCallback(
    async (name) => {
      await repo.deleteCsvProfile(name);
      set({ csvProfiles: await repo.listCsvProfiles() });
    },
    [set],
  );

  // ── savings goals ──
  const addGoal = useCallback(
    async ({ label, targetAmount, targetDate = null }) => {
      await repo.addGoal({ label, targetAmount, targetDate });
      set({ goals: await repo.listGoals() });
      showToast(`Goal "${label}" added`);
    },
    [set, showToast],
  );

  const addToGoal = useCallback(
    async (id, amount) => {
      await repo.addToGoal(id, amount);
      set({ goals: await repo.listGoals() });
    },
    [set],
  );

  const deleteGoal = useCallback(
    async (id) => {
      await repo.deleteGoal(id);
      set({ goals: await repo.listGoals() });
    },
    [set],
  );

  // ── net worth ──
  const addNetWorthItem = useCallback(
    async ({ kind, label, amount, category = null, quantity = null, unit = null }) => {
      await repo.addNetWorthItem({ kind, label, amount, category, quantity, unit });
      set({ netWorthItems: await repo.listNetWorthItems() });
    },
    [set],
  );

  const deleteNetWorthItem = useCallback(
    async (id) => {
      await repo.deleteNetWorthItem(id);
      set({ netWorthItems: await repo.listNetWorthItems() });
    },
    [set],
  );

  // ── smart patterns ──
  const setPatternPref = useCallback(
    async (signature, status) => {
      await repo.setPatternPref(signature, status);
      set({ patternPrefs: await repo.listPatternPrefs() });
    },
    [set],
  );

  const clearPatternPref = useCallback(
    async (signature) => {
      await repo.clearPatternPref(signature);
      set({ patternPrefs: await repo.listPatternPrefs() });
    },
    [set],
  );

  // Teach the app that a merchant always belongs in a category: remember the
  // rule (so future SMS auto-file), and apply it to matching past transactions
  // now (so they stop being flagged). Passing null clears the rule.
  const setMerchantCategory = useCallback(
    async (signature, categoryId) => {
      if (categoryId) {
        await repo.setMerchantRule(signature, categoryId);
        await repo.categorizeByMerchant(signature, categoryId);
      } else {
        await repo.deleteMerchantRule(signature);
      }
      const [txns, rules] = await Promise.all([repo.listTransactions(), repo.listMerchantRules()]);
      set({ txns, merchantRules: Object.fromEntries(rules.map((r) => [r.signature, r.category_id])) });
      if (categoryId) showToast('Category saved — future payments will file here');
    },
    [set, showToast],
  );

  // Turn a detected recurring merchant into a real bill reminder: name it after
  // the merchant, use the average as the amount, and infer the due-day from the
  // most recent payment. Marks the pattern 'confirmed' so it reads "tracked".
  const trackPatternAsBill = useCallback(
    async ({ signature, merchant, amount, cat }) => {
      const matches = (backStateRef.current.txns || []).filter((t) => (t.merchant || '').trim().toLowerCase() === signature);
      let latest = 0;
      for (const t of matches) {
        const ms = t.occurred_at || t.sms_date || t.created_at || 0;
        if (ms > latest) latest = ms;
      }
      const dueDay = latest ? new Date(latest).getDate() : 1;
      const kind = cat === 'subscriptions' ? 'subscription' : 'bill';
      await repo.addReminder({ label: merchant, amount, dueDay, kind, cadence: kind === 'subscription' ? 'monthly' : null });
      await repo.setPatternPref(signature, 'confirmed');
      const [reminders, patternPrefs] = await Promise.all([repo.listReminders(), repo.listPatternPrefs()]);
      set({ reminders, patternPrefs });
      showToast(`Now tracking ${merchant} as a bill`);
    },
    [set, showToast],
  );

  // User-defined recurring items shown alongside auto-detected patterns.
  const addCustomPattern = useCallback(
    ({ label, amount, cadence }) => {
      const next = [...state.customPatterns, { id: `cp_${Date.now()}`, label, amount: Math.round(amount), cadence }];
      set({ customPatterns: next });
      repo.setSetting('customPatterns', JSON.stringify(next));
      showToast(`"${label}" added`);
    },
    [state.customPatterns, set, showToast],
  );

  const deleteCustomPattern = useCallback(
    (id) => {
      const next = state.customPatterns.filter((p) => p.id !== id);
      set({ customPatterns: next });
      repo.setSetting('customPatterns', JSON.stringify(next));
    },
    [state.customPatterns, set],
  );

  // ── real SMS scan: reads inbox, parses bank/UPI alerts, dedupes, inserts ──
  // `silent` mode (used by auto-sync on app open/resume) never prompts for
  // permission and stays quiet unless it actually adds something — so opening
  // the app doesn't nag or interrupt. Whole flow is wrapped so a plugin hang
  // (now bounded by a 12s timeout in smsReader) can never freeze the UI.
  const scanSms = useCallback(
    async ({ silent = false, deep = false, recent = false } = {}) => {
      if (!smsAvailable()) {
        if (!silent) showToast('SMS reading works on an Android phone only', 'error');
        return;
      }
      // Concurrency guard: auto-sync (on open/resume) and a manual tap could
      // otherwise run at the same time, both see the same messages as new, and
      // both insert them — the duplicate rows the user hit. Only one at a time.
      if (backStateRef.current.locked) return;
      if (scanInFlightRef.current) {
        if (!silent) showToast('Already checking messages', 'none');
        return;
      }
      scanInFlightRef.current = true;
      try {
        const granted = silent ? await hasSmsPermission() : await ensureSmsPermission();
        if (!granted) {
          if (!silent) showToast('SMS permission is needed to auto-track from messages', 'error');
          if(recent)return 'Allow SMS in Android app permissions, then retry.';
          return;
        }
        // A manual scan gets a visible progress overlay (reading the inbox and
        // filing each message takes real time). Silent auto-syncs stay invisible.
        if (!silent) set({ processing: true, procTitle: recent ? 'Syncing the last 14 days' : deep ? 'Checking every message' : 'Reading your messages', procSub: 'Scanning bank & UPI texts…', procProgress: null });
        const saved = Number(await repo.getSetting('smsLastRead', '0'));
        const sinceMs = Number.isSafeInteger(saved) && saved > 0 && saved <= Date.now() ? saved : 0;
        const ignores = new Set(await repo.listSmsIgnores());
        if (backStateRef.current.locked || (silent && !backStateRef.current.accounts.sms)) return;
        const { transactions: found, newest, unmatched, checked, latestSms, muted } = await readNewTransactions(sinceMs, ignores, { deep, recent });

        if (silent && !found.length && !unmatched?.length && newest === sinceMs && saved === sinceMs) return;
        const importedBodies = new Set((await repo.listImportedSmsBodies()).map(b=>(b||'').trim()));
        const stored=await repo.listTransactions();
        const txnKey=(ms,amt,type)=>[ms,amt,type].join('|');
        const priorKeys=new Set(stored.filter(x=>x.sms_date).map(x=>txnKey(x.sms_date,x.amount,x.type)));
        const candidates=new Map();
        const remember=t=>{
          const k=t.type+'|'+t.amount;
          if(!candidates.has(k)) candidates.set(k,[]);
          candidates.get(k).push(t);
        };
        stored.forEach(remember);
        // Merchant → category rules the user has set, so recurring payments file
        // themselves instead of landing in "needs review" every time.
        const ruleMap = Object.fromEntries((await repo.listMerchantRules()).map((r) => [r.signature, r.category_id]));
        const reviewSms = await repo.getSetting('local.reviewSms') === '1';
        const rulesForAmounts=coachSettings(await repo.getSetting(storageKey,'[]'));
        const pendingSms = [];
        const upiRows=found.some(t=>isUpi(t.rawSms))
          ? upiHistory(stored,await repo.listSmsTextByTxn(),await repo.reviewRows('upi.label.')) : [];
        const reviews = await repo.reviewRows('local.review.sms-');
        const reviewed = new Map(reviews.map(x=>[x.id,x]));
        let added = 0, failed = 0, waiting = 0, linked = 0;
        let problem = '';
        let processed = 0;
        for (const original of found) {
          const reading=understand(original.rawSms,original.address,rulesForAmounts);
          const t=reading.learned?{...original,amount:reading.amount}:original;
          // Drive the progress bar (throttled so a big inbox doesn't thrash
          // re-renders). Total is the messages found in this scan.
          processed += 1;
          if (!silent && (processed % 10 === 0 || processed === found.length)) {
            set({ procProgress: { done: processed, total: found.length } });
          }
          let stage = 'matching';
          try {
            // Preserve the retry cursor and failure count for values that
            // cannot be stored, even when review mode is enabled.
            if(reading.unsupported){stage='saving';throw Error('Unsupported transaction amount');}
            const bodyKey = (t.rawSms || '').trim();
            const key = txnKey(t.date,t.amount,t.type);
            const oldScan=priorKeys.has(key)||priorKeys.has(txnKey(t.date,Math.round(t.amount),t.type));
            if (oldScan && importedBodies.has(bodyKey)) continue;
            const reviewId='sms-'+txnKey(original.date,original.amount,original.type)+'|'+(t.ref||'')+'|'+(t.address||'')+'|'+(t.messageId||'');
            const repeatedBody=importedBodies.has(bodyKey);
            importedBodies.add(bodyKey);
            const dayLabel = new Date(t.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
            // Auto-file if the user has taught us this merchant; BNPL still needs
            // confirming, so never auto-categorise those. Failing a user rule, the
            // parser's own recurring classification (EMI / SIP / subscription
            // auto-debits — see smsParse.detectRecurring) files it, so a monthly
            // instalment lands in EMI & Loans instead of "needs review" every
            // single month. A user rule always outranks it.
            const meta=details(t.rawSms);
            const ref=isUpi(t.rawSms)?meta.ref:'';
            const upiInfo=isUpi(t.rawSms)?{app:paymentApp(t.rawSms),ref,transactionId:meta.transactionId,masked:meta.account,vpa:meta.vpa,bank:sourceBank(t.address,t.rawSms)}:undefined;
            const autoCat=t.bnpl?null:ruleMap[memoryKey({...t,upiInfo})]??(t.type==='income'?null:ruleMap[(t.merchant||'').trim().toLowerCase()])??t.autoCat??null;
            const existing=reviewed.get('sms-'+key)||reviewed.get(reviewId);
            if(existing){
              if(!existing.action){
                waiting++;
                if(existing.id===reviewId&&((ref&&!existing.upiInfo?.ref)||(meta.transactionId&&!existing.upiInfo?.transactionId))){
                  await repo.fillReviewIds(existing.id,upiInfo);
                }
              }
              continue;
            }
            reviewed.set(reviewId,{action:'seen'});
            const matches=isUpi(t.rawSms)?upiMatches({...t,ref,occurredAt:t.date},upiRows):[];
            const row=uniquePayment({...upiInfo,type:t.type,amount:t.amount},matches);
            if (row && reading.score>=95) {
              stage = "linking";
              await repo.applyUpi({...row,...combine(row,upiInfo),source:'sms',occurredAt:t.date},row.id);
              linked++;
              continue;
            }
            const possible=(candidates.get(t.type+'|'+t.amount)||[]).some(x=>{
              const ts=x.occurred_at??x.sms_date??x.created_at;
              if(ref&&x.upiInfo?.ref&&ref!==x.upiInfo.ref)return false;
              return x.source==='csv'?new Date(ts).toDateString()===new Date(t.date).toDateString():Math.abs(ts-t.date)<=300000;
            });
            const reason=reasonForReview(t.rawSms)||(reading.score<95?reading.status+' · '+reading.reason:'')||(oldScan||repeatedBody||possible||matches.length?'Possible overlap':t.bnpl?'Pay later':'');
            remember({type:t.type,amount:t.amount,sms_date:t.date,upiInfo});
            if (reviewSms || reason) {
              const choices=reading.template&&reading.reason==='Several possible amounts'?
                {template:reading.template,values:reading.values}:undefined;
              pendingSms.push({choices,upiInfo,id:reviewId,source:'sms',merchant:t.merchant,account:t.address||'SMS',
                amount:t.amount,type:t.type,smsDate:t.date,cat:autoCat,reason:reason||'Verify payment'});
              continue;
            }
            stage = 'saving';
            const bodies=[t.rawSms];
            for(const m of t.mergedFrom||[]){
              const dupKey=(m.rawSms||'').trim();
              if(importedBodies.has(dupKey))continue;
              importedBodies.add(dupKey);
              bodies.push(m.rawSms);
            }
            const id = await repo.addSmsPayment({
              merchant: t.merchant,
              upiInfo,
              account: t.address || 'SMS · auto-tracked',
              date: dayLabel,
              amount: t.amount,
              cat: autoCat,
              type: t.type,
              source: 'sms',
              note: t.bnpl
                ? `Pay-later (${t.bnpl}) — confirm what this was`
                : RECURRING_NOTE[t.kind] ?? null,
              smsAddress: t.address || null,
              smsDate: t.date || null,
            },bodies);
            if (upiInfo) upiRows.push({id,...upiInfo,amount:t.amount,type:t.type,merchant:t.merchant,occurredAt:t.date});
            added += 1;
          } catch {
            // A rejected payment must not starve later SMS. Keep the cursor
            // unchanged for retry. Never send SMS bodies to diagnostics.
            problem ||= stage;
            failed++;
          }
        }

        if (pendingSms.length) {
          await repo.enqueueReview(pendingSms);
          if (!silent) showToast('Check Settings → Review inbox');
        }
        if (!recent && !failed) await repo.setSetting('smsLastRead', String(Math.min(Number(newest) || 0, Date.now())));
        // Drop anything we've since imported or that the user already has, so
        // the "not recognised" list only ever shows genuinely unhandled texts.
        const stillUnmatched = (unmatched || []).filter((u) => !importedBodies.has((u.rawSms || '').trim()));
        const [txns, smsLog] = await Promise.all([repo.listTransactions(), repo.listSmsLog()]);
        set({ txns, smsLog, ...(recent || deep || stillUnmatched.length ? { smsUnmatched: stillUnmatched } : {}) });
        // A silent scan is the automatic one — it runs 800ms after launch and
        // again on every resume from background. It must stay invisible AND
        // untouchable: now that a toast carries a success haptic, announcing a
        // background result here would vibrate the phone with no user action
        // behind it. The "nothing new" branch below already guarded for this.
        if (recent || (failed && !silent)) {
          const dateLabel=ms=>new Date(ms).toLocaleDateString('en-IN',{day:'numeric',month:'short'});
          const lastPayment=found.reduce((last,t)=>Math.max(last,t.date),0);
          const result = checked ? `${checked} SMS checked · ${added} added` +
            ` · Latest SMS ${dateLabel(latestSms)} · ${found.length} payments recognised` +
            (lastPayment ? ' through '+dateLabel(lastPayment) : '') +
            (muted ? ` · ${muted} muted` : '') +
            (linked ? ` · ${linked} linked` : '') +
            (failed ? ` · ${failed} failed during ${problem}, retry sync` : '') +
            (pendingSms.length+waiting ? ` · ${pendingSms.length+waiting} in Review inbox` : '') +
            (stillUnmatched.length ? ` · ${stillUnmatched.length} unrecognised` : '')
            : 'No inbox SMS found in the last 14 days';
          showToast(failed ? 'Some messages need another sync' : `${added} added`, failed ? 'error' : added ? 'success' : 'none');
          return result;
        }
        if (added) showToast(`Added ${added} transaction${added === 1 ? '' : 's'} from SMS`, silent ? 'none' : 'success');
        else if (!silent && !pendingSms.length) showToast(deep ? 'Deep scan finished — nothing new to add' : 'No new transactions in your messages', 'none');
      } catch (err) {
        if (!silent) {
          const message=err?.message || 'Couldn’t read your messages';
          showToast(message, 'error');
          if(recent)return 'Sync stopped. '+message;
        }
      } finally {
        if (!silent) set({ processing: false, procProgress: null });
        scanInFlightRef.current = false;
      }
    },
    [set, showToast],
  );

  // ── bank/UPI notification capture (also the only route to RCS) + clipboard capture ──
  const lastClipboardSigRef = useRef('');

  const toggleRcsCapture = useCallback(async () => {
    if(paired()){go('connections');return;}
    const next = !backStateRef.current.rcsCaptureEnabled;
    try {
      if (next) {
        const granted = await isNotificationAccessEnabled();
        if (!granted) {
          showToast('Grant notification access, then turn this on again', 'error');
          await openNotificationSettings();
          return;
        }
      }
      await clearCapturedNotifications();
      await repo.setSetting('rcsCaptureEnabled', next ? '1' : '0');
      set({ rcsCaptureEnabled: next, captureQueue: backStateRef.current.captureQueue.filter(c => next || c.source !== 'notification') });
      showToast(next ? 'Bank notification capture turned on' : 'Bank notification capture turned off');
    } catch {
      await clearCapturedNotifications().catch(() => {});
      await repo.setSetting('rcsCaptureEnabled', '0').catch(() => {});
      set({ rcsCaptureEnabled: false, captureQueue: backStateRef.current.captureQueue.filter(c => c.source !== 'notification') });
      // Most likely an APK that predates this feature's native plugin.
      showToast('Could not save capture settings. Turn off notification access in Android settings.', 'error');
    }
  }, [set, showToast, go]);

  const toggleClipboardCapture = useCallback(async () => {
    const next = !backStateRef.current.clipboardCaptureEnabled;
    try {
      await repo.setSetting('clipboardCaptureEnabled', next ? '1' : '0');
    } catch {
      showToast('Could not save clipboard settings', 'error');
      return;
    }
    set({ clipboardCaptureEnabled: next, captureQueue: backStateRef.current.captureQueue.filter(c => next || c.source !== 'clipboard') });
    showToast(next ? 'Clipboard capture turned on' : 'Clipboard capture turned off');
  }, [set, showToast]);

  // Silent, best-effort: drains captured bank/UPI/RCS notifications and (if
  // enabled) checks the clipboard once, turning anything that parses as a
  // transaction into a captureQueue entry the user can confirm or ignore.
  // Never prompts and never throws — called on every app resume.
  const failures=useRef(0);
  const checkCaptures = useMemo(()=>serialCapture(async (notificationsOnly=false) => {
    const epoch=captureGeneration();
    const allowed=()=>!backStateRef.current.locked&&backStateRef.current.rcsCaptureEnabled&&captureGeneration()===epoch;
    const upiOnly=notificationsOnly==='upi';
    const stats={read:0,review:0,bills:0,linked:0,ignored:0,failed:false};
    const s = backStateRef.current;
    if (s.locked || (!s.rcsCaptureEnabled && !s.clipboardCaptureEnabled)) return;
    try {
      let ignores;
      const queued = new Set(s.captureQueue.map((c) => c.signature));
      const next = [];
      const resolved=new Set();

      if (s.rcsCaptureEnabled && await isNotificationAccessEnabled()) {
        const status=paired()?await shellStatus():null;
        if(status&&!status.granted)return;
        const enabled=status?status.sources:JSON.parse(await repo.getSetting('local.upiApps','[]'));
        const captured = await getCapturedNotifications(enabled.includes('Amazon Pay'));
        const items=upiOnly?captured.filter(it=>{
          const app=upiPackage(it.package);
          return app && enabled.includes(app) && sourceName(it)===app;
        }):captured;
        if(!allowed())return;
        if(!paired())ignores=new Set(await repo.listSmsIgnores());
        const receipts=items.length&&paired()?await repo.captureReceipts(items.map(it=>it.eventId)):new Set();
        const waiting=new Map(s.captureQueue.filter(c=>c.eventId).map(c=>[c.eventId,c]));
        // Legacy SMS entries may carry a reference only in the local SMS log.
        // Build one index per capture batch. Ambiguous references stay in review.
        let byRef;
        async function linkAlert(parsed,it){
          if(!parsed.ref)return false;
          if(!byRef){
            const [rows,texts,labels]=await Promise.all([repo.listTransactions(),repo.listSmsTextByTxn(),repo.reviewRows('upi.label.')]);
            byRef=new Map();
            for(const row of upiHistory(rows,texts,labels)){
              if(!row.ref)continue;
              if(!byRef.has(row.ref))byRef.set(row.ref,[]);
              byRef.get(row.ref).push(row);
            }
          }
          const history=byRef.get(parsed.ref)||[];
          const match=uniquePayment(parsed,history);
          if(!match||!allowed())return false;
          await repo.applyUpi({...parsed,source:'notification',eventId:it.eventId,occurredAt:it.postedAt},match.id);
          stats.linked++;
          Object.assign(match,combine(match,parsed));
          return true;
        }
        for (const it of items) {
          if(!allowed())return;
          if(paired()&&(!it.eventId||!permitted(it,enabled)))continue;
          if (it.eventId && receipts.has('local.capture.'+it.eventId)) {
            resolved.add(it.eventId);
            await acknowledge(it.eventId);
            continue;
          }
          if(it.eventId&&queued.has(it.eventId)){
            const candidate=waiting.get(it.eventId);
            if(candidate?.ref&&await linkAlert(candidate,it)){
              resolved.add(it.eventId);
              await acknowledge(it.eventId);
            }
            continue;
          }
          stats.read++;
          const app=upiPackage(it.package);
          const content=[it.title,it.text].join(' ');
          const channel=sourceName(it);
          const direct=paired()&&channel&&['Shopping','Subscriptions'].includes(sourceType(channel));
          const billing=/\b(autopay|mandate|subscription|pre-debit)\b/i.test(content);
          if(direct||billing){
            const event=direct?providerEvent(it):receipt(content,it.postedAt,app||'Messages');
            if(event){await storeEvent(event,it.eventId);stats.bills++;}
            if(!allowed())return;
            if(!event&&direct)stats.ignored++;
            if(direct||!event||event.status!=='Payment'){
              await acknowledge(it.eventId);
              continue;
            }
          }
          if (app && enabled.includes(app)) {
            const parsed=upiNotification(it);
            if (!parsed) { stats.ignored++;await acknowledge(it.eventId); continue; }
            if(understand(content).score>=95&&await linkAlert(parsed,it)){
              resolved.add(it.eventId);
              await acknowledge(it.eventId);
              continue;
            }
            if(!allowed())return;
            const signature=it.eventId || JSON.stringify([app,it.postedAt,parsed.ref,parsed.amount,parsed.type,parsed.merchant]);
            if (!queued.has(signature)) {
              queued.add(signature);
              stats.review++;
              next.push({...parsed,eventId:it.eventId,source:'notification',postedAt:it.postedAt,occurredAt:it.postedAt,id:'upi-'+signature,signature});
            }
            continue;
          }
          if (app) continue;
          if (it.eventId) {
            const message=parseSms(it.text);
            if(message){
              const meta=details(it.text);
              const upiInfo=isUpi(it.text)?{app:paymentApp(it.text),bank:sourceBank(it.title,it.text),ref:meta.ref,transactionId:meta.transactionId,masked:meta.account,vpa:meta.vpa}:undefined;
              if(upiInfo&&await linkAlert({...message,...upiInfo},it)){
                resolved.add(it.eventId);
              }else{
                if(!allowed())return;
                stats.review++;
                await repo.enqueueReview([{...message,reason:reasonForReview(it.text),upiInfo,id:'alert-'+it.eventId,source:'notification',postedAt:it.postedAt}]);
              }
            }else stats.ignored++;
            await acknowledge(it.eventId);
            continue;
          }
          const sig = smsSignature(it.text);
          if (ignores.has(sig) || queued.has(sig)) continue;
          const parsed = parseSms(it.text);
          if (!parsed) continue;
          queued.add(sig);
          next.push({ id: `cap-${it.postedAt}-${Math.random().toString(36).slice(2, 7)}`, source: 'notification', merchant: parsed.merchant, amount: parsed.amount, type: parsed.type, text: it.text, postedAt: it.postedAt || Date.now(), signature: sig });
        }
      }

      if (!notificationsOnly && !backStateRef.current.locked && backStateRef.current.clipboardCaptureEnabled) {
        ignores??=new Set(await repo.listSmsIgnores());
        const text = await readClipboardText();
        const sig = text ? smsSignature(text) : '';
        if (text && sig !== lastClipboardSigRef.current && !ignores.has(sig) && !queued.has(sig)) {
          const parsed = parseSms(text);
          if (parsed) {
            next.push({ id: `cap-clip-${Date.now()}`, source: 'clipboard', merchant: parsed.merchant, amount: parsed.amount, type: parsed.type, text, postedAt: Date.now(), signature: sig });
          }
        }
        if (text) lastClipboardSigRef.current = sig;
      }

      const current = backStateRef.current;
      if (current.locked||epoch!==captureGeneration()) return;
      const approved = next.filter(c => c.source === 'clipboard' ? current.clipboardCaptureEnabled : current.rcsCaptureEnabled);
      const fresh=approved.filter(c=>!current.captureQueue.some(old=>old.id===c.id));
      if (fresh.length||resolved.size) set({ captureQueue: [...current.captureQueue.filter(x=>!resolved.has(x.eventId)), ...fresh] });
      if(resolved.size)set({txns:await repo.listTransactions()});
      if(upiOnly&&allowed())return {...stats,pending:[...current.captureQueue,...fresh].filter(c=>c.app&&!resolved.has(c.eventId)).length};
      return true;
    } catch {
      stats.failed=true;
      return false;
    } finally {
      const recovering=failures.current>0;
      failures.current=stats.failed?failures.current+1:0;
      if(allowed()&&(stats.read||stats.failed||recovering)){
        try{
          const previous=JSON.parse(await repo.getSetting(journalKey,'[]'));
          if(allowed())await repo.setSetting(journalKey,JSON.stringify(captureJournal(previous,stats,Date.now())));
        }catch{ /* Diagnostics must never block the capture queue. */ }
      }
    }
  }), [set]);

  useEffect(()=>{
    if(!state.onboarded||state.locked||!state.rcsCaptureEnabled)return;
    let timer,live=true;
    function schedule(){
      timer=setTimeout(async()=>{
        if(!document.hidden)await checkCaptures(true);
        if(live)schedule();
      },retryDelay(failures.current));
    }
    schedule();
    return ()=>{live=false;clearTimeout(timer);};
  },[state.onboarded,state.locked,state.rcsCaptureEnabled,checkCaptures]);

  const confirmCapture = useCallback(
    async (item) => {
      const dayLabel = new Date(item.postedAt || Date.now()).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      await repo.addTransaction({
        merchant: item.merchant,
        account: item.source === 'clipboard' ? 'Clipboard · added by you' : 'Notification · auto-tracked',
        date: dayLabel,
        amount: item.amount,
        cat: null,
        type: item.type,
        source: 'manual',
        occurredAt: item.postedAt,
      });
      set({ txns: await repo.listTransactions(), captureQueue: backStateRef.current.captureQueue.filter((x) => x.id !== item.id) });
      showToast(`Added ${item.type === 'income' ? 'money in' : 'a spend'}`);
    },
    [set, showToast],
  );

  const dismissCapture = useCallback(
    async (item) => {
      await repo.addSmsIgnore(item.signature);
      set({ captureQueue: backStateRef.current.captureQueue.filter((x) => x.id !== item.id) });
    },
    [set],
  );

  // Delegates a bill/EMI reminder to the user's calendar app.
  const addReminderToCalendar = useCallback(
    async (reminder, dueAt) => {
      try {
        await nativeAddToCalendar({ title: `${reminder.label} due`, notes: `Budget Tracker reminder — ₹${reminder.amount}`, at: dueAt });
      } catch (err) {
        showToast(err?.message || 'Couldn’t open a calendar app', 'error');
      }
    },
    [showToast],
  );

  const splitTransaction = useCallback(
    async (txnId) => {
      const txn = state.txns.find((t) => t.id === txnId);
      if (!txn || txn.amount_paise < 2) return;
      try {
        await repo.splitPostedTransaction(txnId, txn.amount_paise);
        set({ txns: await repo.listTransactions(), sheetFor: null });
        showToast('Transaction split 50/50');
      } catch {
        showToast('Could not confirm the split. Check transactions before retrying.', 'error');
      }
    },
    [state.txns, set, showToast],
  );

  // ── editing ──
  // Change an existing transaction. Anything imported from SMS is marked as
  // hand-corrected so a later re-scan can't quietly undo the user's edit.
  const editTransaction = useCallback(
    async (id, patch) => {
      const next = { ...patch };
      if (next.occurredAt !== undefined) {
        next.occurred_at = next.occurredAt;
        next.date = new Date(next.occurredAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
        delete next.occurredAt;
      }
      if (next.cat !== undefined) {
        next.category_id = next.cat;
        delete next.cat;
      }
      await repo.updateTransaction(id, next);
      set({ txns: await repo.listTransactions() });
      showToast('Transaction updated');
    },
    [set, showToast],
  );

  const editBudget = useCallback(
    async (catId, limit, opts) => {
      await repo.upsertBudget(catId, limit, opts);
      set({ budgets: await repo.listBudgets(), budgetSheetOpen: false });
      showToast('Budget updated');
    },
    [set, showToast],
  );

  const removeBudget = useCallback(
    async (catId) => {
      await repo.deleteBudget(catId);
      set({ budgets: await repo.listBudgets() });
      showToast('Budget removed');
    },
    [set, showToast],
  );

  const editGoal = useCallback(
    async (id, patch) => {
      await repo.updateGoal(id, patch);
      set({ goals: await repo.listGoals() });
      showToast('Goal updated');
    },
    [set, showToast],
  );

  const editReminder = useCallback(
    async (id, patch) => {
      await repo.updateReminder(id, patch);
      set({ reminders: await repo.listReminders() });
      showToast('Bill updated');
    },
    [set, showToast],
  );

  // Attach / edit a free-text note on a transaction.
  const setTransactionNote = useCallback(
    async (id, note) => {
      await repo.setTransactionNote(id, note);
      set({ txns: await repo.listTransactions() });
    },
    [set],
  );

  // "Ignore this forever": mute the SMS template behind a transaction so it's
  // never re-imported, then remove the transaction it created.
  const ignoreSmsTransaction = useCallback(
    async (id) => {
      if(backStateRef.current.txns.some(t=>t.id===id&&t.hasLinks))return showToast('Undo the correction in Review inbox first.','error');
      if((await repo.listReceiptFiles(id)).length&&!window.confirm('Deleting this payment also removes its private attachments. Continue?'))return;
      const raw = await repo.getRawSmsForTxn(id);
      if (raw) await repo.addSmsIgnore(smsSignature(raw));
      await repo.deleteTransaction(id);
      const [txns, smsLog] = await Promise.all([repo.listTransactions(), repo.listSmsLog()]);
      set({ txns, smsLog, sheetFor: null });
      showToast('Ignored — messages like this won’t be added again');
    },
    [set, showToast],
  );

  // ── unrecognised messages ──
  // A message we found money in but couldn't classify. The user tells us which
  // way it went and we import it, so nothing is stuck being invisible.
  const addUnmatchedAsTransaction = useCallback(
    async (entry, type) => {
      const amount = extractAmount(entry.rawSms);
      if (!amount) {
        showToast('Couldn’t read an amount in that message', 'error');
        return;
      }
      const merchant = extractMerchant(entry.rawSms) || (type === 'income' ? 'Credit' : 'Payment');
      const dayLabel = new Date(entry.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      const id = await repo.addTransaction({
        merchant,
        account: entry.address || 'SMS · added by you',
        date: dayLabel,
        amount,
        cat: null,
        type,
        source: 'sms',
        smsAddress: entry.address || null,
        smsDate: entry.date || null,
      });
      await repo.addSmsLog({ rawSms: entry.rawSms, txnId: id });
      const [txns, smsLog] = await Promise.all([repo.listTransactions(), repo.listSmsLog()]);
      // backStateRef.current, not the closed-over state.smsUnmatched: a
      // background silent scan can update smsUnmatched while the awaits
      // above are in flight, and computing the next list from the
      // render-time closure would overwrite that concurrent update instead
      // of building on top of it — the same hazard the confirmCapture/
      // dismissCapture/checkCaptures functions above already guard against.
      set({ txns, smsLog, smsUnmatched: backStateRef.current.smsUnmatched.filter((u) => u.rawSms !== entry.rawSms) });
      showToast(`Added as ${type === 'income' ? 'money in' : 'a spend'}`);
    },
    [set, showToast],
  );

  const ignoreUnmatched = useCallback(
    async (entry) => {
      await repo.addSmsIgnore(smsSignature(entry.rawSms));
      set({ smsUnmatched: backStateRef.current.smsUnmatched.filter((u) => u.rawSms !== entry.rawSms) });
      showToast('Ignored — messages like this won’t be shown again');
    },
    [set, showToast],
  );

  // "This wasn't a duplicate": give a merged message its own transaction and
  // re-point its log row, leaving the original with whatever messages remain.
  const splitMergedSms = useCallback(
    async (log, parentTxn) => {
      const parsed = parseSms(log.raw_sms);
      if (!parsed) {
        showToast('Couldn’t read that message as a transaction', 'error');
        return;
      }
      const id = await repo.addTransaction({
        merchant: parsed.merchant,
        account: parentTxn.account,
        date: parentTxn.date,
        amount: parsed.amount,
        cat: null,
        type: parsed.type,
        source: 'sms',
        smsAddress: parentTxn.sms_address ?? null,
        smsDate: parentTxn.sms_date ?? null,
      });
      await repo.reassignSmsLog(log.id, id);
      const [txns, smsLog] = await Promise.all([repo.listTransactions(), repo.listSmsLog()]);
      set({ txns, smsLog });
      showToast('Split into its own transaction');
    },
    [set, showToast],
  );

  // Plain delete of a transaction (no ignore).
  const deleteTransaction = useCallback(
    async (id) => {
      if(backStateRef.current.txns.some(t=>t.id===id&&t.hasLinks))return showToast('Undo the correction in Review inbox first.','error');
      if((await repo.listReceiptFiles(id)).length&&!window.confirm('Deleting this payment also removes its private attachments. Continue?'))return;
      await repo.deleteTransaction(id);
      set({ txns: await repo.listTransactions(), sheetFor: null });
    },
    [set,showToast],
  );

  // Keep the resume listener pointed at the latest scanSms, and run one silent
  // auto-sync shortly after the app finishes loading (app-open pickup).
  useEffect(() => {
    autoScanRef.current = scanSms;
  }, [scanSms]);
  useEffect(() => {
    checkCapturesRef.current = checkCaptures;
  }, [checkCaptures]);
  useEffect(() => {
    if (state.loading || !state.onboarded || state.locked) return;
    if (state.appLock) checkCapturesRef.current?.();
    if (!state.accounts.sms || !smsAvailable()) return;
    const refresh = () => {
      if (!document.hidden && !backStateRef.current.locked && smsOnRef.current) {
        autoScanRef.current?.({ silent: true });
      }
    };
    const start = setTimeout(refresh, 800);
    const poll = setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(start);
      clearInterval(poll);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [state.loading, state.onboarded, state.locked, state.appLock, state.accounts.sms]);

  // Keep the stored rows as the source of truth. A late receipt, removal or
  // rule change rebuilds the presentation without writing inferred values back.
  const [projection,setProjection]=useState(null);
  useEffect(()=>{
    if(state.loading||state.locked||!state.onboarded){setProjection(null);return;}
    let active=true;
    const rows=state.txns,revision=state.billRevision;
    summary(rows).then(data=>{if(active)setProjection({rows,revision,data});})
      .catch(()=>{if(active)setProjection({rows,revision,data:{error:true}});});
    return ()=>{active=false;};
  },[state.txns,state.billRevision,state.loading,state.locked,state.onboarded]);
  const evidence=!state.locked&&projection?.rows===state.txns&&projection.revision===state.billRevision?projection.data:null;
  const displayed=useMemo(()=>enrichTransactions(state.txns,evidence,state.merchantRules),[state.txns,evidence,state.merchantRules]);
  const value = useMemo(
    () => ({
      state:displayed===state.txns?state:{...state,txns:displayed},
      evidence,
      set,
      go,
      goBack,
      openDetail,
      goReview,
      openMenu,
      closeMenu,
      reloadData,
      resetApp,
      factoryReset,
      restoreFound,
      dismissRecovery,
      showToast,
      toggleAccount,
      setCurrency,
      setThemeMode,
      setThemeAccent,
      setThemeSurface,
      setMotionPref,
      setDepth,
      setFrameRate,
      togglePrivacy,
      setSalaryDay,
      setImpulseThreshold,
      setHapticPref,
      clearPendingShare,
      askNotificationPermission,
      toggleCategoryEnabled,
      setTaxRegime,
      setTax80cInvested,
      toggleAppLock,
      unlockApp,
      obNext,
      obBack,
      finishOnboarding,
      addCategory,
      openCategorySheet,
      closeCategorySheet,
      setTxnCategory,
      categorizeTxn,
      editTransaction,
      splitTransaction,
      editBudget,
      removeBudget,
      editGoal,
      editReminder,
      setTransactionNote,
      ignoreSmsTransaction,
      addUnmatchedAsTransaction,
      ignoreUnmatched,
      splitMergedSms,
      deleteTransaction,
      addManualTransaction,
      addManualTransactions,
      addBudget,
      addReminder,
      toggleReminderPaid,
      deleteReminder,
      addWarranty,
      editWarranty,
      deleteWarranty,
      assignToEnvelope,
      clearEnvelope,
      setZeroBased,
      addEventBudget,
      editEventBudget,
      deleteEventBudget,
      saveCsvProfile,
      deleteCsvProfile,
      toggleRcsCapture,
      toggleClipboardCapture,
      checkCaptures,
      confirmCapture,
      dismissCapture,
      addReminderToCalendar,
      addWarrantyDocument,
      removeWarrantyDocument,
      addWarrantyClaim,
      editWarrantyClaim,
      removeWarrantyClaim,
      addGoal,
      addToGoal,
      deleteGoal,
      addNetWorthItem,
      deleteNetWorthItem,
      setPatternPref,
      clearPatternPref,
      setMerchantCategory,
      trackPatternAsBill,
      addCustomPattern,
      deleteCustomPattern,
      scanSms,
    }),
    [
      state,displayed,evidence,
      set,
      go,
      goBack,
      openDetail,
      goReview,
      openMenu,
      closeMenu,
      reloadData,
      resetApp,
      factoryReset,
      restoreFound,
      dismissRecovery,
      showToast,
      toggleAccount,
      setCurrency,
      setThemeMode,
      setThemeAccent,
      setThemeSurface,
      setMotionPref,
      setDepth,
      setFrameRate,
      togglePrivacy,
      setSalaryDay,
      setImpulseThreshold,
      setHapticPref,
      clearPendingShare,
      askNotificationPermission,
      toggleCategoryEnabled,
      setTaxRegime,
      setTax80cInvested,
      toggleAppLock,
      unlockApp,
      obNext,
      obBack,
      finishOnboarding,
      addCategory,
      openCategorySheet,
      closeCategorySheet,
      setTxnCategory,
      categorizeTxn,
      editTransaction,
      splitTransaction,
      editBudget,
      removeBudget,
      editGoal,
      editReminder,
      setTransactionNote,
      ignoreSmsTransaction,
      addUnmatchedAsTransaction,
      ignoreUnmatched,
      splitMergedSms,
      deleteTransaction,
      addManualTransaction,
      addManualTransactions,
      addBudget,
      addReminder,
      toggleReminderPaid,
      deleteReminder,
      addWarranty,
      editWarranty,
      deleteWarranty,
      assignToEnvelope,
      clearEnvelope,
      setZeroBased,
      addEventBudget,
      editEventBudget,
      deleteEventBudget,
      saveCsvProfile,
      deleteCsvProfile,
      toggleRcsCapture,
      toggleClipboardCapture,
      checkCaptures,
      confirmCapture,
      dismissCapture,
      addReminderToCalendar,
      addWarrantyDocument,
      removeWarrantyDocument,
      addWarrantyClaim,
      editWarrantyClaim,
      removeWarrantyClaim,
      addGoal,
      addToGoal,
      deleteGoal,
      addNetWorthItem,
      deleteNetWorthItem,
      setPatternPref,
      clearPatternPref,
      setMerchantCategory,
      trackPatternAsBill,
      addCustomPattern,
      deleteCustomPattern,
      scanSms,
    ],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

