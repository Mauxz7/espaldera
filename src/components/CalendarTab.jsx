import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { fmtShort } from "../lib/dates.js";
import { Card, Chip } from "./ui.jsx";
import { WorkoutIcon, workoutKindTone } from "./WorkoutIcon.jsx";

const WEEKDAY_HEADS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

const DONE_CHIP_CLS = {
  str: "bg-str text-accentInk",
  accent: "bg-accent text-accentInk",
  run: "bg-run text-accentInk",
  cool: "bg-cool text-accentInk",
  bike: "bg-bike text-accentInk",
  good: "bg-good text-accentInk",
  other: "bg-other text-accentInk",
};

const PLANNED_CHIP_CLS = {
  str: "bg-str/16 text-str",
  accent: "bg-accent/16 text-accent",
  run: "bg-run/16 text-run",
  cool: "bg-cool/16 text-cool",
  bike: "bg-bike/16 text-bike",
  good: "bg-good/16 text-good",
  other: "bg-other/16 text-other",
};

/**
 * Vista Entreno → Calendario: cuadrícula mensual lunes–domingo con plan vs. hecho,
 * segundas sesiones (`extraDone`), detalle del día seleccionado y tira del bloque actual.
 */
export function CalendarTab({
  monthData,
  canNextMonth = false,
  onPrevMonth,
  onNextMonth,
  onTodayMonth,
  onInspectWorkout = null,
}) {
  const defaultSelected = monthData.days.find((d) => d.isToday)?.date || null;
  const [selectedDate, setSelectedDate] = useState(defaultSelected);

  useEffect(() => {
    const stillInMonth = monthData.days.some((d) => d.date === selectedDate);
    if (!stillInMonth) {
      setSelectedDate(monthData.days.find((d) => d.isToday)?.date || null);
    }
  }, [monthData.year, monthData.month, monthData.days, selectedDate]);

  const selectedDay = selectedDate
    ? monthData.days.find((d) => d.date === selectedDate) || null
    : null;
  const { blockStrip, summary } = monthData;

  return (
    <div className="bento-grid">
      <div className="c4 min-w-0">
        <Card className="min-w-0" source="Shift · planificador + Google Calendar">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                <h2 className="text-lg font-semibold tracking-tight text-fg sm:text-xl">{monthData.title}</h2>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={onPrevMonth}
                    aria-label="Mes anterior"
                    className="grid h-9 w-9 place-items-center rounded-full bg-surface2 text-muted transition-colors hover:bg-line hover:text-fg"
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onNextMonth}
                    disabled={!canNextMonth}
                    aria-label="Mes siguiente"
                    className="grid h-9 w-9 place-items-center rounded-full bg-surface2 text-muted transition-colors hover:bg-line hover:text-fg disabled:opacity-30"
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                  {!summary.isCurrentMonth && (
                    <button
                      type="button"
                      onClick={onTodayMonth}
                      className="min-h-[36px] rounded-full bg-surface2 px-3 text-xs font-semibold text-fg transition-colors hover:bg-line"
                    >
                      Hoy
                    </button>
                  )}
                </div>
              </div>
              <Chip tone="plain">Plan vs. hecho</Chip>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="grid" aria-label={`Calendario de ${monthData.title}`}>
              {WEEKDAY_HEADS.map((dn) => (
                <div key={dn} className="pb-1 text-center text-[11px] font-medium text-faint">
                  {dn}
                </div>
              ))}
              {monthData.cells.map((cell, idx) => {
                if (!cell.inMonth) {
                  return <div key={`blank-${idx}`} aria-hidden="true" className="min-h-[58px] sm:min-h-[76px]" />;
                }
                const isSelected = selectedDate === cell.date;
                const shownSessions = cell.sessions.slice(0, 2);
                const extraMore = Math.max(0, cell.sessions.length - shownSessions.length);
                const dayAria = [
                  fmtShort(cell.date),
                  cell.isToday ? "hoy" : null,
                  ...cell.sessions.map((s) => `${s.label}${s.missed ? " (pendiente)" : s.done ? " (hecha)" : " (planeada)"}`),
                  cell.minutes > 0 ? `${cell.minutes} min` : null,
                ].filter(Boolean).join(", ");

                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => setSelectedDate((cur) => (cur === cell.date ? null : cell.date))}
                    aria-pressed={isSelected}
                    aria-label={dayAria}
                    className={`flex min-h-[60px] min-w-0 flex-col gap-0.5 overflow-hidden rounded-xl bg-surface3 p-1 text-left transition-colors sm:min-h-[78px] sm:p-1.5 ${
                      cell.isToday ? "ring-2 ring-inset ring-accent" : isSelected ? "ring-1 ring-inset ring-fg/50" : "hover:bg-surface2"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-0.5">
                      <span className={`text-[11px] font-semibold tabular-nums leading-none ${cell.isToday ? "text-accent" : "text-muted"}`}>
                        {cell.day}
                      </span>
                      {cell.exam && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-bad" title="Examen o entrega" aria-hidden="true" />
                      )}
                    </div>

                    <div className="mt-0.5 flex min-w-0 flex-col gap-0.5">
                      {shownSessions.map((s) => {
                        const cls = s.missed
                          ? "border border-dashed border-faint bg-transparent text-muted"
                          : s.done
                            ? (DONE_CHIP_CLS[s.tone] || DONE_CHIP_CLS.str)
                            : (PLANNED_CHIP_CLS[s.tone] || PLANNED_CHIP_CLS.str);
                        return (
                          <span
                            key={s.key}
                            className={`block min-w-0 truncate rounded-[5px] px-1 py-[1px] text-[9px] font-bold leading-tight sm:px-1.5 sm:text-[10.5px] sm:font-semibold ${cls}`}
                          >
                            <span className="sm:hidden">{s.short}</span>
                            <span className="hidden sm:inline">{s.isSecond ? `+${s.label}` : s.label}</span>
                          </span>
                        );
                      })}
                      {extraMore > 0 && (
                        <span className="text-[9px] font-semibold text-faint">+{extraMore}</span>
                      )}
                    </div>

                    {cell.minutes > 0 && (
                      <span className="mt-auto pt-0.5 font-mono text-[9.5px] leading-none text-muted tabular-nums sm:text-[10.5px]">
                        <span className="sm:hidden">{cell.minutes}&apos;</span>
                        <span className="hidden sm:inline">{cell.minutesEstimated ? "~" : ""}{cell.minutes} min</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] bg-str" aria-hidden="true" />Hecho
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] bg-run/22 ring-1 ring-inset ring-run/40" aria-hidden="true" />Planeado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] border border-dashed border-faint" aria-hidden="true" />Pendiente pasado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] ring-2 ring-inset ring-accent" aria-hidden="true" />Hoy
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-bad" aria-hidden="true" />Examen / entrega
              </span>
            </div>

            {selectedDay && (selectedDay.sessions.length > 0 || selectedDay.workouts.length > 0 || selectedDay.exam) && (
              <div className="space-y-2.5 rounded-2xl border border-line bg-surface3 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-fg">
                    {fmtShort(selectedDay.date)}{selectedDay.isToday ? " · Hoy" : ""}
                  </div>
                  {selectedDay.minutes > 0 && (
                    <span className="font-mono text-xs text-muted tabular-nums">
                      {selectedDay.minutesEstimated ? "~" : ""}{selectedDay.minutes} min
                    </span>
                  )}
                </div>
                {selectedDay.sessions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedDay.sessions.map((s) => (
                      <Chip
                        key={s.key}
                        tone={s.missed ? "muted" : s.done ? "good" : "accent"}
                      >
                        {s.isSecond ? "2ª sesión · " : ""}
                        {s.label}
                        {s.missed ? " (sin hacer)" : s.done ? " (hecha)" : " (planeada)"}
                      </Chip>
                    ))}
                  </div>
                )}
                {selectedDay.workouts.length > 0 && (
                  <ul className="divide-y divide-line pt-1">
                    {selectedDay.workouts.map((w) => (
                      <li key={w.id}>
                        <button
                          type="button"
                          onClick={() => onInspectWorkout?.(w)}
                          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-xs transition hover:bg-surface2"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <WorkoutIcon workout={w} size={15} className={`shrink-0 ${workoutKindTone(w).textCls}`} />
                            <span className="truncate font-medium text-fg">{w.type}</span>
                            {w.min > 0 && <span className="font-mono text-muted tabular-nums">{w.min} min</span>}
                          </span>
                          <ChevronRight size={14} className="shrink-0 text-muted" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {selectedDay.exam && (
                  <p className="text-xs text-bad">Día con examen o entrega en Google Calendar.</p>
                )}
              </div>
            )}

            {/* Tira de semanas del bloque actual */}
            <div className="space-y-2 border-t border-line pt-4">
              <div className="grid grid-cols-4 gap-2" aria-label="Semanas del bloque actual">
                {blockStrip.weeks.map((w) => (
                  <div key={w.n} className="min-w-0 space-y-1">
                    <div
                      className={`relative h-7 overflow-hidden rounded-lg bg-surface3 ${w.status === "current" ? "ring-1 ring-inset ring-accent" : ""}`}
                      title={w.status === "future" ? "Por venir" : `${w.done}/${w.target} sesiones`}
                    >
                      <div
                        className={`absolute inset-x-0 bottom-0 transition-all duration-300 ${
                          w.status === "current" ? "bg-accent" : "bg-accent/70"
                        }`}
                        style={{ height: `${w.pct}%` }}
                      />
                      {w.status !== "future" && (
                        <span className="absolute inset-0 grid place-items-center font-mono text-[10.5px] font-semibold tabular-nums text-fg">
                          {w.done}/{w.target}
                        </span>
                      )}
                    </div>
                    <div className={`truncate text-center text-[10.5px] font-medium ${w.status === "current" ? "text-accent" : "text-muted"}`}>
                      S{w.n} · {w.label}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted">
                Bloque actual: semana {blockStrip.week} de {blockStrip.weeks.length}, con {blockStrip.currentWeekDone}/{blockStrip.currentWeekTarget} sesiones esta semana.
                {blockStrip.pastCount > 0
                  ? ` ${blockStrip.completedCount} de ${blockStrip.pastCount} ${blockStrip.pastCount === 1 ? "semana anterior cumplió" : "semanas anteriores cumplieron"} la meta.`
                  : ""}
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
