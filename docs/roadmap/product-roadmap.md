# Budget Tracker 2.0 | Android-first paired releases

17 December 2026 · Proposed delivery plan · No release or version bump

**One app, one tested pair per milestone.** Each candidate installs offline with a complete web experience inside the original Android app. Each demo starts with an Android capability and ends with a visible result in the ledger. Internal candidates can move quickly. Aim for one public in-place upgrade after validation, followed by compatible air updates on request.

## Starting point

| Component | Baseline | Target |
| --- | --- | --- |
| Original Android | com.budgettracker.app · 1.4 (7) | Preserve identity, data and signing lineage. Reserve the next unused higher code for each candidate. |
| Web | Published 1.7.2 · UPI work local at a76a44f | Bundle the exact tested snapshot. Record independent web and shell versions. |
| Bridge | Existing Capacitor plugins, no negotiated contract | Versioned capabilities with a legacy fallback |
| Storage | SQLite schema 14, backup format 4 | Keep readable through migration, verify restore before changing storage |
| Updates | Original latest.json, version-driven publishing | Protect legacy clients and stage new pairs separately |

[Current APK and web inventory](apk-web-inventory.md) · [Architecture](base-architecture.md) · [Foundation checklist](foundation-review.md)

## Delivery order

Proposed 14–18 engineering weeks for one developer with device testing available. Allow separate time for provider approval, Play review and failed gates. At the end of each week, show one working journey on a phone and one failure scenario. Record evidence in project history. Advance on passing tests.

| Pair | Effort | APK first | Web delivered alongside | Demo and release gate |
| --- | --- | --- | --- | --- |
| P0 · Upgrade rehearsal | 1–2 weeks | Verify signer and backup paths. Build an unpublished candidate with embedded assets and a read-only capability report. | Show shell, web, bridge and database versions, offline state and fallback reason in Settings. | Upgrade a seeded 1.4 installation offline. Compare balances, links, counts and settings. Restore on a clean device. Missing bridge still allows manual entry. |
| P1 · Source controls | 2 weeks | Enforce default-off package and event-type choices before persistence. Handle system revocation and purge pending items. | Connections screen shows independent access, active source, last event, pause and delete controls. | Allow PhonePe only. A different app and an OTP leave zero stored payloads. Revoke, reboot and verify capture stays off. |
| P2 · Reliable capture | 2–3 weeks | Minimise events, protect the pending queue, add stable IDs, acknowledgement, expiry and capacity handling. | Review Inbox imports atomically, displays missed coverage and supports retry. | Kill the process before commit and after commit before acknowledgement. Replay yields one inbox item and zero automatic expenses. |
| P3 · Unified UPI | 2–3 weeks | Deliver verified package provenance and selected statement imports. Gate SMS separately. | Extend local UPI work with app, bank, account suffix, reference, source evidence, confirm, separate and undo. | One payment seen three ways counts once. Two real equal payments survive. Missing bank stays unknown. |
| P4 · Shopping and refunds | 2 weeks | Separate merchant adapters, Android sharing and scoped file intake. | Timeline joins orders, deliveries, returns and actual credits to reviewed payments. | ₹800 paid, ₹150 refund requested still shows ₹800 spent. Confirmed linked credit changes net spend to ₹650. |
| P5 · Money and recovery | 3 weeks | Test reminders, device lock, backup recovery, storage pressure and interrupted migrations. | Explain payday balance, EMI corrections, transfers and forecast exclusions. Preview restore differences. | Edit a linked early closure, reconcile the forecast, then restore on another phone and compare totals to the rupee and paise. |
| P6 · Public candidate | 2–3 weeks | Verify signatures, update eligibility, offline fallback, permissions and real upgrade path. | Add release diagnostics, accessible recovery instructions and compatibility messages. | Pass the device matrix and launch scorecard. Stage to testers, then release the same verified pair on owner instruction. |

The [earlier test catalogue](acceptance-baseline-2026-12-16.md) retains the detailed controls. Apply A throughout, starting with money and restore checks in P0. Apply B in P5, C in P1–P4, D usability checks throughout and E at P6. Carry forward the 90-day review. Card reconciliation, a broad visual redesign and paid plans remain deferred. Do not block launch on optional providers.

