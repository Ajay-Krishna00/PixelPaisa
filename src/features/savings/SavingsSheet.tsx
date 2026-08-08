import { useEffect, useState } from "react";
import { PixelSheet } from "@/components/PixelSheet";
import { PixelButton } from "@/components/PixelButton";
import { PixelInput, PixelSelect } from "@/components/PixelField";
import { PixelIcon } from "@/components/PixelIcon";
import { useToast } from "@/components/PixelToast";
import { deleteRow, insertRow, updateRow } from "@/data/repo";
import type { Compounding, Local, SavingsAccount, SavingsType } from "@/data/types";
import { parseAmount } from "@/lib/money";
import { today } from "@/lib/dates";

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

  useEffect(() => {
    if (!open) return;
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
    }
  }, [open, account]);

  const isGoalLike = type === "goal" || type === "savings";
  const isRecurringType = type === "rd" || type === "sip";
  const canSave = name.trim().length > 0;

  async function save() {
    if (!canSave) return;

    const values = {
      name: name.trim(),
      type,
      institution: institution.trim() || null,
      principal: parseAmount(principal),
      monthly_contribution: isRecurringType ? parseAmount(monthly) : 0,
      interest_rate: isGoalLike ? 0 : Number.parseFloat(rate) || 0,
      compounding,
      start_date: startDate,
      maturity_date: maturityDate || null,
      target_amount: isGoalLike ? parseAmount(target) || null : null,
      is_active: account?.is_active ?? true,
    };

    if (account) await updateRow("savings_accounts", account.id, values);
    else await insertRow("savings_accounts", userId, values);

    toast.show(account ? "Updated." : "Account added.", { tone: "success" });
    onClose();
  }

  async function remove() {
    if (!account) return;
    await deleteRow("savings_accounts", account.id);
    toast.show("Removed.", { tone: "info" });
    onClose();
  }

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
      </div>
    </PixelSheet>
  );
}

export { TYPE_LABEL };
