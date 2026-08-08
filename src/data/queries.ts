import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import { live } from "./repo";
import type {
  Category,
  Kind,
  Local,
  SavingsAccount,
  SavingsContribution,
  Transaction,
} from "./types";
import { monthBounds, recentMonthKeys } from "@/lib/dates";
import { round2 } from "@/lib/money";

/**
 * Read side of the data layer: `useLiveQuery` over Dexie.
 *
 * Nothing here touches the network. Dexie notifies these hooks whenever the
 * underlying table changes — including changes written by the sync engine —
 * so a pull from another device re-renders the open screen with no
 * subscription plumbing, no cache invalidation and no state library.
 */

export function useCategories(userId: string | null) {
  return useLiveQuery(
    async () => {
      if (!userId) return [];
      const rows = await db.categories.where("user_id").equals(userId).toArray();
      return live(rows)
        .filter((c) => !c.is_archived)
        .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    },
    [userId],
    [] as Local<Category>[],
  );
}

export function useAllCategories(userId: string | null) {
  return useLiveQuery(
    async () => {
      if (!userId) return [];
      const rows = await db.categories.where("user_id").equals(userId).toArray();
      return live(rows).sort(
        (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
      );
    },
    [userId],
    [] as Local<Category>[],
  );
}

/** Lookup map for rendering category name/colour/icon on transaction rows. */
export function useCategoryMap(userId: string | null) {
  const categories = useAllCategories(userId);
  const map = new Map<string, Local<Category>>();
  for (const c of categories) map.set(c.id, c);
  return map;
}

export function useMonthTransactions(userId: string | null, monthKeyStr: string) {
  return useLiveQuery(
    async () => {
      if (!userId) return [];
      const { from, to } = monthBounds(monthKeyStr);
      const rows = await db.transactions
        .where("[user_id+occurred_on]")
        .between([userId, from], [userId, to], true, true)
        .toArray();
      return live(rows).sort(
        (a, b) =>
          b.occurred_on.localeCompare(a.occurred_on) ||
          b.created_at.localeCompare(a.created_at),
      );
    },
    [userId, monthKeyStr],
    [] as Local<Transaction>[],
  );
}

export function useAllTransactions(userId: string | null) {
  return useLiveQuery(
    async () => {
      if (!userId) return [];
      const rows = await db.transactions.where("user_id").equals(userId).toArray();
      return live(rows).sort(
        (a, b) =>
          b.occurred_on.localeCompare(a.occurred_on) ||
          b.created_at.localeCompare(a.created_at),
      );
    },
    [userId],
    [] as Local<Transaction>[],
  );
}

export function useRecurringRules(userId: string | null) {
  return useLiveQuery(
    async () => {
      if (!userId) return [];
      const rows = await db.recurring_rules.where("user_id").equals(userId).toArray();
      return live(rows).sort((a, b) => a.next_run_on.localeCompare(b.next_run_on));
    },
    [userId],
    [],
  );
}

export function useSavingsAccounts(userId: string | null) {
  return useLiveQuery(
    async () => {
      if (!userId) return [];
      const rows = await db.savings_accounts.where("user_id").equals(userId).toArray();
      return live(rows).sort(
        (a, b) =>
          Number(b.is_active) - Number(a.is_active) ||
          a.created_at.localeCompare(b.created_at),
      );
    },
    [userId],
    [] as Local<SavingsAccount>[],
  );
}

export function useSavingsContributions(userId: string | null) {
  return useLiveQuery(
    async () => {
      if (!userId) return [];
      const rows = await db.savings_contributions
        .where("user_id")
        .equals(userId)
        .toArray();
      return live(rows);
    },
    [userId],
    [] as Local<SavingsContribution>[],
  );
}

/** account_id -> total contributed, for the savings cards. */
export function useContributionTotals(userId: string | null): Map<string, number> {
  const rows = useSavingsContributions(userId);
  const totals = new Map<string, number>();
  for (const r of rows) {
    totals.set(r.savings_account_id, round2((totals.get(r.savings_account_id) ?? 0) + r.amount));
  }
  return totals;
}

/* -------------------------------------------------------------------------- */
/* Derived aggregates                                                          */
/* -------------------------------------------------------------------------- */

export interface MonthTotals {
  expense: number;
  income: number;
  net: number;
  count: number;
}

export function totalsFor(transactions: Transaction[]): MonthTotals {
  let expense = 0;
  let income = 0;
  for (const t of transactions) {
    if (t.kind === "expense") expense += t.amount;
    else income += t.amount;
  }
  return {
    expense: round2(expense),
    income: round2(income),
    net: round2(income - expense),
    count: transactions.length,
  };
}

export interface CategoryTotal {
  categoryId: string | null;
  name: string;
  color: string;
  icon: string;
  total: number;
  count: number;
}

/** Per-category totals for one kind, largest first. */
export function categoryTotals(
  transactions: Transaction[],
  categories: Map<string, Category>,
  kind: Kind,
): CategoryTotal[] {
  const buckets = new Map<string, CategoryTotal>();

  for (const t of transactions) {
    if (t.kind !== kind) continue;
    const key = t.category_id ?? "__none__";
    const cat = t.category_id ? categories.get(t.category_id) : undefined;

    const existing = buckets.get(key);
    if (existing) {
      existing.total = round2(existing.total + t.amount);
      existing.count++;
    } else {
      buckets.set(key, {
        categoryId: t.category_id,
        name: cat?.name ?? "Uncategorised",
        color: cat?.color ?? "#8590A3",
        icon: cat?.icon ?? "tag",
        total: round2(t.amount),
        count: 1,
      });
    }
  }

  return [...buckets.values()].sort((a, b) => b.total - a.total);
}

/** Expense totals for the last `count` months, oldest first — the trend chart. */
export function useMonthlyTrend(
  userId: string | null,
  endMonthKey: string,
  count = 6,
): { monthKey: string; expense: number; income: number }[] {
  const keys = recentMonthKeys(endMonthKey, count);

  return (
    useLiveQuery(
      async () => {
        if (!userId) return keys.map((k) => ({ monthKey: k, expense: 0, income: 0 }));

        const from = monthBounds(keys[0]).from;
        const to = monthBounds(keys[keys.length - 1]).to;

        const rows = await db.transactions
          .where("[user_id+occurred_on]")
          .between([userId, from], [userId, to], true, true)
          .toArray();

        const byMonth = new Map(keys.map((k) => [k, { expense: 0, income: 0 }]));
        for (const t of live(rows)) {
          const bucket = byMonth.get(t.occurred_on.slice(0, 7));
          if (!bucket) continue;
          if (t.kind === "expense") bucket.expense += t.amount;
          else bucket.income += t.amount;
        }

        return keys.map((k) => ({
          monthKey: k,
          expense: round2(byMonth.get(k)!.expense),
          income: round2(byMonth.get(k)!.income),
        }));
      },
      [userId, endMonthKey, count],
      keys.map((k) => ({ monthKey: k, expense: 0, income: 0 })),
    ) ?? []
  );
}