## Connecting apps

Each row is a validation target. A provider is supported only after redacted fixtures and a device test establish what it actually supplies. Show coverage dates, gaps and the evidence behind each field. No promise of universal access or complete real-time history.

| Target | New activity | Older records and limits |
| --- | --- | --- |
| BHIM, Google Pay, PhonePe, Paytm | Test one adapter per app, beginning with PhonePe. Use eligible posted alerts after consent. | User-selected exports where available or bank statements. A bank entry alone may leave the payment app unknown. |
| Amazon Pay and Amazon India | Distinguish payment evidence from shopping events even when the package is shared. Require separate choices. | Review exported records and receipts. Ambiguous alerts stay unclassified. |
| Flipkart, Zepto, Blinkit | Opt-in order and refund status events | Selected order files or shared receipts. An order status never authorises a ledger entry. |
| Bank and other apps | Supported alerts or documented provider API with scoped, revocable consent | CSV first, supported PDF templates next, preview unrecognised formats or enter manually. |

Android notification access is broader than the app's internal selection. Explain this before opening system settings. Filter locally before writing anything. Never collect private app databases, credentials, OTPs or screen content. Keep statement import and manual tracking available with all optional permissions denied. Exclude restricted SMS permissions from Play builds unless eligibility, declaration and approval are established. Review merged manifests including dependencies.

## How to ship a pair

1. Freeze one revision. Confirm the signing certificate matches the installed app before promising an upgrade. If it differs, stop and recover the authorised signing path. Never ask users to uninstall to solve a signing mismatch.
2. Run npm ci --legacy-peer-deps, npm run verify and npx cap sync android in clean CI. Build the signed APK for the original distribution route and an AAB if targeting Play. Extract and compare the embedded web file hashes against the tested output. Test the delivered install on each intended channel.
3. Generate a signed release record containing revision, package, signer fingerprint, channel, shell code, web version, bridge range, required capabilities, schema read/write ranges, backup formats, asset hashes, expiry and monotonic release number. Keep immutable current and previous artifacts. Store signing keys outside the repository.
4. Keep the original latest.json restricted to builds tested on code 7. Current main publishing removes older ZIPs. Archive old files and introduce a separate candidate feed before merging incompatible web changes. Never rely on an old client enforcing new manifest fields. Keep Play builds on embedded assets pending channel review.
5. For eligible air updates, native code verifies the signature, digest, channel, compatibility and replay protection before activation. Reject tampering, expired releases and unsupported combinations. Boot the last compatible local bundle offline. Require successful bridge, database and first-screen checks before marking healthy.
6. Pilot on a Samsung S24 and a lower-memory supported device. Cover minimum and target Android versions in emulators, denied permissions, reboot, force-stop and reopen, interrupted import, low storage, screen reader and large text. Record build IDs, redacted evidence, actual results and unresolved defects.
7. Stop rollout on any data loss, unauthorised capture, duplicate posting or repeat boot failure. Roll back assets only when the previous reader and writer support the current schema. Otherwise preserve data, enter recovery and ship a forward repair. Never automatically clear the database.

## First sprint backlog

- [ ] Release engineer — inventory current signing lineage and preserve the production web archive. Disable publishing in the candidate workflow and prove it cannot write latest.json.
- [ ] Android — expose a read-only capability report from MainActivity and the registered plugins. Keep existing methods intact. Establish the bundled offline boot path.
- [ ] Web — consume that report in Settings. Test absent, malformed, older and newer bridge responses with optional features disabled by default.
- [ ] QA — seed fictional transactions, linked EMI, shopping, preferences and a backup. Compare upgrade and fresh restore against the same expected values. Test an incompatible bundle and a corrupt archive.
- [ ] Maintainer — attach the pair record and device results to history. Keep P1 blocked until the upgrade and recovery evidence passes.

## Platform references

[Android application sandbox](https://source.android.com/docs/security/app-sandbox) · [Notification listener](https://developer.android.com/reference/android/service/notification/NotificationListenerService) · [Document picker](https://developer.android.com/training/data-storage/shared/documents-files/) · [Android updates](https://developer.android.com/google/play/app-updates) · [Play SMS policy](https://support.google.com/googleplay/android-developer/answer/10208820)
