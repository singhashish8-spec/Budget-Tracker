# Foundation review · 17 December 2026

**Hold public release and live forecast changes.** Candidate source is web 1.7.2, Android 1.5 (8), SQLite 14 and export v4 on baseline 6229dae. The last published web archive is 1.7.1. [Work record and observed results](../history/sessions/2026-12-17-session-23.md) · [Acceptance criteria](product-roadmap.md)

The first user is an individual managing monthly INR income offline. A successful first session creates a useful budget within three minutes without granting access to messages. A daily check must explain the amount available through the day before salary. Confirmed cash excludes credit limits and predicted income. A doubtful balance must trigger review. Require eight of ten people to explain the number within ten seconds. Preserve manual entry, import and recovery throughout.

| Area | Status and owner | Evidence and next acceptance condition |
|---|---|---|
| 01 Scope | In progress · Product | Validate the brief above with pilot users before beta. |
| 02 Architecture | In progress · Engineering | [Boundaries](base-architecture.md). Manual entry → context → repository → SQLite → selectors. [Browser check](../../scripts/browser-smoke.py) and [repository tests](../../src/db/restore.test.js) cover separate parts. Continue extracting orchestration. |
| 03 Money | In progress · Engineering | [Money rules](../../src/domain/money.ts). Validate two decimal INR amounts, calculate in paise, half-open local date periods. Verify legacy edits on Android before A1. Lost historical decimals require original records. |
| 04 Integrity | In progress · Engineering | Real SQLite rollback, repeated merge, odd split and stale retry tested. Recheck native bridge interruption before A2. |
| 05 Privacy | Blocked · Release owner | Opt-in capture, lock, diagnostic filtering and private backup rules in source. Verify signing, data removal, cache retention and export handling on device before distribution. |
| 06 Recovery | In progress · QA | 18-month synthetic round trip passed on host. Repeat across two phones including large real-format dummy attachments and interrupted writes. |
| 07 Failures | In progress · QA | SQL constraint and cancellation tests pass. Simulate full disk and process death at every write stage before A2. |
| 08 QA | In progress · QA | [Quality workflow](../../.github/workflows/quality.yml) includes native debug build. Hosted run, signed install and upgrade remain open. |
| 09 Standards | Verified locally · Engineering | Strict domain TypeScript, zero lint warnings and regression checks. Existing JS outside type scope. |
| 10 Release | Blocked · Release owner | Separate android8 feed, checksum, version check, manual dispatch. Verify publisher authenticity, mixed-version rejection and rollback before publishing. |
| 11 Performance | In progress · QA | [100k benchmark](../../scripts/benchmark.mjs) on host only. Collect cold, save, search, dashboard, memory and battery evidence on both devices. |
| 12 Android | Blocked · QA | Test force-stop recovery, reboot, restricted battery, offline, alarm delivery, revoked access and denied permissions on S24 and mid-range Android. |
| 13 Automation | In progress · Engineering | [Synthetic controls](../../src/services/captureMatrix.test.js) and CSV review. Require independent labelled examples, cross-source deduplication and undo before enabling more sources. |
| 14 Consent | In progress · QA | SMS defaults off. Verify denial, re-enable and native queue purge. [Shopping](shopping.md) stays off. |
| 15 Business rules | In progress · Product | [Accounting](../../src/domain/finance.test.js) covers purchases, card settlement, partial refunds, delayed payday and overlapping holds. Proposed loan principal reduces debt and interest counts as expense. Require explicit breakdown before posting. |
| 16 Design | In progress · Design | [Tokens](../../src/theme/tokens.js) cover palette, fonts, spacing, radii, type and shadow. Require loading, empty, recoverable error, unconfirmed and offline examples across skins before D. |
| 17 Accessibility | In progress · QA | 360 px Chromium path passes. Check TalkBack, 200% text, large Indian numbers, dates, theme contrast and language fallback before D. |
| 18 Distribution | Blocked · Release owner | Confirm current permission eligibility and privacy disclosures before E. Rehearse a build excluding sensitive permissions if necessary. |
| 19 History | In progress · Engineering | [Protocol](../history/README.md) and index validation in place. Verify required branch checks and repeat clean handoff on hosted CI. |
| 20 Scope limits | Verified in plan · Product | Keep subscriptions and paid plans deferred. Revisit cloud sync, shared finances and AI only with evidence of unmet demand, consent, deletion, ongoing support and recovery plans. |

## First device run

1. Use only a disposable test profile. Record model, OS, build, permissions and available storage. Preserve the existing production installation.
2. Verify the previous signed build and export synthetic data. Compare package identity and signing certificate before the upgrade. Install the candidate without clearing data. Verify IDs, totals, attachment bytes, settings and lock.
3. Repeat from a clean install with all optional permissions denied. Save ₹123.45, restart offline, export both formats, then merge twice on the other device. Wrong passwords and damaged files must leave existing rows unchanged.
4. Run the 18-month fixture with three monthly purchases of ₹123.45, ₹0.10 and ₹0.20 plus income of ₹1,000. Expect 72 transactions, ₹18,000 income, ₹2,227.50 spend and ₹15,772.50 net. Confirm one monthly budget reports ₹123.75. Compare claim, reminder and goal separately.
5. Record failures with build and reproduction details in project history. Stop on unexplained differences or consent bypass. Keep the prior export for forward recovery. Never assume an older APK can open schema 14.
