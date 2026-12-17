> Historical plan. Retain the acceptance criteria and scorecard. The [paired release roadmap](product-roadmap.md) replaces the dates, order and release labels.

# Budget Tracker | Product roadmap to 2.0

16 December 2026 · Planning baseline 6229dae · Web 1.7.1 · Android 1.4 (7) · Schema 13

**Product promise** — A person paid monthly in India can see what is left until payday, understand every deduction and recover their records after changing phones. The core experience works offline, even without SMS access.

Proposed sequence for one full-time developer with part-time design and Android testing. Weeks are estimates. Reserve one day a week for testing and corrections. Release only after the evidence listed below exists. The versions are planning labels.

[Current foundation review and device checklist](foundation-review.md)

## Delivery plan

The first decision is whether a user can trust the current records after a correction, upgrade or restore. Start urgent fixes immediately. Defer new feature work and visual redesign until the foundation review. Keep the manual, offline path available at every milestone.

| Stage | Estimated effort | Proposed release | Decision to advance |
|---|---|---|---|
| A · Foundation | 5–9 weeks | 1.7.2 corrections, 1.8 recovery | Pass the foundation review below |
| B · Financial intelligence | 2–4 weeks | Internal candidate | Reconcile money, obligations and spending projections across all inputs |
| C · Features | 2–3 weeks | 1.9 candidate | Capture, correction and payment workflows pass end to end |
| D · UI and usability | 3 weeks | 2.0 beta | Users complete the four core tasks independently |
| E · Production | 4+ weeks | 2.0 stable | Complete a full pilot cycle and meet the release criteria |

Allow roughly 16–23 weeks through a first four-week pilot, longer if evidence is incomplete. The patch is included in A. Re-estimate after the first audit and again after the recovery rehearsal. This replaces the earlier 13-week plan. The [architecture plan](base-architecture.md) supplies engineering detail. [Historical phases](phases.md) describe past work.

## Cross-stage commitments

**Project history is mandatory throughout.** Follow the [recording protocol](../history/README.md) after every discussion, idea, change, error, test and handoff. Include a dated session and current status in every review. This applies from day one.

**Shopping review** — [Detailed plan and merchant tests](shopping.md). A covers permission boundaries and source availability. B links orders, payments and refunds. C pilots historical imports and near-real-time alerts for one validated merchant before expanding to Amazon India, Flipkart, Zepto and Blinkit. D adds personal spending review. E verifies each source separately. The estimate above excludes this additional scope pending sample and device testing. Keep unverified sources disabled.

## A · Foundation

### First ten working days

| When | Action | Evidence to keep |
|---|---|---|
| Days 1–2 | Record the baseline build, tests, known bugs and available devices. Trace ₹123.45 from manual entry, SMS and CSV through export and restore. | Reproduction steps, actual stored values and redacted test data |
| Days 3–4 | Write the product brief, posting rules and acceptance cases. Add pull-request checks and regression tests for the active financial defects. | Reviewed rules, failing examples and blocked failed build |
| Days 5–8 | Fix the defects independently. Extract only the shared rules needed for each fix. | Before/after results on old and new records |
| Days 9–10 | Rehearse the patch on a copy, test on Android and review release compatibility. | Release or hold decision per fix, updated estimates and remaining risks |

### Foundation readiness register

This is a proposed work register. The starting observations reflect the repository review. An evidence gap means verification remains open. For each row record **open, in progress, verified or blocked**, an owner, a build ID and a link to results. The developer may cover multiple roles.

