# D.E.B.T. for Android

The read-only dashboard shows the combined INR balance of active accounts,
month-to-date credits, debits and net cash flow, the five latest transactions
this month and upcoming recurring transactions over 30 days. The desktop
server supplies the date and account balances. Tap an account for its latest
20 transactions across all dates. Android Back returns to the dashboard. Pull down to refresh.
It also refreshes on foreground. It stores no ledger or database credentials
on the phone. The desktop backend selects SQLite or Turso as usual.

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

## Connect each session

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
