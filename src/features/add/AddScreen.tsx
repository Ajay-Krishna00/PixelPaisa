import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useUserId } from "@/features/auth/AuthProvider";
import { useCategories } from "@/data/queries";
import { insertRow } from "@/data/repo";
import type { Kind } from "@/data/types";
import { PixelPanel } from "@/components/PixelPanel";
import { PixelButton } from "@/components/PixelButton";
import { PixelInput, PixelToggle } from "@/components/PixelField";
import { PixelIcon, iconOrFallback } from "@/components/PixelIcon";
import { EmptyState } from "@/components/EmptyState";
import { useToast } from "@/components/PixelToast";
import { parseAmount } from "@/lib/money";
import { today } from "@/lib/dates";
import { cn } from "@/lib/cn";

/**
 * The screen that has to be fast. Target: two taps and a number for a routine
 * expense — the category grid remembers nothing clever, it just puts every
 * category on one screen so no scrolling or searching is needed.
 *
 * The keypad is custom rather than `<input type="number">` because the native
 * numeric keyboard on Android covers half the screen, reflows the layout, and
 * differs on every device. This one is always in the same place.
 */

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "DEL"];

export function AddScreen() {
  const userId = useUserId();
  const navigate = useNavigate();
  const toast = useToast();

  const [kind, setKind] = useState<Kind>("expense");
  const [raw, setRaw] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [occurredOn, setOccurredOn] = useState(today());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const allCategories = useCategories(userId);
  const categories = useMemo(
    () => allCategories.filter((c) => c.kind === kind),
    [allCategories, kind],
  );

  const amount = parseAmount(raw);
  const canSave = amount > 0 && !saving;

  function press(key: string) {
    setRaw((prev) => {
      if (key === "DEL") return prev.slice(0, -1);
      if (key === ".") return prev.includes(".") ? prev : prev === "" ? "0." : prev + ".";

      // Cap at two decimals — paise is as fine as this gets.
      const [, decimals] = prev.split(".");
      if (decimals !== undefined && decimals.length >= 2) return prev;
      // Cap the integer part at 9 digits (₹999,999,999) to stop the hero number
      // overflowing its panel.
      if (!prev.includes(".") && prev.replace("-", "").length >= 9) return prev;
      if (prev === "0") return key;
      return prev + key;
    });
  }

  async function save() {
    if (!canSave) return;
    setSaving(true);
    try {
      await insertRow("transactions", userId, {
        category_id: categoryId,
        kind,
        amount,
        note: note.trim() || null,
        occurred_on: occurredOn,
        recurring_rule_id: null,
      });
      toast.show(`${kind === "expense" ? "Expense" : "Income"} saved.`, {
        tone: "success",
      });
      navigate("/");
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Could not save.", {
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PixelToggle
        value={kind}
        onChange={(next) => {
          setKind(next);
          setCategoryId(null);
        }}
        options={[
          { value: "expense", label: "Expense", color: "var(--color-red)" },
          { value: "income", label: "Income", color: "var(--color-lime)" },
        ]}
      />

      {/* Amount ------------------------------------------------------------ */}
      <PixelPanel className="p-4">
        <p className="pp-label">Amount</p>
        <motion.p
          key={raw}
          initial={{ opacity: 0.6 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.08 }}
          className={cn(
            "pp-font-pixel pp-tnum mt-2 text-right text-[26px] break-all",
            amount > 0 ? "text-ink" : "text-dimmer",
          )}
        >
          ₹{raw === "" ? "0" : raw}
        </motion.p>
      </PixelPanel>

      {/* Keypad ------------------------------------------------------------ */}
      <div className="grid grid-cols-3 gap-2">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => press(key)}
            className={cn(
              "pp-font-pixel pp-shadow-sm flex h-14 items-center justify-center border-2 border-line-hi bg-surface-2 text-[14px]",
              "transition-[transform,box-shadow] duration-75 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
              key === "DEL" && "text-amber",
            )}
          >
            {key === "DEL" ? "⌫" : key}
          </button>
        ))}
      </div>

      {/* Category ---------------------------------------------------------- */}
      <PixelPanel className="p-4">
        <p className="pp-label mb-3">Category</p>

        {categories.length === 0 ? (
          <EmptyState
            icon="tag"
            title="No categories"
            hint="Add one in Settings first."
          />
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {categories.map((c) => {
              const active = c.id === categoryId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryId(active ? null : c.id)}
                  className={cn(
                    "flex flex-col items-center gap-1.5 border-2 px-1 py-2.5",
                    active ? "bg-surface-2" : "border-line",
                  )}
                  style={active ? { borderColor: c.color } : undefined}
                >
                  <PixelIcon
                    name={iconOrFallback(c.icon)}
                    size={18}
                    color={active ? c.color : "var(--color-dim)"}
                  />
                  <span
                    className={cn(
                      "w-full truncate text-center font-mono text-[9px]",
                      active ? "text-ink" : "text-dimmer",
                    )}
                  >
                    {c.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </PixelPanel>

      {/* Details ----------------------------------------------------------- */}
      <PixelPanel className="flex flex-col gap-4 p-4">
        <PixelInput
          id="date"
          label="Date"
          type="date"
          value={occurredOn}
          max={today()}
          onChange={(e) => setOccurredOn(e.target.value || today())}
        />
        <PixelInput
          id="note"
          label="Note"
          value={note}
          maxLength={120}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional"
        />
      </PixelPanel>

      <PixelButton
        size="lg"
        full
        disabled={!canSave}
        onClick={() => void save()}
        icon={<PixelIcon name="check" size={12} />}
      >
        {saving ? "Saving..." : "Save"}
      </PixelButton>
    </div>
  );
}
