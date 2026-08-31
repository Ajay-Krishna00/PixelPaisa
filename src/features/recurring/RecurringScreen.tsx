import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useUserId } from "@/features/auth/AuthProvider";
import { useCategories, useRecurringRules } from "@/data/queries";
import { deleteRow, insertRow, updateRow } from "@/data/repo";
import { describeSchedule, materialiseRecurring } from "@/data/recurring";
import type { Frequency, Kind, Local, RecurringRule } from "@/data/types";
import { PixelPanel, PixelPanelHeader } from "@/components/PixelPanel";
import { PixelButton, PixelIconButton } from "@/components/PixelButton";
import { PixelSheet } from "@/components/PixelSheet";
import { PixelInput, PixelSelect, PixelToggle } from "@/components/PixelField";
import { PixelIcon } from "@/components/PixelIcon";
import { EmptyState } from "@/components/EmptyState";
import { useToast } from "@/components/PixelToast";
import { formatDayShort, today } from "@/lib/dates";
import { formatMoney, parseAmount } from "@/lib/money";
import { cleanNote } from "@/lib/notes";
import { cn } from "@/lib/cn";

export function RecurringScreen() {
  const userId = useUserId();
  const toast = useToast();

  const rules = useRecurringRules(userId);
  const categories = useCategories(userId);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Local<RecurringRule> | null>(null);

  const [kind, setKind] = useState<Kind>("expense");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [note, setNote] = useState("");
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [dayOfMonth, setDayOfMonth] = useState("1");
  const [dayOfWeek, setDayOfWeek] = useState("1");
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setKind(editing.kind);
      setAmount(String(editing.amount));
      setCategoryId(editing.category_id ?? "");
      setNote(cleanNote(editing.note));
      setFrequency(editing.frequency);
      setDayOfMonth(String(editing.day_of_month ?? 1));
      setDayOfWeek(String(editing.day_of_week ?? 1));
      setStartDate(editing.start_date);
      setEndDate(editing.end_date ?? "");
    } else {
      setKind("expense");
      setAmount("");
      setCategoryId("");
      setNote("");
      setFrequency("monthly");
      setDayOfMonth(String(new Date().getDate()));
      setDayOfWeek("1");
      setStartDate(today());
      setEndDate("");
    }
  }, [open, editing]);

  const parsed = parseAmount(amount);

  async function save() {
    if (parsed <= 0) return;

    const tagMatch = editing?.note?.match(/\[savings:[^\]]+\]/);
    const trimmed = note.trim();
    const finalNote = trimmed
      ? tagMatch
        ? `${trimmed} ${tagMatch[0]}`
        : trimmed
      : tagMatch
        ? tagMatch[0]
        : null;

    const values = {
      category_id: categoryId || null,
      kind,
      amount: parsed,
      note: finalNote,
      frequency,
      day_of_month: frequency === "weekly" ? null : Number(dayOfMonth) || 1,
      day_of_week: frequency === "weekly" ? Number(dayOfWeek) : null,
      start_date: startDate,
      end_date: endDate || null,
      // A new rule's first run is its start date. On an existing rule we leave
      // next_run_on alone, so editing the amount doesn't silently regenerate
      // occurrences that were already created.
      next_run_on: editing?.next_run_on ?? startDate,
      is_active: editing?.is_active ?? true,
    };

    if (editing) await updateRow("recurring_rules", editing.id, values);
    else await insertRow("recurring_rules", userId, values);

    setOpen(false);
    setEditing(null);

    // Catch up immediately: a rule backdated to last month should produce its
    // transactions now, not on the next app launch.
    const result = await materialiseRecurring(userId);
    toast.show(
      result.created > 0
        ? `Saved. ${result.created} transaction${result.created === 1 ? "" : "s"} generated.`
        : "Saved.",
      { tone: "success" },
    );
  }

  async function toggleActive(rule: Local<RecurringRule>) {
    await updateRow("recurring_rules", rule.id, { is_active: !rule.is_active });
  }

  async function remove(rule: Local<RecurringRule>) {
    await deleteRow("recurring_rules", rule.id);
    setOpen(false);
    setEditing(null);
    toast.show("Rule deleted. Past transactions kept.", { tone: "info" });
  }

  const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link to="/settings" className="pp-label text-[9px] text-lime">
          ← Back
        </Link>
        <h1 className="pp-font-pixel text-[12px] uppercase">Recurring</h1>
      </div>

      <p className="font-mono text-[11px] leading-relaxed text-dimmer">
        Rules generate real transactions when they come due — including for
        months you didn't open the app.
      </p>

      <PixelButton
        full
        size="lg"
        icon={<PixelIcon name="plus" size={12} />}
        onClick={() => {
          setEditing(null);
          setOpen(true);
        }}
      >
        New rule
      </PixelButton>

      {rules.length === 0 ? (
        <PixelPanel>
          <EmptyState
            icon="clock"
            title="No rules"
            hint="Add rent, subscriptions or a monthly salary and they'll log themselves."
          />
        </PixelPanel>
      ) : (
        rules.map((rule) => {
          const category = categories.find((c) => c.id === rule.category_id);
          return (
            <PixelPanel key={rule.id} accent={category?.color ?? "#8590A3"}>
              <PixelPanelHeader
                right={
                  <div className="flex gap-1.5">
                    <PixelIconButton
                      aria-label={rule.is_active ? "Pause" : "Resume"}
                      variant={rule.is_active ? "surface" : "ghost"}
                      onClick={() => void toggleActive(rule)}
                    >
                      <PixelIcon name={rule.is_active ? "check" : "close"} size={10} />
                    </PixelIconButton>
                    <PixelIconButton
                      aria-label="Edit"
                      onClick={() => {
                        setEditing(rule);
                        setOpen(true);
                      }}
                    >
                      <PixelIcon name="pencil" size={10} />
                    </PixelIconButton>
                  </div>
                }
              >
                {describeSchedule(rule)}
              </PixelPanelHeader>

              <div className={cn("px-4 py-3 pl-5", !rule.is_active && "opacity-50")}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-mono text-[13px]">
                    {cleanNote(rule.note) || category?.name || "Uncategorised"}
                  </span>
                  <span
                    className={cn(
                      "pp-tnum shrink-0 font-mono text-[13px] font-bold",
                      rule.kind === "income" ? "text-lime" : "text-ink",
                    )}
                  >
                    {rule.kind === "income" ? "+" : "−"}
                    {formatMoney(rule.amount)}
                  </span>
                </div>
                <p className="pp-label mt-1.5 text-[8px]">
                  {rule.is_active
                    ? `NEXT ${formatDayShort(rule.next_run_on)}`
                    : "PAUSED"}
                  {rule.end_date ? ` · UNTIL ${formatDayShort(rule.end_date)}` : ""}
                </p>
              </div>
            </PixelPanel>
          );
        })
      )}

      <PixelSheet
        open={open}
        onClose={() => {
          setOpen(false);
          setEditing(null);
        }}
        title={editing ? "Edit rule" : "New rule"}
        footer={
          <div className="flex gap-2">
            {editing ? (
              <PixelButton
                variant="danger"
                onClick={() => void remove(editing)}
                icon={<PixelIcon name="trash" size={12} />}
              >
                Delete
              </PixelButton>
            ) : null}
            <PixelButton
              className="flex-1"
              disabled={parsed <= 0}
              onClick={() => void save()}
            >
              Save
            </PixelButton>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <PixelToggle
            value={kind}
            onChange={(next) => {
              setKind(next);
              setCategoryId("");
            }}
            options={[
              { value: "expense", label: "Expense", color: "var(--color-red)" },
              { value: "income", label: "Income", color: "var(--color-lime)" },
            ]}
          />

          <PixelInput
            id="rr-amount"
            label="Amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="12000"
          />

          <PixelSelect
            id="rr-category"
            label="Category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">Uncategorised</option>
            {categories
              .filter((c) => c.kind === kind)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </PixelSelect>

          <PixelInput
            id="rr-note"
            label="Note"
            value={note}
            maxLength={120}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Rent"
          />

          <PixelSelect
            id="rr-frequency"
            label="Frequency"
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as Frequency)}
          >
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </PixelSelect>

          {frequency === "weekly" ? (
            <PixelSelect
              id="rr-dow"
              label="Day of week"
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(e.target.value)}
            >
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </PixelSelect>
          ) : (
            <PixelSelect
              id="rr-dom"
              label="Day of month"
              value={dayOfMonth}
              onChange={(e) => setDayOfMonth(e.target.value)}
            >
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}
                  {d > 28 ? " (or last day)" : ""}
                </option>
              ))}
            </PixelSelect>
          )}

          <PixelInput
            id="rr-start"
            label="Start date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value || today())}
          />

          <PixelInput
            id="rr-end"
            label="End date"
            hint="optional"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>
      </PixelSheet>
    </div>
  );
}
