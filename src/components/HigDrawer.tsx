import { Drawer } from "vaul";
import type { ReactNode } from "react";

interface HigDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  headerLeft?: ReactNode;
  headerRight?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Bottom Sheet Apple HIG basado en Vaul.
 * Garantiza físicas nativas iOS, scroll interno perfecto en formularios altos
 * y pie fijo respetando `env(safe-area-inset-bottom)`.
 */
export function HigDrawer({
  open,
  onOpenChange,
  title,
  description,
  headerLeft,
  headerRight,
  footer,
  children,
}: HigDrawerProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[990] bg-black/45 backdrop-blur-[2px]" />
        <Drawer.Content
          className="fixed inset-x-0 bottom-0 z-[1000] mx-auto flex max-h-[90dvh] w-full max-w-[680px] flex-col overflow-hidden overflow-x-hidden rounded-t-[24px] border-t border-[var(--hig-border)] bg-[var(--hig-surface)] shadow-2xl outline-none"
        >
          {/* Grabber */}
          <div className="flex shrink-0 justify-center pt-2.5 pb-1">
            <div className="h-[5px] w-9 rounded-full bg-[var(--hig-fill-strong)]" />
          </div>

          {/* Header */}
          <div className="flex w-full max-w-full min-w-0 shrink-0 items-center justify-between gap-3 border-b border-[var(--hig-separator)] px-4 pt-1 pb-3">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              {headerLeft}
              <Drawer.Title className="truncate text-[17px] font-semibold text-[var(--hig-label)]">
                {title}
              </Drawer.Title>
            </div>
            <div className="shrink-0">
              {headerRight ?? (
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="inline-flex min-h-[44px] items-center px-2 text-[16px] font-medium text-[var(--hig-accent)] active:opacity-60"
                >
                  Cerrar
                </button>
              )}
            </div>
          </div>

          {description ? (
            <Drawer.Description className="sr-only">{description}</Drawer.Description>
          ) : (
            <Drawer.Description className="sr-only">{title}</Drawer.Description>
          )}

          {/* Scrollable Body */}
          <div
            data-vaul-no-drag
            className="flex min-h-0 w-full max-w-full flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4"
            style={{
              WebkitOverflowScrolling: "touch",
              paddingBottom: footer
                ? "16px"
                : "calc(20px + env(safe-area-inset-bottom, 0px))",
            }}
          >
            {children}
          </div>

          {/* Sticky Footer */}
          {footer && (
            <div
              className="flex w-full max-w-full min-w-0 shrink-0 flex-col gap-2 overflow-x-hidden border-t border-[var(--hig-separator)] bg-[var(--hig-surface)] px-4 pt-3"
              style={{
                paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
              }}
            >
              {footer}
            </div>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
