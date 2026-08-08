import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The base surface: a hard 2px border and a solid offset shadow, never a
 * blurred one. Every card, sheet and list container is one of these.
 */

export interface PixelPanelProps {
  children: ReactNode;
  className?: string;
  /** Accent stripe down the left edge — used to colour-code categories. */
  accent?: string;
  /** Drops the offset shadow, for panels sitting flush inside another panel. */
  flat?: boolean;
  as?: "div" | "section" | "article" | "li";
}

export function PixelPanel({
  children,
  className,
  accent,
  flat = false,
  as: Tag = "div",
}: PixelPanelProps) {
  return (
    <Tag
      className={cn(
        "relative border-2 border-line bg-surface",
        flat ? "" : "pp-shadow",
        className,
      )}
    >
      {accent ? (
        <span
          aria-hidden
          className="absolute top-0 bottom-0 left-0 w-1"
          style={{ backgroundColor: accent }}
        />
      ) : null}
      {children}
    </Tag>
  );
}

/** Uppercase micro-heading with a hairline rule, used at the top of panels. */
export function PixelPanelHeader({
  children,
  right,
}: {
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b-2 border-line px-3 py-2">
      <span className="pp-label">{children}</span>
      {right}
    </div>
  );
}
