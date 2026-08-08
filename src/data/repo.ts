import { db } from "./db";
import type { Local, SyncedTable, TableRowMap } from "./types";
import { requestSync } from "./sync";

/**
 * The only sanctioned way the UI writes data.
 *
 * Every mutation is: write to Dexie -> mark `_dirty` -> enqueue outbox ->
 * nudge the sync engine. It returns as soon as IndexedDB has the row, so the
 * UI updates instantly whether or not there is a network.
 */

function nowISO(): string {
  return new Date().toISOString();
}

/** Client-generated primary keys — see the note in types.ts. */
export function newId(): string {
  return crypto.randomUUID();
}

/** Queue a row for push, collapsing repeats so editing a row 10 times pushes once. */
async function enqueue(table: SyncedTable, rowId: string): Promise<void> {
  const existing = await db.outbox.where("[table+rowId]").equals([table, rowId]).first();
  if (existing) return;
  await db.outbox.add({ table, rowId, queuedAt: nowISO(), attempts: 0 });
}

/**
 * Insert a new row locally and queue it for push.
 *
 * `updated_at` is set optimistically to now; the server trigger will overwrite
 * it with the authoritative value, which comes back on the next pull.
 */
export async function insertRow<T extends SyncedTable>(
  table: T,
  userId: string,
  values: Omit<TableRowMap[T], keyof import("./types").SyncColumns> &
    Partial<Pick<TableRowMap[T], "id">>,
): Promise<string> {
  const id = (values as { id?: string }).id ?? newId();
  const ts = nowISO();

  const row = {
    ...values,
    id,
    user_id: userId,
    created_at: ts,
    updated_at: ts,
    deleted_at: null,
    _dirty: 1 as const,
  } as unknown as Local<TableRowMap[T]>;

  await db.transaction("rw", db[table], db.outbox, async () => {
    await (db[table] as never as { put(r: unknown): Promise<unknown> }).put(row);
    await enqueue(table, id);
  });

  void requestSync();
  return id;
}

/** Patch an existing row locally and queue it for push. */
export async function updateRow<T extends SyncedTable>(
  table: T,
  id: string,
  patch: Partial<TableRowMap[T]>,
): Promise<void> {
  await db.transaction("rw", db[table], db.outbox, async () => {
    const store = db[table] as never as {
      get(id: string): Promise<unknown>;
      put(r: unknown): Promise<unknown>;
    };
    const current = (await store.get(id)) as Local<TableRowMap[T]> | undefined;
    if (!current) return;
    await store.put({ ...current, ...patch, updated_at: nowISO(), _dirty: 1 });
    await enqueue(table, id);
  });

  void requestSync();
}

/**
 * Soft delete. Sets `deleted_at` rather than removing the row, so the deletion
 * is a normal update that syncs to every other device. A hard delete would be
 * invisible to peers and the row would come back on their next pull.
 */
export async function deleteRow<T extends SyncedTable>(
  table: T,
  id: string,
): Promise<void> {
  await updateRow(table, id, {
    deleted_at: nowISO(),
  } as Partial<TableRowMap[T]>);
}

/** Undo a soft delete — powers the "UNDO" toast after a swipe-to-delete. */
export async function restoreRow<T extends SyncedTable>(
  table: T,
  id: string,
): Promise<void> {
  await updateRow(table, id, {
    deleted_at: null,
  } as Partial<TableRowMap[T]>);
}

/** True for rows the UI should show: not tombstoned. */
export function isLive<T extends { deleted_at: string | null }>(row: T): boolean {
  return row.deleted_at === null;
}

/** Filter helper for the many `.filter(isLive)` call sites. */
export function live<T extends { deleted_at: string | null }>(rows: T[]): T[] {
  return rows.filter(isLive);
}
