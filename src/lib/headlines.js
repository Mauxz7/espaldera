// Frases de titular y datos clave por pantalla (Inicio, Entreno, Salud y Fitness).
// Lógica pura sin JSX ni DOM; pruebas en tests/headlines.test.mjs.
import { dkey, fromKey, addDays, fmtInt } from "./dates.js";
import { fmtSleep } from "./sleep.js";
import { DEFAULT_HEALTH_PREFS } from "./bevel.js";
import { trainingLoads } from "./metrics.js";
import { validWorkouts, isTrainingWorkout } from "./workouts.js";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const shiftKey = (k, n) => dkey(addDays(fromKey(k), n));

const MUSCLE_GRAMMAR = Object.freeze({
  chest: { lead: "El pecho carga más.", lag: "El pecho va por detrás." },
  lats: { lead: "Dorsales cargan más.", lag: "Los dorsales van por detrás." },
  upperBack: { lead: "La espalda alta carga más.", lag: "La espalda alta va por detrás." },
  shoulders: { lead: "Hombros cargan más.", lag: "Los hombros van por detrás." },
  biceps: { lead: "Bíceps cargan más.", lag: "Los bíceps van por detrás." },
  triceps: { lead: "Tríceps cargan más.", lag: "Los tríceps van por detrás." },
  core: { lead: "El core carga más.", lag: "El core va por detrás." },
  quads: { lead: "Cuádriceps cargan más.", lag: "Los cuádriceps van por detrás." },
  glutes: { lead: "Glúteos cargan más.", lag: "Los glúteos van por detrás." },
  hamstrings: { lead: "Isquios cargan más.", lag: "Los isquios van por detrás." },
  calves: { lead: "Pantorrillas cargan más.", lag: "Las pantorrillas van por detrás." },
});

function formatRoutineTarget(routineShort, routineName) {
  const short = typeof routineShort === "string" ? routineShort.trim() : "";
  const name = typeof routineName === "string" ? routineName.trim() : "";
  if (short) {
    if (/^d[íi]a\s+\d+/i.test(short)) return `el ${short}`;
    if (/^run$/i.test(short)) return "el Run";
    return short;
  }
  return name || null;
}

function formatLiftChange(delta) {
  if (Math.abs(delta) < 0.05) return "0 kg";
  const sign = delta > 0 ? "+" : "−";
  const abs = Math.abs(delta);
  const formatted = abs < 1
    ? abs.toFixed(1).replace(".", ",")
    : String(Math.round(abs));
  return `${sign}${formatted} kg`;
}

function averageSleepLast7(sleep, selectedDate) {
  if (!sleep || typeof sleep !== "object" || !selectedDate) return null;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < 7; i++) {
    const entry = sleep[shiftKey(selectedDate, -i)];
    if (entry && isNum(entry.min) && entry.min > 0) {
      sum += entry.min;
      count += 1;
    }
  }
  return count > 0 ? sum / count : null;
}

function chronicAt(point) {
  if (!point || !isNum(point.low) || !isNum(point.high)) return 0;
  const val = (point.low + point.high) / 2.1;
  return Number.isFinite(val) && val > 0 ? val : 0;
}

/**
 * Titular para Inicio: estado de recuperación + rutina recomendada / estado de hoy.
 */
