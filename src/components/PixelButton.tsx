import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The press state is the whole trick: the button translates 2px down-right and
 * its shadow shrinks to zero, so it physically depresses into the page. No
 * opacity fade, no scale — those read as "web", this reads as a hardware key.
 */

type Variant = "primary" | "ghost" | "danger" | "surface";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-lime text-base border-lime",
  surface: "bg-surface-2 text-ink border-line-hi",
  ghost: "bg-transparent text-dim border-line",
  danger: "bg-red text-base border-red",
};

const SIZES: Record<Size, string> = {
  sm: "px-2 py-1.5 text-[9px]",
  md: "px-3 py-2.5 text-[10px]",
  lg: "px-4 py-3.5 text-[11px]",
};

export interface PixelButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  children: ReactNode;
  variant?: Variant;
  size?: Size;
  className?: string;
  full?: boolean;
  /** Icon rendered before the label. */
  icon?: ReactNode;
}

export function PixelButton({
  children,
  variant = "primary",
  size = "md",
  className,
  full = false,
  icon,
  disabled,
  ...rest
}: PixelButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled}
      className={cn(
        "pp-font-pixel inline-flex items-center justify-center gap-2 border-2 uppercase select-none",
        "transition-[transform,box-shadow] duration-75",
        VARIANTS[variant],
        SIZES[size],
        full && "w-full",
        disabled
          ? "cursor-not-allowed opacity-40"
          : "pp-shadow-sm active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}

/** Square icon-only button, sized to stay a comfortable tap target. */
export function PixelIconButton({
  children,
  variant = "surface",
  className,
  disabled,
  ...rest
}: Omit<PixelButtonProps, "size" | "full" | "icon">) {
  return (
    <button
      {...rest}
      disabled={disabled}
      className={cn(
        "inline-flex h-9 w-9 shrink-0 items-center justify-center border-2",
        "transition-[transform,box-shadow] duration-75",
        VARIANTS[variant],
        disabled
          ? "cursor-not-allowed opacity-40"
          : "pp-shadow-sm active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        className,
      )}
    >
      {children}
    </button>
  );
}
