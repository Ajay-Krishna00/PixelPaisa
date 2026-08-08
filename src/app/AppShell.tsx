import { Outlet } from "react-router-dom";
import { PixelTabBar } from "@/components/PixelTabBar";
import { SyncBadge } from "@/components/SyncBadge";
import { UpdatePrompt } from "@/components/UpdatePrompt";
import { PixelIcon } from "@/components/PixelIcon";

/**
 * Authenticated layout: fixed header, scrolling content, fixed tab bar.
 *
 * Content is capped at max-w-md even on desktop. This is a phone app that
 * happens to run in a browser; stretching a two-tap expense form across a
 * 27-inch monitor would make it worse, not better.
 */
export function AppShell() {
  return (
    <div className="pp-scanlines flex min-h-full flex-col">
      <header className="sticky top-0 z-30 border-b-2 border-line bg-base/95 backdrop-blur">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <PixelIcon name="wallet" size={16} color="var(--color-lime)" />
            <span className="pp-font-pixel text-[11px] text-lime">PIXELPAISA</span>
          </div>
          <SyncBadge />
        </div>
      </header>

      <main
        className="mx-auto w-full max-w-md flex-1 px-4 pt-4"
        style={{ paddingBottom: "calc(var(--pp-tabbar) + 24px)" }}
      >
        <Outlet />
      </main>

      <UpdatePrompt />
      <PixelTabBar />
    </div>
  );
}