| ID | Area | Starting point | Evidence required to close |
|---|---|---|---|
| 01 | Vision and scope | India-first offline tracker | Product owner confirms primary user, payday problem, manual fallback, exclusions and success measures in a short PRD |
| 02 | Architecture | Large shared context and selectors | Trace one full workflow through the proposed boundaries and test its rules without React |
| 03 | Money | SMS rounds decimal values | Document units, scale, date boundaries and rounding. Demonstrate exact decimal handling in a test harness and flag any remaining legacy loss |
| 04 | Data integrity | Schema 13, historical records | Reconcile balances, stable identifiers, linked records and interrupted writes on a copy |
| 05 | Security and privacy | Local SQLite and app lock | Review access, logs, backups, signing and data deletion. Document actual protections and resolve critical exposures |
| 06 | Recovery | JSON and ZIP paths exist | Pass the recovery matrix in A2 |
| 07 | Failure handling | Recovery paths need device evidence | Simulate full storage, interrupted import and restart. Show actionable errors and safe retries |
| 08 | QA | Existing tests missed money errors | Add regression, real SQLite, migration and device suites. Record pass counts and uncovered cases |
| 09 | Coding standards | JavaScript, lint | Check types on new money contracts, document module boundaries and enforce lint |
| 10 | Git and releases | Automated OTA publication on main | Demonstrate failed checks prevent publication and incompatible updates are refused |
| 11 | Performance | Device baseline pending | Measure cold start, save, search and dashboard on S24 and mid-range Android with 10 years and 100,000 synthetic rows |
| 12 | Android behaviour | Native capture and alarms | Test reboot, restricted background, offline mode, revoked access and return from force-stop |
| 13 | Automation | Parser and CSV paths exist | Define labelled fixtures, matching rules and review thresholds. Reproduce duplicate and failed-payment risks |
| 14 | Consent | SMS and notification access | Verify decline, revoke and re-enable paths. Manual budgets and entry remain usable |
| 15 | Business rules | Rollover, EMI and precision defects | Pass A1 and agree how refunds, transfers, loan principal, interest, salary cycles and backdated edits affect totals |
| 16 | Design system | Nine skins | Inventory shared tokens and define loading, empty, error, pending and offline states before visual work |
| 17 | Accessibility and localisation | Baseline pending | Record TalkBack, text scaling, Indian currency grouping, date and language fallback checks |
| 18 | Store readiness | Public distribution review pending | Map sensitive permissions, data flows and applicable policy questions. Assign pre-launch review and fallback if SMS distribution is unavailable |
| 19 | Documentation and AI workflow | Existing engineering and history docs | Establish repository agent guidance, review checklist and links to canonical rules. Verify handoff from a clean checkout |
| 20 | Scalability and commercial scope | Device-local app | Record deferred sync, shared accounts, AI decisions with demand and support criteria |

**Performance targets for investigation** — Measure p95 over repeated runs with device, OS and dataset recorded. Aim for cold launch under 2 s, save under 200 ms and dashboard and search under 300 ms each. Record memory and battery impact. Prioritise measured bottlenecks before expanding scope.

### A1 · Correct the numbers | 1.7.2

The previous review reported 66 passing tests alongside incorrect money and payment displays. Start each fix with a failing example. Keep the first patch compatible with schema 13.

| Order | Change | Acceptance check |
|---|---|---|
| 01 | Add pull-request checks for clean install, lint, tests and build. Run them before publication in deploy-ota.yml as well. Separate candidate builds from automatic public distribution. | A deliberately failing fixture blocks publication. A passing candidate can be installed privately. |
| 02 | In src/state/selectors.js and EnvelopesScreen, leave carried funds in their original envelopes. Track unallocated funds separately. Show a transfer as equal and opposite changes. | ₹1,000 carried in Food with no new income gives ₹0 free to assign. Moving ₹300 to Travel leaves ₹700 and ₹300. A further ₹100 purchase leaves ₹900 total. |
| 03 | Replace the 12-month cutoff with a running balance from recorded history. Define an opening balance for incomplete imports. Recalculate after edits. | A month-13 balance survives. An overspend of ₹200 stays visible across an empty month. Editing an old expense changes the current balance once. |
| 04 | In selectors, RemindersScreen and ReminderDetail, label elapsed instalments as scheduled. Show confirmed progress only where evidence exists. | A past 12-month schedule with no records reads “12 scheduled · Payment history unknown”. No paid badge or automatic arrears claim. |

**Existing users** — Preview changed totals against a backup copy. Flag overallocated budgets for review, preserve original entries and show why the free amount changed. Never create historical payment records from elapsed time. Explain the change in release notes.

