import { useEffect, useState } from "react";

/**
 * Custom install flow.
 *
 * Chromium fires `beforeinstallprompt` and lets you defer it; iOS Safari fires
 * nothing at all and requires the user to use the Share sheet manually. So the
 * hook reports three states and the UI shows instructions rather than a button
 * when there is no prompt to fire.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallState = "available" | "installed" | "manual";

export function useInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(
    () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      // Safari's non-standard flag; the only way to detect an installed PWA there.
      (window.navigator as { standalone?: boolean }).standalone === true,
  );

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const state: InstallState = installed
    ? "installed"
    : deferred
      ? "available"
      : "manual";

  async function install(): Promise<boolean> {
    if (!deferred) return false;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    // The event is single-use; a dismissed prompt can't be re-fired.
    setDeferred(null);
    return outcome === "accepted";
  }

  const isIOS =
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    // iPadOS 13+ reports as a Mac; the touch points check disambiguates.
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  return { state, install, isIOS };
}
