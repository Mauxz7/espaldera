import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

/**
 * Hoja modal accesible basada en <dialog> nativo con light-dismiss y cierre por teclado/gesto.
 */
export function SheetDialog({
  eyebrow,
  icon: Icon,
  accent = "text-accent",
  title,
  subtitle,
  headerExtra,
  footer = null,
  wide = false,
  onClose,
  children,
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.setAttribute("closedby", "any");
    if (!dialog.open) dialog.showModal();
    const onNativeClose = () => onCloseRef.current?.();
    dialog.addEventListener("close", onNativeClose);

    // Respaldo de light-dismiss para Safari y navegadores sin dialog.closedBy.
    let cleanupFallback;
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const outside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e) => { pressedOutside = outside(e); };
      const onUp = (e) => { if (pressedOutside && outside(e)) dialog.close(); };
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
      cleanupFallback = () => {
        dialog.removeEventListener("pointerdown", onDown);
        dialog.removeEventListener("pointerup", onUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", onNativeClose);
      if (cleanupFallback) cleanupFallback();
      if (dialog.open) dialog.close();
    };
  }, []);

  // Arrastrar la cabecera hacia abajo cierra la ventana (solo táctil).
  const dragY = useRef(null);
  const onDragStart = (e) => {
    if (e.pointerType !== "touch" || e.target.closest("button, a, input, select")) return;
    dragY.current = e.clientY;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onDragMove = (e) => {
    if (dragY.current == null) return;
    dialogRef.current.style.transform = `translateY(${Math.max(0, e.clientY - dragY.current)}px)`;
  };
  const onDragEnd = (e) => {
    if (dragY.current == null) return;
    const moved = e.clientY - dragY.current;
    dragY.current = null;
    dialogRef.current.style.transform = "";
    if (e.type === "pointerup" && moved > 90) dialogRef.current.close();
  };

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} className={`sheet-dialog sheet ${wide ? "sheet-wide" : ""}`}>
      <div className="flex min-h-0 flex-1 flex-col p-4 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-5">
        <div className="sheet-grip mb-3 flex shrink-0 items-start justify-between gap-2" onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd}>
          <div className="min-w-0">
            {eyebrow && (
              <div className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${accent}`}>
                {Icon && <Icon size={13} aria-hidden="true" />}
                <span>{eyebrow}</span>
              </div>
            )}
            <h2 id={titleId} className="mt-0.5 text-2xl font-bold leading-tight tracking-tight text-fg">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 font-mono text-xs leading-snug text-muted">{subtitle}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {headerExtra}
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-full bg-surface2 text-muted transition-colors hover:bg-line hover:text-fg"
              aria-label="Cerrar"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
          {children}
        </div>
        {footer && (
          <div className="mt-3 shrink-0 border-t border-line pt-3">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}