export function homeHeadline({
  bevelDay = null,
  night = null,
  vitalsDay = null,
  plan = null,
  recommendation = null,
  routineShort = null,
  routineName = null,
} = {}) {
  const rec = bevelDay?.recovery;
  const recScore = rec && rec.mode !== "missing" && isNum(rec.score) ? rec.score : null;

  let lead;
  if (recScore == null) lead = "Sin datos de recuperación.";
  else if (recScore >= 67) lead = "Recuperación alta.";
  else if (recScore >= 34) lead = "Recuperación media.";
  else lead = "Recuperación baja.";

  const target = formatRoutineTarget(routineShort, routineName);
  const fitbitLabel = typeof plan?.plannedFitbit?.label === "string" ? plan.plannedFitbit.label.trim() : "";

  let accent;
  if (plan?.state === "done" || plan?.state === "fitbit" || recommendation?.kind === "done") {
    accent = "Ya entrenaste hoy.";
  } else if ((recScore != null && recScore < 34) || recommendation?.kind === "low" || plan?.rid === "low") {
    accent = "Hoy toca algo suave.";
  } else if (plan?.state === "planned_fitbit" && fitbitLabel) {
    accent = recScore != null && recScore >= 67
      ? `Tu cuerpo está listo para ${fitbitLabel}.`
      : `Hoy toca ${fitbitLabel}.`;
  } else if (target && plan?.state !== "rest") {
    accent = recScore != null && recScore >= 67
      ? `Tu cuerpo está listo para ${target}.`
      : `Hoy toca ${target}.`;
  } else if (plan?.state === "rest") {
    accent = "Hoy toca descansar y recuperar.";
  } else {
    accent = "Elige tu rutina cuando quieras empezar.";
  }

  const facts = [];
  if (recScore != null) {
    facts.push({ prefix: "Recuperación ", value: `${Math.round(recScore)}%`, suffix: "" });
  }
  const sleepMin = isNum(night?.min) && night.min > 0
    ? night.min
    : (isNum(bevelDay?.sleep?.min) && bevelDay.sleep.min > 0 ? bevelDay.sleep.min : null);
  if (sleepMin != null) {
    facts.push({ prefix: "Sueño ", value: fmtSleep(sleepMin), suffix: "" });
  }
  const hrv = isNum(vitalsDay?.hrv) && vitalsDay.hrv > 0
    ? vitalsDay.hrv
    : (isNum(rec?.biomarkers?.hrv?.value) && rec.biomarkers.hrv.value > 0 ? rec.biomarkers.hrv.value : null);
  if (hrv != null) {
    facts.push({ prefix: "VFC ", value: `${Math.round(hrv)} ms`, suffix: "" });
  }

  return {
    lead,
    accent,
    facts,
    emptyNote: "Sincroniza Fitbit o elige tu rutina para ver tus datos de hoy.",
  };
}

/**
 * Titular para Entreno: músculo con más series y músculo más atrasado frente a la meta semanal.
 */
export function trainHeadline(progress) {
  const groups = Array.isArray(progress?.groups) ? progress.groups : [];
  const current = progress?.current || null;
  const lifts = Array.isArray(progress?.lifts) ? progress.lifts : [];

  const withSets = groups.filter((g) => g && isNum(g.sets) && g.sets > 0);
  let lead = "Semana sin series todavía.";
  let accent = "Tu primera rutina marca el ritmo.";

  if (withSets.length > 0) {
    const sortedTop = [...withSets].sort((a, b) => {
      if (b.sets !== a.sets) return b.sets - a.sets;
      const ra = a.sets / (isNum(a.min) && a.min > 0 ? a.min : 1);
      const rb = b.sets / (isNum(b.min) && b.min > 0 ? b.min : 1);
      return rb - ra;
    });
    const top = sortedTop[0];
    const topGrammar = MUSCLE_GRAMMAR[top.group];
    lead = topGrammar ? topGrammar.lead : "Semana de fuerza en marcha.";

    const below = groups
      .filter((g) => g && g.group !== top.group && isNum(g.min) && g.min > 0 && (isNum(g.sets) ? g.sets : 0) < g.min)
      .sort((a, b) => {
        const setsA = isNum(a.sets) ? a.sets : 0;
        const setsB = isNum(b.sets) ? b.sets : 0;
        const fracA = setsA / a.min;
        const fracB = setsB / b.min;
        if (fracA !== fracB) return fracA - fracB;
        return (b.min - setsB) - (a.min - setsA);
      });

    if (below.length > 0) {
      const lagGrammar = MUSCLE_GRAMMAR[below[0].group];
      accent = lagGrammar ? lagGrammar.lag : "Hay un grupo por detrás de la meta.";
    } else {
      accent = "Todos los grupos están en meta.";
    }
  }

  const facts = [];
  if (isNum(current?.hardSets) && current.hardSets > 0) {
    const count = Math.round(current.hardSets);
    facts.push({
      prefix: "",
      value: fmtInt(count),
      suffix: count === 1 ? " serie dura" : " series duras",
    });
  }
  if (isNum(current?.tonnageKg) && current.tonnageKg > 0) {
    facts.push({
      prefix: "Volumen ",
      value: `${fmtInt(current.tonnageKg)} kg`,
      suffix: "",
    });
  }

  const withChange = lifts.filter((l) => l && l.label && isNum(l.change));
  if (withChange.length > 0) {
    const best = [...withChange].sort((a, b) => b.change - a.change)[0];
    facts.push({
      prefix: `${best.label} `,
      value: formatLiftChange(best.change),
      suffix: " e1RM",
    });
  } else {
    const withLast = lifts.find((l) => l && l.label && isNum(l.last) && l.last > 0);
    if (withLast) {
      facts.push({
        prefix: `${withLast.label} `,
        value: `${Math.round(withLast.last)} kg`,
        suffix: " e1RM",
      });
    }
  }

  return {
    lead,
    accent,
    facts,
    emptyNote: "Registra tus series para seguir volumen y 1RM estimado.",
  };
}

