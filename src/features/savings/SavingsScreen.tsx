import { useMemo, useState } from "react";
import { useUserId } from "@/features/auth/AuthProvider";
import { useCategories, useContributionTotals, useSavingsAccounts } from "@/data/queries";
import type { Local, SavingsAccount } from "@/data/types";
import { PixelPanel, PixelPanelHeader } from "@/components/PixelPanel";
import { PixelButton, PixelIconButton } from "@/components/PixelButton";
import { PixelMeter } from "@/components/PixelChart";
import { PixelIcon } from "@/components/PixelIcon";
import { PixelSheet } from "@/components/PixelSheet";
import { PixelCheckbox, PixelInput, PixelSelect } from "@/components/PixelField";
import { EmptyState } from "@/components/EmptyState";
import { useToast } from "@/components/PixelToast";
import { insertRow } from "@/data/repo";
import { accountSummary } from "@/lib/interest";
import { formatMoney, formatMoneyShort, parseAmount, round2 } from "@/lib/money";
import { today } from "@/lib/dates";
import { SavingsSheet, TYPE_LABEL } from "./SavingsSheet";
import { cn } from "@/lib/cn";

const TYPE_COLOR: Record<string, string> = {
  fd: "var(--color-cyan)",
  rd: "var(--color-violet)",
  sip: "var(--color-pink)",
  goal: "var(--color-amber)",
  savings: "var(--color-lime)",
};

