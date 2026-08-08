import { motion } from "framer-motion";
import { cn } from "@/lib/cn";
import { STEP_3 } from "@/lib/motion";

/**
 * Charts drawn on a discrete cell grid.
 *
 * A normal chart library maps a value to a continuous pixel height. Here every
 * value is quantised to a whole number of cells first, so bars are always made
 * of identical squares and nothing lands on a half pixel. That quantisation is
 * the entire aesthetic — and it introduces a real problem worth solving
 * properly: naive rounding makes the parts stop summing to the whole. A 3-way
 * split of 10 cells rounds to 3+3+3=9 and leaves a gap. `allocateCells` below
 * uses largest-remainder apportionment so the cells always add up exactly.
 */

/**
 * Distribute `total` whole cells across `weights` proportionally, guaranteeing
 * the result sums to exactly `total`. Same algorithm used to apportion seats:
 * floor everything, then hand out the remaining cells to the largest fractional
 * remainders.
 */
export function allocateCells(weights: number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total <= 0) return weights.map(() => 0);

  const exact = weights.map((w) => (w / sum) * total);
  const base = exact.map(Math.floor);
  let remaining = total - base.reduce((a, b) => a + b, 0);

  const order = exact
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);

  for (let k = 0; k < order.length && remaining > 0; k++) {
    // Never award a cell to a zero-weight series — it would draw a segment for
    // a category with no spending.
    if (weights[order[k].i] > 0) {
      base[order[k].i]++;
      remaining--;
    }
  }

  return base;
}

/* -------------------------------------------------------------------------- */
/* Vertical bar chart                                                          */
/* -------------------------------------------------------------------------- */

export interface BarDatum {
  label: string;
  value: number;
  color?: string;
  /** Renders the bar hollow — used for the current, incomplete month. */
  muted?: boolean;
}

export function PixelBarChart({
  data,
  rows = 8,
  className,
  highlightIndex,
  onSelect,
}: {
  data: BarDatum[];
  /** Vertical resolution in cells. More rows = finer, less chunky. */
  rows?: number;
  className?: string;
  highlightIndex?: number;
  onSelect?: (index: number) => void;
}) {
  const max = Math.max(...data.map((d) => d.value), 0);

  return (
    <div className={cn("flex items-end justify-between gap-1", className)}>
      {data.map((d, i) => {
        // Ceil, not round: any non-zero spend must show at least one cell,
        // otherwise a small month reads as "nothing happened".
        const filled =
          max > 0 && d.value > 0 ? Math.max(1, Math.ceil((d.value / max) * rows)) : 0;
        const active = highlightIndex === i;

        return (
          <button
            key={`${d.label}-${i}`}
            type="button"
            onClick={onSelect ? () => onSelect(i) : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-1",
              onSelect ? "cursor-pointer" : "cursor-default",
            )}
            aria-label={`${d.label}: ${d.value}`}
          >
            <div className="flex w-full flex-col-reverse gap-[2px]">
              {Array.from({ length: rows }, (_, r) => {
                const on = r < filled;
                return (
                  <motion.div
                    key={r}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.2, delay: r * 0.012, ease: STEP_3 }}
                    className="h-2 w-full"
                    style={{
                      backgroundColor: on
                        ? d.muted
                          ? "transparent"
                          : (d.color ?? "var(--color-lime)")
                        : "var(--color-surface-2)",
                      boxShadow:
                        on && d.muted
                          ? `inset 0 0 0 2px ${d.color ?? "var(--color-lime)"}`
                          : undefined,
                    }}
                  />
                );
              })}
            </div>
            <span
              className={cn(
                "pp-label text-[8px]",
                active ? "text-ink" : "text-dimmer",
              )}
            >
              {d.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Horizontal stacked bar                                                      */
/* -------------------------------------------------------------------------- */

export interface StackDatum {
  label: string;
  value: number;
  color: string;
}

export function PixelStackedBar({
  data,
  cells = 24,
  className,
}: {
  data: StackDatum[];
  cells?: number;
  className?: string;
}) {
  const alloc = allocateCells(
    data.map((d) => d.value),
    cells,
  );
  const total = alloc.reduce((a, b) => a + b, 0);

  return (
    <div className={cn("flex gap-[2px]", className)}>
      {total === 0
        ? Array.from({ length: cells }, (_, i) => (
            <div key={i} className="h-4 flex-1 bg-surface-2" />
          ))
        : data.flatMap((d, i) =>
            Array.from({ length: alloc[i] }, (_, k) => (
              <motion.div
                key={`${d.label}-${k}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.18, ease: STEP_3 }}
                className="h-4 flex-1"
                style={{ backgroundColor: d.color }}
                title={d.label}
              />
            )),
          )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Segmented progress meter                                                    */
/* -------------------------------------------------------------------------- */

export function PixelMeter({
  percent,
  cells = 20,
  color = "var(--color-lime)",
  className,
}: {
  percent: number;
  cells?: number;
  color?: string;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  // Floor, so a meter only shows "full" at a genuine 100%.
  const filled =
    clamped >= 100 ? cells : Math.min(cells - 1, Math.floor((clamped / 100) * cells));

  return (
    <div
      className={cn("flex gap-[2px]", className)}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {Array.from({ length: cells }, (_, i) => (
        <div
          key={i}
          className="h-3 flex-1"
          style={{ backgroundColor: i < filled ? color : "var(--color-surface-2)" }}
        />
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Sparkline                                                                   */
/* -------------------------------------------------------------------------- */

export function PixelSparkline({
  values,
  rows = 5,
  color = "var(--color-lime)",
  className,
}: {
  values: number[];
  rows?: number;
  color?: string;
  className?: string;
}) {
  const max = Math.max(...values, 0);

  return (
    <div className={cn("flex items-end gap-[2px]", className)}>
      {values.map((v, i) => {
        const filled = max > 0 && v > 0 ? Math.max(1, Math.ceil((v / max) * rows)) : 0;
        return (
          <div key={i} className="flex flex-col-reverse gap-[1px]">
            {Array.from({ length: rows }, (_, r) => (
              <div
                key={r}
                className="h-[3px] w-[3px]"
                style={{
                  backgroundColor: r < filled ? color : "var(--color-surface-2)",
                }}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}
