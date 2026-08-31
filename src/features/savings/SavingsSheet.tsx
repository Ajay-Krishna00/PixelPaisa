import { useEffect, useMemo, useState } from "react";
import { PixelSheet } from "@/components/PixelSheet";
import { PixelButton } from "@/components/PixelButton";
import { PixelCheckbox, PixelInput, PixelSelect } from "@/components/PixelField";
import { PixelIcon } from "@/components/PixelIcon";
import { useToast } from "@/components/PixelToast";
import { db } from "@/data/db";
import { useCategories } from "@/data/queries";
import { deleteRow, insertRow, updateRow } from "@/data/repo";
import { materialiseRecurring } from "@/data/recurring";
import type { Compounding, Local, SavingsAccount, SavingsType } from "@/data/types";
import { isLinkedToSavings, savingsRuleTag } from "@/lib/notes";
import { parseAmount } from "@/lib/money";
import { fromISODate, today } from "@/lib/dates";

/**
 * Create / edit a savings instrument.
 *
 * The form adapts to the type because the fields genuinely differ: an FD has a
 * principal and no instalment, an RD has an instalment and (usually) no
 * principal, a goal has a target and no interest rate at all. Showing all of
 * them for every type would invite nonsense like an FD with a monthly
 * contribution that the maturity math would then silently ignore.
 */

const TYPE_LABEL: Record<SavingsType, string> = {
  fd: "Fixed deposit",
  rd: "Recurring deposit",
  sip: "SIP",
  goal: "Goal",
  savings: "Savings pot",
};

const COMPOUNDING_LABEL: Record<Compounding, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  half_yearly: "Half-yearly",
  yearly: "Yearly",
};

export interface SavingsSheetProps {
  open: boolean;
  /** null = create mode. */
  account: Local<SavingsAccount> | null;
  userId: string;
  onClose: () => void;
}

