import { PixelIcon, type PixelIconName } from "./PixelIcon";

export function EmptyState({
  icon = "tag",
  title,
  hint,
  action,
}: {
  icon?: PixelIconName;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <PixelIcon name={icon} size={32} color="var(--color-dimmer)" />
      <p className="pp-font-pixel text-[10px] text-dim uppercase">{title}</p>
      {hint ? (
        <p className="max-w-[36ch] font-mono text-[12px] leading-relaxed text-dimmer">
          {hint}
        </p>
      ) : null}
      {action}
    </div>
  );
}
