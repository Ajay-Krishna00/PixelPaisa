import type { Category, Local, Transaction } from "@/data/types";
import { PixelIcon, iconOrFallback } from "./PixelIcon";
import { formatMoney } from "@/lib/money";
import { formatRelativeDay } from "@/lib/dates";
import { cleanNote } from "@/lib/notes";
import { cn } from "@/lib/cn";

/**
 * One transaction line. Income is lime and prefixed +, expense is plain ink
 * and prefixed −, so the sign and the colour agree — colour alone would fail
 * for the ~8% of men with red/green colour deficiency.
 */
export function TransactionRow({
  transaction,
  category,
  onPress,
  showDate = true,
}: {
  transaction: Local<Transaction>;
  category?: Category;
  onPress?: () => void;
  showDate?: boolean;
}) {
  const isIncome = transaction.kind === "income";
  const color = category?.color ?? "#8590A3";
  const note = cleanNote(transaction.note);

  return (
    <button
      type="button"
      onClick={onPress}
      className="flex w-full items-center gap-3 border-b-2 border-line px-3 py-3 text-left last:border-b-0 active:bg-surface-2"
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center border-2"
        style={{ borderColor: color, color }}
      >
        <PixelIcon name={iconOrFallback(category?.icon)} size={16} />
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate font-mono text-[13px] text-ink">
          {category?.name ?? "Uncategorised"}
        </span>
        <span className="block truncate font-mono text-[11px] text-dimmer">
          {note
            ? note
            : showDate
              ? formatRelativeDay(transaction.occurred_on)
              : "—"}
          {transaction.recurring_rule_id ? " · AUTO" : ""}
        </span>
      </span>

      <span className="flex shrink-0 flex-col items-end">
        <span
          className={cn(
            "pp-tnum font-mono text-[13px] font-bold",
            isIncome ? "text-lime" : "text-ink",
          )}
        >
          {isIncome ? "+" : "−"}
          {formatMoney(transaction.amount)}
        </span>
        {showDate && note ? (
          <span className="pp-label text-[8px]">
            {formatRelativeDay(transaction.occurred_on)}
          </span>
        ) : null}
      </span>
    </button>
  );
}
