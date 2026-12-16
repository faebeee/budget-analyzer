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
npm run test:rust -w frontend
```

Building for Windows or Linux has to happen on that OS (or in CI). SQLCipher
and OpenSSL are compiled from source, so no system libraries are needed.

## Database and password

- On first start, choose **Create new database…** and set a password (min. 8
  characters). **A forgotten password cannot be recovered.**
- **Remember on this device** stores the password in the OS keychain (macOS
  Keychain, Windows Credential Manager, Linux Secret Service) and unlocks the
  last file automatically. Without it, the app asks every time it starts.
- The database locks when the app quits, or when you click **Lock**.
- **Database** page: change the password (re-encrypts the file), turn the saved
  password on or off, and import data from the old server version.
- Lock the database before copying the file, so every change has been written.
  When you're not using the app the file is self-contained (no `-wal`/`-shm` side files).

## Migrating from the old Postgres version

1. Start the old database: `docker compose up -d` (uses `compose.yaml` and the
   existing `postgres-data` volume).
2. In the app, create a **new** database file, open **Database → Import from
   PostgreSQL** and import (defaults match `compose.yaml`).
3. Once you've checked the data, delete `compose.yaml` and, if you like, the
   Docker volume.
