import { useEffect, useMemo, useState } from "react";
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, Cell } from "recharts";
import {
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Activity,
  CheckCircle2,
  Moon,
  Sparkles,
  Trophy,
  BookOpen,
  HeartPulse,
  CalendarDays,
} from "lucide-react";
import { usePersisted } from "../lib/storage.js";
import { dkey, fmtShort, fmtInt, fmtSleep, dayDiff } from "../lib/dates.js";
import { DEFAULT_IDENTITIES } from "../data/identities.js";
import { DEFAULT_DOPAMINE_DEFS } from "../data/dopamine.js";
import { WORKOUT_KINDS, KIND_LABELS } from "../lib/workouts.js";
import {
  discoverReportWeeks,
  buildShiftWeeklyReport,
  compareWeeklyReports,
  pickDefaultReportWeek,
} from "../lib/weeklyReport.js";
import { currentWeekMonday } from "../lib/review.js";
import { Card, SectionTitle, Chip, CHART_TOOLTIP, CHART_AXIS_TICK, CHART_AXIS_LINE, CHART_GRID_PROPS } from "./ui.jsx";
import { Expandable } from "./Expandable.jsx";
import { ListChecks, Vote, Trophy as TrophyRow, BarChart3, Dumbbell as DumbbellRow } from "lucide-react";
import { WorkoutIcon, workoutKindTone } from "./WorkoutIcon.jsx";

const TOOLTIP_STYLE = CHART_TOOLTIP;

const AXIS_TICK = CHART_AXIS_TICK;

function relativeWeekLabel(mondayKey, currentMk) {
  if (mondayKey === currentMk) return "Esta semana";
  const weeksAgo = Math.round(dayDiff(currentMk, mondayKey) / 7);
  if (weeksAgo === 1) return "Semana anterior";
  if (weeksAgo > 1) return `Hace ${weeksAgo} sem`;
  return "";
}

function fmtSignedInt(n, suffix = "") {
  if (typeof n !== "number" || !Number.isFinite(n) || n === 0) return null;
  return `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n))}${suffix}`;
}

function ReportKpi({ label, value, sub, icon: Icon, deltaText = null, deltaGood = true, toneCls = "text-fg" }) {
  return (
    <div className="card min-w-0 p-3.5 sm:p-4">
      <div className="flex items-center justify-between gap-1 text-muted">
        <span className="truncate text-sm font-medium">{label}</span>
        <Icon size={15} className="shrink-0" aria-hidden="true" />
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-1.5">
        <span className={`num-big text-[26px] sm:text-[30px] ${toneCls}`}>{value}</span>
        {deltaText && (
          <span className={`font-mono text-[11px] font-semibold tabular-nums ${deltaGood ? "text-good" : "text-warn"}`}>
            {deltaText}
          </span>
        )}
      </div>
      {sub && <div className="mt-1 truncate text-xs text-muted">{sub}</div>}
    </div>
  );
}

/**
 * Reportes semanales construidos por Shift (lunes–domingo), con navegación hacia atrás
 * por semanas anteriores y auditoría día por día de sesiones y entrenos.
 */
