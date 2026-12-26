import { useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from "recharts";
import { Check, FlaskConical, Info, Plus, Scale, Trash2, Utensils, Zap } from "lucide-react";
import { FOOD_BY_ID, HAND_PORTION_GUIDE } from "../data/foods.js";
import { CREATINE_ID, DEFAULT_HABIT_DEFS, isHabitDoneOrMini } from "../data/habits.js";
import {
  dayTotals,
  formatPortion,
  nutritionTargets,
  weekSummary,
  weightReading,
  weightTrend,
} from "../lib/nutrition.js";
import { fmtInt, fmtShort } from "../lib/dates.js";
import {
  Card,
  SectionTitle,
  StatusDot,
  btnCls,
  CHART_TOOLTIP,
  CHART_AXIS_TICK,
  CHART_AXIS_LINE,
  CHART_GRID_PROPS,
} from "./ui.jsx";
import { Expandable } from "./Expandable.jsx";
import { Hand, CalendarDays, Sparkles } from "lucide-react";
import { isAiMeal } from "../lib/aiMeals.js";

function fmtSignedKg(v) {
  if (typeof v !== "number" || !Number.isFinite(v)) return "—";
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(1).replace(".", ",")} kg`;
}

function MacroMeter({ label, value, target, unit, barClass, valueClass }) {
  const pct = target > 0 ? Math.max(0, Math.min(100, Math.round((value / target) * 100))) : 0;
  const remaining = Math.max(0, target - value);
  return (
    <div className="min-w-0 rounded-2xl bg-surface3 p-3 sm:p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        <span className={`font-mono text-xs font-semibold tabular-nums ${valueClass}`}>
          {pct}%
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5">
        <span className="num-big text-[30px] text-fg">{fmtInt(value)}</span>
        <span className="font-mono text-xs text-muted tabular-nums">
          / {fmtInt(target)} {unit}
        </span>
      </div>
      <div
        className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-surface2"
        role="progressbar"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={target}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${barClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mt-1.5 text-[11px] text-muted">
        {value >= target
          ? `Meta alcanzada (+${fmtInt(value - target)} ${unit})`
          : `Faltan ${fmtInt(remaining)} ${unit}`}
      </div>
    </div>
  );
}

/**
 * Contenido de Salud → Nutrición: resumen de hoy, atajos, creatina,
 * porciones de mano, semana (7 barras kcal y proteína) y tendencia de peso.
 */
export function NutritionTab({
  meals = {},
  health = [],
  nutritionPrefs = {},
  habits = {},
  habitDefs = null,
  todayKey,
  onOpenMealSheet,
  onLogFood,
  onRemoveMeal,
  onToggleCreatine,
}) {
  const targets = useMemo(
    () => nutritionTargets({ health, prefs: nutritionPrefs }),
    [health, nutritionPrefs],
  );
  const today = useMemo(() => dayTotals(meals, todayKey), [meals, todayKey]);
  const week = useMemo(() => weekSummary(meals, { today: todayKey, weeks: 1 }), [meals, todayKey]);
  const trend = useMemo(() => weightTrend(health, 8), [health]);
  const reading = useMemo(
    () => weightReading({
      trend,
      avgProtein: week.avgProtein,
      proteinTarget: targets.proteinG,
      loggedDays: week.loggedDays,
    }),
    [trend, week.avgProtein, week.loggedDays, targets.proteinG],
  );

  const defs = Array.isArray(habitDefs) && habitDefs.length ? habitDefs : DEFAULT_HABIT_DEFS;
  const creatineDef = defs.find((d) => d && d.id === CREATINE_ID) || { id: CREATINE_ID, kind: "check", target: 1 };
  const creatineDone = isHabitDoneOrMini(creatineDef, (habits && habits[todayKey]) || {});

  const protOnGoal = targets.proteinG > 0 && today.protein >= targets.proteinG * 0.9;
  const kcalHigh = targets.kcal > 0 && today.kcal > targets.kcal * 1.15;

  const protChartData = useMemo(() => {
    const stub = Math.max(10, Math.round(targets.proteinG * 0.12));
    return week.days.map((d) => ({
      ...d,
      plotVal: d.logged ? d.protein : stub,
    }));
  }, [week.days, targets.proteinG]);

  const kcalChartData = useMemo(() => {
    const stub = Math.max(180, Math.round(targets.kcal * 0.12));
    return week.days.map((d) => ({
      ...d,
      plotVal: d.logged ? d.kcal : stub,
    }));
  }, [week.days, targets.kcal]);

  const protMax = Math.max(targets.proteinG * 1.15, ...week.days.map((d) => (d.logged ? d.protein : 0)));
  const kcalMax = Math.max(targets.kcal * 1.15, ...week.days.map((d) => (d.logged ? d.kcal : 0)));

  const weightDomain = useMemo(() => {
    if (!trend.series.length) return ["auto", "auto"];
    const vals = trend.series.map((p) => p.weightKg);
    const min = Math.floor(Math.min(...vals) - 0.8);
    const max = Math.ceil(Math.max(...vals) + 0.8);
    return [min, Math.max(min + 2, max)];
  }, [trend.series]);

  const weekAside = week.loggedDays === 0
    ? "Sin registros esta semana"
    : week.loggedDays === 1
      ? "Promedio de 1 día con registro"
      : `Promedio de ${week.loggedDays} días con registro`;

  return (
    <div className="space-y-2.5 md:space-y-5">
      {/* Hoy */}
      <div>
        <SectionTitle aside={targets.isCustom ? "Meta manual" : (targets.weightKg ? `Base: ${targets.weightKg.toFixed(1)} kg` : "Meta base")}>
          Hoy
        </SectionTitle>
        <Card className="min-w-0 [&>div]:space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            <MacroMeter
              label="Proteína"
              value={today.protein}
              target={targets.proteinG}
              unit="g"
              barClass={protOnGoal ? "bg-good" : "bg-accent"}
              valueClass={protOnGoal ? "text-good" : "text-accent"}
            />
            <MacroMeter
              label="Calorías"
              value={today.kcal}
              target={targets.kcal}
              unit="kcal"
              barClass={kcalHigh ? "bg-warn" : "bg-cool"}
              valueClass={kcalHigh ? "text-warn" : "text-cool"}
            />
          </div>

          <button
            type="button"
            onClick={onOpenMealSheet}
            className={btnCls("primary", "min-h-[48px] w-full text-base")}
          >
            <Plus size={19} aria-hidden="true" />
            Anotar comida
          </button>

          {/* Atajos de un toque */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onLogFood?.(FOOD_BY_ID.whey, 1)}
              className={btnCls("ghost", "min-h-[46px] flex-col gap-0.5 px-3 py-2 text-center leading-tight")}
            >
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-fg">
                <Zap size={13} className="text-accent" aria-hidden="true" />
                Whey (24 g)
              </span>
              <span className="text-[11px] font-normal text-muted">120 kcal · 1 scoop</span>
            </button>
            <button
              type="button"
              onClick={() => onLogFood?.(FOOD_BY_ID.comida_m, 1)}
              className={btnCls("ghost", "min-h-[46px] flex-col gap-0.5 px-3 py-2 text-center leading-tight")}
            >
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-fg">
                <Utensils size={13} className="text-cool" aria-hidden="true" />
                Comida normal
              </span>
              <span className="text-[11px] font-normal text-muted">700 kcal · 35 g</span>
            </button>
          </div>

          {/* Creatina ligada al hábito o_creatine */}
          <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-line bg-surface3 px-3.5 py-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
                  creatineDone ? "bg-good/12 text-good" : "bg-surface2 text-muted"
                }`}
              >
                <FlaskConical size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-fg">Creatina (5 g)</div>
                <div className="text-xs leading-snug text-muted">
                  {creatineDone ? "Hábito de hoy completado" : "Pendiente en tus hábitos"}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleCreatine}
              aria-pressed={creatineDone}
              className={btnCls(creatineDone ? "soft-good" : "ghost", "min-h-[42px] shrink-0 px-3.5 text-xs")}
            >
              <Check size={14} aria-hidden="true" />
              {creatineDone ? "Hecha" : "Marcar"}
            </button>
          </div>

          {/* Lista de lo anotado hoy */}
          <div className="border-t border-line pt-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-fg">Anotado hoy</h3>
              <span className="font-mono text-xs text-muted tabular-nums">
                {today.items.length} {today.items.length === 1 ? "registro" : "registros"}
              </span>
            </div>
            {today.items.length > 0 ? (
              <ul className="divide-y divide-line">
                {today.items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-1.5">
                        {isAiMeal(item) ? (
                          <span className="inline-flex items-center gap-1 self-center rounded-md bg-accent/12 px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                            <Sparkles size={11} aria-hidden="true" />Gemini
                          </span>
                        ) : (
                          <span className="rounded-md bg-surface2 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-fg">
                            {formatPortion(item.n)}×
                          </span>
                        )}
                        <span className="truncate text-sm font-medium text-fg">{item.name}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-muted tabular-nums">
                        {item.protein} g prot · {fmtInt(item.kcal)} kcal
                        {item.carbs != null && item.fat != null && ` · ${item.carbs} g carbos · ${item.fat} g grasa`}
                      </div>
                      {Array.isArray(item.items) && item.items.length > 1 && (
                        <div className="mt-0.5 text-xs leading-snug text-muted">
                          {item.items.map((it) => (it.portion ? `${it.name} (${it.portion})` : it.name)).join(", ")}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveMeal?.(item.id)}
                      aria-label={`Quitar ${item.name}`}
                      className="grid h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 place-items-center rounded-full text-muted transition hover:bg-warn/12 hover:text-warn"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-2xl bg-surface3 px-3.5 py-3 text-sm text-muted">
                Aún no anotas nada hoy. Usa «+ Anotar comida» o un atajo rápido de arriba.
              </p>
            )}
          </div>

          <p className="flex items-start gap-2 rounded-2xl bg-surface3 px-3.5 py-2.5 text-xs leading-relaxed text-muted">
            <Info size={14} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            <span>Estimaciones por porciones: ±20 %. Sirven para ver la tendencia, no para contar exacto.</span>
          </p>
        </Card>
      </div>

      <Expandable icon={Hand} title="Porciones de mano" desc="Cómo estimar sin pesar la comida">
{/* Guía corta de porciones de mano */}
      <div>
        <SectionTitle>Porciones de mano</SectionTitle>
        <Card className="min-w-0">
          <div className="grid grid-cols-2 gap-2.5">
            {HAND_PORTION_GUIDE.map((item) => (
              <div key={item.id} className="rounded-2xl bg-surface3 p-3">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                  <span aria-hidden="true">{item.emoji}</span>
                  <span>{item.hand}</span>
                </div>
                <div className="mt-0.5 text-xs font-semibold text-accent">{item.macro}</div>
                <div className="mt-0.5 text-[11px] leading-snug text-muted">{item.detail}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>
</Expandable>
<Expandable icon={CalendarDays} title="Semana" desc={weekAside} value={week.avgProtein != null ? `${fmtInt(week.avgProtein)} g` : null}>
{/* Semana: 7 barras de proteína y 7 de kcal */}
      <div>
        <SectionTitle aside={weekAside}>Semana</SectionTitle>
        <Card className="min-w-0 [&>div]:space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-surface3 px-3.5 py-2.5">
              <div className="text-[11px] text-muted">Proteína prom.</div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-fg">
                {week.avgProtein != null ? `${fmtInt(week.avgProtein)} g` : "—"}
              </div>
              <div className="text-[11px] text-muted">Meta {fmtInt(targets.proteinG)} g</div>
            </div>
            <div className="rounded-2xl bg-surface3 px-3.5 py-2.5">
              <div className="text-[11px] text-muted">Calorías prom.</div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-fg">
                {week.avgKcal != null ? `${fmtInt(week.avgKcal)} kcal` : "—"}
              </div>
              <div className="text-[11px] text-muted">Meta {fmtInt(targets.kcal)} kcal</div>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="min-w-0">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-fg">Proteína (7 días)</span>
                <span className="font-mono text-muted">Meta {targets.proteinG} g</span>
              </div>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={protChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis dataKey="label" tick={CHART_AXIS_TICK} axisLine={CHART_AXIS_LINE} tickLine={false} />
                    <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} domain={[0, Math.ceil(protMax / 10) * 10]} />
                    <Tooltip
                      {...CHART_TOOLTIP}
                      formatter={(_, __, item) => (
                        item?.payload?.logged ? [`${item.payload.protein} g`, "Proteína"] : ["Sin registro", "Proteína"]
                      )}
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.shortDate || ""}
                    />
                    <ReferenceLine y={targets.proteinG} stroke="var(--good)" strokeDasharray="4 4" />
                    <Bar isAnimationActive={false} dataKey="plotVal" radius={[4, 4, 0, 0]}>
                      {protChartData.map((d) => (
                        <Cell
                          key={d.date}
                          fill={!d.logged ? "var(--surface-2)" : d.protein >= targets.proteinG * 0.9 ? "var(--good)" : "var(--accent)"}
                          stroke={!d.logged ? "var(--line)" : "none"}
                          strokeDasharray={!d.logged ? "3 2" : undefined}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="min-w-0">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-fg">Calorías (7 días)</span>
                <span className="font-mono text-muted">Meta {fmtInt(targets.kcal)} kcal</span>
              </div>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={kcalChartData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis dataKey="label" tick={CHART_AXIS_TICK} axisLine={CHART_AXIS_LINE} tickLine={false} />
                    <YAxis
                      tick={CHART_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                      domain={[0, Math.ceil(kcalMax / 200) * 200]}
                      tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v)}
                    />
                    <Tooltip
                      {...CHART_TOOLTIP}
                      formatter={(_, __, item) => (
                        item?.payload?.logged ? [`${fmtInt(item.payload.kcal)} kcal`, "Calorías"] : ["Sin registro", "Calorías"]
                      )}
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.shortDate || ""}
                    />
                    <ReferenceLine y={targets.kcal} stroke="var(--cool)" strokeDasharray="4 4" />
                    <Bar isAnimationActive={false} dataKey="plotVal" radius={[4, 4, 0, 0]}>
                      {kcalChartData.map((d) => (
                        <Cell
                          key={d.date}
                          fill={!d.logged ? "var(--surface-2)" : d.kcal > targets.kcal * 1.15 ? "var(--warn)" : "var(--cool)"}
                          stroke={!d.logged ? "var(--line)" : "none"}
                          strokeDasharray={!d.logged ? "3 2" : undefined}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-muted">
            Las barras grises punteadas indican días sin registro y no entran en el promedio semanal.
          </p>
        </Card>
      </div>
</Expandable>
<Expandable icon={Scale} title="Peso" desc={trend.weeksCount > 0 ? `Últimas ${trend.weeksCount} semanas` : "Google Health"}>
{/* Peso y lectura */}
      <div>
        <SectionTitle aside={trend.weeksCount > 0 ? `Últimas ${trend.weeksCount} sem` : "Google Health"}>
          Peso
        </SectionTitle>
        <Card className="min-w-0">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-center">
            <div className="min-w-0">
              {trend.series.length >= 2 ? (
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trend.series} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
                      <CartesianGrid {...CHART_GRID_PROPS} />
                      <XAxis dataKey="label" tick={CHART_AXIS_TICK} axisLine={CHART_AXIS_LINE} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
                      <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} domain={weightDomain} tickFormatter={(v) => `${v}`} />
                      <Tooltip
                        {...CHART_TOOLTIP}
                        cursor={{ stroke: "var(--line)" }}
                        formatter={(v) => [`${Number(v).toFixed(1).replace(".", ",")} kg`, "Peso"]}
                      />
                      <Line
                        isAnimationActive={false}
                        type="monotone"
                        dataKey="weightKg"
                        stroke="var(--accent)"
                        strokeWidth={2.5}
                        dot={{ r: 3, fill: "var(--accent)" }}
                        activeDot={{ r: 5, fill: "var(--accent)" }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-36 flex-col items-center justify-center rounded-2xl border border-dashed border-line px-4 text-center">
                  <Scale size={22} className="mb-2 text-muted" aria-hidden="true" />
                  <p className="text-sm font-medium text-fg">
                    {trend.series.length === 1
                      ? `${trend.latestKg.toFixed(1).replace(".", ",")} kg registrado`
                      : "Sin registros de peso todavía"}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Importa reportes semanales en Salud → Reportes semanales para ver tu tendencia de 8 semanas.
                  </p>
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-3 rounded-2xl bg-surface3 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <div className="text-xs text-muted">Último peso</div>
                  <div className="num-big mt-1 text-[32px] text-fg">
                    {trend.latestKg != null ? `${trend.latestKg.toFixed(1).replace(".", ",")} kg` : "—"}
                  </div>
                  {trend.latestWeekStart && (
                    <div className="mt-0.5 text-[11px] text-muted">Sem. {fmtShort(trend.latestWeekStart)}</div>
                  )}
                </div>
                <div className="space-y-1 text-right font-mono text-xs tabular-nums">
                  <div>
                    <span className="text-muted">4 sem: </span>
                    <span className="font-semibold text-fg">{fmtSignedKg(trend.change4wKg)}</span>
                  </div>
                  <div>
                    <span className="text-muted">8 sem: </span>
                    <span className="font-semibold text-fg">{fmtSignedKg(trend.changeKg)}</span>
                  </div>
                </div>
              </div>

              <div className="border-t border-line pt-3">
                <StatusDot tone={reading.tone}>{reading.title}</StatusDot>
                <p className="mt-2 text-sm leading-relaxed text-muted">{reading.text}</p>
              </div>
            </div>
          </div>
        </Card>
      </div>
</Expandable>
    </div>
  );
}
