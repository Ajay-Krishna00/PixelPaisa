-- ============================================================================
-- PixelPaisa — initial schema
--
-- Runs against the SAME Supabase project SafeBite uses (xjhrznkeiqdacovsyhrr),
-- so `auth.users` — and therefore every account — is shared between the apps.
--
-- Everything lives in its own `pixelpaisa` schema rather than `public`, so
-- SafeBite's tables (Users, Customerdetails, nutrition_logs, shop_products, ...)
-- stay untouched and un-shadowed.
--
-- HOW TO RUN
--   1. Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
--   2. Settings -> API -> "Exposed schemas" -> add `pixelpaisa` -> Save.
--      Step 2 is NOT optional. Without it PostgREST refuses the schema and
--      every request fails with PGRST106 "schema must be one of the following".
--
-- Safe to re-run: every statement is idempotent.
-- ============================================================================

create schema if not exists pixelpaisa;

grant usage on schema pixelpaisa to anon, authenticated, service_role;

alter default privileges in schema pixelpaisa
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema pixelpaisa
  grant all on sequences to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Shared trigger: keep updated_at honest.
--
-- updated_at is the pull-sync watermark — the client asks for
-- `where updated_at > last_synced_at`. If a client could set it, a device with
-- a skewed clock could write a future timestamp and permanently hide rows from
-- every other device. So the trigger overwrites whatever the client sent.
-- ---------------------------------------------------------------------------
create or replace function pixelpaisa.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
create table if not exists pixelpaisa.categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  kind        text not null default 'expense' check (kind in ('expense', 'income')),
  icon        text not null default 'tag',
  color       text not null default '#5BF08F',
  sort_order  integer not null default 0,
  is_archived boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

create index if not exists categories_user_idx
  on pixelpaisa.categories (user_id);
create index if not exists categories_sync_idx
  on pixelpaisa.categories (user_id, updated_at);

drop trigger if exists categories_set_updated_at on pixelpaisa.categories;
create trigger categories_set_updated_at
  before update on pixelpaisa.categories
  for each row execute function pixelpaisa.set_updated_at();

-- ---------------------------------------------------------------------------
-- recurring_rules
--
-- Declared before `transactions` because transactions references it.
-- ---------------------------------------------------------------------------
create table if not exists pixelpaisa.recurring_rules (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  category_id   uuid references pixelpaisa.categories (id) on delete set null,
  kind          text not null default 'expense' check (kind in ('expense', 'income')),
  amount        numeric(14, 2) not null check (amount >= 0),
  note          text,
  frequency     text not null default 'monthly'
                  check (frequency in ('weekly', 'monthly', 'yearly')),
  -- For monthly/yearly rules: 1-31. A rule set to the 31st fires on the last
  -- day of shorter months (clamped client-side, see src/data/recurring.ts).
  day_of_month  integer check (day_of_month between 1 and 31),
  -- For weekly rules: 0 = Sunday .. 6 = Saturday.
  day_of_week   integer check (day_of_week between 0 and 6),
  start_date    date not null default current_date,
  end_date      date,
  next_run_on   date not null default current_date,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

create index if not exists recurring_rules_user_idx
  on pixelpaisa.recurring_rules (user_id);
create index if not exists recurring_rules_sync_idx
  on pixelpaisa.recurring_rules (user_id, updated_at);

drop trigger if exists recurring_rules_set_updated_at on pixelpaisa.recurring_rules;
create trigger recurring_rules_set_updated_at
  before update on pixelpaisa.recurring_rules
  for each row execute function pixelpaisa.set_updated_at();

-- ---------------------------------------------------------------------------
-- transactions
-- ---------------------------------------------------------------------------
create table if not exists pixelpaisa.transactions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  category_id       uuid references pixelpaisa.categories (id) on delete set null,
  kind              text not null default 'expense'
                      check (kind in ('expense', 'income')),
  amount            numeric(14, 2) not null check (amount >= 0),
  note              text,
  occurred_on       date not null default current_date,
  recurring_rule_id uuid references pixelpaisa.recurring_rules (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);

create index if not exists transactions_user_date_idx
  on pixelpaisa.transactions (user_id, occurred_on desc);
create index if not exists transactions_sync_idx
  on pixelpaisa.transactions (user_id, updated_at);
create index if not exists transactions_category_idx
  on pixelpaisa.transactions (category_id);

-- The concurrency guard for recurring entries. Two devices opening the app on
-- the same morning both try to materialise August rent; this makes the second
-- insert fail instead of double-charging the month.
create unique index if not exists transactions_recurring_occurrence_uniq
  on pixelpaisa.transactions (recurring_rule_id, occurred_on)
  where recurring_rule_id is not null;

drop trigger if exists transactions_set_updated_at on pixelpaisa.transactions;
create trigger transactions_set_updated_at
  before update on pixelpaisa.transactions
  for each row execute function pixelpaisa.set_updated_at();

-- ---------------------------------------------------------------------------
-- savings_accounts — FDs, RDs, SIPs, plain savings pots and goals.
-- ---------------------------------------------------------------------------
create table if not exists pixelpaisa.savings_accounts (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  name                 text not null,
  type                 text not null default 'fd'
                         check (type in ('fd', 'rd', 'sip', 'goal', 'savings')),
  institution          text,
  -- FD: the lump sum. RD/SIP/goal: usually 0, opening balance if any.
  principal            numeric(14, 2) not null default 0 check (principal >= 0),
  -- RD/SIP: the per-month instalment.
  monthly_contribution numeric(14, 2) not null default 0 check (monthly_contribution >= 0),
  -- Annual nominal rate as a percentage, e.g. 7.10 for 7.10% p.a.
  interest_rate        numeric(6, 3) not null default 0 check (interest_rate >= 0),
  compounding          text not null default 'quarterly'
                         check (compounding in ('monthly', 'quarterly', 'half_yearly', 'yearly')),
  start_date           date not null default current_date,
  maturity_date        date,
  -- goal/savings only: what you're saving towards.
  target_amount        numeric(14, 2) check (target_amount >= 0),
  is_active            boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  deleted_at           timestamptz
);

create index if not exists savings_accounts_user_idx
  on pixelpaisa.savings_accounts (user_id);
create index if not exists savings_accounts_sync_idx
  on pixelpaisa.savings_accounts (user_id, updated_at);

drop trigger if exists savings_accounts_set_updated_at on pixelpaisa.savings_accounts;
create trigger savings_accounts_set_updated_at
  before update on pixelpaisa.savings_accounts
  for each row execute function pixelpaisa.set_updated_at();

-- ---------------------------------------------------------------------------
-- savings_contributions — RD instalments actually paid, goal top-ups.
-- ---------------------------------------------------------------------------
create table if not exists pixelpaisa.savings_contributions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  savings_account_id uuid not null
                       references pixelpaisa.savings_accounts (id) on delete cascade,
  amount             numeric(14, 2) not null check (amount >= 0),
  contributed_on     date not null default current_date,
  note               text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz
);

