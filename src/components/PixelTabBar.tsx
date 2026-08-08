import { NavLink } from "react-router-dom";
import { PixelIcon, type PixelIconName } from "./PixelIcon";
import { cn } from "@/lib/cn";

/**
 * Fixed bottom navigation. Five destinations, thumb-reachable, with ADD in the
 * middle because it is the only action performed daily.
 */

interface Tab {
  to: string;
  label: string;
  icon: PixelIconName;
}

const TABS: Tab[] = [
  { to: "/", label: "Home", icon: "home" },
  { to: "/history", label: "Log", icon: "list" },
  { to: "/add", label: "Add", icon: "plus" },
  { to: "/savings", label: "Save", icon: "bank" },
  { to: "/settings", label: "More", icon: "gear" },
];

export function PixelTabBar() {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-line bg-surface"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <ul className="mx-auto flex max-w-md">
        {TABS.map((tab) => {
          const isAdd = tab.to === "/add";
          return (
            <li key={tab.to} className="flex-1">
              <NavLink
                to={tab.to}
                end={tab.to === "/"}
                className={({ isActive }) =>
                  cn(
                    "flex h-14 flex-col items-center justify-center gap-1",
                    isAdd && "relative",
                    isActive ? "text-lime" : "text-dimmer",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isAdd ? (
                      <span
                        className={cn(
                          "flex h-9 w-9 items-center justify-center border-2",
                          isActive
                            ? "border-lime bg-lime text-base"
                            : "border-line-hi bg-surface-2 text-ink",
                        )}
                      >
                        <PixelIcon name={tab.icon} size={14} />
                      </span>
                    ) : (
                      <PixelIcon name={tab.icon} size={18} />
                    )}
                    <span className="pp-label text-[8px] text-current">{tab.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