export function SavingsScreen() {
  const userId = useUserId();
  const toast = useToast();

  const accounts = useSavingsAccounts(userId);
  const contributions = useContributionTotals(userId);
  const allCategories = useCategories(userId);

  const expenseCategories = useMemo(
    () => allCategories.filter((c) => c.kind === "expense"),
    [allCategories],
  );

  const [editing, setEditing] = useState<Local<SavingsAccount> | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [contributeTo, setContributeTo] = useState<Local<SavingsAccount> | null>(null);
  const [contributionAmount, setContributionAmount] = useState("");
  const [logAsTransaction, setLogAsTransaction] = useState(true);
  const [contributionCategoryId, setContributionCategoryId] = useState("");

  const summaries = useMemo(
    () =>
      accounts.map((a) => ({
        account: a,
        summary: accountSummary(a, contributions.get(a.id) ?? 0),
      })),
    [accounts, contributions],
  );

  const portfolio = useMemo(() => {
    let invested = 0;
    let current = 0;
    for (const { summary } of summaries) {
      invested += summary.invested;
      current += summary.current;
    }
    return {
      invested: round2(invested),
      current: round2(current),
      gain: round2(current - invested),
    };
  }, [summaries]);

  function openContribution(account: Local<SavingsAccount>) {
    setContributeTo(account);
    setContributionAmount(
      account.monthly_contribution ? String(account.monthly_contribution) : "",
    );
    setLogAsTransaction(true);
    const defaultCat = expenseCategories.find(
      (c) =>
        c.name.toLowerCase().includes("invest") ||
        c.name.toLowerCase().includes("saving"),
    );
    setContributionCategoryId(defaultCat?.id ?? (expenseCategories[0]?.id ?? ""));
  }

  async function saveContribution() {
    if (!contributeTo) return;
    const amount = parseAmount(contributionAmount);
    if (amount <= 0) return;

    await insertRow("savings_contributions", userId, {
      savings_account_id: contributeTo.id,
      amount,
      contributed_on: today(),
      note: null,
    });

    if (logAsTransaction) {
      await insertRow("transactions", userId, {
        category_id: contributionCategoryId || null,
        kind: "expense",
        amount,
        note: `Goal contribution: ${contributeTo.name}`,
        occurred_on: today(),
        recurring_rule_id: null,
      });
    }

    toast.show(
      logAsTransaction
        ? "Contribution & transaction logged."
        : "Contribution logged.",
      { tone: "success" },
    );
    setContributeTo(null);
    setContributionAmount("");
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Portfolio --------------------------------------------------------- */}
      <PixelPanel className="p-4">
        <p className="pp-label">Total saved</p>
        <p className="pp-font-pixel pp-tnum mt-2 text-[22px] break-all text-lime">
          {formatMoneyShort(portfolio.current)}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3 border-t-2 border-line pt-3">
          <div>
            <p className="pp-label">Invested</p>
            <p className="pp-tnum mt-1 font-mono text-[12px]">
              {formatMoney(portfolio.invested)}
            </p>
          </div>
          <div>
            <p className="pp-label">Interest</p>
            <p className="pp-tnum mt-1 font-mono text-[12px] text-lime">
              +{formatMoney(portfolio.gain)}
            </p>
          </div>
        </div>
      </PixelPanel>

      <PixelButton
        full
        size="lg"
        icon={<PixelIcon name="plus" size={12} />}
        onClick={() => {
          setEditing(null);
          setSheetOpen(true);
        }}
      >
        New savings account
      </PixelButton>

      {/* Accounts ---------------------------------------------------------- */}
      {summaries.length === 0 ? (
        <PixelPanel>
          <EmptyState
            icon="bank"
            title="No savings yet"
            hint="Track an FD, RD, SIP or a plain goal. Maturity value is computed from the rate and tenure you enter."
          />
        </PixelPanel>
      ) : (
        summaries.map(({ account, summary }) => {
          const color = TYPE_COLOR[account.type] ?? "var(--color-lime)";
          const isGoalLike = account.type === "goal" || account.type === "savings";

          return (
            <PixelPanel key={account.id} accent={color}>
              <PixelPanelHeader
                right={
                  <div className="flex gap-1.5">
                    {isGoalLike ? (
                      <PixelIconButton
                        aria-label="Log contribution"
                        onClick={() => openContribution(account)}
                      >
                        <PixelIcon name="plus" size={10} />
                      </PixelIconButton>
                    ) : null}
                    <PixelIconButton
                      aria-label="Edit"
                      onClick={() => {
                        setEditing(account);
                        setSheetOpen(true);
                      }}
                    >
                      <PixelIcon name="pencil" size={10} />
                    </PixelIconButton>
                  </div>
                }
              >
                {TYPE_LABEL[account.type]}
              </PixelPanelHeader>

              <div className="px-4 py-4 pl-5">
                <p className="font-mono text-[14px] font-bold text-ink">
                  {account.name}
                </p>
                {account.institution ? (
                  <p className="font-mono text-[11px] text-dimmer">
                    {account.institution}
                  </p>
                ) : null}

                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3">
                  <Stat label="Invested" value={formatMoney(summary.invested)} />
                  <Stat
                    label="Value now"
                    value={formatMoney(summary.current)}
                    tone="text-lime"
                  />
                  {summary.maturity != null ? (
                    <Stat
                      label={isGoalLike ? "Target" : "At maturity"}
                      value={formatMoney(summary.maturity)}
                      tone="text-cyan"
                    />
                  ) : null}
                  {!isGoalLike ? (
                    <Stat
                      label="Interest"
                      value={`+${formatMoney(summary.gain)}`}
                      tone="text-lime"
                    />
                  ) : null}
                </div>

                {account.maturity_date || isGoalLike ? (
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="pp-label text-[8px]">
                        {isGoalLike ? "Progress" : "Tenure"}
                      </span>
                      <span className="pp-label text-[8px]">
                        {summary.isMatured
                          ? "MATURED"
                          : summary.daysToMaturity != null
                            ? `${summary.daysToMaturity} DAYS LEFT`
                            : `${summary.progressPct.toFixed(0)}%`}
                      </span>
                    </div>
                    <PixelMeter percent={summary.progressPct} cells={18} color={color} />
                  </div>
                ) : null}

                {!isGoalLike ? (
                  <p className="pp-label mt-3 text-[8px]">
                    {account.interest_rate}% p.a. · {account.compounding.replace("_", "-")}
                  </p>
                ) : null}
              </div>
            </PixelPanel>
          );
        })
      )}

      <SavingsSheet
        open={sheetOpen}
        account={editing}
        userId={userId}
        onClose={() => {
          setSheetOpen(false);
          setEditing(null);
        }}
      />

      <PixelSheet
        open={contributeTo !== null}
        onClose={() => setContributeTo(null)}
        title="Log contribution"
        footer={
          <PixelButton
            full
            disabled={parseAmount(contributionAmount) <= 0}
            onClick={() => void saveContribution()}
          >
            Save
          </PixelButton>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="font-mono text-[12px] text-dim">{contributeTo?.name}</p>
          <PixelInput
            id="contribution"
            label="Amount"
            inputMode="decimal"
            value={contributionAmount}
            onChange={(e) => setContributionAmount(e.target.value)}
            autoFocus
          />

          <PixelCheckbox
            id="log-as-transaction"
            label="Record in Log & Home"
            hint="Add an expense transaction to your monthly cashflow"
            checked={logAsTransaction}
            onChange={setLogAsTransaction}
          />

          {logAsTransaction && expenseCategories.length > 0 ? (
            <PixelSelect
              id="contribution-cat"
              label="Category"
              value={contributionCategoryId}
              onChange={(e) => setContributionCategoryId(e.target.value)}
            >
              <option value="">Uncategorised</option>
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </PixelSelect>
          ) : null}
        </div>
      </PixelSheet>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div>
      <p className="pp-label text-[8px]">{label}</p>
      <p className={cn("pp-tnum mt-0.5 font-mono text-[12px] font-bold", tone)}>
        {value}
      </p>
    </div>
  );
}
