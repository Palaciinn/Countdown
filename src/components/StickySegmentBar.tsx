export interface StickySegmentOption<T extends string> {
  readonly id: T;
  readonly label: string;
}

interface StickySegmentBarProps<T extends string> {
  options: readonly StickySegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}

/**
 * Barra sticky Apple HIG de sub-pestañas (Segmented Control).
 * Se ancla en `top-0` ocupando de borde a borde (`-mx-4 px-4`) con fondo
 * traslúcido estilo iOS y borde inferior sutil para evitar que el contenido
 * que hace scroll asome por encima del selector.
 */
export function StickySegmentBar<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: StickySegmentBarProps<T>) {
  return (
    <div
      className="sticky top-0 z-30 -mx-4 border-b border-black/[0.06] bg-[#F2F2F7]/92 px-4 pt-2.5 pb-2.5 backdrop-blur-xl dark:border-white/[0.08] dark:bg-black/92"
      style={{
        WebkitBackdropFilter: "blur(24px) saturate(180%)",
      }}
    >
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="grid gap-0.5 rounded-[10px] bg-[var(--hig-fill)] p-[3px]"
        style={{
          gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
        }}
      >
        {options.map(({ id, label }) => {
          const active = value === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(id)}
              className={`min-h-[36px] min-w-0 truncate rounded-[8px] px-1.5 text-[13px] font-semibold transition ${
                active
                  ? "bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-sm"
                  : "text-[var(--hig-label-secondary)]"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
