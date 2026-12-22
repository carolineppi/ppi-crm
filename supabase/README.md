# Supabase Database Guide

## Tracked Migrations (`supabase/migrations/`)

Run these in order inside **Supabase Dashboard → SQL Editor** (or via Supabase CLI) when setting up or updating a database:

1. `20261116_add_job_submittals.sql` — Job submittals tracking
2. `20261116_create_feedback_flags.sql` — Admin Bug Reports / feedback flags
3. `20261130_add_hr_payroll_module.sql` — HR & certified payroll tables
4. `20261202_create_contracts.sql` — Canonical `contracts` table & numbering function
5. `20261221_create_team_chat.sql` — Team Chat tables, RLS policies, Realtime publication & default channels
6. `20261221_create_public_field_forms.sql` — Public & PM field form submissions table (`field_report`, `delivery_report`, `field_measurement`, `cc_purchase`, `pm_cc_purchase`)
7. `20261222_promote_metadata_to_jsonb.sql` — Promotes legacy `[[PPI_*_META]]` blocks into indexed `metadata` / `warehouse_metadata` JSONB columns and key typed columns on `job_pay_applications`, `install_tickets`, and `job_purchase_orders` (safe automatic backfill, keeps original notes intact)

## Pre-Migration Core Tables

The following core tables existed in Supabase before `supabase/migrations/` was adopted and are **not** yet captured by a baseline migration file:

- `user_profiles`
- `bid_requests`
- `customers` / `customer_contacts`
- `suppliers`
- `jobs`
- `job_quote_carts`
- `job_purchase_orders`
- `job_change_orders`
- `job_sov_items`
- `job_pay_applications`
- `installers` / `installer_date_overrides`
- `install_tickets`
- `install_calendar_settings` / `install_day_overrides`
- Price book tables

## Creating a Baseline Schema Dump & Generated Types

To make disaster recovery and staging databases 100% reproducible, export the live schema (structure only, no data) from the Supabase CLI:

```bash
# 1. Link to your Supabase project (one-time)
npx supabase login
npx supabase link --project-ref <your-project-ref>

# 2. Export full schema-only snapshot into git
npx supabase db dump --schema public -f supabase/schema.sql

# 3. Generate TypeScript types matching the live database
npx supabase gen types typescript --linked > src/types/database.types.ts
```

*(Never commit production data dumps or secrets to git — schema only.)*
