// Estado de sincronización por fuente (solo lectura de datos ya guardados en el dispositivo).
// Lógica pura sin JSX ni DOM y sin importar storage.js; pruebas en tests/sourcesStatus.test.mjs.
import { validWorkouts } from "./workouts.js";
import { fromKey, addDays, fmtShort } from "./dates.js";

export const GOOGLE_TOKEN_REMINDER = "El token de Google se renueva cada 7 días.";

const HOUR_MS = 3600000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validTs(v) {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

// El correo de Google Health llega una vez por semana: 24 h lo marcaría atrasado casi siempre.
const WEEKLY_FRESH_HOURS = 8 * 24;

function classifyAge(tsMs, nowMs, freshHours = 24) {
  const ts = validTs(tsMs);
  if (ts == null) {
    return { status: "empty", pill: "sin datos", tone: "muted", ageHours: null };
  }
  const ageHours = Math.max(0, (nowMs - ts) / HOUR_MS);
  if (ageHours < freshHours) {
    return { status: "fresh", pill: "al día", tone: "good", ageHours };
  }
  return { status: "stale", pill: formatAgePhrase(ageHours), tone: "warn", ageHours };
}

export function formatAgePhrase(ageHours) {
  if (typeof ageHours !== "number" || !Number.isFinite(ageHours)) return "";
  if (ageHours < 1) return "hace menos de 1 h";
  if (ageHours < 48) return `hace ${Math.round(ageHours)} h`;
  return `hace ${Math.floor(ageHours / 24)} días`;
}

function dayDateToApproxMs(dateKey, hourOfDay, nowMs) {
  if (!DATE_RE.test(String(dateKey || ""))) return null;
  const base = fromKey(dateKey).getTime();
  if (!Number.isFinite(base)) return null;
  return Math.min(nowMs, base + hourOfDay * HOUR_MS);
}

/**
 * Resume el estado de sincronización de las fuentes ya guardadas por la app.
 */
export function buildSourcesStatus({
  workouts = [],
  sleep = {},
  vitals = {},
  calBusy = null,
  health = [],
  syncStatus = { state: "off" },
  hasSyncConfig = false,
  timestamps = {},
  fitbitLastSuccessMs = null,
  weeklyEmailSentAt = null,
  syncedKeyCount = 0,
  totalSyncKeys = 0,
  nowMs = Date.now(),
} = {}) {
  const tsMap = timestamps && typeof timestamps === "object" ? timestamps : {};

  // 1. Google Health: último entreno, sueño o vitales recibido.
  const validW = validWorkouts(workouts);
  const latestWorkout = validW[0] || null;
  const wMs = latestWorkout
    ? Math.min(nowMs, Date.parse(latestWorkout.end || latestWorkout.start) || 0) || null
    : null;

  const sleepDates = sleep && typeof sleep === "object" && !Array.isArray(sleep)
    ? Object.keys(sleep).filter((k) => DATE_RE.test(k) && sleep[k]).sort()
    : [];
  const lastSleepDate = sleepDates.length ? sleepDates[sleepDates.length - 1] : null;
  const sMs = lastSleepDate ? dayDateToApproxMs(lastSleepDate, 8, nowMs) : null;

  const vitalDates = vitals && typeof vitals === "object" && !Array.isArray(vitals)
    ? Object.keys(vitals).filter((k) => DATE_RE.test(k) && vitals[k] && (vitals[k].hrv != null || vitals[k].rhr != null)).sort()
    : [];
  const lastVitalDate = vitalDates.length ? vitalDates[vitalDates.length - 1] : null;
  const vMs = lastVitalDate ? dayDateToApproxMs(lastVitalDate, 8, nowMs) : null;

  const healthCandidates = [];
  if (wMs) healthCandidates.push({ label: "entrenos", ms: wMs });
  if (validW.length && validTs(tsMap.workouts)) healthCandidates.push({ label: "entrenos", ms: Math.min(nowMs, tsMap.workouts) });
  if (sMs) healthCandidates.push({ label: "sueño", ms: sMs });
  if (sleepDates.length && validTs(tsMap.sleep)) healthCandidates.push({ label: "sueño", ms: Math.min(nowMs, tsMap.sleep) });
  if (vMs) healthCandidates.push({ label: "vitales", ms: vMs });
  if (vitalDates.length && validTs(tsMap.vitals)) healthCandidates.push({ label: "vitales", ms: Math.min(nowMs, tsMap.vitals) });
  if (validTs(fitbitLastSuccessMs)) healthCandidates.push({ label: "sincronización", ms: Math.min(nowMs, fitbitLastSuccessMs) });

  healthCandidates.sort((a, b) => b.ms - a.ms);
  const latestHealth = healthCandidates[0] || null;
  const ghState = classifyAge(latestHealth?.ms ?? null, nowMs);
  const ghDays = new Set([
    ...validW.map((w) => w.date),
    ...sleepDates,
    ...vitalDates,
  ]).size;

  const sources = [
    {
      id: "google_health",
      name: "Google Health",
      description: "Entrenos, sueño y vitales",
      ...ghState,
      big: ghDays > 0 ? ghDays : null,
      unit: ghDays === 1 ? "día" : "días",
      detail: latestHealth
        ? `Último dato (${latestHealth.label}) · ${formatAgePhrase(ghState.ageHours)}`
        : "Sin lecturas recibidas todavía.",
      footerSource: "Google Health",
    },
  ];

  // 2. Google Calendar: `calBusy`.
  const calDaysObj = calBusy && typeof calBusy === "object" && calBusy.days && typeof calBusy.days === "object"
    ? calBusy.days
    : {};
  const calDayKeys = Object.keys(calDaysObj).filter((k) => DATE_RE.test(k)).sort();
  // `calBusy` trae días futuros (lo que viene en el calendario), así que sus fechas no dicen cuándo
  // se leyó. Solo vale la marca de escritura de la clave; sin ella no se adivina la antigüedad.
  const calTs = calDayKeys.length > 0 && validTs(tsMap.calBusy) ? Math.min(nowMs, tsMap.calBusy) : null;
  const calState = calDayKeys.length > 0 && calTs == null
    ? { status: "unknown", pill: "sin fecha", tone: "muted", ageHours: null }
    : classifyAge(calTs, nowMs);
  const busyNights = calDayKeys.filter((k) => calDaysObj[k]?.nightBusy).length;
  const examCount = calDayKeys.filter((k) => calDaysObj[k]?.exam).length;
  sources.push({
    id: "google_calendar",
    name: "Google Calendar",
    description: "Noches ocupadas y exámenes",
    ...calState,
    big: calDayKeys.length > 0 ? calDayKeys.length : null,
    unit: calDayKeys.length === 1 ? "día" : "días",
    detail: calDayKeys.length > 0
      ? `${busyNights} ${busyNights === 1 ? "noche ocupada" : "noches ocupadas"} · ${examCount} ${examCount === 1 ? "examen" : "exámenes"} · ${calTs != null ? formatAgePhrase(calState.ageHours) : "sin fecha de lectura"}`
      : "Sin calendario leído todavía.",
    footerSource: "Google Calendar",
  });

  // 3. Datos en GitHub: estado de Sync (solo lectura).
  const safeSync = syncStatus && typeof syncStatus === "object" ? syncStatus : { state: "off" };
  let ghSyncState;
  let ghSyncDetail;
  if (!hasSyncConfig || safeSync.state === "off") {
    ghSyncState = { status: "empty", pill: "sin datos", tone: "muted", ageHours: null };
    ghSyncDetail = "Solo en este dispositivo. Conecta tu repositorio privado en Ajustes.";
  } else if (safeSync.state === "syncing" && !validTs(safeSync.at)) {
    ghSyncState = { status: "fresh", pill: "al día", tone: "good", ageHours: 0 };
    ghSyncDetail = "Sincronizando…";
  } else {
    const syncTs = validTs(safeSync.at);
    ghSyncState = classifyAge(syncTs, nowMs);
    if (safeSync.state === "error") {
      ghSyncDetail = syncTs
        ? `Último intento con error · ${formatAgePhrase(ghSyncState.ageHours)}`
        : "Último intento con error.";
    } else if (syncTs) {
      const keyInfo = totalSyncKeys > 0 ? ` · ${syncedKeyCount}/${totalSyncKeys} claves` : "";
      ghSyncDetail = `Última sincronización ${formatAgePhrase(ghSyncState.ageHours)}${keyInfo}`;
    } else {
      ghSyncDetail = "Conectado, esperando la primera lectura.";
    }
  }
  sources.push({
    id: "github_sync",
    name: "Datos en GitHub",
    description: "Sincroniza todos tus dispositivos",
    ...ghSyncState,
    big: syncedKeyCount > 0 ? syncedKeyCount : null,
    unit: syncedKeyCount === 1 ? "clave" : "claves",
    detail: ghSyncDetail,
    footerSource: "Shift · Sync (solo lectura)",
  });

  // 4. Correo semanal: solo si existe el dato.
  const validHealthWeeks = Array.isArray(health)
    ? health.filter((w) => w && !w.hidden && w.weekStart).sort((a, b) => a.weekStart.localeCompare(b.weekStart))
    : [];
  const sentAtMs = validTs(weeklyEmailSentAt);
  if (validHealthWeeks.length > 0 || sentAtMs != null) {
    const lastWeek = validHealthWeeks.length ? validHealthWeeks[validHealthWeeks.length - 1] : null;
    const emailCandidates = [];
    if (sentAtMs != null) emailCandidates.push(Math.min(nowMs, sentAtMs));
    if (validHealthWeeks.length && validTs(tsMap.health)) emailCandidates.push(Math.min(nowMs, tsMap.health));
    if (lastWeek && validTs(lastWeek.savedAt)) emailCandidates.push(Math.min(nowMs, lastWeek.savedAt));
    if (lastWeek && DATE_RE.test(lastWeek.weekStart)) {
      const endMs = addDays(fromKey(lastWeek.weekStart), 6).getTime() + 19 * HOUR_MS;
      emailCandidates.push(Math.min(nowMs, endMs));
    }
    emailCandidates.sort((a, b) => b - a);
    const emailTs = emailCandidates[0] ?? null;
    const emailState = classifyAge(emailTs, nowMs, WEEKLY_FRESH_HOURS);
    sources.push({
      id: "weekly_email",
      name: "Correo semanal",
      description: "Reportes semanales de Google Health",
      ...emailState,
      big: validHealthWeeks.length > 0 ? validHealthWeeks.length : null,
      unit: validHealthWeeks.length === 1 ? "semana" : "semanas",
      detail: lastWeek
        ? `Última semana: ${fmtShort(lastWeek.weekStart)} · ${formatAgePhrase(emailState.ageHours)}`
        : `Último envío ${formatAgePhrase(emailState.ageHours)}`,
      footerSource: "Google Health · correo",
    });
  }

  const freshCount = sources.filter((s) => s.status === "fresh").length;
  const staleCount = sources.filter((s) => s.status === "stale").length;
  const emptyCount = sources.filter((s) => s.status === "empty").length;
  const ageValues = sources.map((s) => s.ageHours).filter((v) => typeof v === "number" && Number.isFinite(v));
  const latestAgeHours = ageValues.length ? Math.min(...ageValues) : null;

  return {
    sources,
    reminder: GOOGLE_TOKEN_REMINDER,
    freshCount,
    staleCount,
    emptyCount,
    latestAgeHours,
    hasSyncConfig: Boolean(hasSyncConfig),
  };
}

/**
 * Titular de dos partes y datos clave para Ajustes → Fuentes.
 */
export function sourcesHeadline(status) {
  const sources = Array.isArray(status?.sources) ? status.sources : [];
  const fresh = status?.freshCount || 0;
  const stale = status?.staleCount || 0;
  const latestAge = status?.latestAgeHours;

  let lead;
  let accent;
  if (fresh === 0 && stale === 0) {
    lead = "Sin fuentes sincronizadas.";
    accent = "Tus datos viven solo en este dispositivo.";
  } else if (stale > 0) {
    lead = "Hay fuentes por actualizar.";
    accent = stale === 1
      ? "1 fuente va atrasada."
      : `${stale} fuentes van atrasadas.`;
  } else {
    lead = "Todo sincronizado.";
    accent = latestAge != null
      ? `Última lectura ${formatAgePhrase(latestAge)}.`
      : "Todas las fuentes están al día.";
  }

  const facts = [
    { prefix: "", value: `${sources.length}`, suffix: sources.length === 1 ? " fuente" : " fuentes" },
    { prefix: "Token Google ", value: "cada 7 días", suffix: "" },
    { prefix: "Datos en ", value: status?.hasSyncConfig ? "repo privado" : "este dispositivo", suffix: "" },
  ];

  return {
    lead,
    accent,
    facts,
    emptyNote: "Conecta GitHub o sincroniza Google Health para ver el estado de cada fuente.",
  };
}
