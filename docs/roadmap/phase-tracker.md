# Budget Tracker delivery register

Owner-approved sequence · 18 December 2026 · Session 62

## Delivery order · 21 December 2026

Phase numbers remain stable for history. The owner deferred Aurora UI/UX until the planned Air Update functionality is developed.

1. **Phase 8 · Automation** — start with capture reliability, retries and consent checks. Keep existing screens during feature work.
2. **Phase 9 · Protection** — implement web-compatible backup, restore and privacy safeguards.
3. **Phase 10 · Engineering** — complete performance and regression work. Revisit outstanding web features from Phases 1–6 and 8–10 before starting Aurora.
4. **Phase 7 · Aurora UI/UX** — after the functional work, review the finished flows together for navigation, layout, accessibility and customisation.
5. **Phase 11 · Release** — validate the integrated candidate on devices. Publish only on owner instruction.

Track APK-only requirements separately, including native widgets and changes to background capture. Phase 12 remains deferred.

Use these IDs across development, tests and later releases. Record local, browser, emulator, physical device and live release results separately in history. A test result for a synthetic provider message does not establish field coverage. Never assume a shipping date or treat a branch commit as a release.

## 1 · Financial accuracy

| ID | Objective | Candidate evidence and remaining checks |
|---|---|---|
| 01 | Duplicate prevention | Same-direction reference guards across UPI, SMS, review and bank CSV. Verify live alert timing and replay. |
| 02 | Equal legitimate payments | Removed timestamp-only cleanup. Different references stay separate. Uncertain records require review. |
| 03 | Transaction information | Activity and Home detail view. Check older records without labels. |
| 04 | Bank and account | Explicit sender, account suffix and payment evidence. Verify actual bank templates. |
| 05 | Failures and reversals | Pending and failed controls, reversible credit pairing. Check actual message formats. |
| 06 | Partial and full refunds | Confirm against a recorded credit. Restate original-period expense. Raw movements remain visible. |
| 07 | Own transfers | Review possible own transfers. Pair debit and credit manually. Equal amounts alone cannot identify account ownership. |
| 08 | Classification | Hold uncertain evidence. Keep labels and corrections separate from raw direction. |
| 09 | Consistent totals | Compare net Home, budgets, categories and report. CSV includes gross and net when corrected. Verify cross-device round trip. |
| 10 | Integer paise | Schema 14 transaction compatibility repair and integer reconciliation. Legacy numeric fields retained. Further migration of non-transaction tables requires separate restore testing. |
| 11 | Review inbox | Explore shortcut, statement deferral, SMS queue and app review link. Provider confirmations still use UPI Activity. |
| 12 | Merge, separate, correct, undo | Preserve original rows. Guard stale links, references, amount changes and restore. Verify under interruptions. |

## 2 · UPI

| ID | Objective | Candidate evidence and remaining checks |
|---|---|---|
| 13–17 | BHIM, Google Pay, PhonePe, Paytm, Amazon Pay respectively | Existing opted-in package mapping with synthetic tests. Real-device examples needed for each. |
| 18 | Reference matching | Unique compatible reference, direction and paise. Conflicts require review. |
| 19 | Merchant standardisation | Conservative Zepto and Netflix display aliases. Expand with verified examples. |
| 20 | Statement history | More CSV headers, masked suffix and status checks. Provider-specific samples needed. |
| 21 | App and bank analysis | Filter and compare gross movements excluding confirmed duplicates. |
| 22 | Learned categories | Reuse explicit expense merchant rules on UPI confirmation. |
| 23 | Evidence and confidence | Show sources and information gaps. Do not invent unavailable fields. |
| 24 | Provider acceptance | Open. Compare at least one positive and one negative per permitted provider on device. |

## 3 · Shopping

25 Zepto + BHIM + SMS is under active repair. The reported debit was present in Activity but absent from Shopping. Check recognition with a processor name, both source orders, repeat import and a reversible link to an existing debit. A receipt is required for unavailable line items. Recheck the original phone after a requested release.

26 Amazon India · 27 Flipkart · 28 Blinkit · 29 other merchants · 30 order matching · 31 product categories · 32 single-bill grouping · 33 fees, discounts and taxes · 34 cancellations and returns · 35 pending versus credited refunds · 36 COD and split payments · 37 historical orders · 38 price and frequency comparison · 39 merchant analytics · 40 unify Shopping Review and Purchases. Existing partial work needs integration and acceptance testing.

## Later phases

These are the agreed targets, including extensions to existing functionality. Preserve numbering even when one change helps several phases.

