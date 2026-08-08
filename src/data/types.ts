/**
 * Row shapes for the `pixelpaisa` Postgres schema.
 *
 * These mirror supabase/001_init.sql exactly. Every table carries the same
 * three sync columns, so the sync engine can treat them uniformly:
 *
 *   id          uuid, generated on the CLIENT with crypto.randomUUID(). An
 *               offline-created row therefore already has its final primary
 *               key, which makes re-pushing it a plain idempotent upsert.
 *   updated_at  the pull watermark. Server-owned (trigger), never client-set.
 *   deleted_at  soft delete, so a deletion on one device reaches the others.
 *               A hard DELETE would just vanish and silently resurrect on the
 *               next pull from a device that hadn't synced yet.
 */

export type Kind = "expense" | "income";

export type SavingsType = "fd" | "rd" | "sip" | "goal" | "savings";

export type Compounding = "monthly" | "quarterly" | "half_yearly" | "yearly";

export type Frequency = "weekly" | "monthly" | "yearly";

/** Columns present on every synced table. */
export interface SyncColumns {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Category extends SyncColumns {
  name: string;
  kind: Kind;
  icon: string;
  color: string;
  sort_order: number;
  is_archived: boolean;
}

export interface Transaction extends SyncColumns {
  category_id: string | null;
  kind: Kind;
  amount: number;
  note: string | null;
  /** ISO date, `yyyy-MM-dd`. Local calendar day, never a timestamp. */
  occurred_on: string;
  recurring_rule_id: string | null;
}

export interface RecurringRule extends SyncColumns {
  category_id: string | null;
  kind: Kind;
  amount: number;
  note: string | null;
  frequency: Frequency;
  day_of_month: number | null;
  day_of_week: number | null;
  start_date: string;
  end_date: string | null;
  next_run_on: string;
  is_active: boolean;
}

export interface SavingsAccount extends SyncColumns {
  name: string;
  type: SavingsType;
  institution: string | null;
  principal: number;
  monthly_contribution: number;
  /** Annual nominal rate as a percentage, e.g. 7.1 means 7.1% p.a. */
  interest_rate: number;
  compounding: Compounding;
  start_date: string;
  maturity_date: string | null;
  target_amount: number | null;
  is_active: boolean;
}

export interface SavingsContribution extends SyncColumns {
  savings_account_id: string;
  amount: number;
  contributed_on: string;
  note: string | null;
}

/** Every table the sync engine knows about, in dependency order. */
export const SYNCED_TABLES = [
  "categories",
  "recurring_rules",
  "transactions",
  "savings_accounts",
  "savings_contributions",
] as const;

export type SyncedTable = (typeof SYNCED_TABLES)[number];

export interface TableRowMap {
  categories: Category;
  recurring_rules: RecurringRule;
  transactions: Transaction;
  savings_accounts: SavingsAccount;
  savings_contributions: SavingsContribution;
}

/**
 * Local-only bookkeeping bolted onto each cached row.
 *
 * `_dirty` = 1 means "this row has local edits that have not reached the
 * server". A dirty row is never clobbered by a pull; see pullTable().
 * Dexie indexes booleans poorly, hence 0/1.
 */
export interface LocalMeta {
  _dirty: 0 | 1;
}

export type Local<T> = T & LocalMeta;

/** One pending write, drained by pushOutbox(). */
export interface OutboxEntry {
  /** Auto-incremented by Dexie; also the FIFO ordering key. */
  seq?: number;
  table: SyncedTable;
  rowId: string;
  /** Wall-clock of the local write; used only for debugging/display. */
  queuedAt: string;
  /** How many push attempts have failed for this entry. */
  attempts: number;
  lastError?: string;
}

/** Key/value scratch space: sync watermarks, seed flags, UI prefs. */
export interface MetaEntry {
  key: string;
  value: unknown;
}
