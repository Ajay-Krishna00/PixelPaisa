import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthProvider";
import { PixelPanel, PixelPanelHeader } from "@/components/PixelPanel";
import { PixelButton } from "@/components/PixelButton";
import { PixelIcon, type PixelIconName } from "@/components/PixelIcon";
import { useToast } from "@/components/PixelToast";
import { useSyncState } from "@/components/SyncBadge";
import { runSync } from "@/data/sync";
import { exportEverythingJson, exportTransactionsCsv } from "@/lib/export";
import { useInstallPrompt } from "@/lib/install";

export function SettingsScreen() {
  const { session, userId, signOut } = useAuth();
  const toast = useToast();
  const sync = useSyncState();
  const { state: installState, install, isIOS } = useInstallPrompt();
  const [busy, setBusy] = useState(false);

  async function doExport(kind: "csv" | "json") {
    if (!userId) return;
    setBusy(true);
    try {
      if (kind === "csv") {
        const count = await exportTransactionsCsv(userId);
        toast.show(`Exported ${count} transactions.`, { tone: "success" });
      } else {
        await exportEverythingJson(userId);
        toast.show("Backup downloaded.", { tone: "success" });
      }
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Export failed.", {
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="pp-font-pixel text-[12px] uppercase">Settings</h1>

      {/* Account ----------------------------------------------------------- */}
      <PixelPanel>
        <PixelPanelHeader>Account</PixelPanelHeader>
        <div className="flex items-center gap-3 px-4 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-lime text-lime">
            <PixelIcon name="user" size={18} />
          </span>
          <div className="min-w-0">
            <p className="truncate font-mono text-[13px]">{session?.user?.email}</p>
            <p className="pp-label mt-0.5 text-[8px]">Shared with SafeBite</p>
          </div>
        </div>
      </PixelPanel>

      {/* Manage ------------------------------------------------------------ */}
      <PixelPanel>
        <PixelPanelHeader>Manage</PixelPanelHeader>
        <NavRow to="/categories" icon="tag" label="Categories" />
        <NavRow to="/recurring" icon="clock" label="Recurring rules" />
      </PixelPanel>

      {/* Install ----------------------------------------------------------- */}
      <PixelPanel>
        <PixelPanelHeader>Install</PixelPanelHeader>
        <div className="px-4 py-4">
          {installState === "installed" ? (
            <p className="flex items-center gap-2 font-mono text-[12px] text-lime">
              <PixelIcon name="check" size={12} />
              Installed. Runs offline.
            </p>
          ) : installState === "available" ? (
            <>
              <p className="mb-3 font-mono text-[12px] leading-relaxed text-dim">
                Add PixelPaisa to your home screen for offline access and a
                full-screen app.
              </p>
              <PixelButton
                full
                onClick={async () => {
                  const accepted = await install();
                  if (!accepted) toast.show("Install dismissed.", { tone: "info" });
                }}
              >
                Install app
              </PixelButton>
            </>
          ) : (
            <p className="font-mono text-[12px] leading-relaxed text-dim">
              {isIOS
                ? "In Safari: tap Share, then “Add to Home Screen”."
                : "Use your browser menu and choose “Install app” or “Add to Home screen”."}
            </p>
          )}
        </div>
      </PixelPanel>

      {/* Sync -------------------------------------------------------------- */}
      <PixelPanel>
        <PixelPanelHeader>Sync</PixelPanelHeader>
        <div className="flex flex-col gap-3 px-4 py-4">
          <Row label="Status" value={sync.status.toUpperCase()} />
          <Row label="Pending writes" value={String(sync.pending)} />
          <Row
            label="Last synced"
            value={
              sync.lastSyncedAt
                ? new Date(sync.lastSyncedAt).toLocaleTimeString()
                : "never"
            }
          />
          {sync.error ? (
            <p className="border-2 border-red px-3 py-2 font-mono text-[11px] break-words text-red">
              {sync.error}
            </p>
          ) : null}
          <PixelButton full variant="surface" onClick={() => void runSync()}>
            Sync now
          </PixelButton>
        </div>
      </PixelPanel>

      {/* Data -------------------------------------------------------------- */}
      <PixelPanel>
        <PixelPanelHeader>Your data</PixelPanelHeader>
        <div className="flex flex-col gap-2 px-4 py-4">
          <PixelButton
            full
            variant="surface"
            disabled={busy}
            onClick={() => void doExport("csv")}
            icon={<PixelIcon name="arrowDown" size={12} />}
          >
            Export CSV
          </PixelButton>
          <PixelButton
            full
            variant="surface"
            disabled={busy}
            onClick={() => void doExport("json")}
            icon={<PixelIcon name="arrowDown" size={12} />}
          >
            Full backup (JSON)
          </PixelButton>
        </div>
      </PixelPanel>

      <PixelButton
        full
        size="lg"
        variant="ghost"
        onClick={() => void signOut()}
        icon={<PixelIcon name="lock" size={12} />}
      >
        Sign out
      </PixelButton>

      <p className="pb-2 text-center font-mono text-[10px] leading-relaxed text-dimmer">
        PixelPaisa · data stored locally and synced to Supabase
        <br />
        Signing out clears the local copy on this device.
      </p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="pp-label">{label}</span>
      <span className="font-mono text-[12px]">{value}</span>
    </div>
  );
}

function NavRow({
  to,
  icon,
  label,
}: {
  to: string;
  icon: PixelIconName;
  label: string;
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 border-b-2 border-line px-4 py-3 last:border-b-0 active:bg-surface-2"
    >
      <PixelIcon name={icon} size={16} color="var(--color-dim)" />
      <span className="flex-1 font-mono text-[13px]">{label}</span>
      <PixelIcon name="chevronRight" size={12} color="var(--color-dimmer)" />
    </Link>
  );
}
