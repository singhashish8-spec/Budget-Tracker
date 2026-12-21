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

## RC5 development · 21 December 2026

The original Bridge 2 APK needs an in-place upgrade to expose the added sources. The web candidate can recognise imported receipts independently. See src/domain/providers.js and CapturePolicy.java for the complete catalog checked against Google Play identifiers. 36 Android packages expose 38 independent choices.

- Payments include BHIM, Google Pay, PhonePe, Paytm and Amazon Pay.
- Shopping includes Amazon India, Flipkart, Zepto, Blinkit, Instamart standalone, BigBasket, Myntra and Meesho.
- Subscriptions include Netflix, JioHotstar, Amazon Prime, Prime Video, DramaBox, FlickReels, QuickTV, Kuku TV, MoboReels, DramaWave, ReelShort, ShortMax, GoodShort, Pocket FM, Kuku FM, YouTube Premium, Spotify, SonyLIV, ZEE5, Audible, Google One and Disney Plus.
- Other evidence can come from Google Play, Google Messages and Samsung Messages.

Amazon India shares a package across three separate choices. No installed-app detection grants consent. Only eligible new alerts are processed. A shopping order or subscription notice alone never creates a ledger payment. Coin packs stay outside renewal forecasts. Missing, redacted or historical details require user-supplied statements or receipts.

Validate each provider with redacted real alerts. Check that disconnection stops new events, forgetting clears pending events only for that source, the app retains independent payments and renewal dates remain marked as estimates when inferred.
