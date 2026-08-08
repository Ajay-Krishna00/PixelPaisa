import { AnimatePresence, motion } from "framer-motion";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { STEP_5 } from "@/lib/motion";

/**
 * Toasts, with an optional single action — which exists mainly so deleting a
 * transaction can offer UNDO. Deletes here are soft (deleted_at), so undo is
 * just clearing that column; there is no window in which the data is gone.
 */

type ToastTone = "info" | "success" | "error";

interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  action?: { label: string; onPress: () => void };
}

interface ToastApi {
  show: (
    message: string,
    opts?: { tone?: ToastTone; action?: Toast["action"]; durationMs?: number },
  ) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const TONE_CLASS: Record<ToastTone, string> = {
  info: "border-line-hi text-ink",
  success: "border-lime text-lime",
  error: "border-red text-red",
};

export function PixelToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  const show = useCallback<ToastApi["show"]>(
    (message, opts) => {
      const id = nextId.current++;
      const toast: Toast = {
        id,
        message,
        tone: opts?.tone ?? "info",
        action: opts?.action,
      };
      setToasts((t) => [...t, toast]);
      // Give an actionable toast longer — 3s is not enough to read a message
      // and decide to undo.
      const ms = opts?.durationMs ?? (opts?.action ? 6000 : 3000);
      setTimeout(() => dismiss(id), ms);
    },
    [dismiss],
  );

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 z-[70] flex flex-col items-center gap-2 px-4"
        style={{ bottom: "calc(var(--pp-tabbar) + 12px)" }}
      >
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.18, ease: STEP_5 }}
              className={`pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 border-2 bg-surface px-3 py-2.5 pp-shadow-sm ${TONE_CLASS[t.tone]}`}
            >
              <span className="font-mono text-[12px]">{t.message}</span>
              {t.action ? (
                <button
                  type="button"
                  onClick={() => {
                    t.action?.onPress();
                    dismiss(t.id);
                  }}
                  className="pp-font-pixel shrink-0 border-2 border-current px-2 py-1 text-[9px] uppercase"
                >
                  {t.action.label}
                </button>
              ) : null}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside PixelToastProvider");
  return ctx;
}
