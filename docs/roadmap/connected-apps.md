# Connected apps · RC2 phone checklist

**Before installing** export a protected backup. Install over RC1. Cancel if the phone requires uninstalling first.

**At first launch** check that no source is allowed even if Android access was already on. Continue without capture to view your existing transactions. You can return through Menu → Connected apps. The Android switch covers notification access across the phone. The six source choices are Budget Tracker filters, never payment-account logins.

1. Choose one installed app. Review the confirmation. Cancel first and verify the source stays off. Then allow it. Check the timestamp under Permission history.
2. After your next ordinary payment that produces a notification, check Last alert saved, then UPI activity. Confirm or link only after checking the details. A saved alert is a candidate, not a confirmed transaction. Google Messages candidates appear in Review inbox.
3. Disconnect the source. Previously queued notifications stay isolated until reconnected or expired. Disconnect and delete pending alerts deletes the selected native queue entries and last capture timestamp. Saved transactions, permission history and Review inbox stay. App updates → Clear and disable capture also clears legacy alerts and local permission history.
4. Manage Android access opens system settings. A grant change is timestamped when observed. If you need an immediate stop, disconnect all first. A revoke and regrant while the app cannot observe either event may leave no history entry.
5. For older payments use Menu → UPI activity → Import UPI history. Select a CSV of successful payments up to 2 MB and 5,000 rows. Use either a signed Amount or separate Debit and Credit. Optional Reference is a 12-digit UPI number. Supported Status values are Success, Successful, Completed and Settled. Remove unrelated columns. Always preview and compare existing payments before confirming.

Example fictional CSV

```csv
Date,Merchant,Debit,Credit,App,Bank,Reference
2026-12-01,Sample Store,123.45,,PhonePe,Example Bank,123456789012
2026-12-02,Sample Refund,,25,PhonePe,Example Bank,123456789013
```

No statement is fetched directly from another app. Only compatible CSV exports are supported here. Missing or redacted notifications may require manual entry. Web updates remain paused in RC2.
