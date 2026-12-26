import { useEffect, useMemo, useRef, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { ChevronRight } from "lucide-react";
import { fromKey, fmtShort } from "../lib/dates.js";
import { MONTHS_ES } from "../lib/health.js";
import { Card, CardHeader, Chip, CHART_TOOLTIP, CHART_AXIS_TICK, CHART_AXIS_LINE, CHART_GRID_PROPS } from "./ui.jsx";
import { Expandable } from "./Expandable.jsx";
import { TileColumns } from "./Tile.jsx";
import { WorkoutIcon, workoutKindTone } from "./WorkoutIcon.jsx";

const HEAT_COLORS = [
  "rgb(var(--c-line) / 0.55)",
  "rgb(var(--c-accent) / 0.28)",
  "rgb(var(--c-accent) / 0.52)",
  "rgb(var(--c-accent) / 0.78)",
  "var(--accent)",
];

/**
 * Vista Salud → Tu año: mapa de calor (365 días), horas por mes, reparto por deporte (dona),
 * semana récord y racha más larga.
 */
export function YearTab({ stats, onInspectWorkout = null }) {
  const heatmapRef = useRef(null);
  const [pickedDate, setPickedDate] = useState(null);

  useEffect(() => {
    const el = heatmapRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [stats.today]);

  const { leadingBlanks, monthCols } = useMemo(() => {
    if (!stats.days.length) return { leadingBlanks: 0, monthCols: [] };
    const firstDow = (fromKey(stats.days[0].date).getDay() + 6) % 7;
    const totalCols = Math.ceil((firstDow + stats.days.length) / 7);
    const seen = new Map();
    stats.days.forEach((d, idx) => {
      const col = Math.floor((firstDow + idx) / 7);
      const ym = d.date.slice(0, 7);
      if (!seen.has(ym)) {
        seen.set(ym, { ym, col, label: MONTHS_ES[fromKey(d.date).getMonth()] });
      }
    });
    const labels = Array.from({ length: totalCols }, () => "");
    let lastPlaced = -3;
    for (const m of [...seen.values()].sort((a, b) => a.col - b.col)) {
      if (m.col - lastPlaced >= 3) {
        labels[m.col] = m.label;
        lastPlaced = m.col;
      }
    }
    return { leadingBlanks: firstDow, monthCols: labels };
  }, [stats.days]);

  const pickedDay = pickedDate
    ? stats.days.find((d) => d.date === pickedDate) || null
    : null;

  const { recordWeek, longestStreak, currentStreak, bestMonth } = stats;
  const streakRange = longestStreak.startDate && longestStreak.endDate
    ? `${fmtShort(longestStreak.startDate)} – ${fmtShort(longestStreak.endDate)}`
    : "Sin días seguidos todavía";

  return (
    <div className="bento-grid compact-grid">
      <div className="c4 min-w-0 wide-m">
        <Card className="min-w-0" source="Google Health + Shift">
          <div className="space-y-3">
            <CardHeader
              title="Cada día del año"
              className="!mb-0"
              right={<Chip tone="plain">Minutos por día</Chip>}
            />

            <div ref={heatmapRef} className="overflow-x-auto pb-2" aria-label="Mapa de calor anual de minutos por día">
              <div className="w-max space-y-1">
                <div
                  className="grid gap-[3px]"
                  style={{ gridTemplateColumns: `repeat(${monthCols.length}, 11px)` }}
                  aria-hidden="true"
                >
                  {monthCols.map((lbl, i) => (
                    <span key={i} className="overflow-visible whitespace-nowrap text-[10px] leading-none text-faint">
                      {lbl}
                    </span>
                  ))}
                </div>
                <div className="heat-grid">
                  {Array.from({ length: leadingBlanks }, (_, i) => (
                    <div key={`pad-${i}`} aria-hidden="true" className="h-[11px] w-[11px]" />
                  ))}
                  {stats.days.map((d) => {
                    const active = pickedDate === d.date;
                    return (
                      <button
                        key={d.date}
                        type="button"
                        onClick={() => setPickedDate((cur) => (cur === d.date ? null : d.date))}
                        title={`${fmtShort(d.date)}: ${d.minutes > 0 ? `${d.minutesEstimated ? "~" : ""}${d.minutes} min` : d.sessions > 0 ? "sesión sin duración" : "Descanso"}`}
                        aria-label={`${fmtShort(d.date)}: ${d.minutes > 0 ? `${d.minutesEstimated ? "~" : ""}${d.minutes} min` : d.sessions > 0 ? "sesión sin duración" : "Descanso"}`}
                        aria-pressed={active}
                        className={`h-[11px] w-[11px] rounded-[3px] transition-transform focus-visible:outline-offset-1 ${
                          active ? "scale-125 ring-1 ring-fg" : ""
                        }`}
                        style={{ backgroundColor: HEAT_COLORS[d.intensity] || HEAT_COLORS[0] }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5" aria-hidden="true">
                <span className="text-[11px] text-faint">Menos</span>
                {HEAT_COLORS.map((c, idx) => (
                  <span key={idx} className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: c }} />
                ))}
                <span className="text-[11px] text-faint">Más</span>
              </span>
              {pickedDay ? (
                <span className="font-mono text-xs text-fg tabular-nums">
                  {fmtShort(pickedDay.date)}: {pickedDay.minutes > 0 ? `${pickedDay.minutesEstimated ? "~" : ""}${pickedDay.minutes} min` : pickedDay.sessions > 0 ? "sesión sin duración" : "Descanso"}
                </span>
              ) : (
                <span className="text-[11px] text-faint">Toca un cuadro para ver el detalle.</span>
              )}
            </div>

            {pickedDay && pickedDay.workouts && pickedDay.workouts.length > 0 && (
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface3 px-3 py-1">
                {pickedDay.workouts.map((w) => (
                  <li key={w.id}>
                    <button
                      type="button"
                      onClick={() => onInspectWorkout?.(w)}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2 py-1.5 text-left text-xs transition hover:text-fg"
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

            {stats.partialYear && stats.dataSinceMonth && (
              <p className="text-xs text-muted">
                Datos desde {stats.dataSinceMonth}: no hay registros anteriores en este año.
              </p>
            )}
          </div>
        </Card>
      </div>

<Expandable kind="tile" title="Horas por mes" value={stats.totalHours} unit="h en el año" visual={<TileColumns items={stats.months.map((m) => ({ key: m.ym, pct: (m.hours / Math.max(1, ...stats.months.map((x) => x.hours))) * 100, color: bestMonth && m.ym === bestMonth.ym ? "var(--accent)" : "var(--accent-dim)" }))} />}>
      <div className="c2 min-w-0">
        <Card className="h-full min-w-0" source="Google Health + Shift">
          <div className="space-y-3">
            <CardHeader
              title="Horas por mes"
              className="!mb-0"
              right={<Chip tone="accent">{stats.totalHours} h</Chip>}
            />
            <div className="h-48 min-w-0" aria-label="Horas entrenadas por mes">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={stats.months} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis dataKey="label" tick={CHART_AXIS_TICK} axisLine={CHART_AXIS_LINE} tickLine={false} interval={0} />
                  <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}h`} />
                  <Tooltip
                    {...CHART_TOOLTIP}
                    formatter={(_, __, item) => {
                      const p = item?.payload;
                      if (!p) return ["—", "Horas"];
                      return [`${p.hours.toFixed(1).replace(".", ",")} h (${p.minutes} min · ${p.sessions} ${p.sessions === 1 ? "sesión" : "sesiones"})`, p.label];
                    }}
                  />
                  <Bar isAnimationActive={false} dataKey="hours" radius={[5, 5, 2, 2]}>
                    {stats.months.map((m) => (
                      <Cell
                        key={m.ym}
                        fill={bestMonth && m.ym === bestMonth.ym ? "var(--accent)" : "var(--accent-dim)"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>
      </div>
</Expandable>
<Expandable kind="tile" title="Por deporte" value={stats.bySport[0] ? `${stats.bySport[0].pct} %` : "—"} visual={<span className="truncate">{stats.bySport[0]?.label || "Sin entrenos"}</span>}>
      <div className="c2 min-w-0">
        <Card className="h-full min-w-0" source="Google Health + Shift">
          <div className="space-y-3">
            <CardHeader title="Por deporte" className="!mb-0" right={<Chip tone="plain">Año</Chip>} />
            {stats.bySport.length > 0 ? (
              <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
                <div className="mx-auto h-44 w-44 min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <PieChart>
                      <Pie
                        isAnimationActive={false}
                        data={stats.bySport}
                        dataKey="minutes"
                        nameKey="label"
                        innerRadius={44}
                        outerRadius={66}
                        paddingAngle={2}
                        stroke="none"
                      >
                        {stats.bySport.map((s) => (
                          <Cell key={s.key} fill={s.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        {...CHART_TOOLTIP}
                        formatter={(_, __, item) => {
                          const p = item?.payload;
                          return p ? [`${p.pct} % (${p.hours.toFixed(1).replace(".", ",")} h)`, p.label] : ["—", ""];
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="space-y-2 text-sm">
                  {stats.bySport.map((s) => (
                    <li key={s.key} className="flex items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-2">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} aria-hidden="true" />
                        <span className="truncate text-fg">{s.label}</span>
                      </span>
                      <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                        <b className="font-semibold text-fg">{s.pct > 0 ? s.pct : "<1"} %</b> · {s.hours.toFixed(1).replace(".", ",")} h
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="py-6 text-sm text-muted">Aparece cuando registres entrenos en el último año.</p>
            )}
          </div>
        </Card>
      </div>
</Expandable>
<Expandable kind="tile" title="Semana récord" value={recordWeek ? recordWeek.minutes : "—"} unit={recordWeek ? "min" : null} visual={<span className="truncate">{recordWeek ? `Semana ${recordWeek.weekLabel}` : "Sin datos"}</span>}>
      <div className="c2 min-w-0">
        <Card className="h-full min-w-0" source="Shift">
          <div className="space-y-2">
            <CardHeader
              title="Semana récord"
              className="!mb-0"
              right={<Chip tone={recordWeek ? "good" : "muted"}>{recordWeek ? `Sem. ${recordWeek.weekLabel}` : "Sin datos"}</Chip>}
            />
            {recordWeek ? (
              <>
                <div className="big text-[40px] text-fg">
                  {recordWeek.minutes}
                  <small className="ml-1 text-[15px] font-medium tracking-normal text-muted">min</small>
                </div>
                <p className="text-sm text-muted">{recordWeek.summary}</p>
              </>
            ) : (
              <p className="text-sm text-muted">Aún no hay semanas con entrenos registrados.</p>
            )}
          </div>
        </Card>
      </div>
</Expandable>
<Expandable kind="tile" title="Racha más larga" value={longestStreak.days} unit={longestStreak.days === 1 ? "día" : "días"} visual={<span className="truncate">{streakRange}</span>}>
      <div className="c2 min-w-0">
        <Card className="h-full min-w-0" source="Google Health + Shift">
          <div className="space-y-2">
            <CardHeader
              title="Racha más larga"
              className="!mb-0"
              right={<Chip tone={currentStreak > 0 ? "accent" : "muted"}>{currentStreak > 0 ? `Actual: ${currentStreak} d` : "Días seguidos"}</Chip>}
            />
            <div className="big text-[40px] text-fg">
              {longestStreak.days}
              <small className="ml-1 text-[15px] font-medium tracking-normal text-muted">
                {longestStreak.days === 1 ? "día" : "días"}
              </small>
            </div>
            <p className="text-sm text-muted">{streakRange}</p>
          </div>
        </Card>
      </div>
</Expandable>
    </div>
  );
}
