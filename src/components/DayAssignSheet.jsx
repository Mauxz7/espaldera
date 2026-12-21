import { useId, useMemo, useState } from "react";
import { Calendar, Check, Coffee, ArrowLeftRight, RotateCcw, Trash2, Watch } from "lucide-react";
import { DAYS, DAYS_LONG } from "../lib/dates.js";
import { MAIN, TAG } from "../lib/planner.js";
import {
  PLANNABLE_FITBIT_CATALOG,
  PLANNABLE_FITBIT_ITEMS,
  findPlannableFitbit,
  plannedFitbitShortLabel,
} from "../lib/workouts.js";
import { SheetDialog } from "./SheetDialog.jsx";
import { WorkoutIcon, workoutKindTone } from "./WorkoutIcon.jsx";
import { btnCls } from "./ui.jsx";

const DAYS_SHORT_LOWER = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

const SESSION_CHOICES = [
  { id: "d1", tag: TAG.d1, label: "Empuje (d1)", sub: "Pecho, hombro y tríceps" },
  { id: "d5", tag: TAG.d5, label: "Tracción (d5)", sub: "Espalda y bíceps" },
  { id: "d2", tag: TAG.d2, label: "Pierna & Core (d2)", sub: "Sentadilla, RDL y pistol" },
  { id: "d4", tag: TAG.d4, label: "Torso (d4)", sub: "Espaldera, correas y mancuernas" },
  { id: "d3", tag: TAG.d3, label: "Run · Plan 10K (d3)", sub: "Carrera larga o base" },
  { id: null, tag: null, label: "Descanso", sub: "Día libre para recuperar" },
];

export const COUNT_AS_OPTIONS = [
  { value: "d3", label: "Cardio / Running (d3)", shortLabel: "Cardio" },
  { value: "d1", label: "Empuje (d1)", shortLabel: "Empuje" },
  { value: "d5", label: "Tracción (d5)", shortLabel: "Tracción" },
  { value: "d2", label: "Pierna & Core (d2)", shortLabel: "Pierna" },
  { value: "d4", label: "Torso (d4)", shortLabel: "Torso" },
  { value: "none", label: "Solo actividad extra", shortLabel: "Actividad extra" },
];

export function countAsShortLabel(countAs) {
  return COUNT_AS_OPTIONS.find((o) => o.value === countAs)?.shortLabel || "Actividad extra";
}

function findMovableOriginIdx(arr, fixed, pinned, targetDayIdx, rid) {
  if (!rid || !Array.isArray(arr)) return -1;
  const matches = [];
  for (let i = 0; i < 7; i++) {
    if (i === targetDayIdx || (fixed && fixed[i])) continue;
    if (arr[i] === rid) matches.push(i);
  }
  if (!matches.length) return -1;
  const unpinned = matches.find((i) => !pinned || !Object.prototype.hasOwnProperty.call(pinned, i));
  return unpinned !== undefined ? unpinned : matches[0];
}

/**
 * Hoja móvil-primero para asignar, mover, intercambiar o planear un deporte de Fitbit en un día de `Mi semana`.
 */
