# Personal subscription tracking · proposal

Extend existing reminders and price alerts. Keep product monetisation deferred. Target Netflix, JioHotstar, Prime and vertical drama memberships. Support weekly, monthly and yearly plans, trials, prepaid passes and irregular one-off purchases.

## APK
Offer independent opt-in for supported billing notifications, BHIM, bank messages and authorised receipt imports. Keep OTPs and unrelated messages out. Protect structured events and receipt storage, handle background retries and scheduled reminders. Version the bridge, database and backup with migration and rollback tests. Do not infer access to other apps' private histories.

## Air updates after native support
Group service, account alias, plan and billing provider separately. Show plan timeline, dates, price changes, payments, refunds, receipts, known total, renewal calendar and forecast. Label first observed date, estimates and missing coverage. Show next charge and paid-through separately. Preserve user corrections and allow review, unlink and merge. Historical backfill uses authorised receipts and statements.

## Acceptance cases
- A receipt, BHIM alert and bank SMS create one charge. A generic Google debit cannot identify the service alone. Resolve late evidence without duplicating spend.
- Recurrence alone creates a suggestion. Repeated coin packs, episodes, rentals and one-time passes must not generate confirmed renewals.
- Three weekly renewals including month rollover stay seven days apart. Test short months and leap years. Prefer explicit provider dates. Sum actual upcoming charges separately from annual estimates.
- No spend on mandate setup, pre-debit notices, authorisation holds, trials or failed attempts. Link retries and partial refunds. Cancellation can stop renewal before access expires. Missing alerts do not establish cancellation.
- Keep overlapping accounts separate. Included bundles add no second charge. Verify restore, consent revocation and notification deduplication.
