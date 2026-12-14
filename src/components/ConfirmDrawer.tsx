import { Drawer } from "vaul";

interface ConfirmDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
}

/**
 * Vaul Drawer reutilizable de confirmación destructiva estilo Action Sheet de iOS.
 * Sin botón "Cancelar" duplicado en cabecera: únicamente la acción principal
 * y el botón inferior "Cancelar".
 */
export function ConfirmDrawer({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Eliminar",
  cancelLabel = "Cancelar",
  destructive = true,
  loading = false,
  onConfirm,
}: ConfirmDrawerProps) {
  const handleConfirm = async () => {
    if (loading) return;
    await onConfirm();
  };

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[1010] bg-black/45 backdrop-blur-[2px]" />
        <Drawer.Content
          className="fixed inset-x-0 bottom-0 z-[1020] mx-auto flex max-h-[85dvh] w-full max-w-[680px] flex-col overflow-hidden rounded-t-[24px] border-t border-[var(--hig-border)] bg-[var(--hig-surface)] shadow-2xl outline-none"
        >
          {/* Grabber */}
          <div className="flex shrink-0 justify-center pt-2.5 pb-1">
            <div className="h-[5px] w-9 rounded-full bg-[var(--hig-fill-strong)]" />
          </div>

          {/* Mensaje */}
          <div className="flex flex-col items-center gap-1.5 px-6 pt-3 pb-4 text-center">
            <Drawer.Title className="text-[18px] font-bold tracking-tight text-[var(--hig-label)]">
              {title}
            </Drawer.Title>
            <Drawer.Description className="max-w-[360px] text-[14px] leading-snug text-[var(--hig-label-secondary)]">
              {description}
            </Drawer.Description>
          </div>

          {/* Botones estilo Action Sheet iOS */}
          <div
            className="flex shrink-0 flex-col gap-2.5 px-4 pt-1"
            style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))" }}
          >
            <button
              type="button"
              disabled={loading}
              onClick={handleConfirm}
              className={`min-h-[50px] w-full rounded-[14px] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-60 ${
                destructive ? "bg-[var(--hig-red)]" : "bg-[var(--hig-accent)]"
              }`}
            >
              {loading ? "Procesando..." : confirmLabel}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => onOpenChange(false)}
              className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-fill)] px-4 text-[16px] font-semibold text-[var(--hig-label)] transition active:scale-[0.985] disabled:opacity-60"
            >
              {cancelLabel}
            </button>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
