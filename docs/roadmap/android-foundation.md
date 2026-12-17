# Android foundation candidate · 17 December 2026

Original application com.budgettracker.app. Production baseline Android 1.4 (7) and web 1.7.2. Candidate 2.0.0-rc1 (8) retains schema 14 and backup v4. Embedded assets still carry the baseline web version. Use the commit and asset digest to distinguish this candidate. No public release.

## What changed

| Area | Decision and verification |
| --- | --- |
| Identity and data | Retain original package, Capacitor, SQLite and existing migration path. Verify APK signature and increasing code before replacing a release. Test with restored synthetic records before use on a real device. |
| Android bridge | BudgetShell 2 reports sources, version and health. Screen, file, shortcut, calendar and print methods stay on existing plugins. Old web cannot drain the new queue. |
| Consent | In Settings → UPI activity, choose individual apps, enable access in Android and return to enable capture. Payment notification access is separate from reminder and SMS permissions. Old settings alone never activate the new queue. |
| Capture | Android checks package before reading text. Candidate sources are BHIM, Google Pay, Paytm, PhonePe, Amazon Pay and optional Google Messages. No unrestricted bank or store feed. Package attribution does not prove a payment. |
| Storage | Keystore AES-GCM protects the queued title and body. Package, time and ID remain readable metadata in private preferences. Old plaintext pending alerts stay isolated until cleared. Queue cap 300. Expired entries removed on next access after seven days. Device backup rules exclude preferences. |
| Review | UPI requires confirm, link or skip. A local receipt is written atomically with a confirmed transaction. Messages enter the durable Review inbox before acknowledgement. Unparsed alerts are discarded. Switching a source off removes pending native items. It does not erase reviewed records. |
| Recovery | Settings → App updates shows listener, access, sources, queue size, failure status and expiry or overflow count. Clear and disable removes pending alerts, including legacy items. Use statement import for gaps. Confirmed ledger data remains separate. |
| Updates | Candidate uses its embedded web assets. Legacy latest.json remains untouched. Do not publish incompatible bundles to that feed. Signed remote bundle activation, rollback across schema changes and production signing checks remain release gates. |

## Device acceptance

Use test accounts only. Record build ID, OS, expected and actual result and redacted evidence. No financial text in logs.

1. Install the prior signed app on a spare phone. Seed a debit, credit, linked instalment, receipt, app lock and preferences. Export a protected backup and verify independent clean-device restore before upgrade.
2. Check signer, package and version. Install over the old version offline, restart twice and compare all records and amounts. A mismatch blocks publication. Never uninstall to fix an upgrade.
3. Deny optional grants and add an offline expense. Allow only one payment source. Check a different app, OTP, group summary, failed payment and ordinary purchase. Only an eligible alert should be queued. Test disconnection, reboot, background delivery and system revocation.
4. Kill the process before and after posting. Confirm one reviewed expense after replay. Send two same-value payments and confirm both. Verify that a bank statement reference links without double counting.
5. Exercise full queue, expired entry, unreadable key and low storage on a disposable profile. Confirm a visible warning and recovery without resetting the ledger. Inspect backups for absence of pending messages.
6. Run on Samsung S24 and a lower-memory device. Treat missing real alerts, false attribution or duplicate money as release blockers. A passing browser or debug test alone does not establish release readiness.

## Evidence

- [Debug and unsigned release builds](https://github.com/singhashish8-spec/Budget-Tracker/actions/runs/50068700021) passed the embedded asset comparison for 20 web files.
- [Offline upgrade on Android 15](https://github.com/singhashish8-spec/Budget-Tracker/actions/runs/50070984507) passed on 716058f. A ₹123.45 synthetic expense created in a debug build of 9ccc464 remained visible after installing the candidate over it and after another cold start. Both launches reported bridge 2 and no active capture sources. The run included 122 tests and a separate browser smoke check.
- Physical devices, release certificate continuity and real provider notifications remain unverified.
