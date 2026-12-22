# Aurora feature retention · 22 December 2026

The preview defines visual direction only. Migrate the existing application incrementally. Keep every shipped capability reachable and every agreed [roadmap item](phase-tracker.md) under its original ID and status, including planned and deferred work. The owner must approve any removal. Keep production data, existing permissions, preferences and signed update compatibility. Never import the sample ledger or its reset behaviour.

## Where to find features after redesign

| Entry | Existing routes and actions to preserve |
|---|---|
| Home | home, customise, month, quick entry, privacy, configurable block size, order and shortcuts, upcoming bills and review count |
| Activity | transactions, merchant, calendar, detail, saved searches, tags, categories, account and business filters, payment evidence, private files, corrections and undo |
| Review | inbox, source-specific UPI decisions, duplicates, separate legitimate payments, reversals, transfers, failures and refunds |
| Add | Expense, income, transfer, quick text, bill and receipt workflows. Keep drafts and return context. |
| Insights | insights, stories, patterns, comparison, net worth, forecast, tax, exports and category drill-down |
| Explore → Track | purchases, subscriptions, reminders, warranty, item categories, receipt links, returns, documents, recurring charges and trials |
| Explore → Plan | budgets, envelopes, eventBudgets, goals, payday, emi, balances, repayments and history |
| Explore → Import & connect | connections, sms, upi, csvImport, statements, mapping, source opt-ins, queue health, retries, permission history and disconnect |
| Explore → Settings | settings, appearance, money, lock, privacy, protected backups, restore, diagnostics, signed Air updates and rollback |
| Startup | onboarding, manual access without permissions, recovery, lock and offline use |

## Before replacing a screen

- Record old and new entry paths and test the actual action, including Back and error recovery. Keep the existing path available until the replacement passes. Check large text, dark and AMOLED modes, TalkBack, keyboard and narrow screens.
- Compare identical pre-upgrade and upgraded fixtures. Check account and category totals in paise, exports, attachments, app selections and restore. Test offline restart. No transaction, preference or source may silently disappear.
- Inventory every provider from the native and web registries. Test granted, declined and disconnected sources. Cover BHIM, Google Pay, PhonePe, Paytm, Amazon Pay, messaging, Zepto, Amazon, Flipkart, Blinkit, Google Play, streaming and vertical drama services. Preserve separate consent. Show unknown details honestly.
- Require one expense for matching Zepto, BHIM and bank SMS evidence. Show the same payment from Activity and Shopping, with item lines only where available. Check missing receipt, duplicate CSV, two valid equal payments, refund and undo. Check weekly, monthly and yearly renewals separately from app monetisation, which remains deferred.
- Record results against the phase tracker. Separate simulation, browser, Android and physical phone evidence. Block release on lost access, changed totals or missing data. Native work remains separate from Air.

Session 82 records scope only. The ten-view sample does not establish production parity.
