[![Deploy to Azure](https://github.com/jetzlstorfer/splitty/actions/workflows/deploy.yml/badge.svg)](https://github.com/jetzlstorfer/splitty/actions/workflows/deploy.yml)

# Splitty

A private, offline-first expense ledger for two people. Record shared expenses in EUR, see who owes whom, and keep both devices in sync when you sign in.

The screenshots below show the expenses and to-do screens with synthetic sample data in light mode. The empty expenses screen introduces splitting, balances, and offline saving. Without an account it explains that Splitty is for two people and offers **Sign in to share**; using it only on this device remains a supported choice. Default household labels are gender-neutral; set your own names in Settings or use your configured household names when signing in.

<p align="center">
  <img src="docs/screenshots/expenses.png" width="320" alt="Splitty expense ledger with a shared balance and recent expenses in the light theme" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/todos.png" width="320" alt="Splitty household to-do list in the light theme" />
</p>

## At a glance

- Add expenses locally, split equally or enter exact and percentage shares.
- Track settlements, balances, and searchable history. The household balance and spending total count up or down when they change, or update instantly with reduced motion enabled.
- Share expenses and household to-dos across two devices. Sign in with email, Google, or Microsoft to create a household or accept an invitation; see [Registration](#registration).
- [Switch between households](#several-households) with one account. Each household keeps its own two-person ledger.
- Install the PWA from the app on supported Android browsers; on iPhone, use **Install** for the browser's Add to Home Screen steps. The button disappears after installation. The app works offline; queued changes sync when a device reconnects.
- Import German or English Splitwise CSV exports and check the final balance before confirming.
- Categorize expenses automatically, switch between German and English, and download or restore backups.
- Burn down expenses that still have no category: **Sort expenses** (from the card on Expenses or the By category card in Statistics) shows the largest uncategorized expense first. One tap on a category assigns it and moves on; the household's earlier choices for the same description are suggested, identical descriptions can be assigned together, and the last change can be undone. **Keep as General** records a deliberate choice, and **Skip** moves an expense to the end. Only the category changes: amounts, payers, splits and imported balances stay as saved, and the change syncs like any other edit. The Expenses card can be hidden for 30 days with its close button; the Statistics card stays.
- Optionally scan German/English receipts on-device, review suggestions, and download the scanner for offline use.

By default, new health and pharmacy receipts create insurance reminders. Either member can turn **Settings → To-dos → Automatic insurance to-dos** off for the household. This applies to newly entered receipts and CSV imports, not to existing reminders or their completion status. Turning it back on does not create reminders for skipped receipts. An offline device uses its last known setting until it syncs. Manual to-dos remain separate from the ledger and never affect balances.
Like expense rows, to-do rows open their details when selected. Use the checkbox at the left to complete or reopen a to-do; insurance reminders open the associated expense.
Open to-dos and insurance reminders are initially shown newest first, using the creation date for manual to-dos and the expense date for reminders. Drag a manual to-do by its grip handle, or focus the handle and use the arrow keys, to reorder manual to-dos; the order syncs to the whole household. Insurance reminders remain in their date-based slots while manual to-dos move around them.

Dropdowns, date selection, confirmations, and validation messages use Splitty's theme in both light and dark mode. Dates can also be typed as `YYYY-MM-DD`. The device keyboard, file picker, and permission prompts remain system-provided.

On iPhone, the installed app draws its themed surface behind the notch with a transparent status bar in both light and dark mode; status-bar icons follow the device theme. Content scrolls up through the status bar area under the same frosted, fading header instead of being cut off at a solid bar. After updating or changing the device theme, fully close and reopen the Home Screen app so iOS picks up the status-bar settings.

Android keeps the system status bar outside the page for installed web apps and Chrome, so the page cannot draw behind it. The app instead sets the status bar to the app surface color and fades scrolled content out under the header so the two blend seamlessly.

The installed Android app uses a dark launch and system-navigation fallback to avoid a white strip below the page in dark mode. Some Android/Chrome versions use this fixed installed color even in light mode; the page and supported browser chrome still follow the device theme.

The Android shell updates separately from the page. First accept Splitty's **Update** prompt to activate the latest service worker. Then, in Chrome, open `chrome://webapks`, find Splitty, and select **Update**. Close all Splitty windows and connect the phone to Wi-Fi and power while Chrome updates the installed shell. Reload that diagnostics page and wait for **Successful**; the theme and background colors should both be `rgba(28,37,36,1)`. Reopen Splitty afterwards. This does not require reinstalling or clearing saved data. The manifest is fetched from the network rather than the offline app cache, so shell updates can receive new colors independently of the page version.

Choose who paid with the two-person switch directly in the expense form. For quick entry, use the keyboard's Next action after the description, then Done after the amount to save with today's date and the current payer and split. Date, category, and custom splits remain editable before saving.

When a new app version is ready, a prominent green card above the current page offers an **Update** button. Updating keeps your saved entries.

## How sync works

Each device saves changes to IndexedDB first, so recording an expense does not wait for the network. When online, the app sends queued changes to the same-origin API. The API stores versioned records and an ordered change log; devices pull updates to converge. Expenses and manual to-dos have separate outboxes and sync cursors.

Select the cloud indicator in the top-right corner for sync status, connection details, pending changes, and the last successful sync in the current session. It shows **Up-to-date** (**Aktuell** in German) with a check inside the cloud only when everything is synced. During synchronization, two arrows spin inside the cloud (static when reduced motion is preferred). All states share one cloud outline, with a clock for waiting changes, an exclamation mark for attention, and a cross when offline, alongside distinct labels. A device that has never signed in, or that signed out on purpose, shows the bare outline labelled **Local only** (**Nur lokal**); this is not an error. Only a lost session, a sync error, or conflicting edits show **Needs attention**. The popover is where you sync manually, inspect errors, and resolve conflicting expense or to-do edits; while signed out it also offers sign-in. Signed-in members get a shortcut to **Settings → Household**, where invitations and other household changes live. The popover remains available while syncing or offline; close it with Escape, its close button, or a click outside.

### Getting started and household setup

Settings is the single place for account, household, and device actions:

- **Settings → Account**: sign in, sign out, and delete your account.
- **Settings → Household**: names, the other member's status (**Joined**, **Invitation pending**, or **Not joined yet**), invitations, switching or creating households, and leaving, removing, or deleting.
- **Settings → This device**: backups, restoring, and removing this account's local data.

After signing in to a household whose second member has not joined yet, the expenses screen shows **Set up your household** with three steps in any order: check both names, invite the other person, and add a first expense. The card disappears when the other person joins, or when you hide it on this device. Membership comes from the server, so a typed-in name or a pending invitation is never shown as a joined member.

Invitations are single-use links with a QR code, valid for 7 days. Only a hash is stored, so the link is shown once; after a reload a pending invitation can be revoked or replaced, which stops the previous link. Opening an invitation link without being signed in shows **You're invited to a shared household** with **Sign in to join**; signed-in accounts see **Join this household** instead.

Entries saved on a device before its first sign-in stay in that device's local ledger. They are never moved into a household automatically. After signing in, **Entries from before you signed in** lists them; **Settings → This device → Add to this household** copies them into the household's sync queue after a confirmation, keeping amounts, payers, splits, and imported balance contributions unchanged. This is offered only when the device recorded you as the same first or second person as in the household; otherwise the entries can be downloaded as a backup. The app language is a device setting and stays the same when signing in, switching households, or signing out.

```mermaid
flowchart LR
  subgraph device["Each device"]
    app["React PWA<br/>interface + offline app shell"]
    db["IndexedDB<br/>ledger + expense/to-do outboxes"]
    app <-->|"Local reads and saves"| db
  end

  app -->|"HTTPS JSON API<br/>Entra sign-in, then session cookie"| api["Azure Functions API"]
  api -->|"Atomic records, revisions,<br/>receipts and ordered changes"| tables[("Azure Table Storage")]
  tables -->|"Paged change streams"| api
  api -->|"Expense and to-do updates"| app
```

Local-only use needs no account or Azure resources. Shared sync requires a backend. Browser storage can be cleared or evicted, so download a backup before replacing a device or clearing site data. This app is not end-to-end encrypted.

Settings shows your sign-in method and the name, email address, and photo supplied at sign-in. Signing out asks for confirmation and keeps this device's offline history. External ID uses the placeholder name `unknown` when sign-up doesn't collect a display name, so Splitty ignores it. To show names, collect **Display Name** in the user flow, or set the user's display name in the external tenant and sign in again. When Entra doesn't identify the provider in the ID token, Splitty checks the signed-in user's [sign-in identities](https://learn.microsoft.com/en-us/graph/api/resources/objectidentity) once at login. It uses a provider only if the account identities indicate one unambiguous method. It never guesses from the email address. With linked accounts, the method can remain unavailable if Entra omits it for that session.

To enable this lookup in an external tenant, open the **Splitty web app registration → API permissions**, add Microsoft Graph **delegated** `User.Read` and grant admin consent for the tenant. External ID ID tokens normally don't name the provider, so without this permission Settings shows the method as unavailable. No application or directory-wide permission is needed. Splitty reads only `/me?$select=identities` and does not store the Graph token or identity list. Missing consent or an unavailable Graph endpoint does not prevent sign-in. A fresh sign-in is needed after enabling the permission or upgrading an older session.

For conflict handling, data retention, and the full sync lifecycle, see [synchronization and deployment](docs/synchronization-and-deployment.md).

For the shared multi-household design and Azure cost outlook, see the [architecture notes](docs/architecture.md). The code includes Entra-based accounts, local-history adoption, household-scoped sessions and storage, invitations, lifecycle controls, and quota/rate enforcement. Production runs on **Static Web Apps Free** and accepts new households (see [Registration](#registration)). Scheduled backups, purge and cleanup jobs, monitoring, alerts and a budget have been deployed there since 2026-11-27; see [operations](docs/operations.md) for verification and open items.

### Several households

A signed-in account can belong to up to 10 households. Each household still has exactly two members and its own ledger, balances, and to-dos. Use **Settings → Household → Create another household** to start one, or open another household's invitation link while signed in and choose **Join this household**. When an account has more than one household, **Settings → Household → Active household** switches between them. The next sign-in opens the last household used.

Each household keeps a separate local database on the device. Unsynced changes stay queued in their household and sync after switching back to it. Switching households, including in another tab, closes unsaved expense and to-do drafts, import previews, and pending restore confirmations. The app language is a device setting and stays the same when switching. Leaving or deleting a household continues in another of the account's households; leaving or deleting the last one signs the device out.

## Public legal pages

`/privacy` and `/terms` are public, sign-in-free pages linked from the app. Direct visits do not open the ledger or call the API. German is the default; use `?lang=en` or the language links for English. App links preserve the selected language. The existing SPA fallback serves direct visits to either URL.

Google uses the public `google1b3a5bb6a7449fa9.html` file in `public/` to verify
ownership of `https://splitty.jetzlstorfer.org/` for OAuth branding. Keep it at
the site root after verification; Google periodically checks it again.

## Local receipt scanning

In a **new expense**, choose **Beleg scannen (optional) / Scan receipt (optional)**,
then **Scanner herunterladen / Download scanner**. The optional scanner is about
32 MB before HTTP compression. Splitty hosts the PaddleOCR runtime and the
PP-OCRv6 tiny detection and recognition models itself. Manual entry
does not download these assets and does not depend on the scanner.

Take a photo with the Android camera picker or choose a JPEG, PNG, or WebP image
under 20 MB. Use a sharp, upright photo of the whole receipt. The receipt is
cropped when it can be distinguished from its background, then resized to at
most 1600 pixels on its longest side. Processing runs locally in a cancellable
worker; keep the app open while scanning. The worker stays warm for one minute
after a successful scan so the next receipt need not reload the models. Speed
and accuracy depend on the phone, receipt layout, print quality, and lighting;
this is best-effort autofill, not reliable financial document understanding.

Review the suggested merchant, date, total, currency, and any warnings. **Use
suggestions** copies identified fields into the editable expense form; fields
without a suggestion keep their existing value. Payer and split are unchanged.
Review/correct the form and explicitly **Save** it. Scanning, retrying, cancelling,
closing the form, or applying suggestions never creates an expense on its own.
Lines recognized with low confidence are ignored, and ambiguous totals/dates are
left for manual entry. If the total line is unreadable, a cash payment minus its
change is suggested instead.
Recognized text is available for inspection while the form is open.

The ledger remains EUR-only. A detected foreign or mixed currency never fills
the amount; enter a converted EUR amount manually. If no currency is recognized,
confirm that the receipt is in EUR before applying its total. No exchange rates
or automatic currency conversion are provided.

After the scanner download, scanning works offline once the app's service worker
controls the page, which happens from the next app load after installation, and
continues to work after an offline reload. The OCR assets use a separate cache
and are excluded from the normal app-shell download. Clearing or evicting browser
storage requires another download. Offline behavior requires a production build;
the Vite development server is for online development. If downloading or scanning
fails, an error is shown and manual entry remains available.

Splitty never uploads or persists receipt photos or OCR text, and provides no
receipt-image sharing or retrieval endpoint. The camera/gallery may retain its
own original photo outside Splitty. Only the confirmed expense fields enter the
existing household sync and backups. There is no cloud OCR fallback, OCR API key,
per-scan OCR charge, or added receipt storage; normal static hosting/download
costs still apply. Use a trusted device with a screen lock, as with the ledger.

The build serves the pinned OCR packages and model archives under `receipt-ocr-v2`.
Devices that downloaded the previous engine need to download the new scanner once.
For model provenance and licenses see [the scanner notices](public/receipt-ocr-v2/NOTICE.txt).
When updating the runtime or models, bump
the asset/cache version in `src\receiptAssets.ts`, the service-worker route in
`vite.config.ts`, and the fallback exclusion in `public\staticwebapp.config.json`
together so cached assets cannot mix incompatible versions.

## Run locally

Use Node.js 22.13+ or 24+ and npm:

```powershell
npm ci
npm ci --prefix api
npm ci --prefix jobs
npm run dev
```

Open <http://127.0.0.1:5173>. The frontend works on its own; without a backend, entries stay in that browser. The `jobs` install is only needed to build or test the scheduled jobs. If your environment requires the approved Microsoft npm proxy, use `npm run setup:approved` instead of the install commands.

For local sign-in and sync, copy `api\local.settings.example.json` to `api\local.settings.json`. The cloud popover and **Settings → Account** expose synthetic first- and second-member sign-in buttons only in loopback development.

```powershell
# Local Azure Table Storage emulator
.\api\node_modules\.bin\azurite-table.cmd --silent --skipApiVersionCheck --location .\.azure\azurite

# API and frontend
npm --prefix api run dev
npm run dev
```

Never commit `local.settings.json`, exports, or backups.

To try the app with a synthetic, pre-populated household of expenses and to-dos (no settings needed), run `npm run dev:seeded` and open <http://127.0.0.1:5174>. See [seeded local session](docs/development.md#seeded-local-session) for local sign-in options.

## Import a Splitwise export

Open **Search → Import** and choose a two-person EUR group export. Review the preview and final-balance check before confirming. Splitty preserves each member's signed balance contributions as exported; it does not guess original payers or split details. Re-importing a complete export skips already imported rows.

See [import details](docs/importing.md) for duplicate handling, reconciliation, and limitations.

## Deploy

The Azure resources are described in [`infra/main.bicep`](infra/main.bicep); deployment is not automatic resource provisioning. In brief:

1. For a new hosted deployment, create an Entra External ID user flow and confidential web application. Register `https://<static-web-app-host>/api/auth/callback` as its redirect URI. Set `entraAuthority` to the HTTPS CIAM URL with the tenant ID or domain path (for example, `https://<tenant-subdomain>.ciamlogin.com/<tenant-id>`), supply `entraClientId` and secure `entraClientSecret`.
2. Use `infra/main.bicep` for new deployments; `appOrigin` sets a custom origin and `allowNewHouseholds` defaults to `false`, which admits only existing members and invited accounts (see [Registration](#registration)). The main template rewrites every Static Web App application setting, so do not redeploy it to an existing production site; use `infra/operations.bicep` to manage its operations without replacing the SWA settings or the ledger storage account.
3. Configure the Static Web App deployment secret `AZURE_STATIC_WEB_APPS_API_TOKEN` in the GitHub `production` environment.
4. Push or merge to `main` to run [Deploy to Azure](.github/workflows/deploy.yml), then sign in on each device.

Backups, scheduled deletion, monitoring, alerts and the budget are opt-in Bicep parameters and a separate
[Deploy scheduled jobs](.github/workflows/deploy-jobs.yml) workflow; see [operations](docs/operations.md) for the parameters, the
manual enabling steps and what has not been verified. Enable them on any deployment that accepts new households.

### Registration

New households can be created while the Static Web App application setting `ALLOW_NEW_HOUSEHOLDS` is `true`.
Production has accepted them since 2026-11-27: anyone who signs in with email, Google or Microsoft can create a
household and invite a partner, within the per-user, per-household and per-IP limits in the
[architecture notes](docs/architecture.md#operations). That value is a live app setting, not Bicep
state. A new deployment must set it to `true` once, because with `false` nobody can create the first household.

To pause or reopen registration without a deployment, and for what the setting does and does not affect, see
[operations](docs/operations.md#registration). Pausing does not sign out existing members or invalidate invitations.

### Existing household sign-in retirement

Member-token sign-in no longer exists. The original household kept its Static Web App, custom domain, and
Table Storage account. Both members have claimed their provider
accounts and the production audit found no household dependent on member-token
sign-in. Production cleanup completed on 2026-11-27: these obsolete Static Web App
settings were removed: `HOUSEHOLD_ID`, `MEMBER_A_TOKEN`, `MEMBER_B_TOKEN`,
`MEMBER_A_TOKEN_HASH`, `MEMBER_B_TOKEN_HASH`, `MEMBER_A_NAME`, and
`MEMBER_B_NAME`. The 11 rows in the old `auth-<household-id>` partition
(10 sessions and one login-rate counter) were deleted with ETag guards.
The household ledger and non-legacy auth rows were verified unchanged. Do not delete the household ledger or the
provider accounts' `legacyClaimed` markers; those markers allow existing
accounts to import their old local IndexedDB history.

Devices that still have only a legacy member-token session receive 401
responses and must sign in with Entra. Their local data is preserved.

### Staging, checks and costs

For an isolated staging deployment, set `storageAuthMode` to `rbac` and provide
the workforce-tenant service principal's tenant ID, client ID, secret, and object
ID. The template assigns **Storage Table Data Contributor** at the staging
storage-account scope and disables shared-key access for that account. Keep the
staging identity and credentials separate from the External ID sign-in
application; do not use this mode for production until its deployment settings
are intentionally migrated. The default `connectionString` mode preserves the
existing deployment behavior.

Pull requests run the full [Check workflow](.github/workflows/check.yml), including API integration and browser tests. Automatic deployments on `main` repeat lint, unit tests, TypeScript checks, builds, and API integration tests, but skip browser installation and tests. Manual deployments run the full suite. Deployment only starts after all enabled checks pass. Use pull requests for changes to `main`: direct pushes also skip browser tests.

Table Storage and operations may incur charges. Review current regional pricing and configure budget alerts; alerts are not spending limits.

## Checks

```powershell
npm run lint
npm test
npm run check:e2e
npm run build
npm run build:api
npm run build:jobs
```

The API integration and browser tests use synthetic households. After building, run the browser suite with:

```powershell
npx playwright install chromium webkit
npm run test:e2e
```

Browser fixtures automatically start private Table emulators and production previews
on available loopback ports. Every test gets a fresh household; no existing local
servers, settings, credentials, or data are reused. Chromium runs the main suite;
WebKit runs focused mobile/PWA and themed-control tests. See [development](docs/development.md#checks)
for focused commands and coverage ownership.

Local runs use three workers and parallelize tests within each file; CI keeps
two workers and runs each file sequentially. The suite stops after the first
failure by default. Use `npm run test:e2e -- --max-failures=0` to collect all
failures, or `--workers=1` on a memory-constrained machine.

For just the themed-control regressions in Safari's engine, run
`npm run test:e2e -- --project=webkit controls.spec.ts`. These cover mobile touch and
keyboard behavior in both themes; WebKit emulation does not replace testing on a
physical iPhone.

See [browser validation](.github/skills/browser-validation/SKILL.md) and [offline-sync validation](.github/skills/offline-sync-validation/SKILL.md) for focused test setup. See [Copilot instructions](.github/copilot-instructions.md) for repository conventions.

Receipt browser checks use generated, non-personal receipt images and the real
local OCR engine. They cover editable suggestions, currency safeguards, retries,
cancellation, download failures, and scanning again after an offline reload.

For the local API, emulator, and registry setup, see [development](docs/development.md).

## Dependency updates

[Dependabot](.github/dependabot.yml) groups monthly npm version updates for the
frontend, API and scheduled jobs. Routine releases must be at least seven days old at the scheduled
check. npm security updates use a separate group and wait for neither the cooldown
nor the monthly schedule. GitHub Actions version updates have their own monthly group.

Keep frontend, API and jobs TypeScript versions aligned. TypeScript upgrades must satisfy
the `typescript-eslint` peer dependency range; retain TypeScript 5.7 until a
compatible compiler upgrade is validated rather than bypassing peer checks.