/**
 * Titular para Salud: promedio de sueño de 7 noches frente a la meta + VFC frente a su base.
 */
export function healthHeadline({
  sleep = null,
  vitals = null,
  bevelHistory = null,
  selectedDate = null,
  hrvCard = null,
  rhrCard = null,
  stress = null,
} = {}) {
  const refDate = selectedDate || bevelHistory?.latestDate || dkey();
  const avgSleepMin = averageSleepLast7(sleep, refDate);
  const goalRaw = bevelHistory?.prefs?.sleepBaseMin;
  const sleepGoalMin = isNum(goalRaw) && goalRaw > 0 ? goalRaw : DEFAULT_HEALTH_PREFS.sleepBaseMin;

  let lead;
  if (avgSleepMin == null) lead = "Sin datos de sueño esta semana.";
  else if (avgSleepMin >= sleepGoalMin) lead = "Duermes bien.";
  else lead = "Te falta sueño.";

  const dayBmHrv = bevelHistory?.byDate?.[refDate]?.recovery?.biomarkers?.hrv;
  const hrvVal = isNum(hrvCard?.value) && hrvCard.value > 0
    ? hrvCard.value
    : isNum(vitals?.[refDate]?.hrv) && vitals[refDate].hrv > 0
      ? vitals[refDate].hrv
      : (isNum(dayBmHrv?.value) && dayBmHrv.value > 0 ? dayBmHrv.value : null);

  let baseCenter = null;
  if (hrvCard?.range && isNum(hrvCard.range.low) && isNum(hrvCard.range.high)) {
    baseCenter = (hrvCard.range.low + hrvCard.range.high) / 2;
  } else if (dayBmHrv?.baseline && dayBmHrv.baseline.status !== "calibrating") {
    const bl = dayBmHrv.baseline;
    if (isNum(bl.center) && bl.center > 0) baseCenter = bl.center;
    else if (isNum(bl.low) && isNum(bl.high)) baseCenter = (bl.low + bl.high) / 2;
  }

  let accent;
  if (hrvVal == null) accent = "Sin lectura de VFC hoy.";
  else if (baseCenter == null) accent = "Tu VFC aún está calibrando su base.";
  else if (hrvVal >= baseCenter) accent = "La VFC sigue sobre tu base.";
  else accent = "La VFC está bajo tu base.";

  const facts = [];
  if (avgSleepMin != null) {
    facts.push({ prefix: "Promedio ", value: fmtSleep(avgSleepMin), suffix: "" });
  }
  const rhr = isNum(rhrCard?.value) && rhrCard.value > 0
    ? rhrCard.value
    : (isNum(vitals?.[refDate]?.rhr) && vitals[refDate].rhr > 0 ? vitals[refDate].rhr : null);
  if (rhr != null) {
    facts.push({ prefix: "FC reposo ", value: `${Math.round(rhr)} lpm`, suffix: "" });
  }
  const stressScore = isNum(stress?.score) ? stress.score : null;
  if (stressScore != null) {
    facts.push({ prefix: "Estrés ", value: `${Math.round(stressScore)}`, suffix: "" });
  }

  return {
    lead,
    accent,
    facts,
    emptyNote: "Sincroniza Fitbit para ver sueño, FC en reposo y estrés.",
  };
}

/**
 * Titular para Fitness / Entrenos: tendencia de forma (carga crónica 42 d) y sesiones en 14 días.
 */