export function SavingsSheet({ open, account, userId, onClose }: SavingsSheetProps) {
  const toast = useToast();
  const allCategories = useCategories(userId);

  const expenseCategories = useMemo(
    () => allCategories.filter((c) => c.kind === "expense"),
    [allCategories],
  );

  const [name, setName] = useState("");
  const [type, setType] = useState<SavingsType>("fd");
  const [institution, setInstitution] = useState("");
  const [principal, setPrincipal] = useState("");
  const [monthly, setMonthly] = useState("");
  const [rate, setRate] = useState("");
  const [compounding, setCompounding] = useState<Compounding>("quarterly");
  const [startDate, setStartDate] = useState(today());
  const [maturityDate, setMaturityDate] = useState("");
  const [target, setTarget] = useState("");

  const [logInitialDeposit, setLogInitialDeposit] = useState(true);
  const [autoLogRecurring, setAutoLogRecurring] = useState(true);
  const [categoryId, setCategoryId] = useState("");

  useEffect(() => {
    if (!open) return;

    const defaultCat = expenseCategories.find(
      (c) =>
        c.name.toLowerCase().includes("invest") ||
        c.name.toLowerCase().includes("saving"),
    );

    if (account) {
      setName(account.name);
      setType(account.type);
      setInstitution(account.institution ?? "");
      setPrincipal(String(account.principal || ""));
      setMonthly(String(account.monthly_contribution || ""));
      setRate(String(account.interest_rate || ""));
      setCompounding(account.compounding);
      setStartDate(account.start_date);
      setMaturityDate(account.maturity_date ?? "");
      setTarget(account.target_amount != null ? String(account.target_amount) : "");
      setLogInitialDeposit(false);

      if (account.type === "rd" || account.type === "sip") {
        db.recurring_rules
          .where("user_id")
          .equals(userId)
          .toArray()
          .then((rules) => {
            const linked = rules.find(
              (r) =>
                r.deleted_at === null && isLinkedToSavings(r.note, account.id),
            );
            setAutoLogRecurring(!!linked && linked.is_active);
            if (linked?.category_id) {
              setCategoryId(linked.category_id);
            } else {
              setCategoryId(defaultCat?.id ?? (expenseCategories[0]?.id ?? ""));
            }
          });
      } else {
        setAutoLogRecurring(true);
        setCategoryId(defaultCat?.id ?? (expenseCategories[0]?.id ?? ""));
      }
    } else {
      setName("");
      setType("fd");
      setInstitution("");
      setPrincipal("");
      setMonthly("");
      setRate("");
      setCompounding("quarterly");
      setStartDate(today());
      setMaturityDate("");
      setTarget("");
      setLogInitialDeposit(true);
      setAutoLogRecurring(true);
      setCategoryId(defaultCat?.id ?? (expenseCategories[0]?.id ?? ""));
    }
  }, [open, account, userId, expenseCategories]);

  const isGoalLike = type === "goal" || type === "savings";
  const isRecurringType = type === "rd" || type === "sip";
  const canSave = name.trim().length > 0;

  async function save() {
    if (!canSave) return;

    const parsedPrincipal = parseAmount(principal);
    const parsedMonthly = parseAmount(monthly);

    const values = {
      name: name.trim(),
      type,
      institution: institution.trim() || null,
      principal: parsedPrincipal,
      monthly_contribution: isRecurringType ? parsedMonthly : 0,
      interest_rate: isGoalLike ? 0 : Number.parseFloat(rate) || 0,
      compounding,
      start_date: startDate,
      maturity_date: maturityDate || null,
      target_amount: isGoalLike ? parseAmount(target) || null : null,
      is_active: account?.is_active ?? true,
    };

    let accountId: string;
    if (account) {
      accountId = account.id;
      await updateRow("savings_accounts", account.id, values);
    } else {
      accountId = await insertRow("savings_accounts", userId, values);
    }

    // 1. Initial Deposit Logging (for new accounts with principal > 0)
    if (!account && parsedPrincipal > 0 && logInitialDeposit) {
      await insertRow("transactions", userId, {
        category_id: categoryId || null,
        kind: "expense",
        amount: parsedPrincipal,
        note: `${TYPE_LABEL[type]}: ${name.trim()}`,
        occurred_on: startDate || today(),
        recurring_rule_id: null,
      });
    }

    // 2. RD / SIP Recurring Rule Management
    if (isRecurringType) {
      const allRules = await db.recurring_rules
        .where("user_id")
        .equals(userId)
        .toArray();
      const linkedRule = allRules.find(
        (r) => r.deleted_at === null && isLinkedToSavings(r.note, accountId),
      );

      if (autoLogRecurring && parsedMonthly > 0) {
        const dayOfMonth = fromISODate(startDate || today()).getDate();
        const tag = savingsRuleTag(accountId);
        const noteText = `${TYPE_LABEL[type]} instalment: ${name.trim()} ${tag}`;

        if (linkedRule) {
          await updateRow("recurring_rules", linkedRule.id, {
            amount: parsedMonthly,
            day_of_month: Math.min(31, Math.max(1, dayOfMonth)),
            start_date: startDate,
            end_date: maturityDate || null,
            note: noteText,
            category_id: categoryId || null,
            is_active: true,
          });
        } else {
          await insertRow("recurring_rules", userId, {
            category_id: categoryId || null,
            kind: "expense",
            amount: parsedMonthly,
            note: noteText,
            frequency: "monthly",
            day_of_month: Math.min(31, Math.max(1, dayOfMonth)),
            day_of_week: null,
            start_date: startDate,
            end_date: maturityDate || null,
            next_run_on: startDate,
            is_active: true,
          });
        }
        await materialiseRecurring(userId);
      } else if (linkedRule) {
        await deleteRow("recurring_rules", linkedRule.id);
      }
    } else if (account) {
      // If type changed from recurring to non-recurring, remove any linked rule
      const allRules = await db.recurring_rules
        .where("user_id")
        .equals(userId)
        .toArray();
      const linkedRule = allRules.find(
        (r) => r.deleted_at === null && isLinkedToSavings(r.note, account.id),
      );
      if (linkedRule) {
        await deleteRow("recurring_rules", linkedRule.id);
      }
    }

    toast.show(account ? "Updated." : "Account added.", { tone: "success" });
    onClose();
  }

  async function remove() {
    if (!account) return;

    // Delete linked recurring rules
    const allRules = await db.recurring_rules
      .where("user_id")
      .equals(userId)
      .toArray();
    const linkedRules = allRules.filter(
      (r) => r.deleted_at === null && isLinkedToSavings(r.note, account.id),
    );
    for (const r of linkedRules) {
      await deleteRow("recurring_rules", r.id);
    }

    // Delete contributions for this account
    const contributions = await db.savings_contributions
      .where("savings_account_id")
      .equals(account.id)
      .toArray();
    for (const c of contributions) {
      if (c.deleted_at === null) {
        await deleteRow("savings_contributions", c.id);
      }
    }

    // Delete savings account
    await deleteRow("savings_accounts", account.id);
    toast.show("Removed.", { tone: "info" });
    onClose();
  }

  const showInitialDepositOption =
    !account && (!isRecurringType || parseAmount(principal) > 0);
  const showCategoryOption =
    expenseCategories.length > 0 &&
    ((showInitialDepositOption && logInitialDeposit && parseAmount(principal) > 0) ||
      (isRecurringType && autoLogRecurring && parseAmount(monthly) > 0));

  return (
    <PixelSheet
      open={open}
      onClose={onClose}
      title={account ? "Edit savings" : "New savings"}
      footer={
        <div className="flex gap-2">
          {account ? (
            <PixelButton
              variant="danger"
              onClick={() => void remove()}
              icon={<PixelIcon name="trash" size={12} />}
            >
              Delete
            </PixelButton>
          ) : null}
          <PixelButton className="flex-1" disabled={!canSave} onClick={() => void save()}>
            Save
          </PixelButton>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <PixelInput
          id="sv-name"
          label="Name"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          placeholder="SBI 2-year FD"
        />

        <PixelSelect
          id="sv-type"
          label="Type"
          value={type}
          onChange={(e) => setType(e.target.value as SavingsType)}
        >
          {(Object.keys(TYPE_LABEL) as SavingsType[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </PixelSelect>

        <PixelInput
          id="sv-institution"
          label="Institution"
          value={institution}
          maxLength={60}
          onChange={(e) => setInstitution(e.target.value)}
          placeholder="Optional"
        />

        {!isRecurringType || parseAmount(principal) > 0 ? (
          <PixelInput
            id="sv-principal"
            label={isGoalLike ? "Opening balance" : "Principal"}
            inputMode="decimal"
            value={principal}
            onChange={(e) => setPrincipal(e.target.value)}
            placeholder="0"
          />
        ) : null}

        {isRecurringType ? (
          <PixelInput
            id="sv-monthly"
            label="Monthly instalment"
            inputMode="decimal"
            value={monthly}
            onChange={(e) => setMonthly(e.target.value)}
            placeholder="5000"
          />
        ) : null}

        {isGoalLike ? (
          <PixelInput
            id="sv-target"
            label="Target amount"
            inputMode="decimal"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="100000"
          />
        ) : (
          <>
            <PixelInput
              id="sv-rate"
              label="Interest rate"
              hint="% per year"
              inputMode="decimal"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              placeholder="7.1"
            />
            <PixelSelect
              id="sv-compounding"
              label="Compounding"
              value={compounding}
              onChange={(e) => setCompounding(e.target.value as Compounding)}
            >
              {(Object.keys(COMPOUNDING_LABEL) as Compounding[]).map((c) => (
                <option key={c} value={c}>
                  {COMPOUNDING_LABEL[c]}
                </option>
              ))}
            </PixelSelect>
          </>
        )}

        <PixelInput
          id="sv-start"
          label="Start date"
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value || today())}
        />

        <PixelInput
          id="sv-maturity"
          label={isGoalLike ? "Target date" : "Maturity date"}
          hint="optional"
          type="date"
          value={maturityDate}
          onChange={(e) => setMaturityDate(e.target.value)}
        />

        {showInitialDepositOption && parseAmount(principal) > 0 ? (
          <PixelCheckbox
            id="sv-log-initial"
            label="Record deposit in Log & Home"
            hint="Add an expense transaction for the initial principal"
            checked={logInitialDeposit}
            onChange={setLogInitialDeposit}
          />
        ) : null}

        {isRecurringType ? (
          <PixelCheckbox
            id="sv-auto-recurring"
            label="Auto-log monthly instalment in Log & Home"
            hint={
              maturityDate
                ? "Generates monthly transactions until the maturity date"
                : "Generates monthly transactions automatically"
            }
            checked={autoLogRecurring}
            onChange={setAutoLogRecurring}
          />
        ) : null}

        {showCategoryOption ? (
          <PixelSelect
            id="sv-category"
            label="Transaction Category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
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
  );
}

export { TYPE_LABEL };

