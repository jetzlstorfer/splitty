# Households, accounts and cost decisions

Splitty runs as one shared Azure deployment hosting many two-person households.
This page records the product and operations decisions behind that design, the
isolation rules to preserve, and the Azure cost planning budgets. It replaces
the former multi-tenant plan: the migration, retirement cleanup and operations
rollout are complete, and new households have been accepted since 2026-11-27.
For current infrastructure, verification and open items see
[operations](operations.md); for the code, start with `api/src/config.ts`,
`api/src/auth.ts`, `api/src/households.ts`, `api/src/invitations.ts`,
`api/src/ledger.ts` and `src/db.ts`.

## Scope

Support multiple two-person households on one shared deployment, with the
existing offline-first ledger and Table Storage rather than an application or
database per household.

Households of three or more members are a separate project. The accounting
model explicitly uses members `a` and `b`, `shareA` and `balanceA`; arbitrary
sizes would change splits, balances, settlements, imports, statistics and the
interface.

Registration of new households is controlled by the `ALLOW_NEW_HOUSEHOLDS`
application setting; see [operations](operations.md#registration).

## Decisions

Revisit the limits after real usage data exists.

### Product and accounts

- **Distribution:** one hosted deployment shared by many households, rather than
  a separate deployment per household. Anyone can sign up.
- **Sign-in:** Microsoft Entra External ID with email one-time passcodes,
  Google, and Microsoft accounts. Splitty's API handles the sign-in flow
  (Static Web Apps authentication would need the Standard plan for custom
  providers) and issues its own revocable server-side device sessions,
  preserving device-key cookie recovery. Entra sends the passcode emails;
  Splitty sends no email.
- **Memberships:** a user can belong to up to 10 households and switch between
  them in Settings. Signing in opens the last-used household. A signed-in user
  joins another household by opening its invitation link, or creates one from
  Settings. Leaving or deleting a household continues in another of the user's
  households; only the last one signs the device out. Each switch issues a new
  device session for the target membership.
- **Members and permissions:** each household keeps exactly two accounting
  slots, `a` and `b`, and both members have equal rights. Either member can
  invite someone into an empty slot, remove the other member, rename members,
  or delete the household. Member names live on the household record.
- **New households:** usable immediately, including imports, before the second
  member joins. The creator enters the partner's name for slot `b`, which the
  invitee can change on joining. A blank name shows a localized "Partner"
  placeholder; entered names are not translated.
- **Leaving and removal:** the remaining member keeps the full ledger. An empty
  slot can be filled by a new invitation; the newcomer takes over that slot's
  balance, and the invitation must state this. A removed member loses server
  access, but data already on their devices remains.
- **Invitations:** single-use links valid for 7 days that members share
  themselves, also shown as a QR code. Store only a hash of the invitation
  secret; either member can revoke a pending invitation. Check expiry when a
  link is redeemed.
- **Account deletion:** immediately revokes the user's sessions and memberships.
  The other member keeps the ledger, showing the deleted member under a neutral
  name. Identity data, including the Entra account, and any household left
  without members follow the [deletion timeline](#operations).
- **Sign-out:** local data stays on the device, separated by user and household,
  but is hidden until that user signs in again. An explicit "remove data from
  this device" action warns about unsynced changes. Hiding data is not
  encryption; anyone with access to the device can read browser storage.
- **Scope:** EUR only, German and English. Other currencies, languages,
  households of three or more, Sign in with Apple, and email or push
  notifications are out of scope.
- **Migration:** the original production household was migrated in place.
  Obsolete Static Web App member-token settings and 11 legacy auth rows
  (10 sessions and one rate counter) were removed on 2026-11-27. Devices that
  have not moved to Entra must sign in again; local-history claim markers remain
  so existing IndexedDB history can still be imported.

### Operations

- **Hosting:** keep Static Web Apps Free for production and isolated staging
  (decision updated 2026-11-27). Standard is optional: Splitty's API handles
  Entra authentication, and scheduled jobs use a separate Functions app. Accept
  Free's lack of an SLA and its 100 GB monthly bandwidth allowance per
  subscription, with no paid overage. Monitor usage across all Free apps in the
  subscription and review an upgrade well before that limit, or when an SLA or
  Standard-only feature is needed. Production keeps its existing custom domain:
  IndexedDB is bound to the origin, so devices keep local data and unsynced
  edits, and installed PWAs keep working.
- **Data residency:** EU only. Azure resources stay in West Europe, and the
  Entra External ID tenant is created in Europe; its location cannot be changed
  later. Static assets may be served from global edge locations but contain no
  user data.
- **Funding:** free to use, with the operator paying Azure costs and configuring
  budget alerts.
- **Limits:** per household, 20,000 active expenses, 2,000 active manual to-dos,
  5,000 changes per day (enough for a large CSV import), and 10 invitations per
  day. Per device session, 600 API requests per 10 minutes, allowing bursts for
  initial syncs and imports. Per user, 3 new households per 30 days. Sign-in and
  session recovery allow 20 attempts per IP address per minute. Exceeding a
  limit returns 429 with `Retry-After`; local edits remain queued. Entra email
  verification is the initial protection against automated sign-ups; add paid
  fraud protection only if abuse appears.
- **Sync cadence:** sync on start, focus, visibility changes, reconnect, and
  saves. While visible, poll every 60 seconds during use and every 5 minutes
  after 5 idle minutes. Request `/me` on start, on focus, and periodically
  instead of in every pass.
- **Backups:** a daily job exports users, households, memberships, invitations,
  and both ledgers, excluding sessions, to a separate storage account with
  30-day time-based immutable retention. LRS replication is not a backup.
- **Deletion timeline:** deleting a household, or its last member leaving or
  deleting their account, starts a 30-day grace period. The data is
  inaccessible but can be restored on request. It is then permanently deleted
  and expires from backups within a further 30 days, 60 days in total.
- **Scheduled jobs:** a separate small Azure Functions app with timer triggers
  and a managed identity runs backups and permanent deletion, with only the
  storage permissions those jobs need. The managed API that serves requests
  stays unchanged.
- **Legal:** the operator writes the privacy policy, terms of use, and imprint
  from reputable templates for their jurisdiction and has them reviewed. Base
  them on documentation of the stored data, processors (Azure, Entra External
  ID, Google and Microsoft sign-in), retention, deletion, and a contact for
  restore and deletion requests. Privacy and terms pages are published; no
  imprint page and no legal review are recorded yet.

## Isolation rules to preserve

- Every expense, to-do, sync, export and administrative request verifies the
  authenticated user's current membership and permissions. A client-supplied
  household ID is never proof of access. Revoking membership blocks later server
  access, including queued writes and session recovery.
- Local data is namespaced by signed-in user and household: entries, manual
  to-dos, outboxes, conflicts, preferences, both cursors and to-do positions.
  Device-session recovery is scoped to the user, so a stale device key cannot
  restore a different user or household.
- Each sync pass captures its user and household context. Switching accounts or
  households must stop or fence in-flight work, and unsynced changes stay in
  their original context rather than being discarded or uploaded elsewhere.
- Restore must confirm the destination household, never grant membership from
  imported metadata, and preserve imported accounting semantics.
- Server revocation cannot remotely erase data already downloaded to an offline
  device; this limitation should stay documented.
- Known gap: fencing of in-flight sync work across multiple tabs sharing a
  cookie and database is not comprehensive.

Verify isolation with the existing [checks](../README.md#checks),
[offline-sync validation](../.github/skills/offline-sync-validation/SKILL.md)
and [browser validation](../.github/skills/browser-validation/SKILL.md), using
synthetic households only.

## Azure cost outlook

These are historical, unverified October 2026 planning budgets in USD before
tax, not current prices, measured capacity, a verified West Europe quote, or
an inspection of the current bill. Recalculate before relying on them.
Assume one shared deployment, two people per household, text-only records,
modest daily use, controlled logging, and no paid identity add-ons.

| Monthly active users | Two-person households | Planning budget per month |
| ---: | ---: | --- |
| 100 | 50 | $0-5 on Free hosting; approximately $10-20 with Standard |
| 1,000 | 500 | $10-30 |
| 10,000 | 5,000 | $30-150+, depending on usage and backend configuration |

Hundreds of light users could plausibly remain near-free. Production will stay
on Free initially; this does not make storage, scheduled jobs, monitoring or
alerts free, or promise permanent Free-tier operation. The 1,000-user range is
a useful initial budget target, not a validated capacity guarantee.

### Cost drivers and assumptions to verify

- **Hosting:** the selected Static Web Apps Free plan has no hosting base fee.
  Standard is an optional upgrade with an indicative base price of about
  $9 per app/month, not per household. Recheck pricing and quotas before
  upgrading, and change the Bicep SKU as well as the live hosting plan.
  Include optional receipt-scanner downloads (about 32 MB uncompressed per uncached device)
  when estimating bandwidth; an empty metric series is not proof of no usage.
- **Storage:** Table Storage is inexpensive for small text records. Include
  current records, retained changes, operation receipts, tombstones, and
  sessions in the estimate, not just the visible ledger.
- **Identity:** Entra External ID advertises its core offering free for the
  first 50,000 monthly active users. This is not a free allowance for the
  entire application. SMS, premium features, and other services can cost extra.
- **API usage:** the current deployment uses managed Functions. Do not assume
  that standalone Functions Consumption quotas and billing apply unchanged.
  If moving to a separately hosted backend, recalculate both hosting and
  execution costs.
- **Operations:** log ingestion, backup retention, outbound bandwidth,
  invitation email, SMS, receipt uploads, abuse, and additional infrastructure
  can exceed the basic ledger costs. Bound logging, add rate limits and usage
  quotas, and configure budget alerts. Alerts are not spending caps.

An unchanged successful sync makes five API requests: `/me`, then two pulls each
for expenses and manual to-dos. At the former once-a-minute polling, ten minutes
of daily use over 30 days gave roughly 1,500 API requests per user, or 1.5
million for 1,000 users, before saves, initial loads, pagination, focus events,
retries, additional passes for in-flight saves, and multiple visible tabs.
Manual to-do reorders can queue multiple mutations. API requests are not
equivalent to Table Storage transactions; mutations perform several storage
operations.

The [decided sync cadence](#operations) reduces idle polling while preserving
save, reconnect, and foreground sync. Measure actual API execution time, request
volume, storage operations, retained data, bandwidth, and log ingestion. Model
peak concurrent use as well as monthly active users before committing to a
larger user count or budget.

### Pricing references

Recheck these sources in the Azure Pricing Calculator for the deployment
region and billing agreement:

- [Static Web Apps pricing](https://azure.microsoft.com/en-us/pricing/details/app-service/static/)
- [Static Web Apps quotas](https://learn.microsoft.com/en-us/azure/static-web-apps/quotas)
- [Static Web Apps custom authentication](https://learn.microsoft.com/en-us/azure/static-web-apps/authentication-custom)
- [Table Storage pricing](https://azure.microsoft.com/en-us/pricing/details/storage/tables/)
- [Microsoft Entra External ID pricing](https://azure.microsoft.com/en-us/pricing/details/microsoft-entra-external-id/)
- [Azure Pricing Calculator](https://azure.microsoft.com/en-us/pricing/calculator/)