export function DayAssignSheet({
  dayIdx,
  wp,
  onAssign,
  onSwap,
  onSetPlannedFitbit,
  onClearPin,
  onClose,
}) {
  const sportSelectId = useId();
  const countAsSelectId = useId();

  const currentFitbit = (wp?.activePlannedFitbit && wp.activePlannedFitbit[dayIdx])
    || (wp?.plannedFitbit && wp.plannedFitbit[dayIdx])
    || null;
  const currentRid = !currentFitbit && wp?.arr ? (wp.arr[dayIdx] || null) : null;
  const hasManualPin = Boolean(wp?.pinned && Object.prototype.hasOwnProperty.call(wp.pinned, dayIdx));

  const defaultSport = useMemo(
    () => (currentFitbit?.exerciseType && findPlannableFitbit(currentFitbit.exerciseType))
      || findPlannableFitbit("SOCCER")
      || PLANNABLE_FITBIT_ITEMS[0],
    [currentFitbit],
  );

  const [selectedType, setSelectedType] = useState(() => defaultSport?.exerciseType || "SOCCER");
  const [countAs, setCountAs] = useState(() => currentFitbit?.countAs || defaultSport?.defaultCountAs || "d3");

  if (!Number.isInteger(dayIdx) || dayIdx < 0 || dayIdx > 6) return null;

  const isToday = dayIdx === wp?.todayIdx;
  const isTomorrow = dayIdx === (wp?.todayIdx ?? -10) + 1;
  const dayTitle = `${DAYS_LONG[dayIdx]}${isToday ? " · Hoy" : isTomorrow ? " · Mañana" : ""}`;
  const targetDayPhrase = isToday ? "a hoy" : `al ${DAYS_SHORT_LOWER[dayIdx]}`;

  let currentLabel = "Descanso";
  if (currentFitbit) {
    currentLabel = currentFitbit.countAs && currentFitbit.countAs !== "none"
      ? `${currentFitbit.label} (Fitbit → ${countAsShortLabel(currentFitbit.countAs)})`
      : `${currentFitbit.label} (Fitbit · extra)`;
  } else if (currentRid) {
    const match = SESSION_CHOICES.find((s) => s.id === currentRid);
    currentLabel = `${match ? match.label : currentRid}${hasManualPin ? " · fijado" : ""}`;
  } else if (hasManualPin) {
    currentLabel = "Descanso · fijado";
  }

  const handleSportChange = (nextType) => {
    setSelectedType(nextType);
    const meta = findPlannableFitbit(nextType);
    if (meta) setCountAs(meta.defaultCountAs);
  };

  const handleSaveFitbit = (e) => {
    e.preventDefault();
    const meta = findPlannableFitbit(selectedType);
    if (!meta) return;
    onSetPlannedFitbit?.(dayIdx, {
      exerciseType: meta.exerciseType,
      label: meta.label,
      kind: meta.kind,
      countAs,
    });
    onClose?.();
  };

  const handleRemoveFitbit = () => {
    onSetPlannedFitbit?.(dayIdx, null);
    onClose?.();
  };

  const handlePickSession = (rid) => {
    onAssign?.(dayIdx, rid);
    onClose?.();
  };

  const handleSwapDay = (otherIdx) => {
    onSwap?.(dayIdx, otherIdx);
    onClose?.();
  };

  const handleClearPin = () => {
    onClearPin?.(dayIdx);
    onClose?.();
  };

  const footer = (
    <div className="flex flex-wrap items-center gap-2">
      {hasManualPin && (
        <button
          type="button"
          onClick={handleClearPin}
          className={btnCls("ghost", "min-h-[44px] flex-1 px-3 text-xs")}
        >
          <RotateCcw size={15} aria-hidden="true" />
          Volver a automático
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        className={btnCls("ghost", `min-h-[44px] px-4 text-sm ${hasManualPin ? "" : "w-full"}`)}
      >
        Cerrar
      </button>
    </div>
  );

  return (
    <SheetDialog
      eyebrow="Organizar día"
      icon={Calendar}
      accent="text-accent"
      title={dayTitle}
      subtitle={`Actual: ${currentLabel}`}
      footer={footer}
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Bloque 1: Elegir o mover sesión a este día */}
        <div>
          <div className="mb-2 text-xs font-medium text-muted">Elegir o mover sesión a este día</div>
          <div className="space-y-1.5" role="group" aria-label="Elegir o mover sesión a este día">
            {SESSION_CHOICES.map((opt) => {
              const active = !currentFitbit && currentRid === opt.id && (opt.id !== null || hasManualPin || currentRid === null);
              const originIdx = opt.id && currentRid !== opt.id
                ? findMovableOriginIdx(wp?.arr, wp?.fixed, wp?.pinned, dayIdx, opt.id)
                : -1;
              const moveHint = originIdx >= 0
                ? `Se mueve del ${DAYS_SHORT_LOWER[originIdx]} ${targetDayPhrase}`
                : opt.sub;
              return (
                <button
                  key={opt.id || "rest"}
                  type="button"
                  onClick={() => handlePickSession(opt.id)}
                  aria-pressed={active}
                  className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left transition active:scale-[0.99] ${
                    active
                      ? "bg-accent/12 ring-1 ring-inset ring-accent/55"
                      : "bg-surface3 hover:bg-surface2"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {opt.tag ? (
                        <span className="inline-flex rounded-md bg-surface2 px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent">
                          {opt.tag}
                        </span>
                      ) : (
                        <Coffee size={13} className="text-muted" aria-hidden="true" />
                      )}
                      <span className="text-sm font-semibold text-fg">{opt.label}</span>
                    </div>
                    <div className={`mt-0.5 text-xs ${originIdx >= 0 ? "text-accent" : "text-muted"}`}>
                      {moveHint}
                    </div>
                  </div>
                  {active && <Check size={17} className="shrink-0 text-accent" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bloque 2: Planear deporte de Fitbit en este día */}
        <form onSubmit={handleSaveFitbit} className="space-y-3 rounded-2xl bg-surface3 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-good">
            <Watch size={14} aria-hidden="true" />
            <span>Planear deporte de Fitbit en este día</span>
          </div>

          <div className="space-y-1">
            <label htmlFor={sportSelectId} className="block text-xs font-medium text-muted">
              Deporte o actividad
            </label>
            <select
              id={sportSelectId}
              name="fitbitSport"
              value={selectedType}
              onChange={(e) => handleSportChange(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 py-2 text-base text-fg sm:text-sm"
            >
              {PLANNABLE_FITBIT_CATALOG.map((cat) => (
                <optgroup key={cat.group} label={cat.group} className="bg-surface text-fg">
                  {cat.items.map((item) => (
                    <option key={item.exerciseType} value={item.exerciseType} className="bg-surface text-fg">
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor={countAsSelectId} className="block text-xs font-medium text-muted">
              Cuenta como
            </label>
            <select
              id={countAsSelectId}
              name="fitbitCountAs"
              value={countAs}
              onChange={(e) => setCountAs(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 py-2 text-base text-fg sm:text-sm"
            >
              {COUNT_AS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-surface text-fg">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2 pt-0.5">
            <button type="submit" className={btnCls("primary", "min-h-[44px] flex-1 px-4 text-sm")}>
              <WorkoutIcon workout={{ exerciseType: selectedType }} size={16} className={workoutKindTone({ exerciseType: selectedType }).textCls} />
              Guardar deporte
            </button>
            {currentFitbit && (
              <button
                type="button"
                onClick={handleRemoveFitbit}
                className={btnCls("ghost", "min-h-[44px] px-3 text-xs text-warn hover:text-warn")}
              >
                <Trash2 size={15} aria-hidden="true" />
                Quitar deporte
              </button>
            )}
          </div>
        </form>

        {/* Bloque 3: Intercambiar con otro día */}
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
            <ArrowLeftRight size={13} aria-hidden="true" />
            <span>Intercambiar con otro día</span>
          </div>
          <div className="grid grid-cols-7 gap-1" role="group" aria-label="Intercambiar con otro día de la semana">
            {DAYS.map((dayLetter, idx) => {
              const isSelf = idx === dayIdx;
              const isFixed = Boolean(wp?.fixed && wp.fixed[idx]);
              const pf = (wp?.activePlannedFitbit && wp.activePlannedFitbit[idx]) || null;
              const rid = wp?.arr ? wp.arr[idx] : null;
              const shortText = isFixed
                ? "✓"
                : pf
                  ? plannedFitbitShortLabel(pf)
                  : rid && MAIN.includes(rid)
                    ? TAG[rid]
                    : "—";
              const disabled = isSelf || isFixed;
              return (
                <button
                  key={dayLetter + idx}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSwapDay(idx)}
                  aria-label={
                    isSelf
                      ? `${DAYS_LONG[idx]} (día seleccionado)`
                      : isFixed
                        ? `${DAYS_LONG[idx]} ya completado`
                        : `Intercambiar ${DAYS_LONG[dayIdx]} con ${DAYS_LONG[idx]}`
                  }
                  className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl px-1 py-1 text-center transition ${
                    isSelf
                      ? "bg-accent/18 text-accent ring-1 ring-inset ring-accent/50"
                      : isFixed
                        ? "bg-surface3 text-muted/40"
                        : "bg-surface2 text-fg hover:bg-line active:scale-[0.97]"
                  } disabled:cursor-not-allowed`}
                >
                  <span className="text-[10px] font-semibold leading-none">{dayLetter}</span>
                  <span className={`mt-1 font-mono text-[9px] font-bold leading-none ${pf ? "text-good" : ""}`}>
                    {shortText}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </SheetDialog>
  );
}