**Exit** — Engineering demonstrates the examples on old and new data. QA verifies the actual candidate on a Samsung S24 and a second Android device. Ship independent fixes separately if a slower change would delay a safe correction.

### A2 · Make recovery dependable | 1.8

- **Engineering** — Create a synthetic household dataset containing accounts, transfers, split purchases, refunds, goals, loans, warranties with attachments and 18 months of budgets. Record expected row counts, relationships, file hashes and balances independently.
- **Android QA** — Exercise fresh install, previous APK upgrade, web update, interrupted update, low storage, corrupt archive and restore on a different phone. Test JSON and ZIP against their documented scope. Preview exclusions before export.
- **Engineering** — Stage and validate restores before replacement. Preserve the prior database on failure. Show last verified backup time, location and a guided restore. Review app lock, backup confidentiality, logs and update authenticity. Describe the actual protections in Settings.
- **Release owner** — Record compatible native, web and schema versions. Rehearse rollback with a compatible build on a copy. For irreversible migrations, prepare a forward repair and verified pre-upgrade export.

**Exit** — Every supported round trip reconciles to the paise. All failed restores leave the original usable. No raw financial messages in diagnostics. Stop rollout on any unexplained discrepancy.

### Foundation review

Engineering links the results, QA repeats critical cases and the product owner records the decision in the existing decision log. All 20 areas need a disposition. Hold feature and UI work for any open risk of lost data, wrong confirmed totals, privacy exposure or unsafe updates. Record other gaps with an owner, due milestone and mitigation. A completed assessment alone does not prove a fix. If decimal loss persists, complete the money conversion below as part of A after recovery is proven.

## B · Financial intelligence

1. Introduce integer paise after the recovery rehearsal. Test old and new exports, repeated migrations and rejection of incompatible bundles. Never reconstruct missing historical precision. Skip conversion work already completed in A.
2. Separate posted account entries, budget allocations, debt and forecasts. Check a ₹10,000 card purchase and repayment produce ₹10,000 total expense and zero remaining liability. Verify transfers, reversals, partial refunds and old edits.
3. Build the payday calculation described in D as a pure function. Test missing balances, delayed salary and protected funds before presenting any result.
4. Compare totals across ledger, budget, reports, backup and restored database for the same synthetic household. Explain differences in scope explicitly.

**Exit** — No unexplained differences to the paise. Replaying the same import or migration changes nothing. Every forecast deduction can be traced to a record or explicit assumption.

## C · Capture and correction | 1.9 candidate

Build a single review inbox for SMS, notifications and CSV. Show source, account, amount and reason for uncertainty. Offer Confirm, Edit, Merge, Ignore and Undo. Keep uncertain entries outside confirmed totals. Manual entry remains available throughout.

| Fixture | Expected result |
|---|---|
| UPI payment appears in SMS, notification and later CSV | One expense with traceable sources |
| Two purchases of the same amount minutes apart | Preserve both when references differ. Ask when uncertain. |
| Credit card purchase and subsequent card repayment | One purchase expense and a transfer between tracked accounts |
| Bill reminder, failed debit, reversal, partial refund | No phantom purchase. Link corrections to the original where possible. |
| Previously confirmed EMI imported again | One linked instalment. Unlinking restores the previous status. |

Add persistent instalment records with due date, amount, evidence and status. Support user-confirmed prior payments, partial payments and early closure. Migrate unknown history as unknown. Include these records in recovery tests before enabling the feature.

**Exit** — Use at least 500 labelled, anonymised or synthetic examples across supported message formats. Require ≥99% precision among automatically posted transactions and publish coverage separately. Require zero false postings in the reminder and failed-payment fixtures. Route unsupported formats to review.

## D · Daily experience | 2.0 beta

**Design and product** — Prototype three tasks before rebuilding screens. Test on a narrow Android display, large text, light and dark themes, TalkBack and one-handed use. Check all existing skins for legibility.

