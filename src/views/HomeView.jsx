import { useId, useMemo, useState } from "react";
import { Play, Watch, Check, Coffee, Moon, Building2, Home, BatteryLow, ChevronRight, Shuffle, SlidersHorizontal, Minus, Plus, Footprints, X, Dumbbell } from "lucide-react";
import { dkey, addDays, DAYS, DAYS_LONG } from "../lib/dates.js";
import { usePersisted } from "../lib/storage.js";
import { BLOCK_WEEKS, routineById } from "../data/program.js";
import { getActiveRoutine } from "../lib/routines.js";
import { MAIN, TAG, DEFAULT_WEEK_TARGETS, WEEK_TARGET_PRESETS, countMainCodes } from "../lib/planner.js";
import { PLANNABLE_FITBIT_CATALOG, findPlannableFitbit, plannedFitbitShortLabel } from "../lib/workouts.js";
import { weekProgress, todayPlan, buildTodayBevelBanner } from "../lib/home.js";
import { lastNight, isPoorSleep, fmtSleep } from "../lib/sleep.js";
import { DEFAULT_LAYOUT_PREFS, getVisibleOrder, isCustomLayout, normalizeLayoutPrefs } from "../lib/layoutPrefs.js";
import { Ring, Card, SectionTitle, btnCls } from "../components/ui.jsx";
import { recoveryTone } from "../components/HealthRings.jsx";
import { SheetDialog } from "../components/SheetDialog.jsx";
import { LayoutSheet } from "../components/LayoutSheet.jsx";
import { WorkoutLinkSheet } from "../components/WorkoutLinkSheet.jsx";
import { DayAssignSheet, COUNT_AS_OPTIONS, countAsShortLabel } from "../components/DayAssignSheet.jsx";
import { WorkoutIcon, workoutKindTone } from "../components/WorkoutIcon.jsx";
import { BlockCard } from "../components/BlockCard.jsx";
import { BodyFreshnessCard } from "../components/BodyFreshnessCard.jsx";
import { NutritionHomeCard } from "../components/NutritionHomeCard.jsx";
import { IdentityCard } from "../components/IdentityCard.jsx";
import { ReviewCard } from "../components/ReviewCard.jsx";
import { HabitsMini } from "../components/Habits.jsx";
import { useFitbitShortcut, buildFitbitShortcutUrl } from "../components/FitbitShortcutCard.jsx";

const ROUTINE_ROWS = [
  { id: "d1", label: "Empuje", sub: "Pecho, hombro y tríceps" },
  { id: "d5", label: "Tracción", sub: "Espalda y bíceps" },
  { id: "d2", label: "Pierna & Core", sub: "Sentadilla, RDL y pistol" },
  { id: "d4", label: "Torso", sub: "Espaldera, correas y mancuernas" },
  { id: "d3", label: "Running", sub: "Trote y tobillos" },
];

const sameTargets = (a, b) => MAIN.every((c) => (a?.[c] || 0) === (b?.[c] || 0));

function formatMixSummary(targets) {
  const shortName = { d1: "Empuje", d2: "Pierna", d3: "Run", d4: "Torso", d5: "Tracción" };
  return ["d1", "d5", "d2", "d4", "d3"].filter((c) => MAIN.includes(c) && (targets?.[c] || 0) > 0)
    .map((c) => `${targets[c]}× ${shortName[c]}`)
    .join(" · ");
}

const DAYS_SHORT_TITLE = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function pickDefaultFitbitDayIdx(todayIdx, fixed) {
  const safeToday = Number.isInteger(todayIdx) ? todayIdx : 0;
  if (safeToday >= 0 && safeToday + 1 < 7 && !(fixed && fixed[safeToday + 1])) return safeToday + 1;
  for (let i = Math.max(0, safeToday); i < 7; i++) {
    if (!(fixed && fixed[i])) return i;
  }
  for (let i = 0; i < 7; i++) {
    if (!(fixed && fixed[i])) return i;
  }
  return Math.max(0, Math.min(6, safeToday));
}

