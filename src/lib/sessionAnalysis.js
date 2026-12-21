// Análisis honesto de una sesión de Fitbit: métricas, zonas de FC y veredicto del Plan 10K si aplica.
// Nunca inventa la curva minuto a minuto de FC.
// Lógica pura sin JSX ni DOM; pruebas en tests/sessionAnalysis.test.mjs.
import { normalizeWorkout, KIND_LABELS } from "./workouts.js";
import { computeRunCoach, RUN_PROGRAM_START } from "./runCoach.js";
import { findWorkoutStrain } from "./health.js";
import { dkey, fmtShort, fmtInt } from "./dates.js";

export const HR_CURVE_NOTE = "Google Health solo entrega FC media y zonas por entreno; sin la curva minuto a minuto no se puede calcular la deriva de FC.";

export const ZONE_META = Object.freeze([
  { key: "light", label: "Ligera", color: "var(--cool)" },
  { key: "moderate", label: "Moderada", color: "var(--run)" },
  { key: "vigorous", label: "Vigorosa", color: "var(--bike)" },
  { key: "peak", label: "Pico", color: "var(--hr)" },
]);

const VERDICT_META = Object.freeze({
  green: { label: "Sube", tone: "good" },
  yellow: { label: "Repite", tone: "warn" },
  red: { label: "Baja", tone: "bad" },
  nohr: { label: "Sin FC", tone: "muted" },
});

/**
 * Formatea un ritmo en min/km como `M:SS min/km`, redondeando segundos antes de dividir (evita `6:60`).
 */
export function formatPace(minPerKm) {
  if (typeof minPerKm !== "number" || !Number.isFinite(minPerKm) || minPerKm <= 0) return null;
  const totalSec = Math.round(minPerKm * 60);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")} min/km`;
}

/**
 * Prepara los datos de la hoja «Análisis de sesión» para un entreno de Fitbit.
 */
export function analyzeSession(
  rawWorkout,
  {
    workouts = [],
    runSymptoms = {},
    today = dkey(),
    log = null,
    bevelHistory = null,
  } = {},
) {
  const workout = normalizeWorkout(rawWorkout);
  if (!workout) return null;

  const bevelW = findWorkoutStrain(bevelHistory, workout);
  const durationMin = workout.min != null && workout.min > 0 ? Math.round(workout.min) : null;
  const km = workout.km != null && workout.km > 0 ? workout.km : null;
  const paceMinPerKm = km != null && durationMin != null && km > 0 && durationMin > 0
    ? durationMin / km
    : null;
  const paceLabel = formatPace(paceMinPerKm);
  const avgHr = workout.avgHr ?? bevelW?.avgHr ?? null;
  const kcal = workout.kcal ?? bevelW?.kcal ?? null;
  const azm = workout.azm ?? null;
  const strainPct = bevelW && typeof bevelW.strainPct === "number" && Number.isFinite(bevelW.strainPct)
    ? Math.round(bevelW.strainPct)
    : null;

  const rawZones = workout.zones || null;
  const zonesTotalMin = rawZones
    ? ZONE_META.reduce((sum, z) => sum + (Number(rawZones[z.key]) || 0), 0)
    : 0;
  const hasZones = zonesTotalMin > 0;
  const maxZoneMin = hasZones
    ? Math.max(...ZONE_META.map((z) => Number(rawZones[z.key]) || 0), 1)
    : 1;
  const zoneRows = ZONE_META.map((z) => {
    const min = rawZones ? Math.round((Number(rawZones[z.key]) || 0) * 10) / 10 : 0;
    return {
      key: z.key,
      label: z.label,
      color: z.color,
      min,
      pct: hasZones ? Math.round((min / zonesTotalMin) * 100) : 0,
      relPct: hasZones ? Math.round((min / maxZoneMin) * 100) : 0,
    };
  });

  let runCoachVerdict = null;
  if (workout.kind === "run" && workout.date >= RUN_PROGRAM_START) {
    const sourceList = Array.isArray(workouts) && workouts.length > 0 ? workouts : [rawWorkout];
    const coach = computeRunCoach(sourceList, { today, symptoms: runSymptoms });
    const match = (coach?.history || []).find((h) => h.date === workout.date);
    if (match) {
      const meta = VERDICT_META[match.verdict] || VERDICT_META.nohr;
      runCoachVerdict = {
        verdict: match.verdict,
        label: meta.label,
        tone: meta.tone,
        reason: match.reason,
        step: match.step,
        nextStep: match.nextStep,
        kind: match.kind,
        plannedMin: match.plannedMin,
      };
    }
  }

  const kindLabel = KIND_LABELS[workout.kind] || "Entreno";
  const accent = `${fmtShort(workout.date)} · ${kindLabel}`;
  const facts = [];
  if (durationMin != null) facts.push({ prefix: "", value: `${fmtInt(durationMin)}`, suffix: " min" });
  if (avgHr != null) facts.push({ prefix: "FC media ", value: `${Math.round(avgHr)}`, suffix: " lpm" });
  if (paceLabel) facts.push({ prefix: "Ritmo ", value: paceLabel, suffix: "" });

  return {
    workout,
    durationMin,
    km,
    paceMinPerKm,
    paceLabel,
    avgHr: avgHr != null ? Math.round(avgHr) : null,
    kcal: kcal != null ? Math.round(kcal) : null,
    azm: azm != null ? Math.round(azm) : null,
    strainPct,
    hasZones,
    zonesTotalMin: Math.round(zonesTotalMin * 10) / 10,
    zoneRows,
    runCoachVerdict,
    shiftRoutineCode: log && log[workout.date] && log[workout.date].r ? log[workout.date].r : null,
    honestNote: HR_CURVE_NOTE,
    headline: {
      lead: `${workout.type}.`,
      accent,
      facts,
      emptyNote: "",
    },
  };
}
