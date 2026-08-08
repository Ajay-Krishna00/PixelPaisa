import { useRegisterSW } from "virtual:pwa-register/react";
import { AnimatePresence, motion } from "framer-motion";
import { PixelButton } from "./PixelButton";
import { STEP_5 } from "@/lib/motion";

/**
 * Explicit update prompt rather than `registerType: "autoUpdate"`.
 *
 * An auto-update swaps the service worker and reloads whenever a new build
 * lands. That is fine for a blog; here it could reload the tab midway through
 * typing an expense. The new version waits until you say so.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.error("Service worker registration failed", error);
    },
  });

  return (
    <AnimatePresence>
      {needRefresh ? (
        <motion.div
          initial={{ y: -60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -60, opacity: 0 }}
          transition={{ duration: 0.2, ease: STEP_5 }}
          className="fixed inset-x-0 top-0 z-[80] mx-auto flex max-w-md items-center justify-between gap-3 border-2 border-cyan bg-surface px-3 py-2.5 pp-shadow-sm"
        >
          <span className="font-mono text-[12px] text-cyan">New version ready.</span>
          <div className="flex gap-2">
            <PixelButton
              size="sm"
              variant="ghost"
              onClick={() => setNeedRefresh(false)}
            >
              Later
            </PixelButton>
            <PixelButton size="sm" onClick={() => void updateServiceWorker(true)}>
              Reload
            </PixelButton>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
