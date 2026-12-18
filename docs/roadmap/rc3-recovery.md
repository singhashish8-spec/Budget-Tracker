# RC3 · Air updates and recovery

Android 2.0.0-rc3 (10), embedded web 1.8.0, bridge 2, ledger 14 and backup 4. Personal direct distribution only. The original main-branch feed is for earlier shells. Do not merge this branch into main while main automatically publishes web changes.

## Using the release

1. Export a passphrase-protected JSON and keep the passphrase separately. Install over the existing signed app. Do not uninstall to resolve a conflict.
2. Open Settings → App updates. Confirm the version, free storage and source status. Check for air updates verifies an available package and stages it for next launch. A new channel may initially have no release. Internet is optional for the installed version.
3. After saving edits, close from Recents and reopen. An interrupted boot reverts at the next native launch. If the new bundle fails to report a healthy startup within 45 seconds, the host restarts on the embedded version. Manual restore also goes back to the embedded version. It leaves the ledger and the anti-replay counter intact.
4. A failed update or manual restore suspends automated checks. Use the manual check for a higher signed version. Update activation requires 64 MiB of free storage. Archive expiration applies to installation checks, not subsequent offline launches.
5. On revoked Android access, reselect sources after granting it again. A disconnected listener can be requested to reconnect. A lost notification encryption key requires an explicit clear and disable action, losing pending alerts and local permission history. Import missing payments from statements. Saved transactions remain separate.

## Release procedure for maintainers

Only prepare an air release on an explicit owner request. Keep the web revision compatible with code 10 and schema 14. Any changes to Android, native plugins, storage migrations, updater or required capabilities require APK review. Do not change the embedded version string in MainActivity when publishing web-only updates.

- Use work/personal-rc3-45. Increase web-version.txt above the highest published three-part version. Each part must be below 1000. Run npm run verify and python3 scripts/check-pair.py after Capacitor sync. Verify the changed build on the candidate before any release.
- In the authorised publication commit only, set release/air-request.json to exactly six properties. Use version (the web version string), treeSha256 (the tested digest), shell (10), bridge (2), schema (14) and backup (4).
- The signed-air workflow verifies the digest and rebuild, signs a web-only payload with the pinned Java signer and the configured Android key, and updates only air-android-10. Confirm both the served bytes and the on-device status. Record the version, source, digest, action run and acceptance evidence. Never copy this request to main.
- Fix failed releases by issuing a higher version with corrected assets. Never reduce the schema, wipe the database or lower the device high-water mark to restore a UI.

## Boundaries

The ledger remains SQLite in app-private storage, without database-level encryption. Secure deletion does not guarantee removal from old storage, journals, or previous backups. Automatic snapshots remain unencrypted in app storage and the primary file is eligible for Android backup. Previously created external copies are not removed. Keep a separate protected manual export. Real provider alerts, Samsung background behaviour and clean restore on another physical device require owner-side verification.
