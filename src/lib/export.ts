import { db } from "@/data/db";
import { live } from "@/data/repo";
import type { Category, Transaction } from "@/data/types";

/**
 * Data export. Your money data should never be trapped in someone's IndexedDB,
 * and this app has no server-side export to fall back on.
 */

/** RFC 4180: quote everything, double any embedded quotes. */
function csvCell(value: unknown): string {
  const s = value == null ? "" : String(value);
  return `"${s.replace(/"/g, '""')}"`;
}

function download(filename: string, mime: string, content: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function exportTransactionsCsv(userId: string): Promise<number> {
  const [rawTransactions, rawCategories] = await Promise.all([
    db.transactions.where("user_id").equals(userId).toArray(),
    db.categories.where("user_id").equals(userId).toArray(),
  ]);

  const transactions = live(rawTransactions as Transaction[]).sort((a, b) =>
    a.occurred_on.localeCompare(b.occurred_on),
  );
  const categories = new Map(
    (rawCategories as Category[]).map((c) => [c.id, c.name]),
  );

  const header = ["Date", "Kind", "Category", "Amount", "Note", "Recurring"];
  const lines = [header.map(csvCell).join(",")];

  for (const t of transactions) {
    lines.push(
      [
        t.occurred_on,
        t.kind,
        t.category_id ? (categories.get(t.category_id) ?? "") : "",
        t.amount.toFixed(2),
        t.note ?? "",
        t.recurring_rule_id ? "yes" : "no",
      ]
        .map(csvCell)
        .join(","),
    );
  }

  // BOM so Excel opens the ₹ symbol and non-ASCII notes as UTF-8.
  download(
    `pixelpaisa-transactions-${stamp()}.csv`,
    "text/csv;charset=utf-8",
    `﻿${lines.join("\r\n")}`,
  );

  return transactions.length;
}

/** Everything, including soft-deleted rows — this is a backup, not a report. */
export async function exportEverythingJson(userId: string): Promise<void> {
  const [categories, transactions, recurring, savings, contributions] =
    await Promise.all([
      db.categories.where("user_id").equals(userId).toArray(),
      db.transactions.where("user_id").equals(userId).toArray(),
      db.recurring_rules.where("user_id").equals(userId).toArray(),
      db.savings_accounts.where("user_id").equals(userId).toArray(),
      db.savings_contributions.where("user_id").equals(userId).toArray(),
    ]);

  const strip = <T extends { _dirty?: unknown }>(rows: T[]) =>
    rows.map(({ _dirty: _omit, ...rest }) => {
      void _omit;
      return rest;
    });

  const payload = {
    app: "pixelpaisa",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    userId,
    categories: strip(categories),
    transactions: strip(transactions),
    recurring_rules: strip(recurring),
    savings_accounts: strip(savings),
    savings_contributions: strip(contributions),
  };

  download(
    `pixelpaisa-backup-${stamp()}.json`,
    "application/json",
    JSON.stringify(payload, null, 2),
  );
}
