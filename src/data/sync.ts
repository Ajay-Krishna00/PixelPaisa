import { supabase } from "@/lib/supabase";
import { db, getMeta, setMeta, watermarkKey } from "./db";
import { SYNCED_TABLES, type SyncedTable } from "./types";

/**
 * Two-phase sync: push local changes, then pull remote ones.
 *
 * Push first, always. If we pulled first, a row edited locally while offline
 * could be overwritten by the server's older copy before our version ever left
 * the device — a silent data loss, which for money data is unacceptable.
 *
 * Conflict resolution is last-write-wins on `updated_at`, with one guard: a
 * row still marked `_dirty` is never overwritten by a pull. In practice this
 * app is single-user across a couple of devices, so genuine concurrent edits
 * to the same row are vanishingly rare; losing the older of two edits to the
 * same expense is an acceptable outcome, silently dropping an unsynced one is
 * not.
 */

export type SyncStatus = "idle" | "syncing" | "offline" | "error";

export interface SyncState {
  status: SyncStatus;
  pending: number;
  lastSyncedAt: string | null;
  error: string | null;
}

let state: SyncState = {
  status: "idle",
  pending: 0,
  lastSyncedAt: null,
  error: null,
};

const listeners = new Set<(s: SyncState) => void>();

export function getSyncState(): SyncState {
  return state;
}

export function subscribeSync(fn: (s: SyncState) => void): () => void {
  listeners.add(fn);
  fn(state);
  return () => listeners.delete(fn);
}

function emit(patch: Partial<SyncState>): void {
  state = { ...state, ...patch };
  for (const fn of listeners) fn(state);
}

async function refreshPendingCount(): Promise<void> {
  emit({ pending: await db.outbox.count() });
}

/* -------------------------------------------------------------------------- */
/* Push                                                                        */
/* -------------------------------------------------------------------------- */

/** Strip local-only fields before the row goes over the wire. */
function toRemote<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  const { _dirty: _ignored, ...rest } = row as T & { _dirty?: number };
  void _ignored;
  // updated_at is server-owned (trigger). Sending ours would be ignored anyway,
  // but omitting it makes that contract explicit.
  delete (rest as Record<string, unknown>).updated_at;
  return rest as Record<string, unknown>;
}

/**
 * Drain the outbox. Entries are grouped by table so each table costs one
 * round trip instead of one per row — the difference between a 40-expense
 * offline session syncing in 5 requests or 40.
 */
