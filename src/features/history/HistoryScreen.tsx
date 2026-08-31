import { useMemo, useState } from "react";
import { useUserId } from "@/features/auth/AuthProvider";
import {
  totalsFor,
  useAllCategories,
  useCategoryMap,
  useMonthTransactions,
} from "@/data/queries";
import type { Local, Transaction } from "@/data/types";
import { PixelPanel } from "@/components/PixelPanel";
import { PixelIconButton } from "@/components/PixelButton";
import { PixelIcon } from "@/components/PixelIcon";
import { PixelInput, PixelSelect } from "@/components/PixelField";
import { TransactionRow } from "@/components/TransactionRow";
import { EmptyState } from "@/components/EmptyState";
import { EditTransactionSheet } from "./EditTransactionSheet";
import { formatDayFull, formatMonthLong, monthKey, shiftMonth } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cleanNote } from "@/lib/notes";

type KindFilter = "all" | "expense" | "income";

export function HistoryScreen() {
  const userId = useUserId();
  const currentMonth = monthKey(new Date());

  const [month, setMonth] = useState(currentMonth);
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Local<Transaction> | null>(null);

  const transactions = useMonthTransactions(userId, month);
  const categoryMap = useCategoryMap(userId);
  const categories = useAllCategories(userId);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (kindFilter !== "all" && t.kind !== kindFilter) return false;
      if (categoryFilter && t.category_id !== categoryFilter) return false;
      if (!q) return true;
      const name = t.category_id
        ? (categoryMap.get(t.category_id)?.name ?? "")
        : "uncategorised";
      return (
        cleanNote(t.note).toLowerCase().includes(q) || name.toLowerCase().includes(q)
      );
    });
  }, [transactions, kindFilter, categoryFilter, search, categoryMap]);

  // Group by day so the list has structure instead of being 60 identical rows.
  const groups = useMemo(() => {
    const map = new Map<string, Local<Transaction>[]>();
    for (const t of filtered) {
      const list = map.get(t.occurred_on);
      if (list) list.push(t);
      else map.set(t.occurred_on, [t]);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  const totals = useMemo(() => totalsFor(filtered), [filtered]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <PixelIconButton
          onClick={() => setMonth(shiftMonth(month, -1))}
          aria-label="Previous month"
        >
          <PixelIcon name="chevronLeft" size={12} />
        </PixelIconButton>
        <button
          type="button"
          onClick={() => setMonth(currentMonth)}
          className="pp-font-pixel text-[12px] uppercase"
        >
          {formatMonthLong(month)}
        </button>
        <PixelIconButton
          onClick={() => setMonth(shiftMonth(month, 1))}
          disabled={month >= currentMonth}
          aria-label="Next month"
        >
          <PixelIcon name="chevronRight" size={12} />
        </PixelIconButton>
      </div>

      {/* Filters ----------------------------------------------------------- */}
      <PixelPanel className="flex flex-col gap-3 p-4">
        <PixelInput
          id="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search notes and categories"
        />
        <div className="grid grid-cols-2 gap-2">
          <PixelSelect
            id="kind-filter"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as KindFilter)}
          >
            <option value="all">All kinds</option>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </PixelSelect>
          <PixelSelect
            id="category-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </PixelSelect>
        </div>
      </PixelPanel>

      {/* Running totals for whatever the filters currently select ---------- */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "Out", value: totals.expense, tone: "text-red" },
          { label: "In", value: totals.income, tone: "text-lime" },
          {
            label: "Net",
            value: totals.net,
            tone: totals.net >= 0 ? "text-lime" : "text-red",
          },
        ].map((stat) => (
          <PixelPanel key={stat.label} flat className="px-2 py-2.5">
            <p className="pp-label text-[8px]">{stat.label}</p>
            <p className={`pp-tnum mt-1 font-mono text-[11px] font-bold ${stat.tone}`}>
              {formatMoney(Math.abs(stat.value))}
            </p>
          </PixelPanel>
        ))}
      </div>

      {/* List -------------------------------------------------------------- */}
      {groups.length === 0 ? (
        <PixelPanel>
          <EmptyState
            icon="search"
            title="Nothing here"
            hint={
              transactions.length === 0
                ? "No transactions in this month yet."
                : "No transactions match these filters."
            }
          />
        </PixelPanel>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map(([day, rows]) => {
            const dayTotal = rows
              .filter((r) => r.kind === "expense")
              .reduce((sum, r) => sum + r.amount, 0);

            return (
              <PixelPanel key={day}>
                <div className="flex items-center justify-between border-b-2 border-line px-3 py-2">
                  <span className="pp-label">{formatDayFull(day)}</span>
                  <span className="pp-tnum pp-label text-[9px]">
                    {formatMoney(dayTotal)}
                  </span>
                </div>
                {rows.map((t) => (
                  <TransactionRow
                    key={t.id}
                    transaction={t}
                    showDate={false}
                    category={t.category_id ? categoryMap.get(t.category_id) : undefined}
                    onPress={() => setEditing(t)}
                  />
                ))}
              </PixelPanel>
            );
          })}
        </div>
      )}

      <EditTransactionSheet
        transaction={editing}
        categories={categories}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}