function WeekTargetsSheet({ targets, fixed, todayIdx, plannedFitbit, onSetPlannedFitbit, onApply, onClose }) {
  const [draft, setDraft] = useState(() => ({ ...DEFAULT_WEEK_TARGETS, ...(targets || {}) }));
  const [applyFuture, setApplyFuture] = useState(false);
  const [fitDayIdx, setFitDayIdx] = useState(() => pickDefaultFitbitDayIdx(todayIdx, fixed));
  const [fitType, setFitType] = useState("SOCCER");
  const [fitCountAs, setFitCountAs] = useState(() => findPlannableFitbit("SOCCER")?.defaultCountAs || "d3");
  const futureCheckboxId = useId();
  const fitDayId = useId();
  const fitSportId = useId();
  const fitCountAsId = useId();
  const doneCounts = useMemo(() => countMainCodes(fixed), [fixed]);
  const draftTotal = MAIN.reduce((acc, c) => acc + (draft[c] || 0), 0);
  const scheduledFitbitList = useMemo(
    () => Object.entries(plannedFitbit || {})
      .map(([k, v]) => ({ idx: Number(k), entry: v }))
      .filter((item) => Number.isInteger(item.idx) && item.idx >= 0 && item.idx <= 6 && item.entry && !(fixed && fixed[item.idx]))
      .sort((a, b) => a.idx - b.idx),
    [plannedFitbit, fixed],
  );

  const adjust = (id, delta) => {
    setDraft((prev) => {
      const cur = prev[id] || 0;
      const curTotal = MAIN.reduce((acc, c) => acc + (prev[c] || 0), 0);
      if (delta > 0 && curTotal >= 7) return prev;
      const nextVal = Math.max(0, Math.min(7, cur + delta));
      return { ...prev, [id]: nextVal };
    });
  };

  const applyPreset = (presetTargets) => {
    setDraft({ ...presetTargets });
  };

  const handleFitSportChange = (nextType) => {
    setFitType(nextType);
    const meta = findPlannableFitbit(nextType);
    if (meta) setFitCountAs(meta.defaultCountAs);
  };

  const handleAddFitbit = () => {
    const meta = findPlannableFitbit(fitType);
    if (!meta || (fixed && fixed[fitDayIdx])) return;
    onSetPlannedFitbit?.(fitDayIdx, {
      exerciseType: meta.exerciseType,
      label: meta.label,
      kind: meta.kind,
      countAs: fitCountAs,
    });
  };

  const handleApply = () => {
    if (draftTotal < 1) return;
    onApply(draft, { applyFuture });
    onClose();
  };

  const footer = (
    <div className="flex items-center gap-2">
      <button type="button" onClick={onClose} className={btnCls("ghost", "px-4")}>
        Cancelar
      </button>
      <button
        type="button"
        onClick={handleApply}
        disabled={draftTotal < 1}
        className={btnCls("primary", "min-w-0 flex-1")}
      >
        Aplicar a mi semana
      </button>
    </div>
  );

  return (
    <SheetDialog
      eyebrow="Mi semana"
      icon={SlidersHorizontal}
      title="Elegir sesiones"
      subtitle={`${draftTotal} ${draftTotal === 1 ? "sesión" : "sesiones"} · máx. 7`}
      footer={footer}
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Presets rápidos de 1 toque */}
        <div>
          <div className="mb-2 text-xs font-medium text-muted">Atajos rápidos</div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Combinaciones rápidas">
            {WEEK_TARGET_PRESETS.map((p) => {
              const active = sameTargets(draft, p.targets);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.targets)}
                  aria-pressed={active}
                  className={`min-h-[42px] rounded-full px-3.5 py-2 text-left text-xs font-semibold transition-colors ${
                    active
                      ? "bg-accent/18 text-accent ring-1 ring-inset ring-accent/55"
                      : "bg-surface2 text-fg/90 hover:bg-line"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4 filas con controles táctiles − / cantidad / + */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Sesiones de esta semana</span>
            <span className={`font-mono font-semibold tabular-nums ${draftTotal === 0 ? "text-warn" : "text-fg"}`}>
              {draftTotal} {draftTotal === 1 ? "sesión" : "sesiones"} · máx. 7
            </span>
          </div>
          {ROUTINE_ROWS.map((row) => {
            const count = draft[row.id] || 0;
            const done = doneCounts[row.id] || 0;
            return (
              <div
                key={row.id}
                className="flex items-center justify-between gap-3 rounded-2xl bg-surface3 px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex rounded-md bg-surface2 px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent">
                      {TAG[row.id]}
                    </span>
                    <span className="text-[15px] font-semibold text-fg">{row.label}</span>
                    {done > 0 && (
                      <span className="rounded-full bg-good/12 px-2 py-0.5 text-[11px] font-semibold text-good">
                        {done} {done === 1 ? "hecha" : "hechas"}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">{row.sub}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => adjust(row.id, -1)}
                    disabled={count <= 0}
                    aria-label={`Quitar una sesión de ${row.label}`}
                    className="grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-xl bg-surface2 text-fg transition hover:bg-line active:scale-[0.97] disabled:pointer-events-none disabled:opacity-30"
                  >
                    <Minus size={17} aria-hidden="true" />
                  </button>
                  <span
                    aria-live="polite"
                    className="min-w-[2rem] text-center font-mono text-lg font-bold tabular-nums text-fg"
                  >
                    {count}
                  </span>
                  <button
                    type="button"
                    onClick={() => adjust(row.id, 1)}
                    disabled={draftTotal >= 7}
                    aria-label={`Sumar una sesión de ${row.label}`}
                    className="grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-xl bg-surface2 text-fg transition hover:bg-line active:scale-[0.97] disabled:pointer-events-none disabled:opacity-30"
                  >
                    <Plus size={17} aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
          {draftTotal === 0 && (
            <p role="alert" className="text-xs font-medium text-warn">
              Elige al menos 1 sesión para recalcular tu semana.
            </p>
          )}
        </div>

        {/* Planear deporte de Fitbit en un día concreto */}
        <div className="space-y-3 rounded-2xl bg-surface3 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-good">
              <Watch size={14} aria-hidden="true" />
              <span>Planear deporte de Fitbit</span>
            </div>
            <span className="text-[11px] text-muted">Cubre cuota y protege piernas</span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor={fitDayId} className="block text-xs font-medium text-muted">
                Día
              </label>
              <select
                id={fitDayId}
                name="plannedFitbitDay"
                value={fitDayIdx}
                onChange={(e) => setFitDayIdx(Number(e.target.value))}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 py-2 text-base text-fg sm:text-sm"
              >
                {DAYS_LONG.map((dayName, idx) => {
                  const isDone = Boolean(fixed && fixed[idx]);
                  const suffix = idx === todayIdx ? " (Hoy)" : idx === (todayIdx ?? -10) + 1 ? " (Mañana)" : "";
                  return (
                    <option key={dayName} value={idx} disabled={isDone} className="bg-surface text-fg">
                      {dayName}{suffix}{isDone ? " · ya hecha" : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor={fitSportId} className="block text-xs font-medium text-muted">
                Deporte de Fitbit
              </label>
              <select
                id={fitSportId}
                name="plannedFitbitSport"
                value={fitType}
                onChange={(e) => handleFitSportChange(e.target.value)}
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
          </div>

          <div className="space-y-1">
            <label htmlFor={fitCountAsId} className="block text-xs font-medium text-muted">
              Cuenta como
            </label>
            <select
              id={fitCountAsId}
              name="plannedFitbitCountAs"
              value={fitCountAs}
              onChange={(e) => setFitCountAs(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 py-2 text-base text-fg sm:text-sm"
            >
              {COUNT_AS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-surface text-fg">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleAddFitbit}
            disabled={Boolean(fixed && fixed[fitDayIdx])}
            className={btnCls("soft-good", "min-h-[44px] w-full text-sm font-semibold")}
          >
            <Plus size={16} aria-hidden="true" />
            Agregar al plan
          </button>

          {scheduledFitbitList.length > 0 && (
            <ul className="space-y-1 border-t border-line pt-2.5" aria-label="Deportes de Fitbit agendados esta semana">
              {scheduledFitbitList.map(({ idx, entry }) => (
                <li
                  key={`${idx}-${entry.exerciseType}`}
                  className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl bg-surface2 pl-3 pr-1 py-1 text-xs"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <WorkoutIcon workout={entry} size={14} className={`shrink-0 ${workoutKindTone(entry).textCls}`} />
                    <span className="truncate font-medium text-fg">
                      {DAYS_SHORT_TITLE[idx]} · {entry.label} → {countAsShortLabel(entry.countAs)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetPlannedFitbit?.(idx, null)}
                    aria-label={`Quitar ${entry.label} del ${DAYS_LONG[idx].toLowerCase()}`}
                    className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-xl text-muted transition hover:bg-line hover:text-warn"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Opción: solo esta semana vs próximas semanas */}
        <label
          htmlFor={futureCheckboxId}
          className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-2xl bg-surface3 px-3.5 py-3 transition hover:bg-surface2"
        >
          <span className="relative mt-0.5 grid h-6 w-6 shrink-0 place-items-center">
            <input
              id={futureCheckboxId}
              type="checkbox"
              checked={applyFuture}
              onChange={(e) => setApplyFuture(e.target.checked)}
              className="peer h-6 w-6 cursor-pointer appearance-none rounded-lg border border-faint bg-surface3 transition checked:border-accent checked:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            />
            <Check
              size={14}
              strokeWidth={3}
              aria-hidden="true"
              className="pointer-events-none absolute text-accentInk opacity-0 transition peer-checked:opacity-100"
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-fg">Usar también en próximas semanas</span>
            <span className="mt-0.5 block text-xs text-muted">
              {applyFuture
                ? "Se guardará como tu plantilla para las próximas semanas."
                : "Solo se aplica a esta semana; el lunes volverás a tu plantilla habitual."}
            </span>
          </span>
        </label>
      </div>
    </SheetDialog>
  );
}

function fitSlotLabel(slot, workout) {
  if (slot === "d3") return workout?.kind === "run" ? "Running" : "Cardio";
  if (slot === "d1") return "Empuje";
  if (slot === "d2") return "Pierna";
  if (slot === "d4") return "Torso";
  if (slot === "d5") return "Tracción";
  return "";
}

function WeekSection({ wp, log, routineVariants, onOpenTargets, onOpenLink, onOpenDayAssign }) {
  const today = dkey();
  const t = wp.info(today);
  const tm = wp.info(dkey(addDays(new Date(), 1)));
  const [dragIdx, setDragIdx] = useState(null);
  const [dropIdx, setDropIdx] = useState(null);
  const fitDays = wp.keys.map((k, i) => ({ i, f: wp.fit && wp.fit[i] })).filter((d) => d.f && d.f.training && d.f.training.length > 0);
  const extraDays = wp.keys.map((k, i) => ({ i, f: wp.fit && wp.fit[i] })).filter((d) => d.f && d.f.extra && d.f.extra.length > 0);
  const line = (x) => {
    const place = x.office ? "oficina" : "casa";
    if (x.plannedFitbit) {
      const dest = x.plannedFitbit.countAs && x.plannedFitbit.countAs !== "none"
        ? `Fitbit → ${countAsShortLabel(x.plannedFitbit.countAs)}`
        : "Fitbit · actividad extra";
      return `${place} · ${x.plannedFitbit.label} (${dest}) · despertar ${x.wake}`;
    }
    return `${place} · ${x.rid ? getActiveRoutine(x.rid, { routineVariants }).name + (x.evening ? " (de noche)" : "") : "descanso"} · despertar ${x.wake}`;
  };
  const mixSummary = formatMixSummary(wp.targets || DEFAULT_WEEK_TARGETS);

  return (
    <div>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="whitespace-nowrap text-[20px] font-bold tracking-tight">Mi semana</h2>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onOpenTargets}
            className="inline-flex min-h-[42px] items-center gap-1 whitespace-nowrap rounded-full bg-accent/12 px-3 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/20"
          >
            <SlidersHorizontal size={13} aria-hidden="true" />Elegir sesiones
          </button>
          <button
            type="button"
            onClick={wp.shuffle}
            className="inline-flex min-h-[42px] items-center gap-1 whitespace-nowrap rounded-full bg-surface2 px-3 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-line"
          >
            <Shuffle size={13} aria-hidden="true" />Reacomodar
          </button>
        </div>
      </div>
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span className="truncate">{mixSummary}</span>
          <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-fg/85">
            {wp.doneCount ?? 0}/{wp.totalTarget ?? 4} sesiones
          </span>
        </div>
        <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
          {wp.keys.map((k, i) => {
            const l = log[k];
            const planned = wp.arr[i];
            const isToday = k === today;
            const fit = wp.fit && wp.fit[i];
            const hasFitTraining = Boolean(fit && fit.training && fit.training.length > 0);
            const viaFitbit = !l && wp.fromFitbit && wp.fromFitbit[i];
            const plannedFitbit = !l && !viaFitbit && wp.activePlannedFitbit && wp.activePlannedFitbit[i];
            const isPinned = Boolean(!l && !viaFitbit && wp.pinned && Object.prototype.hasOwnProperty.call(wp.pinned, i));
            const isEditable = !l && !viaFitbit;
            const secondCode = wp.extraDone && wp.extraDone[i];
            const missed = !l && !viaFitbit && !plannedFitbit && planned && i < wp.todayIdx;
            const ring = l ? (routineById(l.r, undefined, l.v).low ? "bg-cool text-bg" : "bg-accent text-accentInk")
              : viaFitbit ? "bg-good text-bg"
              : plannedFitbit ? "border border-dashed border-good/80 bg-good/12 text-good"
              : planned ? `border border-dashed ${missed ? "border-line text-muted/60" : "border-accent text-accent"}`
              : isToday ? "border border-line text-muted" : "bg-surface2 text-muted";
            const dayAriaLabel = hasFitTraining
              ? `${DAYS_LONG[i]}: Fitbit, ${fit.main.type}, ${fit.total} min`
              : plannedFitbit
                ? `${DAYS_LONG[i]}: ${plannedFitbit.label} planeado (Fitbit). Tocar para cambiar o mover`
                : `${DAYS_LONG[i]}: ${planned ? getActiveRoutine(planned, { routineVariants }).name : "descanso"}. Tocar para cambiar o mover`;
            const dayAria = secondCode ? `${dayAriaLabel}. Segunda sesión: ${TAG[secondCode]}` : dayAriaLabel;
            const circleInner = (
              <div
                className={`relative grid h-9 w-9 place-items-center rounded-full font-mono text-[10px] font-bold transition ${ring} ${
                  isEditable && dropIdx === i ? "scale-105 bg-accent/15 ring-2 ring-accent" : ""
                }`}
              >
                {l ? TAG[l.r] : plannedFitbit ? (
                  <span className="flex flex-col items-center justify-center gap-0.5 leading-none">
                    <WorkoutIcon workout={plannedFitbit} size={11} />
                    <span className="text-[8px] font-bold tracking-tight">{plannedFitbitShortLabel(plannedFitbit)}</span>
                  </span>
                ) : planned ? TAG[planned] : ""}
                {hasFitTraining && (
                  <span className="absolute -right-0.5 -top-0.5 grid h-4 w-4 place-items-center rounded-full border border-surface bg-good text-bg">
                    <Watch size={9} strokeWidth={2.5} />
                  </span>
                )}
                {secondCode && (
                  <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-surface bg-good px-1 text-[7px] font-bold leading-[11px] text-bg">
                    +{TAG[secondCode]}
                  </span>
                )}
                {isPinned && (
                  <span
                    className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-accent ring-2 ring-surface"
                    title="Fijado manualmente"
                    aria-hidden="true"
                  />
                )}
              </div>
            );
            return (
              <div key={k} className="text-center">
                <div className={`text-[10px] ${isToday ? "font-semibold text-accent" : "text-muted"}`}>{DAYS[i]}</div>
                {isEditable ? (
                  <button
                    type="button"
                    onClick={() => onOpenDayAssign?.(i)}
                    draggable={Boolean(planned || plannedFitbit)}
                    onDragStart={(e) => {
                      setDragIdx(i);
                      if (e.dataTransfer) {
                        e.dataTransfer.setData("text/plain", String(i));
                        e.dataTransfer.effectAllowed = "move";
                      }
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setDropIdx(null);
                    }}
                    onDragOver={(e) => {
                      if (dragIdx !== null && dragIdx !== i) {
                        e.preventDefault();
                        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
                        if (dropIdx !== i) setDropIdx(i);
                      }
                    }}
                    onDragLeave={() => {
                      if (dropIdx === i) setDropIdx(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const raw = e.dataTransfer?.getData("text/plain");
                      const from = dragIdx !== null ? dragIdx : (raw !== "" && raw != null ? Number(raw) : null);
                      setDragIdx(null);
                      setDropIdx(null);
                      if (Number.isInteger(from) && from !== i) wp.swapDays?.(from, i);
                    }}
                    aria-label={dayAria}
                    title={planned || plannedFitbit ? "Toca para cambiar o arrastra para mover" : "Toca para asignar sesión"}
                    className={`mx-auto mt-0.5 flex min-h-[44px] w-full max-w-[44px] items-center justify-center rounded-full transition hover:bg-surface2 active:scale-95 ${
                      planned || plannedFitbit ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
                    }`}
                  >
                    {circleInner}
                  </button>
                ) : (
                  <div
                    className="mx-auto mt-0.5 flex min-h-[44px] w-full max-w-[44px] items-center justify-center"
                    aria-label={dayAria}
                  >
                    {circleInner}
                  </div>
                )}
                <button type="button" onClick={() => wp.toggleOffice(i)} aria-pressed={wp.office[i]} aria-label={`${DAYS_LONG[i]}: ${wp.office[i] ? "oficina" : "casa"}. Tocar para cambiar`} title={wp.office[i] ? "Oficina" : "Casa"}
                  className={`mx-auto mt-0.5 grid h-7 w-7 place-items-center rounded-lg transition ${wp.office[i] ? "bg-warn/12 text-warn" : "bg-surface2 text-muted hover:bg-line"}`}>
                  {wp.office[i] ? <Building2 size={13} /> : <Home size={13} />}
                </button>
                <button type="button" onClick={() => wp.toggleNight(i)} aria-pressed={wp.night[i]} aria-label={`${DAYS_LONG[i]}: noche ${wp.night[i] ? "libre, sin clase" : "con clase"}. Tocar para cambiar`} title={wp.night[i] ? "Noche libre" : "Noche con clase"}
                  className={`mx-auto mt-1 grid h-7 w-7 place-items-center rounded-lg transition ${wp.night[i] ? "bg-cool/12 text-cool" : "bg-surface2 text-muted/60 hover:bg-line"}`}>
                  <Moon size={13} />
                </button>
              </div>
            );
          })}
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1"><Building2 size={11} className="text-warn" />oficina</span>
          <span className="inline-flex items-center gap-1"><Home size={11} />casa</span>
          <span className="inline-flex items-center gap-1"><Moon size={11} className="text-cool" />noche libre</span>
          <span className="inline-flex items-center gap-1"><Watch size={11} className="text-good" />Fitbit</span>
          <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />fijado</span>
          <span>Toca o arrastra un día para mover su sesión.</span>
        </p>
        {fitDays.length > 0 && (
          <div className="mt-3 rounded-2xl bg-good/10 px-3 py-2.5 text-xs">
            <div className="mb-1.5 inline-flex items-center gap-1 px-1 font-semibold text-good"><Watch size={12} />Fitbit esta semana</div>
            <ul className="space-y-1">
              {fitDays.map(({ i, f }) => {
                const entries = Array.isArray(f.links) && f.links.length
                  ? f.links
                  : f.training.map((w) => ({
                      workout: w,
                      resolvedSlot: f.session && f.session.id === w.id && !log[wp.keys[i]] ? wp.fromFitbit?.[i] || null : null,
                      linkSource: f.session && f.session.id === w.id && !log[wp.keys[i]] ? "auto" : "none",
                      manualLink: null,
                    }));
                return entries.map((entry, idx) => {
                  const w = entry.workout;
                  const slotLabel = entry.resolvedSlot ? fitSlotLabel(entry.resolvedSlot, w) : null;
                  const hasShiftLog = Boolean(log[wp.keys[i]]);
                  return (
                    <li key={w.id || `${i}-${w.type}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => onOpenLink?.(w.id, i, entry)}
                        aria-label={`${DAYS_LONG[i]}: ${w.type} ${w.min} min${slotLabel ? `, asociado a ${slotLabel}` : ", actividad extra"}. Tocar para cambiar`}
                        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-surface2 active:scale-[0.99]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span className="shrink-0 text-muted">{DAYS[i]}:</span>
                          <WorkoutIcon workout={w} size={14} className={`shrink-0 ${workoutKindTone(w).textCls}`} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                              <span className="truncate font-medium text-fg">{w.type} {w.min} min</span>
                              {slotLabel ? (
                                <span className="font-semibold text-good">→ {slotLabel}</span>
                              ) : (
                                <span className="text-muted">{hasShiftLog ? "· Ya registrada en Shift" : "· Actividad extra"}</span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted">
                          {entry.manualLink && (
                            <span className="rounded-full bg-surface2 px-1.5 py-0.5 text-[10px] font-semibold text-fg/85">
                              Manual
                            </span>
                          )}
                          <ChevronRight size={14} aria-hidden="true" />
                        </span>
                      </button>
                    </li>
                  );
                });
              })}
            </ul>
          </div>
        )}
        {extraDays.length > 0 && (
          <div className="mt-2.5 rounded-2xl bg-surface3 px-3.5 py-2.5 text-xs">
            <div className="mb-1 inline-flex items-center gap-1 font-semibold text-cool"><Footprints size={12} />Actividad extra</div>
            <ul className="space-y-0.5 text-fg/85">
              {extraDays.map(({ i, f }) => (
                <li key={i} className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="text-muted">{DAYS[i]}:</span>
                  <span>{f.extra.map((w) => `${w.type} ${w.min} min`).join(" · ")}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-3 space-y-1 rounded-2xl bg-surface3 px-3.5 py-2.5 text-xs">
          <div><span className="text-muted">Hoy:</span> {line(t)}</div>
          <div><span className="text-muted">Mañana:</span> {line(tm)}</div>
        </div>
        {wp.capacity?.label && (
          <p className={`mt-2.5 text-xs ${wp.late ? "text-warn" : "text-muted"}`}>
            {wp.capacity.label}
          </p>
        )}
        <p className="mt-2.5 text-[11px] text-muted">Running nunca cae el día después de pierna, se evita repetir la misma rutina en días seguidos y los días de oficina se dejan para descanso o la sesión más corta. Si un día de oficina tiene la noche libre, la sesión va de noche y se evita madrugar a entrenar al día siguiente si también es de oficina. Los entrenos de fuerza, running, bici o deporte de Fitbit de 20 min o más cubren automáticamente su sesión semanal (toca cualquiera para cambiarlo), tras 30 min o más de otro deporte no se pone pierna al día siguiente, y las caminatas cotidianas aparecen aparte como actividad extra.</p>
      </Card>
    </div>
  );
}

export function HomeView({ wp, log, setLog = null, habits, setHabits, habitDefs, block, setBlock, goTrain, goHealth, goNutrition = null, wins, setWins, reviews, openReview, routineVariants, bevelHistory, workoutLinks = {}, onChangeWorkoutLink = null, customExercises = [], soreness = {}, setSoreness = null, layoutPrefs = DEFAULT_LAYOUT_PREFS, setLayoutPrefs = null, meals = {}, health = [], nutritionPrefs = {}, onOpenMealSheet = null }) {
  const today = dkey();
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [assignDayIdx, setAssignDayIdx] = useState(null);
  const [linkingWorkout, setLinkingWorkout] = useState(null);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const normLayout = useMemo(() => normalizeLayoutPrefs(layoutPrefs), [layoutPrefs]);
  const homeCustom = isCustomLayout("home", normLayout);
  const hiddenHomeCount = normLayout.home.hidden.length;
  const visibleIds = useMemo(() => getVisibleOrder("home", normLayout), [normLayout]);
  const [workouts] = usePersisted("workouts", []);
  const [fitbit] = useFitbitShortcut();
  const [sleep] = usePersisted("sleep", null);
  const night = lastNight(sleep, today);
  const info = wp.info(today);
  const plan = todayPlan({ info, logged: log[today], fromFitbit: wp.fromFitbit && wp.fromFitbit[wp.todayIdx] });
  const todayFitSession = wp.fit?.[wp.todayIdx]?.session || null;
  const routine = plan.rid ? getActiveRoutine(plan.rid, { routineVariants: plan.state === "done" && log[today]?.v ? { [plan.rid]: log[today].v } : routineVariants }) : null;
  const prog = useMemo(
    () => weekProgress({ keys: wp.keys, todayIdx: wp.todayIdx, fixed: wp.fixed, extraDone: wp.extraDone, habits, habitDefs, workouts, setLog, targets: wp.targets, workoutLinks, log }),
    [wp.keys, wp.todayIdx, wp.fixed, habits, habitDefs, workouts, setLog, wp.targets, workoutLinks, log],
  );
  const week = (block && block.week) || 1;
  const bw = BLOCK_WEEKS[week - 1];
  const next = wp.nextRid && plan.state === "rest" ? getActiveRoutine(wp.nextRid, { routineVariants }) : null;

  const bevelToday = (bevelHistory && (bevelHistory.byDate?.[today] || bevelHistory.today)) || null;
  const rec = bevelToday?.recovery || null;
  const strain = bevelToday?.strain || null;
  const recScore = typeof rec?.score === "number" ? rec.score : null;
  const recTone = recoveryTone(recScore);
  const bevelAdjustment = info.bevelAdjustment || wp.bevelAdjustment || null;
  const banner = buildTodayBevelBanner({ plan, night, bevelAdjustment });
  const bannerTitleCls = banner
    ? banner.tone === "good"
      ? "text-good"
      : banner.tone === "cool"
        ? "text-cool"
        : "text-warn"
    : "";

  const sleepDay = bevelToday?.sleep || null;
  const sleepScore = typeof sleepDay?.score === "number" ? sleepDay.score : null;
  const strainScore = typeof strain?.score === "number" ? strain.score : null;
  const hasRings = bevelToday && (recScore != null || sleepScore != null || strain?.target);
  const recSub = rec?.mode === "missing" ? "Esperando a Fitbit" : rec?.label || (rec?.mode === "estimated" ? "Estimada" : "—");

  const renderBlock = (id) => {
    switch (id) {
      case "rings":
        return hasRings ? (
          <Card as="button" type="button" onClick={goHealth} className="block w-full text-left transition active:scale-[0.99]" aria-label="Ver Salud">
            <div className="grid grid-cols-3 gap-1 pt-1">
              <Ring size="xl" value={recScore} goal={100} display={recScore != null ? `${recScore}%` : "—"} label="Recuperación" sub={recSub} color={recScore == null ? "muted" : recTone === "good" ? "ready" : recTone === "accent" ? "accent" : "warn"} />
              <Ring size="xl" value={sleepScore} goal={100} display={sleepScore != null ? `${sleepScore}%` : "—"} label="Sueño" sub={night ? fmtSleep(night.min) : "Sin datos"} color={sleepScore == null ? "muted" : "sleep"} />
              <Ring size="xl" value={strainScore ?? 0} goal={100} display={`${strainScore ?? 0}%`} label="Strain" sub={strain?.target ? `Meta ${strain.target.min}–${strain.target.max}%` : ""} color="strain" targetRange={strain?.target || null} />
            </div>
            {banner && (
              <div className="mt-4 flex items-start gap-2.5 border-t border-line pt-3.5 text-sm leading-snug text-fg/85">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${banner.tone === "good" ? "bg-good" : banner.tone === "cool" ? "bg-cool" : "bg-warn"}`} aria-hidden="true" />
                <p><span className={`font-semibold ${bannerTitleCls}`}>{banner.title}.</span> {banner.text}</p>
              </div>
            )}
          </Card>
        ) : null;

      case "today":
        return (
          <div>
            <SectionTitle
              aside={
                plan.state === "planned_fitbit"
                  ? (plan.plannedFitbit.countAs && plan.plannedFitbit.countAs !== "none"
                      ? `Fitbit → ${countAsShortLabel(plan.plannedFitbit.countAs)}`
                      : "Fitbit")
                  : (routine && plan.state !== "rest" ? routine.short : null)
              }
            >
              {plan.state === "rest" ? "Descanso" : plan.state === "planned_fitbit" ? "Deporte de hoy" : "Entreno de hoy"}
            </SectionTitle>
            <Card glow={plan.state === "done" || plan.state === "fitbit" || plan.state === "planned_fitbit" ? "good" : plan.state === "rest" ? null : "accent"}>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-surface2 px-2.5 py-1">{info.office ? <Building2 size={13} className="text-warn" /> : <Home size={13} />}{info.office ? "Oficina" : "Casa"}{(plan.state === "planned" || plan.state === "planned_fitbit") && !plan.evening ? ` · ${info.wake}` : ""}</span>
                {(plan.state === "planned" || plan.state === "planned_fitbit") && plan.evening && <span className="inline-flex items-center gap-1.5 rounded-full bg-surface2 px-2.5 py-1"><Moon size={13} className="text-cool" />De noche</span>}
                {!hasRings && night && <span className={`rounded-full bg-surface2 px-2.5 py-1 ${isPoorSleep(night) ? "text-warn" : ""}`}>Dormiste {fmtSleep(night.min)}</span>}
              </div>

              {plan.state === "rest" ? (
                <>
                  <h3 className="flex items-center gap-2 text-[22px] font-bold leading-tight tracking-tight"><Coffee size={22} className="text-muted" />Hoy toca recuperar</h3>
                  <p className="mt-1 text-sm text-muted">Una caminata suave o 10 min de movilidad suman sin cargar rodillas ni tobillos.{next ? ` Lo siguiente: ${next.name}.` : ""}</p>
                  {banner && !hasRings && (
                    <p className="mt-3 text-sm"><span className={`font-semibold ${bannerTitleCls}`}>{banner.title}.</span> {banner.text}</p>
                  )}
                  <button onClick={() => goTrain("low")} className={btnCls("ghost", "mt-4 w-full")}>
                    <BatteryLow size={17} />Sesión suave de 20 min
                  </button>
                </>
              ) : plan.state === "planned_fitbit" ? (
                <>
                  <h3 className="flex items-center gap-2 text-[22px] font-bold leading-tight tracking-tight">
                    <WorkoutIcon workout={plan.plannedFitbit} size={22} className={`shrink-0 ${workoutKindTone(plan.plannedFitbit).textCls}`} />
                    <span>Hoy toca {plan.plannedFitbit.label} (Fitbit)</span>
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    Se registrará automáticamente al sincronizar Fitbit
                    {plan.plannedFitbit.countAs && plan.plannedFitbit.countAs !== "none"
                      ? ` y contará para tu meta semanal de ${countAsShortLabel(plan.plannedFitbit.countAs)}.`
                      : " como actividad extra."}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2.5">
                    <button type="button" onClick={() => goTrain("low")} className={btnCls("ghost", "min-w-0 flex-1 basis-[9.5rem]")}>
                      <BatteryLow size={17} />Sesión suave
                    </button>
                    <button type="button" onClick={() => goTrain("free")} className={btnCls("ghost", "min-w-0 flex-1 basis-[9.5rem]")}>
                      <Dumbbell size={17} />Entreno libre
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h3 className="text-[22px] font-bold leading-tight tracking-tight">{routine.name}</h3>
                  <p className="mt-1 text-sm text-muted">{routine.focus}</p>
                  <div className="mt-3 flex gap-5">
                    <div className="text-xs text-muted"><b className="block font-mono text-[17px] font-bold text-fg">~{routine.minutes} min</b>Duración</div>
                    {strain?.target && <div className="text-xs text-muted"><b className="block font-mono text-[17px] font-bold text-fg">{strain.target.min}–{strain.target.max}%</b>Strain meta</div>}
                  </div>
                  {banner && !hasRings && (
                    <p className="mt-3 text-sm"><span className={`font-semibold ${bannerTitleCls}`}>{banner.title}</span> {banner.text}</p>
                  )}
                  {banner?.offerLow && (
                    <button onClick={() => goTrain("low")} className={btnCls("soft-warn", "mt-3 w-full")}>
                      <BatteryLow size={17} />Cambiar a sesión suave
                    </button>
                  )}
                  {plan.state === "done" && (
                    <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-good"><Check size={16} />Hecha hoy</p>
                  )}
                  {plan.state === "fitbit" && (
                    <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-good">
                      <Watch size={16} />
                      {todayFitSession
                        ? `Fitbit ya la registró hoy (${todayFitSession.type} · ${todayFitSession.min} min)`
                        : "Fitbit ya la registró hoy"}
                    </p>
                  )}
                  <div className="mt-4 flex gap-2.5">
                    {plan.state === "planned" ? (
                      <>
                        <button onClick={() => goTrain(plan.rid)} className={btnCls("primary", "flex-1")}>
                          <Play size={17} fill="currentColor" />Empezar
                        </button>
                        {!fitbit.hidden && (
                          <a href={buildFitbitShortcutUrl(fitbit.name)} onClick={() => goTrain(plan.rid)} className={btnCls("ghost", "flex-1")}>
                            <Watch size={17} />Con Fitbit
                          </a>
                        )}
                      </>
                    ) : (
                      <button onClick={() => goTrain(plan.rid)} className={btnCls("ghost", "w-full")}>
                        Ver rutina<ChevronRight size={16} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </Card>
          </div>
        );

      case "body":
        return (
          <BodyFreshnessCard
            mode="home"
            setLog={setLog}
            log={log}
            workouts={workouts}
            customExercises={customExercises}
            soreness={soreness}
            setSoreness={setSoreness}
            bevelHistory={bevelHistory}
            wp={wp}
            routineVariants={routineVariants}
            selectedDate={today}
            todayKey={today}
            onPickRoutine={goTrain}
          />
        );

      case "nutrition":
        return (
          <NutritionHomeCard
            meals={meals}
            health={health}
            nutritionPrefs={nutritionPrefs}
            todayKey={today}
            onOpenMealSheet={onOpenMealSheet}
            onOpenNutrition={goNutrition}
          />
        );

      case "weekRings":
        return (
          <div>
            <SectionTitle aside={`${prog.sessions.value} de ${prog.sessions.goal} sesiones`}>Esta semana</SectionTitle>
            <Card>
              <div className="grid grid-cols-3 gap-2">
                <Ring value={prog.sessions.value} goal={prog.sessions.goal} label="Sesiones" sub={`de ${prog.sessions.goal}`} color="accent" />
                <Ring value={prog.habits.value} goal={prog.habits.goal} label="Hábitos" sub={`días de ${prog.habits.goal}`} color="good" />
                <Ring value={prog.minutes.value} goal={prog.minutes.goal} label="Minutos" sub={`Fitbit · meta ${prog.minutes.goal}`} color="cool" />
              </div>
              {prog.extraCount > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-cool">
                    <Footprints size={13} aria-hidden="true" />Actividad extra
                  </span>
                  <span className="font-mono text-muted tabular-nums">
                    {prog.extraCount} {prog.extraCount === 1 ? "caminata" : "caminatas"} · {prog.extraMin} min
                  </span>
                </div>
              )}
            </Card>
          </div>
        );

      case "weekPlan":
        return (
          <WeekSection
            wp={wp}
            log={log}
            routineVariants={routineVariants}
            onOpenTargets={() => setTargetsOpen(true)}
            onOpenDayAssign={(dayIdx) => setAssignDayIdx(dayIdx)}
            onOpenLink={(workoutId, dayIdx, fallbackEntry) => setLinkingWorkout({ workoutId, dayIdx, fallbackEntry })}
          />
        );

      case "habits":
        return (
          <div>
            <SectionTitle>Hábitos de hoy</SectionTitle>
            <Card>
              <HabitsMini habits={habits} setHabits={setHabits} habitDefs={habitDefs} />
            </Card>
          </div>
        );

      case "identity":
        return <IdentityCard wp={wp} log={log} setLog={setLog} habits={habits} habitDefs={habitDefs} workoutLinks={workoutLinks} />;

      case "review":
        return <ReviewCard wins={wins} setWins={setWins} reviews={reviews} onOpenReview={openReview} />;

      case "block":
        return <BlockCard block={block} setBlock={setBlock} />;

      default:
        return null;
    }
  };

  const rendered = visibleIds
    .map((id) => ({ id, el: renderBlock(id) }))
    .filter((item) => item.el !== null);
  const splitIdx = Math.ceil(rendered.length / 2);
  const mainItems = rendered.slice(0, splitIdx);
  const asideItems = rendered.slice(splitIdx);

  return (
    <div className={asideItems.length > 0 ? "grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]" : "grid gap-5"}>
      <div className="min-w-0 space-y-5">
        <div className="flex items-end justify-between gap-3 px-1">
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-muted">{DAYS_LONG[wp.todayIdx]} · Semana {week} · {bw.label}</div>
            <h1 className="text-[32px] font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[36px]">Hoy</h1>
          </div>
          {setLayoutPrefs && (
            <button
              type="button"
              onClick={() => setLayoutOpen(true)}
              aria-label={homeCustom ? "Ordenar bloques de Inicio (personalizado)" : "Ordenar bloques de Inicio"}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors active:scale-[0.98] ${
                homeCustom
                  ? "bg-accent/12 text-accent ring-1 ring-inset ring-accent/40 hover:bg-accent/20"
                  : "bg-surface2 text-fg hover:bg-line"
              }`}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>Ordenar</span>
              {homeCustom && (
                hiddenHomeCount > 0 ? (
                  <span className="rounded-full bg-accent/20 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums leading-none text-accent">
                    −{hiddenHomeCount}
                  </span>
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                )
              )}
            </button>
          )}
        </div>

        {mainItems.map(({ id, el }) => (
          <div key={id} className="min-w-0" data-widget-id={id}>
            {el}
          </div>
        ))}

        {rendered.length === 0 && (
          <Card>
            <p className="text-sm text-muted">
              No hay bloques visibles disponibles ahora mismo.
            </p>
            {setLayoutPrefs && (
              <button
                type="button"
                onClick={() => setLayoutOpen(true)}
                className={btnCls("ghost", "mt-3 min-h-[44px] w-full text-sm")}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                Mostrar otros bloques
              </button>
            )}
          </Card>
        )}
      </div>

      {asideItems.length > 0 && (
        <aside className="grid min-w-0 content-start gap-5 md:grid-cols-2 xl:grid-cols-1">
          {asideItems.map(({ id, el }) => (
            <div key={id} className="min-w-0" data-widget-id={id}>
              {el}
            </div>
          ))}
        </aside>
      )}

      {targetsOpen && (
        <WeekTargetsSheet
          targets={wp.targets}
          fixed={wp.fixed}
          todayIdx={wp.todayIdx}
          plannedFitbit={wp.activePlannedFitbit || wp.plannedFitbit}
          onSetPlannedFitbit={(idx, entry) => wp.setPlannedFitbit?.(idx, entry)}
          onApply={(nextTargets, opts) => wp.setTargets(nextTargets, opts)}
          onClose={() => setTargetsOpen(false)}
        />
      )}

      {assignDayIdx !== null && (
        <DayAssignSheet
          dayIdx={assignDayIdx}
          wp={wp}
          onAssign={(idx, rid) => wp.assignDay?.(idx, rid)}
          onSwap={(fromIdx, toIdx) => wp.swapDays?.(fromIdx, toIdx)}
          onSetPlannedFitbit={(idx, entry) => wp.setPlannedFitbit?.(idx, entry)}
          onClearPin={(idx) => wp.clearPin?.(idx)}
          onClose={() => setAssignDayIdx(null)}
        />
      )}

      {linkingWorkout && (() => {
        const liveEntry = wp.fitLinks?.[linkingWorkout.workoutId] || linkingWorkout.fallbackEntry;
        const handleUpdate = onChangeWorkoutLink || wp.setWorkoutLink;
        return liveEntry?.workout ? (
          <WorkoutLinkSheet
            workout={liveEntry.workout}
            resolvedSlot={liveEntry.resolvedSlot}
            linkSource={liveEntry.linkSource}
            manualLink={liveEntry.manualLink}
            dayLabel={DAYS_LONG[linkingWorkout.dayIdx] || ""}
            onSelect={(id, val) => handleUpdate?.(id, val)}
            onResetAuto={(id) => handleUpdate?.(id, "auto")}
            onClose={() => setLinkingWorkout(null)}
          />
        ) : null;
      })()}

      {layoutOpen && setLayoutPrefs && (
        <LayoutSheet
          section="home"
          layoutPrefs={normLayout}
          onChangeLayout={setLayoutPrefs}
          onClose={() => setLayoutOpen(false)}
        />
      )}
    </div>
  );
}
