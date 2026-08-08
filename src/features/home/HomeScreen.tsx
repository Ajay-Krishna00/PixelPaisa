import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useUserId } from "@/features/auth/AuthProvider";
import {
  categoryTotals,
  totalsFor,
  useAllCategories,
  useCategoryMap,
  useMonthTransactions,
  useMonthlyTrend,
} from "@/data/queries";
import type { Local, Transaction } from "@/data/types";
import { EditTransactionSheet } from "@/features/history/EditTransactionSheet";
import { PixelPanel, PixelPanelHeader } from "@/components/PixelPanel";
import { PixelBarChart, PixelStackedBar } from "@/components/PixelChart";
import { PixelIcon, iconOrFallback } from "@/components/PixelIcon";
import { PixelIconButton } from "@/components/PixelButton";
import { TransactionRow } from "@/components/TransactionRow";
import { EmptyState } from "@/components/EmptyState";
import { formatMoney, formatMoneyShort, percentOf } from "@/lib/money";
import { formatMonthLong, monthKey, shiftMonth } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { STEP_4 } from "@/lib/motion";

export function HomeScreen() {
  const userId = useUserId();
  const currentMonth = monthKey(new Date());
  const [month, setMonth] = useState(currentMonth);
  const [editing, setEditing] = useState<Local<Transaction> | null>(null);

  const transactions = useMonthTransactions(userId, month);
  const categories = useCategoryMap(userId);
  const categoryList = useAllCategories(userId);
  const trend = useMonthlyTrend(userId, month, 6);

  const totals = useMemo(() => totalsFor(transactions), [transactions]);
  const byCategory = useMemo(
    () => categoryTotals(transactions, categories, "expense"),
    [transactions, categories],
  );

  const previousExpense = trend.length >= 2 ? trend[trend.length - 2].expense : 0;
  const delta =
    previousExpense > 0
      ? ((totals.expense - previousExpense) / previousExpense) * 100
      : null;

  const isCurrentMonth = month === currentMonth;
  const isFuture = month > currentMonth;

  return (
    <div className="flex flex-col gap-4">
      {/* Month switcher ---------------------------------------------------- */}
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
          disabled={isFuture}
          aria-label="Next month"
        >
          <PixelIcon name="chevronRight" size={12} />
        </PixelIconButton>
      </div>

      {/* Hero -------------------------------------------------------------- */}
      <PixelPanel className="p-4">
        <p className="pp-label">Spent</p>
        <motion.p
          key={`${month}-${totals.expense}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2, ease: STEP_4 }}
          className="pp-font-pixel pp-tnum mt-2 text-[24px] break-all text-ink"
        >
          {formatMoneyShort(totals.expense)}
        </motion.p>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          {delta !== null ? (
            <span
              className={cn(
                "flex items-center gap-1 font-mono text-[11px]",
                delta > 0 ? "text-red" : "text-lime",
              )}
            >
              <PixelIcon name={delta > 0 ? "arrowUp" : "arrowDown"} size={10} />
              {Math.abs(delta).toFixed(0)}% vs last month
            </span>
          ) : (
            <span className="font-mono text-[11px] text-dimmer">
              No prior month to compare
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border-t-2 border-line pt-3">
          <div>
            <p className="pp-label">Income</p>
            <p className="pp-tnum mt-1 font-mono text-[13px] font-bold text-lime">
              {formatMoney(totals.income)}
            </p>
          </div>
          <div>
            <p className="pp-label">Net</p>
            <p
              className={cn(
                "pp-tnum mt-1 font-mono text-[13px] font-bold",
                totals.net >= 0 ? "text-lime" : "text-red",
              )}
            >
              {totals.net >= 0 ? "+" : "−"}
              {formatMoney(Math.abs(totals.net))}
            </p>
          </div>
        </div>
      </PixelPanel>

      {/* Trend ------------------------------------------------------------- */}
      <PixelPanel>
        <PixelPanelHeader>6-month spend</PixelPanelHeader>
        <div className="p-4">
          <PixelBarChart
            rows={8}
            highlightIndex={trend.length - 1}
            data={trend.map((t, i) => ({
              label: formatMonthLong(t.monthKey).slice(0, 3),
              value: t.expense,
              color: "var(--color-lime)",
              // The current month is still accumulating — draw it hollow so it
              // isn't read as a completed month that happens to be low.
              muted: i === trend.length - 1 && isCurrentMonth,
            }))}
            onSelect={(i) => setMonth(trend[i].monthKey)}
          />
        </div>
      </PixelPanel>

      {/* Breakdown --------------------------------------------------------- */}
      <PixelPanel>
        <PixelPanelHeader
          right={
            <span className="pp-label text-[9px]">{byCategory.length} cats</span>
          }
        >
          Breakdown
        </PixelPanelHeader>

        {byCategory.length === 0 ? (
          <EmptyState
            icon="chart"
            title="Nothing logged"
            hint="Add an expense and the breakdown appears here."
          />
        ) : (
          <div className="p-4">
            <PixelStackedBar
              cells={24}
              data={byCategory.map((c) => ({
                label: c.name,
                value: c.total,
                color: c.color,
              }))}
            />

            <ul className="mt-4 flex flex-col gap-2.5">
              {byCategory.map((c) => (
                <li
                  key={c.categoryId ?? "none"}
                  className="flex items-center gap-2.5"
                >
                  <span
                    aria-hidden
                    className="h-3 w-3 shrink-0"
                    style={{ backgroundColor: c.color }}
                  />
                  <PixelIcon
                    name={iconOrFallback(c.icon)}
                    size={12}
                    color="var(--color-dim)"
                  />
                  <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
                    {c.name}
                  </span>
                  <span className="pp-tnum shrink-0 font-mono text-[12px]">
                    {formatMoney(c.total)}
                  </span>
                  <span className="pp-tnum w-9 shrink-0 text-right font-mono text-[11px] text-dimmer">
                    {percentOf(c.total, totals.expense).toFixed(0)}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </PixelPanel>

      {/* Recent ------------------------------------------------------------ */}
      <PixelPanel>
        <PixelPanelHeader
          right={
            <Link to="/history" className="pp-label text-[9px] text-lime">
              All →
            </Link>
          }
        >
          Recent
        </PixelPanelHeader>

        {transactions.length === 0 ? (
          <EmptyState
            icon="list"
            title="No transactions"
            hint="Tap ADD to log your first one. It works offline."
          />
        ) : (
          <div>
            {transactions.slice(0, 6).map((t) => (
              <TransactionRow
                key={t.id}
                transaction={t}
                category={t.category_id ? categories.get(t.category_id) : undefined}
                onPress={() => setEditing(t)}
              />
            ))}
          </div>
        )}
      </PixelPanel>

      <EditTransactionSheet
        transaction={editing}
        categories={categoryList}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}
