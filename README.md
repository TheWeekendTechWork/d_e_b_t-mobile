# D.E.B.T. for Android

The cloud dashboard defaults to six months and supports account filters,
preset periods and custom dates. Explore balance history, cash flow,
income, spending, investments, category comparisons and transaction
details. Account balances and the 30-day forecast stay current when
changing periods. Mobile budget limits are private to the phone. The optional USB bridge offers a smaller month-to-date view.

The encrypted cloud snapshot includes active and archived accounts' transaction
dates, descriptions, category information and amounts for local filtering
and drill-downs. Use Refresh or pull down for fresh data.

## Device security

Set a secure Android screen lock before installing. D.E.B.T. requires a strong
biometric or device credential on Android 11+ and a device credential on older
versions. Leaving the app closes the ledger activity. An unlocked session
is never saved across process restarts. Screenshots and recent previews are
restricted. See [SECURITY.md](SECURITY.md) for limitations and PR checks.

## Build and install once

Use Node 22, JDK 17, Android SDK platform 35, build tools 35.0.0 and
platform-tools on PATH. Set ANDROID_HOME. Connect one Android 7+ phone with
USB debugging enabled and accept the computer's fingerprint. From the mobile repository root run

```sh
npm ci --ignore-scripts
adb devices
cd android
./gradlew assembleLocal
adb install -r app/build/outputs/apk/local/app-local.apk
```

This local APK bundles JS and uses the Android SDK's local debug signing key.
It needs no Metro server. Never distribute this local build. The separate assembleRelease task produces an unsigned APK for signing with a private release key.

## Turso over the internet

After installing your own build, keep one trusted phone attached for setup.
Sign into the Turso CLI in the organization that owns the desktop database.
With the desktop repository alongside this one and its backend/.env.turso
configured, run `python3 provision.py` from the mobile repository root.
Reopen the app and confirm the Updated timestamp before disconnecting.

Provisioning creates a database-wide read-only token valid for 90 days.
Repeat setup before expiry. The token passes through the authorized ADB
shell on stdin. The APK and JavaScript contain no token. The native client
uses HTTPS and fixed queries with the phone's local calendar date.
The credential and last successful snapshot are encrypted using an Android
Keystore key. Anyone with access to the unlocked app can view the cached
data even after token expiry. Clear app storage to remove it and return
to USB mode. Clearing storage does not revoke a token at Turso.

Opening or resuming the app refreshes the ledger. While the app stays
active it refreshes every six hours. Leaving the foreground stops the timer.
Version 1.2 cancels the older background job on launch. A failed refresh
shows the last saved timestamp. The laptop can remain off after setup.

## Accounts

Select Active, Archived or Financial health. Totals always describe active
accounts. Select a date range to compare closing balances and cash flows
with the preceding period. Tap a card for monthly closes, the verified
balance cutoff and the selected period's transactions. Swipe the period
selector horizontally for additional ranges. Balances before the cutoff
are estimates. Distribution includes positive period closes only.

Financial health excludes future entries from today's net worth. Forecasts
include posted future transactions and unbooked recurring entries over
7, 30 or 90 days. Enter a statement date and amount for an unsaved comparison.
The encrypted snapshot includes saved statement checks and import summaries
when available. Suggested transfers require a unique opposite entry in another
account. Confirm transfers, save checks and manage accounts on desktop.

The compact USB fallback and older cached snapshots retain the switcher
and latest 20 transactions. Refresh over Turso for the full Accounts page.

## Manage

For standalone inserts, run `python3 provision.py --manage` with one trusted
phone connected. Repeat with the same flag on renewal. This requests 90 days
of `all:data_read`, `transactions:data_add` and `account_events:data_add`.
Default provisioning is still read-only. Existing tokens remain valid until
expiry or revocation. Check Me? for the active mode.

Select an active account and choose New transaction, Recurring, Bulk insert
or Import file. Record an existing recurring payment or set up a new one.
CSV, XLS, XLSX and text-based PDF files are parsed locally. Use the first
worksheet, up to 8 MB, 2,000 rows, 100 columns and 100 PDF pages. Scans
need conversion to a text format first. Unlock again after the document picker.
Verify the proposed headings and amounts, especially dates and debit direction.
Unmapped fields are ignored. Saved layouts contain column positions only.
Map unknown categories to existing active categories or create them on desktop.
Review duplicate rows, balance differences, historical entries and projected
balances. The reviewed CSV contains financial data and is saved unencrypted
at your chosen destination. Drafts are not saved when leaving Manage.

