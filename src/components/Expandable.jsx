import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useMedia } from "../lib/useMedia.js";
import { SheetDialog } from "./SheetDialog.jsx";
import { Tile } from "./Tile.jsx";

/**
 * Sección que en el celular se resume en un cuadro (`tile`) o una fila (`row`) y abre su contenido
 * completo en una ventana. En iPad y Mac muestra el contenido tal cual.
 * `onOpen` reemplaza la ventana propia cuando ya existe una hoja de detalle.
 * `keepCards` conserva el vidrio de las tarjetas internas (secciones con varias tarjetas).
 */
export function Expandable({ kind = "row", title, desc = null, value = null, unit = null, stale = null, visual = null, icon: Icon = null, onOpen = null, keepCards = false, children }) {
  const compact = useMedia("(max-width: 767px)");
  const [open, setOpen] = useState(false);
  if (!compact) return children;
  const openProps = { onClick: () => (onOpen ? onOpen() : setOpen(true)), "aria-haspopup": "dialog" };
  return (
    <>
      {kind === "tile" ? (
        <Tile title={title} value={value} unit={unit} stale={stale} className={`h-full ${value == null ? "tile-low" : ""}`} {...openProps}>
          {visual || (desc && <span className="text-[13px] leading-snug">{desc}</span>)}
        </Tile>
      ) : (
        <button type="button" className="card flex min-h-[58px] w-full items-center gap-3 px-3.5 py-2.5 text-left active:scale-[0.99]" {...openProps}>
          {Icon && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent"><Icon size={17} aria-hidden="true" /></span>}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold leading-tight text-fg">{title}</span>
            {desc && <span className="mt-0.5 block truncate text-[13px] text-muted">{desc}</span>}
          </span>
          {value != null && <span className="shrink-0 font-mono text-[15px] font-semibold tabular-nums text-fg">{value}</span>}
          <ChevronRight size={16} className="shrink-0 text-faint" aria-hidden="true" />
        </button>
      )}
      {open && (
        <SheetDialog title={title} onClose={() => setOpen(false)}>
          <div className={keepCards ? "sheet-cards" : "sheet-block"}>{children}</div>
        </SheetDialog>
      )}
    </>
  );
}
