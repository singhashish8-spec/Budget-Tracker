# Budget Tracker · APK and web feature inventory

17 December 2026 · Reviewed GitHub main 9ccc464, original com.budgettracker.app Android 1.4 (7), web 1.7.2, schema 14 and backup v4. Local UPI candidate a76a44f is separate. This is a source review. Installed device behaviour still needs testing.

## Release rule

The installed shell exposes a fixed set of Android capabilities. The React bundle calls them through Capacitor. An OTA release can change how the app uses an existing method. Changing the method itself, its native dependencies or Android resources requires a signed update to the original package. GitHub Actions and GitHub Pages distribute the bundle independently of the phone.

| Area | Original APK provides | Web app owns or can change over OTA | APK change needed for |
|---|---|---|---|
| Startup | Android activity, WebView, embedded fallback, Capacitor plugins | Onboarding, routing, navigation and state recovery | WebView or plugin upgrades, launcher icon, splash assets, Android name |
| Financial records | SQLite driver and device storage | Schema migrations, transaction CRUD, paise arithmetic, splits, notes, categories, search and review | Driver changes, new native encryption or key management |
| Planning | Local persistence and notification delivery | Budgets, envelopes, event budgets, goals, net worth, cash flow, payday estimate, alerts and forecasts | A new background execution mechanism |
| SMS | READ_SMS and inbox plugin | Consent prompts, manual scans, resume checks, parsers, merchant rules, duplicate detection, review and corrections | New SMS receiver or additional system permissions |
| Payment notifications | Notification listener, money keyword filter and capped 300-entry queue | Read queued package, title, text and timestamp. Match app, bank and reference. Review and link records | New capture rules before storage, queue durability, overflow tracking, push events into an open screen |
| UPI | Same bank notification and SMS bridges | Local candidate adds BHIM, Google Pay, PhonePe, Paytm and Amazon Pay labels, CSV, filters, matching and corrections | Changing native filtering or capture while the web app is inactive |
| Shopping | General listener only in original shell | Selected order CSV, bank transaction suggestions, payment allocations and credited refunds | Dedicated opt-in order listener and per-store data removal before web access. Only prototyped in QA |
| Bills and EMI | Local notification plugin and calendar intent | Due dates, amounts, instalment evidence, partial payments, schedules and closure rules | Different alarm permissions, Android scheduling service or calendar read access |
| Warranties | Android share target accepts images and PDFs, up to 8 MiB each through the custom bridge | Product details, documents, claims, expiry calculation, reminder content | New incoming share types or larger native share payloads |
| Reports and import | Filesystem, share sheet, Android print dialog | CSV mapping, statement staging, HTML reports, ZIP assembly, PDF layout, filters and summaries | New native PDF renderer, scanner or document provider |
| Backups | File access and Android cloud/device-transfer allowlist | Snapshot checksums, rotation, JSON encryption, validation, merge, restore preview and rollback | Changing Android backup rules, Keystore integration |
| Privacy | System authentication, secure-window flag, private app storage | Lock timing, masking, local preferences, redaction, export password handling | New authentication provider or encrypted native storage |
| Device interactions | App lifecycle, shortcuts for adding spend and warranties, clipboard, haptics, hardware back | Shortcut destinations, paste parsing, feedback preferences, back-stack behaviour | New launcher shortcuts, widgets, background services |
| Appearance | WebView rendering and device APIs | Screens, themes, contrast, labels, layout, motion, charts, fonts and localisation | Android system resources, application icon or native window changes |
| App updates | Native Capgo downloader, bundle selection and fallback | Version checks, release URL, ZIP digest checks, update prompts and restart timing | Updater binary, native trust keys or embedded fallback replacement |

## Limits that affect planning

- The original listener stores matching text before the web layer sees it. A web preference can filter the drained queue. Android notification access controls collection at the system level. A missing alert cannot be reconstructed from the queue.
- The app has no direct merchant or UPI account history connector. New APK permissions alone cannot provide a complete archive. Use explicit user imports or authorised provider connections. Treat unknown labels as unknown.
- SQLite opens in no-encryption mode. The app lock and secure screen protect access and display. Optional passphrase protection applies to manual JSON only. Automatic copies and ZIP are unencrypted. Android backup eligibility does not prove cloud delivery.
- The 1.7.2 payday calculator relies on entered cleared funds. EMI evidence does not itself post an expense or cancel a reminder. Shopping orders do not prove payment. Credit card work, the redesign and subscription expansion remain deferred.
- Test migrations and recovery before shipping. An OTA rollback can change the active web code without reversing changes already made to the database.

## Source map

- [Android manifest](../../android/app/src/main/AndroidManifest.xml), [Gradle identity](../../android/app/build.gradle), [Capacitor configuration](../../capacitor.config.json)
- [Bridge registration](../../android/app/src/main/java/com/budgettracker/app/MainActivity.java), [share and screen security](../../android/app/src/main/java/com/budgettracker/app/AppIntegrationPlugin.java), [notification listener](../../android/app/src/main/java/com/budgettracker/app/BankNotificationListenerService.java), [native tools](../../android/app/src/main/java/com/budgettracker/app/NativeToolsPlugin.java)
- [Web navigation](../../src/App.jsx), [orchestration](../../src/state/AppContext.jsx), [calculations](../../src/state/selectors.js), [planning and shopping](../../src/screens/PlanningTools.jsx)
- [SQLite connection](../../src/db/sqlite.js), [schema](../../src/db/schema.js), [automatic backup](../../src/services/autoBackup.js), [portable backup](../../src/services/portable.js), [notification schedules](../../src/services/notify.js)
- [Web updater](../../src/services/liveUpdate.js), [OTA workflow](../../.github/workflows/deploy-ota.yml), [APK workflow](../../.github/workflows/build-apk.yml)