async function pushOutbox(): Promise<void> {
  const entries = await db.outbox.orderBy("seq").toArray();
  if (entries.length === 0) return;

  for (const table of SYNCED_TABLES) {
    const forTable = entries.filter((e) => e.table === table);
    if (forTable.length === 0) continue;

    const store = db[table] as never as {
      get(id: string): Promise<unknown>;
      put(r: unknown): Promise<unknown>;
    };

    const rows: Record<string, unknown>[] = [];
    const seqs: number[] = [];
    const ids: string[] = [];

    for (const entry of forTable) {
      const row = (await store.get(entry.rowId)) as Record<string, unknown> | undefined;
      if (!row) {
        // Row vanished locally (only possible after clearLocalData); drop it.
        if (entry.seq !== undefined) seqs.push(entry.seq);
        continue;
      }
      rows.push(toRemote(row));
      if (entry.seq !== undefined) seqs.push(entry.seq);
      ids.push(entry.rowId);
    }

    if (rows.length === 0) {
      if (seqs.length) await db.outbox.bulkDelete(seqs);
      continue;
    }

    const { error } = await supabase.from(table).upsert(rows, { onConflict: "id" });

    if (error) {
      // 23505 on transactions_recurring_occurrence_uniq means another device
      // already materialised this recurring occurrence. That is the constraint
      // doing its job, not a failure: drop our duplicate rather than retrying
      // it forever.
      if (error.code === "23505" && table === "transactions") {
        await db.outbox.bulkDelete(seqs);
        for (const id of ids) await db[table].delete(id);
        continue;
      }

      for (const entry of forTable) {
        if (entry.seq === undefined) continue;
        await db.outbox.update(entry.seq, {
          attempts: entry.attempts + 1,
          lastError: error.message,
        });
      }
      throw new Error(`push ${table}: ${error.message}`);
    }

    // Landed. Clear the outbox entries and the dirty flags together, so a
    // crash between the two can only ever re-push (harmless), never lose.
    await db.transaction("rw", db[table], db.outbox, async () => {
      await db.outbox.bulkDelete(seqs);
      for (const id of ids) {
        const current = (await store.get(id)) as Record<string, unknown> | undefined;
        if (current) await store.put({ ...current, _dirty: 0 });
      }
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Pull                                                                        */
/* -------------------------------------------------------------------------- */

const PAGE_SIZE = 1000;

/**
 * Fetch everything changed since our watermark for one table, paging through
 * results so a long offline stretch (or a fresh device) doesn't silently
 * truncate at PostgREST's default row cap.
 */
async function pullTable(userId: string, table: SyncedTable): Promise<number> {
  const key = watermarkKey(userId, table);
  const since = await getMeta<string>(key, "1970-01-01T00:00:00Z");

  let cursor = since;
  let total = 0;

  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .gt("updated_at", cursor)
      .order("updated_at", { ascending: true })
      .limit(PAGE_SIZE);

    if (error) throw new Error(`pull ${table}: ${error.message}`);
    if (!data || data.length === 0) break;

    const store = db[table] as never as {
      get(id: string): Promise<unknown>;
      put(r: unknown): Promise<unknown>;
    };

    await db.transaction("rw", db[table], async () => {
      for (const remote of data as Record<string, unknown>[]) {
        const local = (await store.get(remote.id as string)) as
          | (Record<string, unknown> & { _dirty?: number })
          | undefined;

        // Never let a pull stomp a row whose local edit hasn't shipped yet.
        // It will win on the next push, and the pull after that reconciles.
        if (local?._dirty === 1) continue;

        await store.put({ ...remote, _dirty: 0 });
      }
    });

    total += data.length;
    cursor = (data[data.length - 1] as { updated_at: string }).updated_at;

    if (data.length < PAGE_SIZE) break;
  }

  if (total > 0) await setMeta(key, cursor);
  return total;
}

/* -------------------------------------------------------------------------- */
/* Orchestration                                                               */
/* -------------------------------------------------------------------------- */

let running = false;
let queuedAgain = false;

/**
 * Run a full sync cycle.
 *
 * Re-entrant by design: calls that arrive while a sync is in flight set a flag
 * and the engine runs exactly once more afterwards, so a burst of ten writes
 * produces two cycles rather than ten overlapping ones.
 */
export async function runSync(): Promise<void> {
  if (running) {
    queuedAgain = true;
    return;
  }

  if (!navigator.onLine) {
    await refreshPendingCount();
    emit({ status: "offline" });
    return;
  }

  const { data: auth } = await supabase.auth.getUser();
  const userId = auth?.user?.id;
  if (!userId) {
    emit({ status: "idle" });
    return;
  }

  running = true;
  emit({ status: "syncing", error: null });

  try {
    await pushOutbox();
    for (const table of SYNCED_TABLES) await pullTable(userId, table);

    const stamp = new Date().toISOString();
    await setMeta("sync:lastSyncedAt", stamp);
    await refreshPendingCount();
    emit({ status: "idle", lastSyncedAt: stamp, error: null });
  } catch (err) {
    await refreshPendingCount();
    const message = err instanceof Error ? err.message : String(err);
    emit({
      status: navigator.onLine ? "error" : "offline",
      error: message,
    });
  } finally {
    running = false;
    if (queuedAgain) {
      queuedAgain = false;
      void runSync();
    }
  }
}

/** Debounced nudge, called after every local write. */
let debounce: ReturnType<typeof setTimeout> | null = null;
export function requestSync(delayMs = 400): Promise<void> {
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => {
    debounce = null;
    void runSync();
  }, delayMs);
  return Promise.resolve();
}

const PERIODIC_MS = 60_000;
let periodic: ReturnType<typeof setInterval> | null = null;
let started = false;

/** Wire up the triggers that make sync feel automatic. Idempotent. */
export function startSyncEngine(): void {
  if (started) return;
  started = true;

  void refreshPendingCount();
  void runSync();

  window.addEventListener("online", () => void runSync());
  window.addEventListener("offline", () => emit({ status: "offline" }));

  // Coming back to the tab is the single most likely moment for the data to be
  // stale — another device may have written while this one was backgrounded.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void runSync();
  });

  periodic = setInterval(() => {
    if (document.visibilityState === "visible") void runSync();
  }, PERIODIC_MS);
}

export function stopSyncEngine(): void {
  if (periodic) clearInterval(periodic);
  periodic = null;
  started = false;
}

/** Called on sign-out; the next sign-in starts from a clean watermark. */
export function resetSyncState(): void {
  state = { status: "idle", pending: 0, lastSyncedAt: null, error: null };
  for (const fn of listeners) fn(state);
}