- **4 · Subscriptions** — 41 streaming, 42 drama apps, 43 Google Play, 44 renewal intervals, 45 multiple accounts, 46 plans, 47 trials, 48 price warnings, 49 cancellations and paid-through, 50 retries, 51 one-off purchases, 52 calendar, 53 overlap, 54 cost history, 55 annual reminders.
- **5 · Financial intelligence** — 56 safe to spend, 57 daily allowance, 58 payday cycle, 59 commitments, 60 cash flow, 61 overspending, 62 anomalies, 63 budgets, 64 savings forecast, 65 health explanations, 66 purchase simulator, 67 monthly summary, 68 net worth.
- **6 · Loans** — 69 EMI detection, 70 principal and interest, 71 outstanding balances, 72 partial and early settlement, 73 overdue, 74 calendar, 75 comparison, 76 unlink.
- **8 · Automation** — 93 dashboard, 94 last capture, 95 gaps, 96 history, 97 retries, 98 background, 99 battery, 100 consent controls, 101 quality, 102 troubleshooting.
- **9 · Protection** — 103 database encryption, 104 snapshots, 105 documents, 106 lock, 107 backup integrity, 108 cross-device restore, 109 preview, 110 interrupted writes, 111 revocation, 112 log privacy, 113 migration rollback, 114 recovery dashboard.
- **10 · Engineering** — 115 bundle, 116 launch, 117 ledger performance, 118 device benchmark, 119 queries, 120 profiling, 121 regression, 122 TypeScript, 123 modules, 124 CI, 125 documentation.
- **7 · Aurora** — 77 consistency, 78 details, 79 customisation, 80 movable widgets, 81 search, 82 timeline, 83 calendar, 84 merchants, 85 Settings, 86 discoverability, 87 forms, 88 failure states, 89 gestures, 90 accessibility, 91 AMOLED, 92 native widgets.
- **11 · Release** — 126 S24, 127 lower-memory device, 128 provider alerts, 129 labelled fixtures, 130 precision, 131 offline, 132 restricted permissions, 133 accessibility, 134 channel review, 135 pilot, 136 crash rate, 137 scorecard, 138 stable pair, 139 archive.
- **12 · Deferred** — 140 card reconciliation, 141 household budgets, 142 encrypted sync, 143 language search, 144 assistant, 145 authorised email, 146 banking connections, 147 investments, 148 multiple devices, 149 desktop, 150 monetisation. Keep outside current delivery.

## Phase 3 evidence · Session 63
Candidate coverage for 26–28, 30–35 and 37–40 includes retail receipt parsing, merchant totals, repeat line amounts, return and refund distinctions and an inline CSV review. CSV split allocations remain separate. Open items include more stores, COD validation, consolidated order identities across CSV and receipts, quantity-normalised comparisons and actual device checks. No new native sources.

Session 63 follow-up · Matching store, order reference and total can preselect a unique receipt-linked debit in inline CSV review. Split or contradictory allocations require review. Confirmed in both browser runs on a46261b. API 35 upgrade passed. Physical validation pending.

Session 64 · 29, 34–36. Added Instamart, BigBasket, Myntra and Meesho imports. Review COD or credits without exact references. Test real receipts and mixed payments on phone after release.

Session 65 · Phase 4 candidate. Account nicknames, tiers, trials, retries, paid-through dates, overlap, price changes and renewal reminders in Subscriptions. Check real Google Play and direct billing templates, unlabelled accounts, cancellation timing and device behaviour. No background notification delivery.

Session 66 · Phase 5 candidate 56–68 in Settings → Until payday. Verified daily allowance, commitment timeline, purchase preview, monthly review, merchant anomalies, budget pace and overages, three-month savings outlook and recorded net worth. Enter non-EMI commitments manually. Validate physical-device rollover and real account coverage.

Session 67 · Phase 6 candidate 69–76. Select matching EMI debit suggestions, inspect a payment calendar and simulate opening principal, interest, balances and prepayments with fees in EMI history. Actual closure remains explicit evidence. No lender connection or automatic settlement.

## Session 69 · Combined feature review
- 93–102 · Connected apps shows Android listener status, gaps, source history and retry controls. Foreground checks are serialised and backed off after failures. Native background behaviour and battery impact need device measurement.
- 103–114 · Inspect local backups, recheck on preview, flag overwrites and missing documents. Retry failed snapshots. Existing manual protected JSON, atomic restore, lock and offline upgrade checks remain. Automatic snapshots are unencrypted. Database encryption, native storage and physical cross-device tests remain separate.
- 115–125 · Secondary route splitting, indexed capture lookups, shared budget aggregation, synthetic benchmark and regression coverage. Existing schema preserved. Real device profiling remains.
- Earlier phases · Unit prices for explicit counts, eight-store correction, account conflict checks, quote alerts and optional renewal reserves. Provider templates and receipt completeness require device evidence.

## Aurora discussion proposal · No implementation yet

Superseded by the [hybrid Aurora brief](aurora-design-brief.md) in Session 71. Development remains paused.

Start by comparing three everyday journeys in the existing app and a prototype. Test finding a Zepto bill from Activity, resolving a duplicate without changing the correct expense, and checking the next renewal. Each should be easy to find from Home within two taps. Record the tap count and any wrong turns.

1. Keep four stable destinations for Home, Activity, Planning and Explore. Keep Add and Search accessible and expose Review with a count.
2. Allow configurable Home cards for available funds, pending items, upcoming commitments and spending. Preserve Hide balances.
3. Give each payment a single detail view with source app, bank, time, reference, linked receipt, refunds and reversible corrections. Explain any missing evidence.
4. Offer timeline, calendar and merchant views with shared search and filters. Group budgets, subscriptions, loans and payday under Planning.
5. Make capture health, backup status and recovery easy to find. Provide guided empty states, clear errors and visible alternatives to gestures.
6. Review Aurora light, dark and AMOLED modes, large text, screen-reader labels, reduced motion and keyboard navigation before approval. Treat Android home-screen widgets separately.

Verify on small and large phones before final release. This proposal does not authorise a redesign or publication.

## Session 72 · Phase 7 resumed
Aurora merchant histories, Home configuration, calendar, recap, Activity search and tags in progress on the web candidate. Pending device acceptance, remaining design work and release.

## Session 75 · Aurora second release
Review decisions, Zepto receipt evidence, spending comparisons and three sizes per Home block. Pending physical payment verification, private attachments, accessibility and privacy pass.

## Session 76 · Priorities 05–08
Local photo and PDF attachments, privacy gates, keyboard and touch refinements, smaller initial lists. Physical device checks remain for file selection, external PDF viewer and screen reader.