export function ShiftWeeklyReport({
  log = {},
  setLog = {},
  workouts = [],
  habits = {},
  habitDefs = null,
  sleep = {},
  vitals = {},
  wins = [],
  reviews = {},
  onOpenReview = null,
  workoutLinks: workoutLinksProp = undefined,
  onInspectWorkout = null,
}) {
  const [weekPlan] = usePersisted("weekPlan", {});
  const [identities] = usePersisted("identities", DEFAULT_IDENTITIES);
  const [dopamine] = usePersisted("dopamine", {});
  const [dopamineDefs] = usePersisted("dopamineDefs", DEFAULT_DOPAMINE_DEFS);
  const [localWorkoutLinks] = usePersisted("workoutLinks", {});
  const workoutLinks = workoutLinksProp !== undefined ? workoutLinksProp : localWorkoutLinks;

  const today = dkey();
  const currentMk = currentWeekMonday();

  const weekMondays = useMemo(
    () =>
      discoverReportWeeks({
        currentMondayKey: currentMk,
        log,
        setLog,
        workouts,
        habits,
        sleep,
        dopamine,
        wins,
        reviews,
        weekPlan,
        vitals,
      }),
    [currentMk, log, setLog, workouts, habits, sleep, dopamine, wins, reviews, weekPlan, vitals],
  );

  const reports = useMemo(
    () =>
      weekMondays.map((mk) =>
        buildShiftWeeklyReport({
          mondayKey: mk,
          today,
          log,
          setLog,
          workouts,
          habits,
          habitDefs,
          identities,
          dopamine,
          dopamineDefs,
          sleep,
          wins,
          reviews,
          weekPlan,
          workoutLinks,
        }),
      ),
    [weekMondays, today, log, setLog, workouts, habits, habitDefs, identities, dopamine, dopamineDefs, sleep, wins, reviews, weekPlan, workoutLinks],
  );

  const defaultMk = useMemo(() => pickDefaultReportWeek(reports) || currentMk, [reports, currentMk]);
  const [selectedMk, setSelectedMk] = useState(defaultMk);

  useEffect(() => {
    if (!weekMondays.includes(selectedMk)) {
      setSelectedMk(defaultMk);
    }
  }, [weekMondays, selectedMk, defaultMk]);

  const selIdx = Math.max(0, reports.findIndex((r) => r.mondayKey === selectedMk));
  const cur = reports[selIdx] || reports[reports.length - 1];
  const prev = selIdx > 0 ? reports[selIdx - 1] : null;
  const cmp = useMemo(() => compareWeeklyReports(cur, prev), [cur, prev]);

  const trend = useMemo(() => {
    const slice = reports.slice(-12);
    const offset = reports.length - slice.length;
    return {
      offset,
      rows: slice.map((r) => ({
        mondayKey: r.mondayKey,
        week: r.shortLabel,
        sesiones: r.sessions.value,
        minutos: r.minutes.value,
        habitos: r.habits.pct,
      })),
    };
  }, [reports]);

  if (!cur) return null;

  const canPrev = selIdx > 0;
  const canNext = selIdx < reports.length - 1;
  const relLabel = relativeWeekLabel(cur.mondayKey, currentMk);
  const maxVotes = Math.max(1, ...cur.votes.map((v) => v.votes));
  const activeAuditDays = cur.sessionAudit.filter((d) => d.hasActivity);
  const kindTotals = WORKOUT_KINDS
    .map((k) => ({ kind: k, label: KIND_LABELS[k], ...cur.workoutsByKind[k] }))
    .filter((k) => k.count > 0 || k.min > 0);

  const sessionsDelta = cmp ? fmtSignedInt(cmp.sessionsDiff) : null;
  const minutesDelta = cmp ? fmtSignedInt(cmp.minutesDiff, " min") : null;
  const habitsDelta = cmp ? fmtSignedInt(cmp.habitsPctDiff, "%") : null;
  const sleepDelta = cmp && cmp.sleepAvgDiffMin != null && cmp.sleepAvgDiffMin !== 0
    ? fmtSignedInt(cmp.sleepAvgDiffMin, " m")
    : null;

  return (
    <div className="space-y-2.5 md:space-y-5">
      {/* Encabezado y selector de semana (navegable hacia atrás) */}
      <div className="card space-y-3 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <CalendarDays size={13} className="shrink-0 text-accent" aria-hidden="true" />
              <span>Reportes semanales de Shift · lun – dom</span>
            </div>
          </div>
          {onOpenReview && (
            <button
              type="button"
              onClick={onOpenReview}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-full bg-surface2 px-3.5 py-1.5 text-xs font-semibold text-fg transition hover:bg-line hover:text-accent"
            >
              <BookOpen size={13} />Abrir revisión semanal
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => canPrev && setSelectedMk(reports[selIdx - 1].mondayKey)}
            disabled={!canPrev}
            aria-label="Semana anterior"
            className="grid min-h-[42px] min-w-[42px] shrink-0 place-items-center rounded-full bg-surface2 text-fg transition hover:bg-line hover:text-accent disabled:pointer-events-none disabled:opacity-30"
          >
            <ChevronLeft size={18} />
          </button>

          <div className="min-w-0 flex-1 text-center">
            <div className="truncate font-mono text-sm font-bold text-fg sm:text-base">{cur.rangeLabel}</div>
            <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5 text-xs text-muted">
              <span>{relLabel}</span>
              {!cur.isCurrent && (
                <button
                  type="button"
                  onClick={() => setSelectedMk(currentMk)}
                  className="rounded-full bg-accent/12 px-2 py-0.5 text-[11px] font-semibold text-accent hover:bg-accent/20"
                >
                  Ir a esta semana
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => canNext && setSelectedMk(reports[selIdx + 1].mondayKey)}
            disabled={!canNext}
            aria-label="Semana siguiente"
            className="grid min-h-[42px] min-w-[42px] shrink-0 place-items-center rounded-full bg-surface2 text-fg transition hover:bg-line hover:text-accent disabled:pointer-events-none disabled:opacity-30"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        {/* Tira de semanas (más recientes primero para ver rápido las últimas semanas en móvil) */}
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pt-0.5" role="group" aria-label="Elegir semana del reporte">
          {[...reports].reverse().map((r) => {
            const active = r.mondayKey === cur.mondayKey;
            return (
              <button
                key={r.mondayKey}
                type="button"
                onClick={() => setSelectedMk(r.mondayKey)}
                aria-pressed={active}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-semibold transition ${
                  active
                    ? "bg-accent/12 text-accent ring-1 ring-inset ring-accent/40"
                    : "bg-surface2 text-muted hover:bg-line hover:text-fg"
                }`}
              >
                {r.hasAnyActivity && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${active ? "bg-accent" : "bg-good/70"}`}
                    aria-hidden="true"
                  />
                )}
                <span>{r.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* KPIs principales de la semana seleccionada */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <ReportKpi
          label="Sesiones"
          icon={Dumbbell}
          value={`${cur.sessions.value}/${cur.sessions.goal}`}
          toneCls="text-accent"
          deltaText={sessionsDelta}
          deltaGood={(cmp?.sessionsDiff || 0) >= 0}
          sub={prev ? `Sem. ant.: ${prev.sessions.value}/${prev.sessions.goal}` : "Shift + Fitbit"}
        />
        <ReportKpi
          label="Minutos activos"
          icon={Activity}
          value={`${fmtInt(cur.minutes.value)} min`}
          toneCls="text-strain"
          deltaText={minutesDelta}
          deltaGood={(cmp?.minutesDiff || 0) >= 0}
          sub={`${cur.workoutsCount} ${cur.workoutsCount === 1 ? "entreno" : "entrenos"} · meta ${cur.minutes.goal}${cur.extraCount > 0 ? ` · +${fmtInt(cur.extraMin)} min extra` : ""}`}
        />
        <ReportKpi
          label="Hábitos"
          icon={CheckCircle2}
          value={`${cur.habits.value}/${cur.habits.goal}`}
          toneCls="text-good"
          deltaText={habitsDelta}
          deltaGood={(cmp?.habitsPctDiff || 0) >= 0}
          sub={`${cur.habits.pct}% días obligatorios`}
        />
        <ReportKpi
          label="Sueño"
          icon={Moon}
          value={cur.sleep.avgMin != null ? fmtSleep(cur.sleep.avgMin) : "—"}
          toneCls="text-sleep"
          deltaText={sleepDelta}
          deltaGood={(cmp?.sleepAvgDiffMin || 0) >= 0}
          sub={`${cur.sleep.nights7h} ${cur.sleep.nights7h === 1 ? "noche" : "noches"} ≥ 7 h`}
        />
        <ReportKpi
          label="Dopamina"
          icon={Sparkles}
          value={`${cur.dopamine.good} · ${cur.dopamine.cheap}`}
          sub={
            cur.dopamine.failedDays > 0
              ? `buenas · baratas · ${cur.dopamine.failedDays} fall.`
              : "buenas · baratas"
          }
        />
        <ReportKpi
          label="Identidad líder"
          icon={Trophy}
          value={cur.topIdentity ? `${cur.topIdentity.emoji ? `${cur.topIdentity.emoji} ` : ""}${cur.topIdentity.votes}` : "—"}
          sub={cur.topIdentity ? `${cur.topIdentity.label} (votos)` : "Sin votos esa semana"}
        />
      </div>

      <Expandable icon={DumbbellRow} title="Sesiones y entrenos" desc="Día por día" value={`${cur.sessions.value} de ${cur.sessions.goal}`}>
{/* Auditoría día por día de sesiones y entrenos */}
      <div>
        <SectionTitle aside={`${cur.sessions.value} de ${cur.sessions.goal} sesiones`}>
          Sesiones y entrenos de la semana
        </SectionTitle>
        <Card className="min-w-0 [&>div]:space-y-3.5">
          {/* Tira visual Lun..Dom */}
          <div className="grid grid-cols-7 gap-1.5" aria-label="Resumen de actividad por día">
            {cur.sessionAudit.map((d) => {
              const cls = d.counted
                ? "border-accent/45 bg-accent/12 text-accent"
                : d.hasActivity
                  ? "border-cool/35 bg-cool/12 text-cool"
                  : "border-line bg-surface3 text-muted/70";
              return (
                <div
                  key={d.date}
                  className={`flex min-w-0 flex-col items-center rounded-xl border px-1 py-2 text-center ${cls}`}
                  title={`${d.dayLong} ${fmtShort(d.date)}: ${d.counted ? d.label : (d.hasActivity ? "Actividad extra" : "Sin sesión")}`}
                >
                  <span className="text-[11px] font-semibold">{d.dayShort}</span>
                  <span className="mt-1 font-mono text-[10px] font-bold">
                    {d.counted ? "✓" : d.hasActivity ? "·" : "—"}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Lista detallada por día con actividad */}
          {activeAuditDays.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-3 text-center text-xs text-muted">
              No hay sesiones ni entrenos registrados en esta semana.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {activeAuditDays.map((d) => (
                <li key={d.date} className="space-y-1.5 py-2.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-xs font-bold text-fg">
                        {d.dayShort} {fmtShort(d.date)}
                      </span>
                      {d.label && (
                        <span className="truncate text-sm font-medium text-fg">{d.label}</span>
                      )}
                    </div>
                    {d.counted ? (
                      <Chip tone={d.source === "fitbit" ? "cool" : "good"}>
                        {d.source === "fitbit" ? "Cuenta · Fitbit" : d.source === "free" ? "Cuenta · Libre" : "Cuenta · Shift"}
                      </Chip>
                    ) : (
                      <Chip tone="plain">Actividad extra</Chip>
                    )}
                  </div>

                  {d.reason && (
                    <p className="text-xs text-muted">{d.reason}</p>
                  )}

                  {d.workouts.length > 0 && (
                    <ul className="space-y-1 pl-2">
                      {d.workouts.map((w) => {
                        const rowBody = (
                          <>
                            <div className="flex min-w-0 items-center gap-1.5">
                              <WorkoutIcon
                                workout={w}
                                size={13}
                                className={`shrink-0 ${workoutKindTone(w).textCls}`}
                              />
                              <div className="min-w-0 truncate">
                                <span className="font-medium text-fg">{w.type}</span>
                                <span className="text-muted"> · {w.extraActivity ? "Actividad extra" : w.kindLabel}</span>
                                {w.min > 0 && <span className="font-mono text-fg/90"> · {w.min} min</span>}
                                {w.avgHr != null && (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 font-mono text-[11px] text-muted">
                                    <HeartPulse size={10} className="text-hr" />{w.avgHr} lpm
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className={`text-[11px] font-medium ${w.countedAsSession ? "text-good" : "text-muted"}`}>
                              {w.note}
                            </span>
                          </>
                        );
                        return (
                          <li key={w.id}>
                            {onInspectWorkout ? (
                              <button
                                type="button"
                                onClick={() => onInspectWorkout(w)}
                                className="flex min-h-[40px] w-full flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-xl border border-line bg-surface3 px-2.5 py-1.5 text-left text-xs transition hover:bg-surface2"
                              >
                                {rowBody}
                              </button>
                            ) : (
                              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-xl border border-line bg-surface3 px-2.5 py-1.5 text-xs">
                                {rowBody}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}

          {(kindTotals.length > 0 || cur.extraCount > 0) && (
            <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
              {kindTotals.map((k) => (
                <Chip key={k.kind} tone="plain">
                  {k.label}: {k.count} ({fmtInt(k.min)} min)
                </Chip>
              ))}
              {cur.extraCount > 0 && (
                <Chip tone="cool">
                  Actividad extra: {cur.extraCount} ({fmtInt(cur.extraMin)} min)
                </Chip>
              )}
            </div>
          )}

          <p className="rounded-xl border border-line bg-surface3 px-3 py-2 text-[11px] leading-relaxed text-muted">
            Cómo se cuentan las sesiones ({cur.sessions.value}/{cur.sessions.goal}): suman las rutinas principales registradas en Shift, entrenos libres y entrenos de fuerza, running, bici, deporte o cardio de Fitbit ≥ 20 min (máximo 1 sesión principal por día, salvo que cambies su asociación). Movilidad suma a tus entrenos y minutos activos; las caminatas cotidianas aparecen aparte como actividad extra.
          </p>
        </Card>
      </div>
</Expandable>
{/* Hábitos obligatorios + Identidad */}
      <div className="grid gap-2.5 md:gap-5 lg:grid-cols-2">
<Expandable icon={ListChecks} title="Hábitos obligatorios" value={`${cur.habits.pct} %`}>
        <div className="min-w-0">
          <SectionTitle aside={`${cur.habits.pct}% cumplidos`}>Hábitos obligatorios</SectionTitle>
          <Card className="min-w-0">
            {cur.perHabit.length === 0 ? (
              <p className="text-xs text-muted">Sin hábitos obligatorios configurados.</p>
            ) : (
              <ul className="space-y-2.5">
                {cur.perHabit.map((h) => (
                  <li key={h.id}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate text-fg">{h.label}</span>
                      <span className="shrink-0 font-mono tabular-nums text-muted">
                        <span className="font-bold text-fg">{h.doneDays}</span>/{h.totalDays} d
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface2" aria-hidden="true">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${h.pct >= 80 ? "bg-good" : h.pct >= 50 ? "bg-accent" : "bg-warn"}`}
                        style={{ width: `${h.pct}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

</Expandable>
<Expandable icon={Vote} title="Identidad" desc="Votos de la semana">
        <div className="min-w-0">
          <SectionTitle aside="Votos de la semana">Identidad</SectionTitle>
          <Card className="min-w-0">
            <p className="mb-3 text-xs font-medium leading-snug text-fg/95">
              {cur.topIdentity && cur.topIdentity.emoji ? <span aria-hidden="true">{cur.topIdentity.emoji} </span> : null}
              {cur.votesPhrase}
            </p>
            {cur.votes.length === 0 ? (
              <p className="text-xs text-muted">Sin identidades configuradas.</p>
            ) : (
              <ul className="space-y-2.5">
                {cur.votes.map((r) => (
                  <li key={r.id}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate text-fg">
                        {r.emoji ? <span aria-hidden="true" className="mr-1">{r.emoji}</span> : null}
                        {r.label}
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-muted">
                        <span className="font-bold text-fg">{r.votes}</span> {r.votes === 1 ? "voto" : "votos"}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface2" aria-hidden="true">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${(r.votes / maxVotes) * 100}%`, backgroundColor: `rgb(var(--c-${r.color}))` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
</Expandable>
      </div>

      {/* Logros y cierre de semana (si existen) */}
      {(cur.wins.length > 0 || cur.hasReview) && (
<Expandable icon={TrophyRow} title="Logros y cierre de semana" value={cur.wins.length || null}>
        <div>
          <SectionTitle>Logros y cierre de semana</SectionTitle>
          <Card className="min-w-0 [&>div]:space-y-3 text-xs">
            {cur.wins.length > 0 && (
              <div>
                <div className="mb-1.5 font-semibold text-fg">Frasco de logros ({cur.wins.length})</div>
                <ul className="space-y-1 text-muted">
                  {cur.wins.map((w) => (
                    <li key={w.id}>· <span className="text-fg/95">{w.text}</span> <span className="font-mono text-[11px]">({fmtShort(w.date)})</span></li>
                  ))}
                </ul>
              </div>
            )}
            {cur.review?.good?.trim() && (
              <div>
                <div className="font-semibold text-good">Qué salió bien</div>
                <p className="mt-0.5 whitespace-pre-line text-fg/90">{cur.review.good}</p>
              </div>
            )}
            {cur.review?.adjust?.trim() && (
              <div>
                <div className="font-semibold text-accent">Qué ajustar</div>
                <p className="mt-0.5 whitespace-pre-line text-fg/90">{cur.review.adjust}</p>
              </div>
            )}
          </Card>
        </div>
</Expandable>
      )}

      <Expandable icon={BarChart3} title="Evolución semanal" desc={`Últimas ${trend.rows.length} semanas`}>
{/* Gráfica de evolución semanal (sesiones y minutos) */}
      <div>
        <SectionTitle aside={`Últimas ${trend.rows.length} semanas`}>Evolución semanal</SectionTitle>
        <Card className="min-w-0">
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trend.rows} margin={{ top: 8, right: 0, left: -18, bottom: 0 }}>
                <CartesianGrid {...CHART_GRID_PROPS} />
                <XAxis dataKey="week" tick={AXIS_TICK} axisLine={CHART_AXIS_LINE} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
                <YAxis yAxisId="l" tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                <YAxis yAxisId="r" orientation="right" tick={AXIS_TICK} axisLine={false} tickLine={false} width={34} />
                <Tooltip
                  {...TOOLTIP_STYLE}
                  formatter={(v, name) => [name === "Minutos" ? `${fmtInt(v)} min` : `${v}`, name]}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
                <Bar
                  isAnimationActive={false}
                  yAxisId="l"
                  dataKey="sesiones"
                  name="Sesiones"
                  fill="var(--accent)"
                  radius={[4, 4, 0, 0]}
                  onClick={(_, i) => {
                    const target = reports[trend.offset + i];
                    if (target) setSelectedMk(target.mondayKey);
                  }}
                  cursor="pointer"
                >
                  {trend.rows.map((row) => (
                    <Cell key={row.mondayKey} fill={row.mondayKey === cur.mondayKey ? "var(--accent)" : "var(--accent-dim)"} />
                  ))}
                </Bar>
                <Line
                  isAnimationActive={false}
                  yAxisId="r"
                  type="monotone"
                  dataKey="minutos"
                  name="Minutos"
                  stroke="var(--run)"
                  strokeWidth={2}
                  dot={{ r: 2.5, fill: "var(--run)" }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-muted">
            Toca una barra para abrir el reporte completo de esa semana. La barra resaltada es la semana seleccionada.
          </p>
        </Card>
      </div>
</Expandable>
    </div>
  );
}
