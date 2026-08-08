import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useUserId } from "@/features/auth/AuthProvider";
import { useAllCategories } from "@/data/queries";
import { deleteRow, insertRow, updateRow } from "@/data/repo";
import type { Category, Kind, Local } from "@/data/types";
import { PixelPanel } from "@/components/PixelPanel";
import { PixelButton } from "@/components/PixelButton";
import { PixelSheet } from "@/components/PixelSheet";
import { PixelInput, PixelToggle } from "@/components/PixelField";
import {
  CATEGORY_ICON_NAMES,
  PixelIcon,
  iconOrFallback,
} from "@/components/PixelIcon";
import { useToast } from "@/components/PixelToast";
import { db } from "@/data/db";
import { cn } from "@/lib/cn";

const PALETTE = [
  "#5BF08F",
  "#FFB000",
  "#FF5B5B",
  "#56B6FF",
  "#B48CFF",
  "#FF7AC6",
  "#FFD479",
  "#8590A3",
];

export function CategoriesScreen() {
  const userId = useUserId();
  const toast = useToast();
  const categories = useAllCategories(userId);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Local<Category> | null>(null);

  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>("expense");
  const [icon, setIcon] = useState("tag");
  const [color, setColor] = useState(PALETTE[0]);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setKind(editing.kind);
      setIcon(editing.icon);
      setColor(editing.color);
    } else {
      setName("");
      setKind("expense");
      setIcon("tag");
      setColor(PALETTE[0]);
    }
  }, [open, editing]);

  async function save() {
    if (!name.trim()) return;
    if (editing) {
      await updateRow("categories", editing.id, {
        name: name.trim(),
        kind,
        icon,
        color,
      });
    } else {
      await insertRow("categories", userId, {
        name: name.trim(),
        kind,
        icon,
        color,
        sort_order: categories.length,
        is_archived: false,
      });
    }
    setOpen(false);
    setEditing(null);
  }

  /**
   * Deleting a category would orphan its transactions — the FK is
   * `on delete set null`, so they'd silently become "Uncategorised" and the
   * history would lose meaning. So a category still in use is archived
   * (hidden from pickers, kept for display) rather than deleted.
   */
  async function removeOrArchive(category: Local<Category>) {
    const inUse = await db.transactions
      .where("category_id")
      .equals(category.id)
      .count();

    if (inUse > 0) {
      await updateRow("categories", category.id, { is_archived: true });
      toast.show(`Archived — ${inUse} transaction${inUse === 1 ? "" : "s"} still use it.`, {
        tone: "info",
      });
    } else {
      await deleteRow("categories", category.id);
      toast.show("Deleted.", { tone: "info" });
    }

    setOpen(false);
    setEditing(null);
  }

  const expense = categories.filter((c) => c.kind === "expense");
  const income = categories.filter((c) => c.kind === "income");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link to="/settings" className="pp-label text-[9px] text-lime">
          ← Back
        </Link>
        <h1 className="pp-font-pixel text-[12px] uppercase">Categories</h1>
      </div>

      <PixelButton
        full
        size="lg"
        icon={<PixelIcon name="plus" size={12} />}
        onClick={() => {
          setEditing(null);
          setOpen(true);
        }}
      >
        New category
      </PixelButton>

      {[
        { title: "Expense", rows: expense },
        { title: "Income", rows: income },
      ].map((group) => (
        <PixelPanel key={group.title}>
          <div className="border-b-2 border-line px-3 py-2">
            <span className="pp-label">{group.title}</span>
          </div>
          {group.rows.length === 0 ? (
            <p className="px-3 py-4 font-mono text-[12px] text-dimmer">None yet.</p>
          ) : (
            group.rows.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setEditing(c);
                  setOpen(true);
                }}
                className="flex w-full items-center gap-3 border-b-2 border-line px-3 py-2.5 text-left last:border-b-0 active:bg-surface-2"
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center border-2"
                  style={{ borderColor: c.color, color: c.color }}
                >
                  <PixelIcon name={iconOrFallback(c.icon)} size={14} />
                </span>
                <span className="min-w-0 flex-1 truncate font-mono text-[13px]">
                  {c.name}
                </span>
                {c.is_archived ? (
                  <span className="pp-label text-[8px] text-amber">Archived</span>
                ) : null}
                <PixelIcon name="pencil" size={12} color="var(--color-dimmer)" />
              </button>
            ))
          )}
        </PixelPanel>
      ))}

      <PixelSheet
        open={open}
        onClose={() => {
          setOpen(false);
          setEditing(null);
        }}
        title={editing ? "Edit category" : "New category"}
        footer={
          <div className="flex gap-2">
            {editing ? (
              <PixelButton
                variant="danger"
                onClick={() => void removeOrArchive(editing)}
                icon={<PixelIcon name="trash" size={12} />}
              >
                Remove
              </PixelButton>
            ) : null}
            <PixelButton
              className="flex-1"
              disabled={!name.trim()}
              onClick={() => void save()}
            >
              Save
            </PixelButton>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <PixelInput
            id="cat-name"
            label="Name"
            value={name}
            maxLength={30}
            onChange={(e) => setName(e.target.value)}
            placeholder="Groceries"
          />

          <PixelToggle
            value={kind}
            onChange={setKind}
            options={[
              { value: "expense", label: "Expense", color: "var(--color-red)" },
              { value: "income", label: "Income", color: "var(--color-lime)" },
            ]}
          />

          <div>
            <p className="pp-label mb-2">Colour</p>
            <div className="flex flex-wrap gap-2">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={c}
                  className={cn(
                    "h-9 w-9 border-2",
                    color === c ? "border-ink" : "border-line",
                  )}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div>
            <p className="pp-label mb-2">Icon</p>
            <div className="grid grid-cols-6 gap-2">
              {CATEGORY_ICON_NAMES.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setIcon(n)}
                  aria-label={n}
                  className={cn(
                    "flex h-11 items-center justify-center border-2",
                    icon === n ? "bg-surface-2" : "border-line",
                  )}
                  style={icon === n ? { borderColor: color } : undefined}
                >
                  <PixelIcon
                    name={n}
                    size={18}
                    color={icon === n ? color : "var(--color-dim)"}
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      </PixelSheet>
    </div>
  );
}