export function fitnessHeadline({
  loads = null,
  bevelHistory = null,
  workouts = [],
  log = {},
  selectedDate = null,
} = {}) {
  const refDate = selectedDate || bevelHistory?.latestDate || dkey();
  const resolvedLoads = loads || trainingLoads(bevelHistory, refDate);
  const cardioHist = Array.isArray(resolvedLoads?.cardio?.history) ? resolvedLoads.cardio.history : [];
  const muscHist = Array.isArray(resolvedLoads?.muscular?.history) ? resolvedLoads.muscular.history : [];

  const cardioNow = isNum(resolvedLoads?.cardio?.value) ? resolvedLoads.cardio.value : 0;
  const muscNow = isNum(resolvedLoads?.muscular?.value) ? resolvedLoads.muscular.value : 0;
  const fatiga = cardioNow + muscNow;

  const formaNow = (cardioHist.length ? chronicAt(cardioHist[cardioHist.length - 1]) : 0)
    + (muscHist.length ? chronicAt(muscHist[muscHist.length - 1]) : 0);
  const formaPrev = (cardioHist.length ? chronicAt(cardioHist[Math.max(0, cardioHist.length - 15)]) : 0)
    + (muscHist.length ? chronicAt(muscHist[Math.max(0, muscHist.length - 15)]) : 0);

  const hasLoadData = formaNow > 0 || fatiga > 0;
  let lead;
  if (!hasLoadData) {
    lead = "Sin tendencia de forma todavía.";
  } else if (formaPrev > 0) {
    const deltaPct = (formaNow - formaPrev) / formaPrev;
    if (deltaPct >= 0.05) lead = "Forma en subida.";
    else if (deltaPct <= -0.05) lead = "Forma a la baja.";
    else lead = "Forma estable.";
  } else if (resolvedLoads?.cardio?.status === "detraining" && resolvedLoads?.muscular?.status === "detraining") {
    lead = "Forma a la baja.";
  } else {
    lead = "Forma en subida.";
  }

  const start14 = shiftKey(refDate, -13);
  const fitbitDays = new Set();
  let sessions14d = 0;
  let totalMin14d = 0;
  for (const w of validWorkouts(workouts).filter(isTrainingWorkout)) {
    if (w.date >= start14 && w.date <= refDate) {
      sessions14d += 1;
      totalMin14d += isNum(w.min) && w.min > 0 ? w.min : 0;
      fitbitDays.add(w.date);
    }
  }
  if (log && typeof log === "object") {
    for (const [k, entry] of Object.entries(log)) {
      if (k >= start14 && k <= refDate && entry && entry.r && !fitbitDays.has(k)) {
        sessions14d += 1;
      }
    }
  }

  let accent;
  if (sessions14d === 0) accent = "Sin sesiones en las últimas dos semanas.";
  else if (sessions14d === 1) accent = "1 sesión en dos semanas.";
  else accent = `${sessions14d} sesiones en dos semanas.`;

  const facts = [];
  if (totalMin14d > 0) {
    facts.push({ prefix: "", value: fmtInt(totalMin14d), suffix: " min" });
  }
  if (hasLoadData) {
    facts.push({ prefix: "Forma ", value: `${Math.round(formaNow)}`, suffix: "" });
    facts.push({ prefix: "Fatiga ", value: `${Math.round(fatiga)}`, suffix: "" });
  }

  return {
    lead,
    accent,
    facts,
    emptyNote: "Registra entrenos o sincroniza Fitbit para ver tu forma y fatiga.",
  };
}

export { calendarHeadline } from "./calendarMonth.js";
export { yearHeadline } from "./yearStats.js";
export { sourcesHeadline } from "./sourcesStatus.js";

/**
 * Titular para Nutrición: lo que falta hoy de proteína y calorías.
 */
export function nutritionHeadline({ today = null, targets = null } = {}) {
  const items = Array.isArray(today?.items) ? today.items.length : 0;
  const protein = isNum(today?.protein) ? today.protein : 0;
  const kcal = isNum(today?.kcal) ? today.kcal : 0;
  const goalP = isNum(targets?.proteinG) ? targets.proteinG : 0;
  const goalK = isNum(targets?.kcal) ? targets.kcal : 0;

  if (!items) {
    return {
      lead: "Aún no anotas comida.",
      accent: goalP > 0 ? `Hoy tu meta es ${fmtInt(goalP)} g de proteína.` : "Empieza con lo último que comiste.",
      facts: [],
      emptyNote: null,
    };
  }
  const left = Math.max(0, Math.round(goalP - protein));
  const lead = left > 0 ? `Te faltan ${fmtInt(left)} g de proteína.` : "Proteína cumplida.";
  const kcalLeft = Math.round(goalK - kcal);
  const accent = goalK > 0 && kcal > goalK * 1.15 ? "Vas sobre tu meta de calorías."
    : kcalLeft > 0 ? `Quedan ${fmtInt(kcalLeft)} kcal.` : "Calorías del día completas.";
  return { lead, accent, facts: [{ prefix: "Hoy ", value: `${items} ${items === 1 ? "comida" : "comidas"}`, suffix: "" }], emptyNote: null };
}