create index if not exists savings_contributions_user_idx
  on pixelpaisa.savings_contributions (user_id);
create index if not exists savings_contributions_account_idx
  on pixelpaisa.savings_contributions (savings_account_id, contributed_on desc);
create index if not exists savings_contributions_sync_idx
  on pixelpaisa.savings_contributions (user_id, updated_at);

drop trigger if exists savings_contributions_set_updated_at on pixelpaisa.savings_contributions;
create trigger savings_contributions_set_updated_at
  before update on pixelpaisa.savings_contributions
  for each row execute function pixelpaisa.set_updated_at();

-- ============================================================================
-- Row Level Security
--
-- Same pattern as safeBite/supabase/shop_products.sql: the anon key is public,
-- so RLS is the only thing standing between one user's money and another's.
-- Four policies per table, all on auth.uid() = user_id.
--
-- Note there is no DELETE policy usage in the app — deletes are soft (setting
-- deleted_at via UPDATE) so they can propagate to other devices. The hard
-- DELETE policy exists anyway for manual cleanup.
-- ============================================================================
do $$
declare
  t text;
begin
  foreach t in array array[
    'categories',
    'recurring_rules',
    'transactions',
    'savings_accounts',
    'savings_contributions'
  ]
  loop
    execute format('alter table pixelpaisa.%I enable row level security', t);

    execute format('drop policy if exists %I on pixelpaisa.%I', t || '_select_own', t);
    execute format(
      'create policy %I on pixelpaisa.%I for select using (auth.uid() = user_id)',
      t || '_select_own', t);

    execute format('drop policy if exists %I on pixelpaisa.%I', t || '_insert_own', t);
    execute format(
      'create policy %I on pixelpaisa.%I for insert with check (auth.uid() = user_id)',
      t || '_insert_own', t);

    execute format('drop policy if exists %I on pixelpaisa.%I', t || '_update_own', t);
    execute format(
      'create policy %I on pixelpaisa.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      t || '_update_own', t);

    execute format('drop policy if exists %I on pixelpaisa.%I', t || '_delete_own', t);
    execute format(
      'create policy %I on pixelpaisa.%I for delete using (auth.uid() = user_id)',
      t || '_delete_own', t);
  end loop;
end;
$$;

-- Explicit grants for the tables created above (default privileges only cover
-- tables created *after* the ALTER DEFAULT PRIVILEGES statement runs, which on
-- a fresh run is fine, but not on a re-run against an older schema).
grant select, insert, update, delete
  on all tables in schema pixelpaisa to anon, authenticated;

-- Let PostgREST notice the new schema immediately instead of on next restart.
notify pgrst, 'reload schema';
