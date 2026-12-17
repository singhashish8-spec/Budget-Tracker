# Phase 0 | Budget Tracker architecture

## Android-first amendment · 17 December 2026

The [paired roadmap](product-roadmap.md) governs delivery order. Keep Java, Capacitor, React and SQLite. Replace the risky boundaries incrementally. The following interfaces are proposed.

| Owner | Responsibility | Contract |
| --- | --- | --- |
| Android host | Boot, trusted local content, permissions, files, Keystore and updates | getCapabilities returns shell code, bridge version and supported operations. Check current permission separately on every sensitive call. External pages receive no bridge. |
| Native source registry | Apply consent before processing, isolate provider-specific formats | Each adapter declares source ID, verified package identities, event types, supported formats, parser version and fixtures. New native permissions require a new APK. No downloaded executable adapters. |
| Native pending queue | Retry until committed, isolate from ledger | readBatch returns opaque event ID, source, observed time, minimal typed fields and parser version. ack accepts committed IDs only. Bound retention and size, report overflow without payloads. Exclude queue from backups. |
| Web import service | Validate typed events and commit to SQLite | Unique source and event ID prevent replay. Store inbox item and receipt in one transaction, then acknowledge. Explicitly discarded items also need a receipt. |
| Finance domain | Reconcile independent evidence | Match scoped reference, account, amount in paise, direction and status. Flag conflicts. Amount and time alone never justify merging. Separate a linked refund from its debit. |
| Ledger repository | Own all durable financial writes | Confirm once with an idempotency key and evidence links. Undo preserves the decision trail. Native capture never posts an expense. |

**Cutover.** Keep the old bridge for old builds. When the new queue is available, use only that path. Quarantine legacy pending records until explicit review or deletion. Never drain both queues concurrently. Recheck consent before delivery and purge revoked pending data. Leave confirmed ledger entries under user control. Background capture is best effort. Reconcile on resume and show gaps after interruption.

**Recovery.** Protect pending data with a device-bound key. On key loss discard unreadable pending payloads with a visible warning and offer re-import. Keep ledger migration separate. Require a tested portable encrypted backup, clean-device recovery and interrupted migration tests before changing ledger encryption. Never depend solely on a device key for financial history.

## Original foundation proposal

Proposed 16 December 2026 against 6229dae. This is a migration plan. See [the existing architecture](architecture.md) for the historical implementation.

## Decision

Keep React, Vite, Capacitor and device-local SQLite. Build a modular monolith in the same repository and ship one app. Keep manual tracking, budgeting and recovery usable offline. Reassess a backend only when a validated feature requires cross-device coordination. Do not make a rewrite a prerequisite for urgent fixes.

## Boundaries

| Owner | Responsibility | Boundary test |
|---|---|---|
| UI | Screens, presentation, drafts and navigation | No direct database or native imports in migrated screens |
| Application | Commands such as record expense, move allocation and confirm instalment. Coordinate writes and refresh affected views. | Repeating the same command after interruption has one effect |
| Domain | Pure money, ledger, budget, loan and recurrence rules | Run in Node with supplied dates, no React, plugins or storage |
| Storage | SQLite queries, transactions, migrations and versioned backup formats | Inject failure halfway through a linked write and verify no partial result |
| Platform | SMS, files, notifications, biometrics and updates | Permission refusal leaves manual workflows functional |

Application code defines the interfaces it needs. Startup connects SQLite and Android implementations. Keep AppContext as a compatibility layer while extracting one workflow at a time. Use checked types for new contracts and runtime validation for external inputs.

## Financial records

- **Money** — Target integer paise with currency INR. Parse decimals from text, reject unsafe values, define rounding for calculated amounts and format rupees only at the edge. An INTEGER column alone says nothing about units. Inventory every writer and backup version before conversion.
- **Ledger** — Distinguish account balances, budget allocations and obligations. A posted transfer moves funds between two accounts atomically. A budget move never changes cash. A planned EMI changes the forecast. Only evidence confirms payment. Link a payment to an existing expense without posting it twice.
- **Identity** — Give accounts and transactions stable IDs. Keep source references separate from transaction IDs. Retrying one import must be harmless. Equal amount and date alone cannot establish identity.
- **Dates** — Keep event timestamps distinct from local due dates. Pass the clock and pay-cycle boundaries into domain functions. Derive UI and notification dates from the same recurrence rule.
- **State** — Persist confirmed records in SQLite. Treat React state as a refreshable view. Commit linked rows together, then refresh affected views. Report web persistence failures explicitly. Retry notification failures independently of the financial write.

## Implementation order

| Change | Scope | Proof before moving on |
|---|---|---|
| A · First 2–3 days | Map all money inputs, trace one purchase from capture to backup, add PR checks and failing regression cases | Same ₹123.45 purchase tested through manual, SMS, CSV, storage and restore. Record every loss of precision. |
| B · First patch | Extract envelope and EMI functions behind existing selectors. Correct EMI wording. Keep schema 13. | Carry ₹1,000 across 13 months without duplication. No payment inferred from time. |
| C · Recovery milestone | Add versioned backup reader, migration harness, native and schema compatibility checks for updates | Old backup restores on fresh install. Incompatible bundle is rejected. Interrupted migration leaves recoverable data. |
| D · After C | Introduce new unit-tagged storage and stable account links. Backfill a copy, compare totals per account and period, then switch reads. | ₹123 becomes 12,300 paise once. ₹123.45 becomes 12,345. Reopening and reimporting never multiply amounts again. Quarantine ambiguous records. |
| E · Capture milestone | Route manual, SMS and CSV through shared posting commands. Extract loan payment links. Move direct SMS reads in TransactionsScreen and CategorySheet behind queries. | One purchase captured three ways produces one confirmed expense after matching. Distinct references remain distinct. |
| F · Before spending guidance | Reconcile accounts, reservations, outstanding debt and pending items. Split state subscriptions where profiling shows excess renders. | Paying a reserved bill leaves flexible funds unchanged. Missing or stale balances are identified. |

Never infer lost historical paise. Preserve recorded values and allow corrections. Keep old exports readable. Once a migration changes units, prevent older bundles from reading the new representation. Test a compatible recovery build before rollout.

## Release evidence

For each change record fixture, expected balances, observed balances, schema, web bundle, APK version and device. Test pure rules, real SQLite integration, Android upgrade and offline restore separately. A successful browser build cannot establish Android recovery. Review each boundary when its first workflow ships.
