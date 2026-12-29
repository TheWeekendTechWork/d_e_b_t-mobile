# Mobile security

## Protecting the ledger

- Set a unique device PIN or password and keep Android patched. The app
  requires Android authentication before mounting React Native. Switching
  away closes the ledger when Android stops the activity. During document
  selection the app hides the ledger and requires a fresh Android unlock
  before restoring it. Split screen can
  keep it visible. Strong biometrics are optional on Android 11 and later.
- Keep USB debugging off outside trusted installation and renewal sessions.
  The provisioning endpoint checks the DUMP permission and the ADB shell UID.
  A trusted computer has powerful device access. Disconnect the USB bridge
  after use. Loopback HTTP is reserved for the optional USB mode and other
  local apps may be able to read the forwarded views.
- Cloud mode keeps the 90-day token and last
  snapshot encrypted with Android Keystore. The app lock is a UI control.
  The key itself is not bound to user authentication. Android backups and
  device transfer of the app's private files are disabled. Cached data
  remains available after token expiry to an authenticated user.
- Default access is read-only. Optional Manage provisioning grants read
  access plus inserts on transactions and account_events across all accounts.
  Treat a compromised token as capable of adding arbitrary rows to those
  tables. Device confirmation and input validation are application controls.
  Use trusted statement files only. Exports leave encrypted app storage.
- For a lost device, revoke affected credentials in Turso, reprovision
  trusted clients and use Android's remote lock or erase if available.
  A new token alone does not invalidate the old one.
- Only install APKs you build or whose signing certificate you verify.
  Local builds reuse the developer's Android debug certificate to preserve
  upgrade compatibility. Keep signing keys and financial data out of Git.

## Reviewing changes

The mobile security workflow runs on PRs into main and pushes to main.
It uses a read-only repository token, pinned actions and no ledger credentials.
Reviewers should wait for a successful run and inspect changes to workflow
files, lockfiles and scanner settings. GitHub plan limits may prevent
enforcing required checks. Private-repository Actions consume runner minutes.

Run the workflow commands in .github/workflows/security.yml locally with
Python 3.13 in a virtual environment, Node 22, Java 17 and Android SDK 35.
The checks include detect-secrets on current tracked files, Bandit, Android
Lint, npm audit at moderate or higher severity, Gradle wrapper integrity,
manifest assertions, Metro image compatibility and application tests.
Dependabot checks npm, Gradle and GitHub Actions weekly. The Metro adapter
preserves synchronous file and buffer input for the updated image-size API.
Retire the adapter when upgrading to a Metro version with native support.

## Reporting

Report suspected exposure privately to the repository owner. Include affected
versions and a sanitized description. Do not attach private statements,
tokens, screenshots of ledger data or signing keys. Rotate any exposed
credentials immediately. Automated checks cannot establish the absence
of vulnerabilities or protect a compromised operating system.
