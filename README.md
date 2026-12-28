# D.E.B.T. for Android

The read-only dashboard shows the combined INR balance of active accounts,
month-to-date credits, debits and net cash flow, the five latest transactions
this month and upcoming recurring transactions over 30 days. Tap an account for
its latest 20 transactions. Android Back returns to the dashboard. Use the
top-right Refresh button or pull down to request fresh data.

## Build and install once

Use Node 22, JDK 17, Android SDK platform 35, build tools 35.0.0 and
platform-tools on PATH. Set ANDROID_HOME. Connect one Android 7+ phone with
USB debugging enabled and accept the computer's fingerprint. From the mobile repository root run

```sh
npm ci
adb devices
cd android
./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

This local APK bundles JS and uses the Android SDK's local debug signing key.
It needs no Metro server. Use a dedicated signing key before distribution.

## Turso over the internet

After installing your own build, keep one trusted phone attached for setup.
Sign into the Turso CLI in the organization that owns the desktop database.
With the desktop repository alongside this one and its backend/.env.turso
configured, run `python3 provision.py` from the mobile repository root.
Reopen the app and confirm the Updated timestamp before disconnecting.

Provisioning creates a database-wide read-only token valid for 90 days.
Repeat setup before expiry. The token passes through the authorized ADB
shell on stdin. The APK and JavaScript contain no token. The native client
uses HTTPS and one fixed SELECT, with the phone's local calendar date.
The credential and last successful snapshot are encrypted using an Android
Keystore key. Anyone with access to the unlocked app can view the cached
data even after token expiry. Clear app storage to remove it and return
to USB mode. Clearing storage does not revoke a token at Turso.

Opening or resuming the app refreshes the ledger. While the app stays
active it refreshes every six hours. Leaving the foreground stops the timer.
Version 1.2 cancels the older background job on launch. A failed refresh
shows the last saved timestamp. The laptop can remain off after setup.

Dashboard is the home screen. Accounts, VisualAction and Transactions in
the bottom dock show a Coming soon panel. Account rows on the dashboard
still open their read-only history. Tap Me? for developer information.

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
