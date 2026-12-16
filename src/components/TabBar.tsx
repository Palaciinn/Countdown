import { useLocation, useNavigate } from "react-router-dom";
import { Sun, Home, Heart, Gamepad2, type LucideIcon } from "lucide-react";

interface TabDef {
  id: string;
  label: string;
  path: string;
  Icon: LucideIcon;
}

const TABS: TabDef[] = [
  { id: "hoy", label: "Hoy", path: "/", Icon: Sun },
  { id: "hogar", label: "Hogar", path: "/hogar", Icon: Home },
  { id: "nosotros", label: "Nosotros", path: "/nosotros", Icon: Heart },
  { id: "ocio", label: "Ocio", path: "/ocio", Icon: Gamepad2 },
];

interface TabBarProps {
  onScrollTop: () => void;
}

export function TabBar({ onScrollTop }: TabBarProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const isActivePath = (tabPath: string) => {
    if (tabPath === "/") {
      return location.pathname === "/" || location.pathname === "";
    }
    if (tabPath === "/nosotros") {
      return (
        location.pathname.startsWith("/nosotros") ||
        location.pathname.startsWith("/viajes")
      );
    }
    return location.pathname.startsWith(tabPath);
  };

  return (
    <>
      {/* Cortina inferior degradada (z-490) */}
      <div
        aria-hidden="true"
        className="hig-tabbar-scrim pointer-events-none absolute inset-x-0 bottom-0 z-[490]"
        style={{ height: "calc(104px + env(safe-area-inset-bottom, 0px))" }}
      />

      {/* Tab Bar flotante fija e inmóvil (z-500) */}
      <nav
        aria-label="Navegación principal"
        className="pointer-events-none absolute left-1/2 z-[500] w-[min(calc(100%-32px),440px)] -translate-x-1/2"
        style={{ bottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}
      >
        <div
          className="pointer-events-auto grid min-h-[64px] w-full grid-cols-4 items-center gap-0.5 rounded-full border border-[var(--hig-border)] p-1.5"
          style={{
            background: "var(--hig-tabbar)",
            backdropFilter: "blur(20px) saturate(180%)",
            WebkitBackdropFilter: "blur(20px) saturate(180%)",
            boxShadow: "var(--hig-shadow-floating)",
          }}
        >
          {TABS.map(({ id, label, path, Icon }) => {
            const active = isActivePath(path);
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  const isExact =
                    path === "/"
                      ? location.pathname === "/" || location.pathname === ""
                      : location.pathname === path;
                  if (isExact) {
                    onScrollTop();
                  } else {
                    navigate(path);
                  }
                }}
                className={`flex min-h-[50px] min-w-[44px] flex-col items-center justify-center gap-1 rounded-full px-1 py-1.5 text-[11px] leading-none transition-transform duration-150 active:scale-92 ${
                  active
                    ? "bg-[var(--hig-accent-soft)] font-semibold text-[var(--hig-accent)]"
                    : "font-medium text-[var(--hig-label-secondary)]"
                }`}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.15 : 1.85} />
                <span className="whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
