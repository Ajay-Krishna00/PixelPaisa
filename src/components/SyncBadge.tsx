import { useEffect, useState } from "react";
import { getSyncState, runSync, subscribeSync, type SyncState } from "@/data/sync";
import { cn } from "@/lib/cn";

/**
 * Persistent honesty about where the data actually is.
 *
 * An offline-first app that hides its sync state is indistinguishable from one
 * that is quietly losing writes, so this is always visible and always tappable
 * to force a sync.
 */

export function useSyncState(): SyncState {
  const [state, setState] = useState<SyncState>(getSyncState);
  useEffect(() => subscribeSync(setState), []);
  return state;
}

const TONE: Record<SyncState["status"], { dot: string; text: string }> = {
  idle: { dot: "bg-lime", text: "text-dim" },
  syncing: { dot: "bg-cyan animate-pulse", text: "text-cyan" },
  offline: { dot: "bg-amber", text: "text-amber" },
  error: { dot: "bg-red", text: "text-red" },
};

function labelFor(state: SyncState): string {
  if (state.pending > 0 && state.status !== "syncing") {
    return `${state.pending} PENDING`;
  }
  switch (state.status) {
    case "syncing":
      return "SYNCING";
    case "offline":
      return "OFFLINE";
    case "error":
      return "SYNC FAILED";
    case "idle":
      return "SYNCED";
  }
}

export function SyncBadge({ className }: { className?: string }) {
  const state = useSyncState();
  const tone = TONE[state.status];

  return (
    <button
      type="button"
      onClick={() => void runSync()}
      title={state.error ?? undefined}
      className={cn("flex items-center gap-1.5 px-1 py-1", className)}
    >
      <span className={cn("h-2 w-2 shrink-0", tone.dot)} />
      <span className={cn("pp-label text-[9px]", tone.text)}>{labelFor(state)}</span>
    </button>
  );
}
