import { AnimatePresence, motion } from "framer-motion";
import { useEffect, type ReactNode } from "react";
import { PixelIconButton } from "./PixelButton";
import { PixelIcon } from "./PixelIcon";
import { SPRING_SHEET, STEP_4 } from "@/lib/motion";

/**
 * Bottom sheet — the app's only modal surface.
 *
 * The backdrop uses a stepped easing (`steps(4)`) so the dim quantises in four
 * visible jumps instead of a smooth fade. The sheet itself uses a spring,
 * because a sheet you dragged up should feel like it has mass; quantising that
 * one made it feel broken rather than retro.
 */

export interface PixelSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Sticky action row pinned to the bottom of the sheet. */
  footer?: ReactNode;
}

export function PixelSheet({
  open,
  onClose,
  title,
  children,
  footer,
}: PixelSheetProps) {
  // Lock the page behind the sheet; without this iOS scrolls the body under it.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <motion.button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="absolute inset-0 bg-black/70"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: STEP_4 }}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="relative max-h-[88vh] border-t-2 border-line bg-base"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={SPRING_SHEET}
          >
            <div className="flex items-center justify-between border-b-2 border-line px-4 py-3">
              <h2 className="pp-font-pixel text-[11px] uppercase">{title}</h2>
              <PixelIconButton onClick={onClose} aria-label="Close">
                <PixelIcon name="close" size={12} />
              </PixelIconButton>
            </div>

            <div
              className="pp-scroll overflow-y-auto px-4 py-4"
              style={{ maxHeight: "calc(88vh - 120px)" }}
            >
              {children}
            </div>

            {footer ? (
              <div
                className="border-t-2 border-line px-4 py-3"
                style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" }}
              >
                {footer}
              </div>
            ) : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
