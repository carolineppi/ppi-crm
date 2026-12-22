# Partition Plus CRM

Internal job tracking, estimating, project management, purchasing, warehouse, installation scheduling, accounting (AIA G702/G703 SOV), HR/certified payroll, and real-time team chat application for Partition Plus, Inc.

## Tech Stack
- **Framework:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- **Backend / Database:** Supabase (PostgreSQL, Auth, Row Level Security, Storage, Realtime)
- **AI / Parsing:** Google Gemini via `@ai-sdk/google` & `ai` SDK
- **Integrations:** Google Drive Service Account, Google Maps/Places, TSheets (QuickBooks Time), Email Webhook Ingestion

---

## Local Development Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy [`.env.example`](.env.example) to `.env.local` and fill in the values from your team password manager / Vercel project settings.
3. **Run the dev server:**
   ```bash
   npm run dev
   ```
4. **Verify before pushing:**
   ```bash
   npm run typecheck
   npm run test:precedence
   npm run build
   ```

---

## Module & Route Map

| Area | Route(s) | Primary Roles |
| :--- | :--- | :--- |
| Bid Calendar & Triage | `/`, `/bid-calendar` | `admin`, `calendar_manager` |
| Estimator Portal | `/estimator` | `admin`, `estimator` *(assigned-only scoping)* |
| Price Book & Quote Builder | `/pricing`, `/pricing/books` | `admin`, `estimator`, `calendar_manager` |
| Jobs & PM Portal | `/jobs`, `/jobs/[id]`, `/pm` | `admin`, `pm` *(also POs & COs)* |
| Credit Card Purchases (Staff/PM) | `/pm/cc-purchases` *(also `/pm/cc-purchases?jobId=...`)* | All authenticated staff roles |
| Install Dept Calendar | `/install` | Editable: `admin`, `install_coordinator`; Read-only calendar: `pm`, `warehouse`, `installer` |
| Installer Availability Calendar | `/installers` | `admin`, `install_coordinator`, `hr` |
| Field Form Submissions Review | `/install/submissions` | `admin`, `install_coordinator`, `pm`, `warehouse`, `accounting`, `hr` |
| Warehouse Receiving / Dispatch | `/warehouse` | `admin`, `warehouse`, `pm` |
| Accounting / SOV / AIA G702-G703 | `/accounting` | `admin`, `accounting`, `pm` |
| HR & Certified Payroll | `/hr`, `/hr/installer-approvals` | `admin`, `hr` |
| Customers & Suppliers | `/customers`, `/suppliers` | `admin`, `estimator`, `pm`, `calendar_manager` |
| Admin Users & Bug Reports | `/admin/users`, `/admin/feedback` | `admin` |
| Floating Team Chat | Global bottom-right drawer (`AppNavBar`) | All authenticated users *(uses real profile, ignores Admin View-As)* |
| **Public Field Forms (No Login)** | `/forms`, `/forms/field-report`, `/forms/delivery-report`, `/forms/field-measurement`, `/forms/install-cc-purchases` | Unauthenticated field crews, drivers, measurers |

---

## User Management & Authentication

- **Google SSO (`@partitionplus.com`)** and **Email/Password** logins are both supported on `/login`.
- Users can sign in with **either** Google or password and keep the same profile as long as both use the **exact same email address**.
- Manage roles, active status, installer links, and passwords directly at **`/admin/users`**:
  - Use **Add / Pre-Provision User** to create new accounts (optional password sets up Supabase Auth immediately).
  - Use **Set Password** on any existing user row to attach or reset their password without opening the Supabase dashboard.
- **Admin "View As" Mode** in the top nav bar previews role-based access (`pm`, `estimator`, `accounting`, etc.) without changing your actual account. Team Chat always uses your real profile (`ignoreViewAs: true`).

---

## Database, Migrations & Storage

See [`supabase/README.md`](supabase/README.md) for full details on:
- Tracked SQL migrations in `supabase/migrations/`
- Core tables created before migrations existed and how to export a baseline schema dump
- Generating TypeScript types (`supabase gen types`)

### Storage Bucket
Uploads across contracts, SOV attachments, install tickets, warehouse receiving/return photos, and public field forms currently use the Supabase Storage bucket **`bid-documents`**.

### Encoded Metadata Pattern
Some features store structured JSON inside text `notes` fields to avoid breaking legacy tables without migrations:
- `[[PPI_SOV_META]]` — `src/lib/accounting/sovMeta.ts` (`job_pay_applications.notes`)
- `[[PPI_TICKET_META]]` — `src/lib/installers/ticketMeta.ts` (`install_tickets.site_access_notes`)
- `[[PPI_WH_META]]` — `src/lib/warehouse/poLifecycle.ts` (`job_purchase_orders.notes`)

Do not manually overwrite these tags when editing raw `notes` in Supabase.

---

## Useful Scripts

- `npm run typecheck` — TypeScript check (`tsc --noEmit`)
- `npm run test:precedence` — Email classification precedence tests
- `npm run build` — Production Next.js build
- `npm run export:data` — Dataset export script (requires `.env.local`)
- Additional one-off utilities live in `scripts/` (e.g., `test-hr-payroll-engine.ts`, `test-non-itb-matching.ts`, `test-platform-parser.ts`).

---

## CI Checks

GitHub Actions (`.github/workflows/ci.yml`) runs automatically on every push and pull request to `main`:
1. `npm ci`
2. `npm run typecheck`
3. `npm run test:precedence`
4. `npm run build`

---

## Troubleshooting

- **Accounting queue looks empty / API 500:** Verify Supabase column names match queries (`job_pay_applications` uses `created_at`, not `requested_at`; `customers` uses `address_street`/`address_city`/`address_state`/`address_zip`).
- **Chat shows "Chat Database Setup Needed":** Run `supabase/migrations/20261221_create_team_chat.sql` in the Supabase SQL Editor and confirm `chat_messages` / `chat_channels` are enabled in **Database → Replication → `supabase_realtime`**.
- **Public forms fail to save:** Run `supabase/migrations/20261221_create_public_field_forms.sql` in the Supabase SQL Editor.
- **Google Drive folders not auto-creating:** Confirm `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, and `GOOGLE_DRIVE_JOBS_ROOT_FOLDER_ID` are configured in Vercel/local `.env.local` and the service account has Editor access to the root Drive folder.

---

## Known Future-Proofing Backlog

1. Replace hardcoded staff arrays (`ACCOUNTANT_NAMES` in `src/lib/accounting/aia-helpers.ts` and estimator/PM lists across pages) with dynamic queries from `user_profiles`.
2. Add an offboarding/reassignment workflow when deactivating users in `/admin/users`.
3. Export a full `supabase/schema.sql` baseline dump and generate typed Supabase client definitions.
4. Promote `[[PPI_*_META]]` blocks to typed database columns / JSONB columns.
5. Separate sensitive uploads (signed contracts, CC receipts, payroll docs) into private buckets with signed URLs.
6. Add error monitoring (e.g., Sentry) and automated regression tests for SOV/G702 math and PO numbering.
