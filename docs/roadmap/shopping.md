# Shopping review · proposed, opt-in

Goal — Review purchases across Amazon India, Flipkart, Zepto, Blinkit and later merchants in one private timeline. Show what was ordered, paid, delivered, returned and actually refunded. Preserve manual use without notification access.

## First pilot · Zepto + BHIM + bank SMS

Replace Google Pay as the initial test route. Keep other UPI sources available. Require one ledger expense across payment alerts and bank debit, linked to one Zepto order when corroborated. Attach late itemised receipts to the existing bill. Preserve separate same-value purchases, uncertain links, fees, discounts and partial refunds. Test with redacted samples in every arrival order. See [subscription tracking](subscriptions.md) for recurring charges.

## A · Consent and source audit

Android [isolates application data](https://source.android.com/docs/security/app-sandbox). A [notification listener](https://developer.android.com/reference/android/service/notification/NotificationListenerService) can receive newly posted and visible active notifications. It cannot retrieve a complete archive of private orders. No blanket app-reading permission. Do not collect passwords, OTPs, cookies or scrape private screens.

Offer two independent actions, **Import past purchases** and **Follow new orders**. Explain Android notification access can expose notifications beyond selected merchants. Keep shopping off by default even when bank capture is enabled. Allow per-merchant selection, pause, revoke, export and erase. Filter merchant packages before queuing content in the native listener, including the existing money-hint path. Discard unrelated payloads and never log raw messages. Store minimum structured fields locally. On removal purge pending payloads, order details and derived summaries, preserve independently confirmed bank entries. Explain how old backups are handled.

## B · Evidence and reconciliation

Use a local order ID, merchant, account alias, merchant order reference when available, event ID, timestamp, source, currency, integer paise, status and optional line items, fees, discounts and refund links. Keep payment links many-to-many for split payments and combined charges. Preserve source provenance. Deduplicate repeated events, retain distinct orders of equal value and send uncertain matches to review. Late events must not overwrite a newer confirmed status.

An order is not proof of payment. COD stays pending until confirmed. Cancellation does not prove a refund. Track requested, approved and credited refunds separately, including store credit. Count one confirmed debit once. Never add item breakdowns or fees again to the paid total.

## C · Pilot one merchant, validate each independently

| Merchant | First sample to test | Edge case | Status |
|---|---|---|---|
| Amazon India | Shared invoice and order alert | Multiple parcels, partial return | Unverified |
| Flipkart | Selected invoice and delivery alert | COD cancellation or exchange | Unverified |
| Zepto | Selected receipt and order alert | Substitutions and fees | Unverified |
| Blinkit | Selected receipt and refund alert | Missing item and wallet credit | Unverified |

Choose the first pilot from available redacted samples. Verify genuine package IDs, supported formats, missing fields and official consumer integration availability individually. No merchant API or export assumed.

- **History** — Let users select invoices, receipts or account exports they obtained themselves. Preview supported rows, date range, duplicate matches, errors and missing items before confirmation. Provide manual entry for unsupported formats. Reimport must be idempotent. A dated bank entry alone supports merchant totals only.
- **Live** — Capture eligible order, dispatch, delivery, cancellation and refund events when Android delivers them. Exclude promotions. Persist deduplicated events, refresh the open timeline immediately and reconcile queued events on resume. Report last update and gaps after revoked access, missing alerts, reboot or queue overflow. Native changes require an APK. Measure receipt-to-display latency separately from merchant delivery delay.
- **Future** — Assess authorised account connections only where a supported consumer API exists and consent can be revoked.

## D · Personal review

Show gross purchases, credited refunds, net paid, pending refunds, fee breakdown, order frequency, average order value and spending by merchant, category and month. Offer item and price comparisons only with reliable quantities and units. Label incomplete periods and distinguish order dates from cash-flow dates. Drill down to supporting records and let users unlink a match.

## E · Acceptance before enabling a merchant

Test on two Android devices with granted, denied and revoked access, offline resume and repeated imports. Target p95 under five seconds from listener receipt to visible update with app open. Show coverage for each source. An ₹800 invoice plus alert and bank debit yields one ₹800 expense. A ₹150 refund request leaves ₹800 paid until credited, then net paid is ₹650. Replaying the history changes nothing. Two distinct ₹800 purchases stay separate. A cancelled unpaid COD order contributes zero. Verify that deselected merchants create no shopping records and removal preserves the bank ledger.
