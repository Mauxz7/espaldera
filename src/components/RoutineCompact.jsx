import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Link2, Timer, X } from "lucide-react";
import { pad } from "../lib/dates.js";
import { exerciseRowInfo } from "../lib/routineRows.js";
import { SheetDialog } from "./SheetDialog.jsx";

function ExerciseRow({ item, onOpen }) {
  const { name, detail, doneCount, total, complete } = exerciseRowInfo(item);
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(item.ex.id)}
        aria-haspopup="dialog"
        className={`flex min-h-[58px] w-full items-center gap-3 py-2 text-left ${item.skipped ? "opacity-55" : ""}`}
      >
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl font-mono text-[15px] font-semibold ${complete ? "bg-good/12 text-good" : "bg-surface2 text-accent"}`}>
          {complete ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : item.ex.block}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[15px] font-semibold leading-tight text-fg ${item.skipped ? "line-through" : ""}`}>{name}</span>
          <span className="mt-0.5 block truncate text-[13px] text-muted">{item.skipped ? "Saltado hoy" : detail}</span>
        </span>
        {!item.skipped && (
          <span className={`shrink-0 font-mono text-[15px] font-semibold tabular-nums ${doneCount ? "text-fg" : "text-faint"}`} aria-label={`${doneCount} de ${total} series hechas`}>
            {doneCount}/{total}
          </span>
        )}
        <ChevronRight size={16} className="shrink-0 text-faint" aria-hidden="true" />
      </button>
    </li>
  );
}

/** Lista compacta de la rutina (celular): una fila por ejercicio; al tocarla se abre su ventana. */
export function RoutineList({ groups, onOpen }) {
  return (
    <div className="card px-3.5 py-1">
      <ul className="divide-y divide-line">
        {groups.map((g) => (g.kind === "superset" ? (
          <li key={`ss-${g.key}-${g.items[0].ex.id}`} className="py-1.5">
            <div className="flex items-center justify-between gap-2 pt-1 text-[13px] font-medium text-accent">
              <span className="inline-flex items-center gap-1.5"><Link2 size={13} aria-hidden="true" />Superset {g.key}</span>
              <span className="tabular-nums text-muted">Ronda {g.roundDone} de {g.roundTotal}</span>
            </div>
            <ul className="ml-1 border-l-2 border-accent/40 pl-2.5">
              {g.items.map((it) => <ExerciseRow key={it.ex.id} item={it} onOpen={onOpen} />)}
            </ul>
          </li>
        ) : <ExerciseRow key={g.item.ex.id} item={g.item} onOpen={onOpen} />))}
      </ul>
    </div>
  );
}

// El cronómetro flotante queda detrás de una ventana: aquí se ve el descanso en curso.
function RestReadout({ timer, onClear }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!timer || timer.paused) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [timer]);
  if (!timer) return <span className="text-sm text-faint">Sin descanso en marcha</span>;
  const secs = Math.ceil(Math.max(0, timer.paused ? timer.left : timer.endAt - now) / 1000);
  return (
    <span className="inline-flex items-center gap-2 text-sm text-muted" role="timer">
      <Timer size={16} className="text-accent" aria-hidden="true" />
      <b className="font-mono text-2xl font-semibold tabular-nums text-fg">{Math.floor(secs / 60)}:{pad(secs % 60)}</b>
      {onClear && (
        <button type="button" onClick={onClear} aria-label="Quitar descanso" className="grid h-11 w-9 place-items-center text-muted"><X size={16} aria-hidden="true" /></button>
      )}
    </span>
  );
}

/** Ventana de un ejercicio, con paso al anterior y al siguiente. */
export function ExerciseSheet({ items, exId, onChange, timer, onClearTimer, onClose, children }) {
  const top = useRef(null);
  useEffect(() => {
    const scroller = top.current?.parentElement;
    if (scroller) scroller.scrollTop = 0;
  }, [exId]);
  const idx = items.findIndex((it) => it.ex.id === exId);
  const item = items[idx];
  const step = (delta, label, Icon) => {
    const target = items[idx + delta];
    return (
      <button
        type="button"
        disabled={!target}
        onClick={() => onChange(target.ex.id)}
        aria-label={label}
        className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface2 text-fg transition active:scale-95 disabled:opacity-35"
      >
        <Icon size={20} aria-hidden="true" />
      </button>
    );
  };
  return (
    <SheetDialog
      eyebrow={`Bloque ${item.ex.block}, ${idx + 1} de ${items.length}`}
      title={exerciseRowInfo(item).name}
      onClose={onClose}
      footer={(
        <div className="flex items-center justify-between gap-3">
          {step(-1, "Ejercicio anterior", ChevronLeft)}
          <RestReadout timer={timer} onClear={onClearTimer} />
          {step(1, "Ejercicio siguiente", ChevronRight)}
        </div>
      )}
    >
      <div ref={top} className="sheet-block">{children}</div>
    </SheetDialog>
  );
}