| Moment | Screen and action | Success test |
|---|---|---|
| First use | Choose payday, opening funds and recurring commitments. Offer manual setup and optional capture later. | First useful budget within three minutes without permissions |
| Daily check | Home shows remaining flexible funds, days to payday, upcoming bills and pending reviews. Tap any number for its calculation. | At least 8 of 10 testers explain the amount correctly within 10 seconds |
| At checkout | Quick Add opens with amount focused, recent categories and visible account. Offer undo. | Median saved expense in under 10 seconds |
| Weekly review | Review captures, match repayments, reconcile balances and move category funds. | At least 8 of 10 complete unaided within five minutes |

Suggested navigation — Home, Activity, Plan and More, with persistent Add. Keep goals, warranties, net worth and detailed insights accessible without crowding Home.

### The signature feature — What can I spend until payday?

Start with cleared spendable account funds. Subtract unpaid commitments due before payday, protected savings held in those accounts and the user's buffer. Deduct each obligation once, even when also funded in an envelope. Exclude unused credit and expected salary. Show category limits separately.

**Worked example** — ₹42,000 cleared less ₹18,000 rent, ₹6,000 EMI, ₹5,000 protected savings and ₹3,000 buffer leaves **₹10,000**. Paying rent reduces both cleared funds and rent outstanding by ₹18,000. The answer stays ₹10,000. A ₹400 discretionary purchase brings it to ₹9,600.

Show a shortfall when negative. If balances are stale or a payment is uncertain, show the last reconciliation date and the amount needing review. Withhold a confident spending figure when inputs are missing. Test calendar months, off-cycle salaries, delayed salary and overlapping reservations.

## E · Production readiness | 2.0

Before public release, review current store eligibility for financial and SMS functionality, applicable Indian privacy obligations, disclosures, third-party licences, support and deletion procedures. Document the outcome. If permissions are unavailable, validate a manual and CSV-only distribution path. Repeat performance and recovery checks on the signed candidate.

Recruit 20–30 consenting testers covering manual users, heavy UPI users, credit cards, EMIs and non-calendar pay cycles. Follow at least one payday and one month boundary. Extend the beta if needed. Collect opt-in task results and redacted errors. Keep transaction content on device.

| Scorecard | Points | Evidence required for full points |
|---|---:|---|
| Money and payment accuracy | 3 | All reconciliation fixtures pass, no unresolved incorrect totals or false paid states |
| Recovery and privacy | 2 | Recovery matrix passes, update rollback rehearsed, privacy review complete |
| Capture quality | 1 | Precision target met, coverage reported, all duplicate and reversal cases pass |
| Daily usability | 2 | All four task targets met, no blocking accessibility defects |
| Android reliability | 1 | ≥99.5% crash-free sessions over at least 1,000 observed sessions and tested offline launch |
| Sustained usefulness | 1 | At least 60% of activated testers complete a review in week four. Report numerator and denominator. |

Activation means setting a budget and recording or confirming a transaction. Score each row only when evidence exists. Mark missing evidence as unverified. These are proposed targets. A small pilot gives directional evidence only.

**Release decision** — Require all ten points for the 10/10 claim. Block public rollout for data loss, wrong totals, privacy exposure or failed recovery regardless of score. Expand from internal testing to a small opt-in cohort before wider distribution. Check results after 48 hours and seven days. Pause distribution if any blocker appears, preserve records and verify the repair against the triggering case.

## After launch | First 90 days

1. If reviews take too long, prioritise reusable merchant rules and bulk corrections with undo. Measure median review time and correction rate.
2. If users regularly run short before payday, trial a 30-day cash-flow preview with editable assumptions. Compare predicted and actual closing balances.
3. If users return for goals, trial a purchase simulator showing the impact on bills and goal dates. Measure repeat use after four weeks.
4. Revisit shared households, sync, paid features and AI only with evidence of demand, a privacy design and a support budget. Keep export and recovery available to everyone.

**Weekly operating rhythm** — Product selects one user problem and a measurable outcome. Engineering links each fix to a regression test. QA records build, device, expected result and actual result. At review, decide to release, revise or defer. Update docs/history/status.md only when work actually ships or its status changes.

## Deferred until core product completion

Subscription tracking work and paid plans are outside the current milestones. REM-01 remains open. When resumed, verify a 15 July annual renewal produces no August alert, handles leap days and replaces stale alarms after edits. Existing subscription data stays intact.
