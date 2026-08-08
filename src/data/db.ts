import Dexie, { type EntityTable } from "dexie";
import type {
  Category,
  Local,
  MetaEntry,
  OutboxEntry,
  RecurringRule,
  SavingsAccount,
  SavingsContribution,
  Transaction,
} from "./types";

/**
 * The local database IS the app's source of truth.
 *
 * Every screen reads from Dexie via useLiveQuery and never awaits the network,
 * which is what makes the app identical online and offline. Supabase is a sync
 * peer, not a backend the UI talks to.
 *
 * Soft-deleted rows are kept here (with deleted_at set) rather than removed,
 * so that (a) the tombstone can still be pushed if we were offline when the
 * delete happened, and (b) a later pull can't resurrect them. Every query
 * therefore filters `deleted_at == null` — see `live()` in repo.ts.
 */

export class PixelPaisaDB extends Dexie {
  categories!: EntityTable<Local<Category>, "id">;
  transactions!: EntityTable<Local<Transaction>, "id">;
  recurring_rules!: EntityTable<Local<RecurringRule>, "id">;
  savings_accounts!: EntityTable<Local<SavingsAccount>, "id">;
  savings_contributions!: EntityTable<Local<SavingsContribution>, "id">;
  outbox!: EntityTable<OutboxEntry, "seq">;
  meta!: EntityTable<MetaEntry, "key">;

  constructor() {
    super("pixelpaisa");

    this.version(1).stores({
      // `_dirty` is indexed because pushOutbox and the pending-count badge both
      // query it on every sync tick.
      categories: "id, user_id, kind, sort_order, _dirty, updated_at",
      transactions:
        "id, user_id, occurred_on, category_id, kind, recurring_rule_id, _dirty, updated_at, [user_id+occurred_on]",
      recurring_rules: "id, user_id, is_active, next_run_on, _dirty, updated_at",
      savings_accounts: "id, user_id, type, is_active, _dirty, updated_at",
      savings_contributions:
        "id, user_id, savings_account_id, contributed_on, _dirty, updated_at",
      outbox: "++seq, table, rowId, [table+rowId]",
      meta: "key",
    });
  }
}

export const db = new PixelPaisaDB();

/* -------------------------------------------------------------------------- */
/* meta helpers                                                                */
/* -------------------------------------------------------------------------- */

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key);
  return row === undefined ? fallback : (row.value as T);
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

/** Sync watermark per table, per user. */
export function watermarkKey(userId: string, table: string): string {
  return `sync:${userId}:${table}`;
}

/**
 * Wipe every user-scoped table. Called on sign-out so the next account on this
 * device cannot see the previous one's data through the local cache — RLS
 * protects the server, but IndexedDB is ours to clean up.
 */
export async function clearLocalData(): Promise<void> {
  await db.transaction(
    "rw",
    [
      db.categories,
      db.transactions,
      db.recurring_rules,
      db.savings_accounts,
      db.savings_contributions,
      db.outbox,
      db.meta,
    ],
    async () => {
      await Promise.all([
        db.categories.clear(),
        db.transactions.clear(),
        db.recurring_rules.clear(),
        db.savings_accounts.clear(),
        db.savings_contributions.clear(),
        db.outbox.clear(),
        db.meta.clear(),
      ]);
    },
  );
}
