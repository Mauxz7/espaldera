import { useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Eye, EyeOff, GripVertical, RotateCcw, SlidersHorizontal } from "lucide-react";
import {
  LAYOUT_SECTIONS,
  isCustomLayout,
  moveWidget,
  normalizeLayoutPrefs,
  reorderWidget,
  resetSectionLayout,
  toggleWidgetVisibility,
} from "../lib/layoutPrefs.js";
import { SheetDialog } from "./SheetDialog.jsx";
import { btnCls } from "./ui.jsx";

/**
 * Hoja modal para reordenar y ocultar bloques en Inicio o Salud.
 */
export function LayoutSheet({ section, layoutPrefs, onChangeLayout, onClose }) {
  const [dragId, setDragId] = useState(null);
  const [dropId, setDropId] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const btnRefs = useRef(new Map());

  const norm = useMemo(() => normalizeLayoutPrefs(layoutPrefs), [layoutPrefs]);
  const sec = norm[section] || { order: [], hidden: [] };
  const hiddenSet = useMemo(() => new Set(sec.hidden), [sec.hidden]);
  const visibleCount = sec.order.length - hiddenSet.size;
  const custom = isCustomLayout(section, norm);

  const metaById = useMemo(() => {
    const list = LAYOUT_SECTIONS[section] || [];
    return Object.fromEntries(list.map((item) => [item.id, item]));
  }, [section]);

  const setBtnRef = (id, dir) => (el) => {
    const key = `${id}:${dir}`;
    if (el) btnRefs.current.set(key, el);
    else btnRefs.current.delete(key);
  };

  const focusBtn = (id, dir) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => btnRefs.current.get(`${id}:${dir}`)?.focus());
    }
  };

  const handleMove = (id, delta, currentIdx) => {
    const meta = metaById[id];
    const nextIdx = currentIdx + delta;
    if (nextIdx < 0 || nextIdx >= sec.order.length) return;
    const next = moveWidget(norm, section, id, delta);
    onChangeLayout?.(next);
    if (meta) {
      setAnnouncement(`${meta.label} movido a la posición ${nextIdx + 1} de ${sec.order.length}.`);
    }
    // Si el botón activado quedó deshabilitado en el extremo, mantiene el foco en el control opuesto del mismo bloque.
    if (delta < 0 && nextIdx === 0) focusBtn(id, "down");
    else if (delta > 0 && nextIdx === sec.order.length - 1) focusBtn(id, "up");
  };

  const handleToggle = (id) => {
    const meta = metaById[id];
    const wasHidden = hiddenSet.has(id);
    const next = toggleWidgetVisibility(norm, section, id);
    onChangeLayout?.(next);
    if (meta) {
      setAnnouncement(wasHidden ? `${meta.label} visible.` : `${meta.label} oculto.`);
    }
  };

  const handleReset = () => {
    const next = resetSectionLayout(norm, section);
    onChangeLayout?.(next);
    setAnnouncement("Orden predeterminado restaurado.");
  };

  const title = section === "home" ? "Ordenar Inicio" : "Ordenar Salud";
  const eyebrow = section === "home" ? "Inicio" : "Salud";

  const footer = (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleReset}
        disabled={!custom}
        className={btnCls("ghost", "min-h-[44px] flex-1 px-3 text-xs")}
      >
        <RotateCcw size={15} aria-hidden="true" />
        Restaurar orden
      </button>
      <button
        type="button"
        onClick={onClose}
        className={btnCls("primary", "min-h-[44px] flex-1 px-4 text-sm")}
      >
        Listo
      </button>
    </div>
  );

  return (
    <SheetDialog
      eyebrow={eyebrow}
      icon={SlidersHorizontal}
      accent="text-accent"
      title={title}
      subtitle="Mueve bloques hacia arriba o abajo u oculta los que menos uses. Se sincroniza entre tu iPhone y Mac."
      footer={footer}
      onClose={onClose}
    >
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>

      <ol
        role="list"
        aria-label={section === "home" ? "Bloques de Inicio" : "Bloques de Salud"}
        className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white/[0.04]"
      >
        {sec.order.map((id, index) => {
          const meta = metaById[id];
          if (!meta) return null;
          const isHidden = hiddenSet.has(id);
          const isDragging = dragId === id;
          const isDropTarget = dropId === id && dragId !== id;
          const isLastVisible = !isHidden && visibleCount <= 1;

          return (
            <li
              key={id}
              draggable
              data-layout-row={id}
              onDragStart={(e) => {
                setDragId(id);
                if (e.dataTransfer) {
                  e.dataTransfer.setData("text/plain", id);
                  e.dataTransfer.effectAllowed = "move";
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
                if (dropId !== id) setDropId(id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget) && dropId === id) {
                  setDropId(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = dragId || e.dataTransfer?.getData("text/plain") || null;
                setDragId(null);
                setDropId(null);
                if (from && from !== id) {
                  const next = reorderWidget(norm, section, from, id);
                  onChangeLayout?.(next);
                  const movedMeta = metaById[from];
                  const nextPos = next[section].order.indexOf(from) + 1;
                  if (movedMeta) {
                    setAnnouncement(`${movedMeta.label} movido a la posición ${nextPos} de ${sec.order.length}.`);
                  }
                }
              }}
              onDragEnd={() => {
                setDragId(null);
                setDropId(null);
              }}
              className={`flex items-center gap-2 py-2 pl-2 pr-1.5 transition ${
                isDropTarget
                  ? "bg-accent/10 ring-1 ring-inset ring-accent/70"
                  : isHidden
                    ? "bg-white/[0.02]"
                    : ""
              } ${isDragging ? "opacity-55" : ""}`}
            >
              <span
                aria-hidden="true"
                className="shrink-0 cursor-grab select-none p-0.5 text-muted/70 active:cursor-grabbing"
                style={{ WebkitUserSelect: "none" }}
              >
                <GripVertical size={16} />
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`text-sm font-semibold leading-snug ${isHidden ? "text-fg/65" : "text-fg"}`}>
                    {meta.label}
                  </span>
                  {isHidden && (
                    <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] font-semibold text-muted">
                      Oculto
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {meta.description}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  ref={setBtnRef(id, "up")}
                  type="button"
                  onClick={() => handleMove(id, -1, index)}
                  disabled={index === 0}
                  aria-label={`Subir ${meta.label}`}
                  className="grid h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-xl bg-white/[0.07] text-fg transition hover:bg-white/[0.13] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-30"
                >
                  <ChevronUp size={17} aria-hidden="true" />
                </button>
                <button
                  ref={setBtnRef(id, "down")}
                  type="button"
                  onClick={() => handleMove(id, 1, index)}
                  disabled={index === sec.order.length - 1}
                  aria-label={`Bajar ${meta.label}`}
                  className="grid h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-xl bg-white/[0.07] text-fg transition hover:bg-white/[0.13] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-30"
                >
                  <ChevronDown size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggle(id)}
                  disabled={isLastVisible}
                  aria-label={isHidden ? `Mostrar ${meta.label}` : `Ocultar ${meta.label}`}
                  aria-pressed={!isHidden}
                  className={`grid h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-xl transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-30 ${
                    isHidden
                      ? "bg-white/[0.05] text-muted hover:bg-white/[0.11] hover:text-fg"
                      : "bg-white/[0.08] text-fg hover:bg-white/[0.14]"
                  }`}
                >
                  {isHidden ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </SheetDialog>
  );
}
