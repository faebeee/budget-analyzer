# Budget Analyzer

A desktop app (Tauri 2) for tracking transactions, categories and monthly budgets.

All data lives in **one SQLCipher-encrypted SQLite file** that you pick. Copy
that file to back it up or to move it to another device; it can't be opened
without its password.

## Layout

- `apps/frontend` – React SPA (TanStack Router + Query, shadcn/ui, Paraglide i18n)
- `apps/frontend/src-tauri` – Rust core: encrypted database, keychain, CSV
  import, analytics, category suggestions. The frontend talks to it through
  Tauri commands (`src/lib/api-client.ts` → `src-tauri/src/commands.rs`).

## Development

Prerequisites: Node 24+, Rust (stable), and the
[Tauri system dependencies](https://tauri.app/start/prerequisites/) for your OS.

```sh
npm install
npm run app          # starts Vite on :1420 and the desktop window
npm run app:build    # release bundles in apps/frontend/src-tauri/target/release/bundle
npm test             # frontend tests (npm run test:watch -w frontend to keep them running)
npm run test:rust    # backend tests
npm run lint
npm run check-types
```

Building for Windows or Linux has to happen on that OS (or in CI). SQLCipher
and OpenSSL are compiled from source, so no system libraries are needed.

## Releases

Publishing a GitHub release builds the app in CI
(`.github/workflows/release.yml`) and attaches the installers to the release:

- macOS: one `.dmg` for Apple Silicon and Intel
- Windows: `.msi` and `-setup.exe`
- Linux: `.AppImage`, `.deb` and `.rpm`

The release tag sets the app version: tag `v1.2.0` builds version 1.2.0, so
there is no version to bump by hand. Windows `.msi` installers only accept
numeric pre-release versions (`v1.2.0-1`, not `v1.2.0-beta`).

Every push runs lint, type check and all tests
(`.github/workflows/ci.yml`). A release runs them again first: if one fails,
the release stays without installers until the workflow is rerun and passes.

The builds take 15–30 minutes. To try them without releasing, run
**Release builds** from the Actions tab; the installers are then attached to
the workflow run instead.

The installers are not code-signed, so macOS and Windows warn on first
launch. On macOS, if it says the app is damaged, run
`xattr -cr "/Applications/Budget Analyzer.app"` once.

### In-app updates

The app checks the newest release's `latest.json` at launch and once a day,
offers the new version, and installs it and restarts when you click
**Update now**. **Settings → Updates** turns the automatic check off (per
device) and has a **Check for updates** button. Only that request goes to
GitHub; development builds never check on their own.

Updates are signed, and the app installs only updates signed with the
updater key. Its public half is `plugins.updater.pubkey` in
`apps/frontend/src-tauri/tauri.conf.json`; the private half is the
`TAURI_SIGNING_PRIVATE_KEY` repository secret, and its master copy is
`~/.tauri/budget-analyzer-updater.key` on the machine that created it.
Keep a backup of that file (e.g. in a password manager): without it, no
installed copy of the app can be updated again, and everyone would have to
reinstall by hand after switching to a new key.

Version 0.1.0 has no updater, so moving from it to a later version is a
one-time manual install.

## Database and password

- On first start, choose **Create new database…** and set a password (min. 8
  characters). **A forgotten password cannot be recovered.**
- **Remember on this device** stores the password in the OS keychain (macOS
  Keychain, Windows Credential Manager, Linux Secret Service) and unlocks the
  last file automatically. Without it, the app asks every time it starts.
- The database locks when the app quits, or when you click **Lock**.
- **Settings → Database**: change the password (re-encrypts the file), turn the saved
  password on or off, and import data from the old server version.
- Lock the database before copying the file, so every change has been written.
  When you're not using the app the file is self-contained (no `-wal`/`-shm` side files).

### Database updates

- A new version of the app may need to change the database. It then asks before
  touching the file, and **Cancel** leaves it as it is. Before the update, it
  saves a copy in the backup folder, named
  `backup_<file>-<app version>-<YYYY-MM-DD_HHMMSS>.sqlite`. Updating without a
  copy is only offered if saving it failed.
- Older versions of the app can't open an updated file. To go back, restore that
  copy under **Settings → Database**, quit, and install the version in its name
  (the newest one that can open it) before you unlock the database. These
  copies are never deleted by the app.
- Every change to the schema or to stored data is a migration: append it to
  `MIGRATIONS` in `apps/frontend/src-tauri/src/db.rs`, add the latest release to
  `LAST_APP_VERSIONS` there, and never edit a migration that was released.

### Backups

- While a database is unlocked, the app copies the encrypted file once a day
  to a backup folder and keeps the newest 10 copies (both changeable on the
  **Settings → Database**). The default folder is in the app's data folder, so it is
  on the same device: choose a folder on an external drive or a synced folder
  to also be covered if the device is lost.
- Backups are named `<file> YYYY-MM-DD HHMMSS.sqlite`. Only files with that
  pattern are ever removed from the folder.
- **Restore…** saves the current data as a backup first, replaces the file and
  locks the database. Unlock it with the password the database had when that
  backup was made.

## Problem reports

When a page crashes, an unexpected error occurs or the backend panics, the app
offers to report it. **Settings → Report a problem** is there for anything
else. The report opens as a prefilled GitHub issue in the browser; nothing is
sent until it is submitted there.

Issues are public, so a report contains only the app version, the operating
system, the kind of error, the page without ids and places in the code, never
an error's message (it can contain paths or imported values). The dialog shows
all of it first. Keep it that way when changing `src/lib/problem-report.ts`,
`AppError::detail` or `src-tauri/src/crash.rs`.

Backend panics are kept in `crash.json` in the app's data folder until they are
reported or dismissed. Crashes inside native libraries aren't caught. Places in
the frontend refer to the minified build: to look one up, check out the
release's tag and run `npx vite build --sourcemap` in `apps/frontend`.

## Demo

**Try the demo** on the start screen opens a made-up budget, without a file or
password. The sample data (`src-tauri/src/demo.rs`) is generated in memory,
relative to today's date and in the app's language. Everything can be tried
and edited except what needs a file (password and backups), and it is all gone
when you exit the demo.

## Features at a glance

- **Search** (⌘F): all transactions across months, by words in the
  description, category or amount, with filters for direction, categories,
  amount range and dates.
- **Subscriptions** (⌘5): recurring payments of the last 13 months with the
  yearly total, price increases, what's due in the next 30 days, payments that
  stopped, and a **Not a subscription** switch that also removes a payment from
  Insights and forecasts.
- **Month-end forecast**: for the current month, the overview and each budget
  show where spending is heading: bills still due plus day-to-day spending at
  a pace blended from this month and the previous three. Insights warns when a
  category is heading over its limit.
- **Import**: click **Import** at the top right, or drop a CSV file anywhere on
  the window, even while the database is locked. The preset that fits is
  chosen by itself; without one, the delimiter, header row, columns, date format
  and decimal separator are read from the file. Check them, or pick the columns
  from a list. **Save as preset** keeps the settings under a
  name, such as your bank's, and the last choice is remembered. **Settings →
  Import presets** is where presets are added, changed and deleted; they are
  kept on this device. Rows that are already in the database are marked and
  skipped (identical rows in one file are each imported once).
- **Category rules** (**Settings → Category rules**): transactions whose
  description contains a rule's text get its category when they are imported.
  The longest matching text wins. Rules can also be applied to transactions that
  have no category yet; a category that is already set never changes.
- **Keyboard**: ⌘K opens the command menu (pages, actions, transactions); press
  `?` or ⌘/ for the list of shortcuts. ⌥←/→ steps months; in the sort card,
  1–4 pick a category, Enter saves and S skips. On macOS, the same commands
  are in the menu bar (File and Go). On Windows and Linux use Ctrl and Alt.

## Migrating from the old Postgres version

1. Start the old database: `docker compose up -d` (uses `compose.yaml` and the
   existing `postgres-data` volume).
2. In the app, create a **new** database file, open **Settings → Database →
   Import from PostgreSQL** and import (defaults match `compose.yaml`).
3. Once you've checked the data, delete `compose.yaml` and, if you like, the
   Docker volume.
