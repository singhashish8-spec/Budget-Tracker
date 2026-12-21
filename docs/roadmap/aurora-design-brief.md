# Aurora · Hybrid design brief

21 December 2026 · Design discussion · Development paused

## Selected direction

The owner selected Option C. Combine WhatsApp-style searchable histories with BHIM-style financial actions and receipts. Aurora keeps its own colours, type, icons and motion. The 45% familiarity, 35% financial clarity and 20% visual identity split is a creative reference. The screen layouts below are proposed defaults.

Home should answer three questions in order. How much have I spent? What needs my attention? What happened recently?

## Navigation

| Bottom bar | Primary job | Contents |
|---|---|---|
| Home | Check today and act | Compact summary, four shortcuts, review count, pinned and recent activity |
| Activity | Find a record | Merchant and transaction views, calendar, saved filters and starred items |
| Add | Record something | Opens a sheet for expense, income, transfer, bill or receipt scan. Closing returns to the same place. |
| Insights | Understand patterns | Category and merchant trends, monthly comparisons, savings, forecasts and net worth |
| Explore | Find every tool | Planning, shopping, accounts, connected apps, imports, documents, backup and settings |

This replaces the earlier navigation proposal. Planning remains a named group in Explore with budgets, loans, subscriptions, goals, calendar and Until payday. Add records entries in Budget Tracker. It does not initiate a UPI transfer.

## Home and Activity

1. Put search and Hide balances at the top. Show spending for the chosen cycle with the date range. Offer remaining budget and daily allowance as secondary figures only when supported by data.
2. Start with Shopping, Subscriptions, Until payday and Calendar. Let people replace shortcuts, reorder dashboard cards and restore defaults.
3. Show one actionable Review count for uncertain matches, missing evidence and conflicts. Keep urgent capture or backup failures visible until resolved.
4. Lead with recent merchants. Each row shows name, latest event, timestamp and signed amount. Keep an optional pin area. The latest amount and cumulative merchant spend need separate labels.
5. Offer a one-tap switch between Merchants and Transactions. Preserve the date, filters, search and scroll position when opening and leaving an item. Search merchant, person, product, bank, app, reference, note or amount. Show the active search scope and a clear reset.
6. Start with All, Personal, Shopping, Bills, Subscriptions, UPI and More. Allow custom filters. Pin merchants, star specific transactions and archive quiet histories without changing financial totals.

## Merchant history and payment record

A merchant page has a summary, search and dated timeline. Use compact receipt cards for purchases, credits and refunds. Notes and attachments are private. Avoid chat controls or delivery ticks that might suggest messaging or payment confirmation.

Each record shows amount, direction, status, timestamp and merchant first. Expand for app, bank, masked account, payment reference, category, order, invoice lines, quantities, fees, taxes, discounts and refunds when supplied. Keep original evidence and corrected labels distinct. Offer link, unlink, recategorise and undo where applicable.

**Illustrative Zepto journey.** One ₹840 order paid via BHIM has one bank debit. A matching SMS supports the same record. A ₹120 refund request leaves spending at ₹840. A linked posted credit brings net spending to ₹720. Keep both movements in Activity. Shopping opens the same record. If the receipt is missing, show “Items unavailable · Add invoice”. Never invent products or ask the user to re-enter an existing debit.

**Illustrative subscription journey.** A streaming or drama service opens to the account nickname, plan, billing interval, latest payment, upcoming date and cost history. Separate trial, retry, price change, cancellation and paid-through dates. Label estimates. Keep coin packs outside recurring costs. A recorded cancellation is a tracking event, not a provider action.

## Additional recommendations for discussion

- **Show the latest payment separately from the merchant name.** Tapping the row opens history. A labelled receipt action opens the latest bill directly. Test whether two targets are clear on a small phone.
- **Explain important numbers.** “How was this calculated?” shows cleared funds, reserves and days remaining. If verification expires, show “Verify funds”. Never label an estimate as a live bank balance.
- **Keep one review queue.** Show what matched and what conflicted. Compare the records and preview the effect on spending before confirming. Keep an explicit separate-payment option.
- **Preserve privacy across views.** Hide amounts in search suggestions, summaries, previews and charts together. Offer an optional stronger mode that also masks merchant names.
- **Make gaps actionable.** Distinguish no activity, filtered results, offline access, revoked permissions and processing failures. Offer the relevant next action. Keep last capture and last verified backup separate.
- **Keep gestures optional.** Visible actions must cover swipe and long-press functions. Android Back should restore the previous context without losing unsaved edits.

## Visual direction

Midnight charcoal, restrained violet and blue accents, light, dark and AMOLED options. Use clear typography, aligned rupee figures, generous tap targets and limited translucency behind text. Show direction and state using words and symbols alongside colour. Support large text, screen readers, reduced motion and keyboard navigation. Keep Android home-screen widgets separate from in-app cards.

## How to evaluate the design later

| Task | Success criterion |
|---|---|
| Locate the latest Zepto receipt | Reach it from Home in two taps when visible. Explain any missing data. |
| Investigate a duplicate | Reach the comparison in two taps. Confirm deliberately and verify undo. |
| Check the next renewal | Reach the date and amount in two taps. Identify whether estimated. |
| Find a past product | Search for the item, open its bill and return to the same results. |
| Recover from interrupted capture | Identify the affected source and retry without posting a second debit. |
| Use large text and privacy | Check small and large screens for clipping and exposed amounts. |

First compare a merchant-led list, a transaction-led list and a review-led list within the same hybrid Home. Use the same synthetic data, count wrong turns and ask users to explain totals. No prototype, development or release is authorised by this brief.