Only Confirm and save submits rows. If confirmation is lost, refresh the
ledger and check Transactions before retrying. Duplicates default to skipped.
On older databases without account_events, imports save transactions without
an event until desktop creates that table. Manage cannot change the schema.

## Transactions

Ledger shows the entire cloud history, including archived accounts, in pages
of 25. Grouped orders the matching rows by account. Tap a row for details.
Totals cover every matching row across pages. Search and filters run locally
on the current or cached snapshot. USB previews lack full transaction history.
Use Manage to add entries, import statements and export reviewed rows. Editing existing transactions stays on desktop.

## VisualAction

Select an account or use All accounts (including archived accounts) and
choose a date range. The default covers 30 days. Tap any of the five visible
section tabs. Android Back returns home. VisualAction uses the full Turso snapshot, including cached
data when offline. The smaller USB view lacks the required history.

- Cash flow shows credit and debit bars, cumulative net movement, the largest
  debit day, a local TextRank summary and weekday forecasts over 7, 14 or 30
  days. The chart starts at the latest activity. Tap a bar for that period
  or a cumulative point for all entries through that date. Forecasts are estimates of movement, not account balances.
- Allocation uses an Android Canvas Sankey diagram and category rankings.
  Select a purpose to filter the rankings. Tap a category to inspect entries.
- Patterns compares the preceding period and shows merchant totals, category
  suggestions, recurring payments and unusual debits. These are estimates.
  Apply category changes on desktop.
- Calendar shows all debits or classified expenses. Select a day for details.
- Budgets covers the entire selected month. Overall and category limits are
  private to the phone and account scope. They are encrypted with Android
  Keystore and persist across renewal for the same database host. Clearing
  app storage or provisioning another host clears them. No database writes
  or external AI requests are made.

## Token renewal

Me? shows the expiry and instructions to rerun `python3 provision.py`.
Opening or resuming checks the expiry and shows a reminder during the last
seven days and after expiry. Native code reads the expiry claim only for
display and reminders. If absent, it uses 90 days from provisioning or
29 December 2026 for the original installation. The replacement is checked
against Turso before the app swaps its encrypted credential. Management
credentials stay on the Mac.

## Optional USB mode for unprovisioned devices

Start the [desktop app](https://github.com/TheWeekendTechWork/d_e_b_t-app) from its own repository root with
`./start-app.sh --local` if it isn't already running on 127.0.0.1 port 8000.
In another terminal, from the d_e_b_t-mobile repository root, run

```sh
python3 usb.py
```

Open D.E.B.T. on the phone. If already open, tap Try again or pull down.
The bridge maps phone port 8000 to computer loopback port 18080 and only
serves selected dashboard, account and transaction preview fields. Restart
the bridge after updating from the accounts-only version. Other apps on the phone
can also read these views while connected. Use only a trusted device.
Press Ctrl+C in the bridge terminal before unplugging. If interrupted,
remove a stale mapping with `adb reverse --remove tcp:8000`. Keep the
unauthenticated desktop API on loopback and avoid forwarding it directly.

## Checks

From the mobile repository root run `npm run lint`, `npx tsc --noEmit` and
`npm test -- --runInBand --watchman=false`.

## Account selection and refresh

Use the account dropdown on Dashboard or VisualAction to search by name
or account ID. Dashboard includes active accounts. VisualAction also lists
archived accounts. Choose the first option with an empty search to reset.
All menus share the unlocked cloud snapshot until a manual, foreground or
six-hour refresh. The USB bridge still loads its separate endpoints.

## Adaptive navigation

The app measures the available window after system bars and keyboard insets.
Compact phones use short dock labels. Wide windows and landscape phones
with sufficient height use a left navigation rail. Dashboard and Accounts
switch to two columns when width and text scale allow. The layout responds
to window resizing without changing the selected menu or filters. Android
Back returns to Dashboard after closing any open detail sheet.

Screen entrances, section changes and the loading placeholder follow the
Android reduced-motion setting. Test resizing with a filter selected, open
the keyboard, and verify the dock and Refresh control stay accessible.
Window size drives layout. The app does not detect a physical hinge.
