# Phase 0 | Budget Tracker architecture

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
