import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { PixelIcon } from "@/components/PixelIcon";
import { cn } from "@/lib/cn";

const FIELD_BASE =
  "w-full border-2 border-line bg-surface-2 px-3 py-2.5 font-mono text-sm text-ink " +
  "placeholder:text-dimmer focus:border-lime focus:outline-none";

export function PixelLabel({
  children,
  htmlFor,
  hint,
}: {
  children: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
}) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-2">
      <label htmlFor={htmlFor} className="pp-label">
        {children}
      </label>
      {hint ? <span className="text-[10px] text-dimmer">{hint}</span> : null}
    </div>
  );
}

export interface PixelInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "className"> {
  label?: string;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
}

export function PixelInput({
  label,
  hint,
  error,
  className,
  id,
  ...rest
}: PixelInputProps) {
  return (
    <div className={className}>
      {label ? (
        <PixelLabel htmlFor={id} hint={hint}>
          {label}
        </PixelLabel>
      ) : null}
      <input
        id={id}
        {...rest}
        className={cn(FIELD_BASE, error && "border-red focus:border-red")}
      />
      {error ? <p className="mt-1 text-[11px] text-red">{error}</p> : null}
    </div>
  );
}

export interface PixelSelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "className"> {
  label?: string;
  className?: string;
  children: ReactNode;
}

export function PixelSelect({
  label,
  className,
  children,
  id,
  ...rest
}: PixelSelectProps) {
  return (
    <div className={className}>
      {label ? <PixelLabel htmlFor={id}>{label}</PixelLabel> : null}
      <select
        id={id}
        {...rest}
        // appearance-none because the native chevron is rounded on every
        // platform and there is no way to square it off.
        className={cn(FIELD_BASE, "appearance-none pr-8")}
        style={{
          backgroundImage:
            "linear-gradient(45deg, transparent 50%, currentColor 50%), linear-gradient(135deg, currentColor 50%, transparent 50%)",
          backgroundPosition:
            "calc(100% - 18px) calc(50% + 2px), calc(100% - 12px) calc(50% + 2px)",
          backgroundSize: "6px 6px, 6px 6px",
          backgroundRepeat: "no-repeat",
        }}
      >
        {children}
      </select>
    </div>
  );
}

export interface PixelTextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className"> {
  label?: string;
  className?: string;
}

export function PixelTextarea({
  label,
  className,
  id,
  ...rest
}: PixelTextareaProps) {
  return (
    <div className={className}>
      {label ? <PixelLabel htmlFor={id}>{label}</PixelLabel> : null}
      <textarea id={id} {...rest} className={cn(FIELD_BASE, "resize-none")} />
    </div>
  );
}

/** Two-option hard toggle, used for expense/income everywhere. */
export function PixelToggle<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; color?: string }[];
  className?: string;
}) {
  return (
    <div className={cn("flex border-2 border-line", className)}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              "pp-font-pixel flex-1 px-3 py-2.5 text-[10px] uppercase transition-colors",
              active ? "text-base" : "bg-surface-2 text-dim",
            )}
            style={active ? { backgroundColor: opt.color ?? "var(--color-lime)" } : undefined}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/** Pixel checkbox with label and optional hint. */
export function PixelCheckbox({
  id,
  label,
  hint,
  checked,
  onChange,
  className,
}: {
  id?: string;
  label: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}) {
  return (
    <div
      id={id}
      role="checkbox"
      aria-checked={checked}
      tabIndex={0}
      onClick={() => onChange(!checked)}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          onChange(!checked);
        }
      }}
      className={cn(
        "flex cursor-pointer select-none items-start gap-3 border-2 border-line bg-surface-2 p-3 transition-colors active:bg-surface focus:border-lime focus:outline-none",
        checked && "border-lime",
        className,
      )}
    >
      <div
        className={cn(
          "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border-2",
          checked ? "border-lime bg-lime text-base" : "border-line-hi bg-surface",
        )}
      >
        {checked ? <PixelIcon name="check" size={10} /> : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[12px] font-bold text-ink">{label}</p>
        {hint ? <p className="pp-label mt-0.5 text-[8px]">{hint}</p> : null}
      </div>
    </div>
  );
}
