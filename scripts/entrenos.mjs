// Receptor de entrenos de Apple Health (tarea S1).
// Corre en GitHub Actions dentro del repositorio PRIVADO (copia de este archivo en scripts/).
//
// Canal: un Atajo del iPhone crea un archivo nuevo health/inbox/<marca>.txt con la API de GitHub
// (crear un archivo nuevo no necesita sha, así el Atajo queda simple). Formato, una línea por entreno:
//   tipo | inicio | fin | duración
// p. ej. «Correr | 2026-11-12T06:40:00-06:00 | 2026-11-12T07:12:00-06:00 | 32 min»
// Las líneas que no se entienden se ignoran. Este script fusiona todo en la clave «workouts»
// de data.json ({ v: [...], at }) y borra los archivos procesados.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const KEEP_DAYS = 400;

export const EXERCISE_TYPE_KIND = Object.freeze({
  RUNNING: "run",
  TREADMILL_RUNNING: "run",
  TRAIL_RUNNING: "run",
  SOCCER: "sport",
  BASKETBALL: "sport",
  VOLLEYBALL: "sport",
  TENNIS: "sport",
  BADMINTON: "sport",
  SQUASH: "sport",
  RACQUETBALL: "sport",
  TABLE_TENNIS: "sport",
  BASEBALL: "sport",
  SOFTBALL: "sport",
  CRICKET: "sport",
  FOOTBALL: "sport",
  RUGBY: "sport",
  HOCKEY: "sport",
  MARTIAL_ARTS: "sport",
  BOXING: "sport",
  KICKBOXING: "sport",
  WRESTLING: "sport",
  FENCING: "sport",
  GOLF: "sport",
  SPORT: "sport",
  BIKING: "bike",
  CYCLING: "bike",
  INDOOR_BIKING: "bike",
  SPINNING: "bike",
  MOUNTAIN_BIKING: "bike",
  SWIMMING: "cardio",
  OPEN_WATER_SWIMMING: "cardio",
  ROWING: "cardio",
  ROWING_MACHINE: "cardio",
  KAYAKING: "cardio",
  PADDLEBOARDING: "cardio",
  CANOEING: "cardio",
  ELLIPTICAL: "cardio",
  STAIR_CLIMBING: "cardio",
  STAIR_STEPPER: "cardio",
  HIIT: "cardio",
  INTERVAL_TRAINING: "cardio",
  JUMP_ROPE: "cardio",
  DANCING: "cardio",
  AEROBICS: "cardio",
  SKIING: "cardio",
  SNOWBOARDING: "cardio",
  CROSS_COUNTRY_SKIING: "cardio",
  SKATING: "cardio",
  ROLLER_SKATING: "cardio",
  WEIGHTLIFTING: "strength",
  STRENGTH_TRAINING: "strength",
  WEIGHTS: "strength",
  WEIGHT_MACHINES: "strength",
  CALISTHENICS: "strength",
  CIRCUIT_TRAINING: "strength",
  CROSSFIT: "strength",
  BOOTCAMP: "strength",
  WALKING: "walk",
  TREADMILL_WALKING: "walk",
  HIKING: "walk",
  YOGA: "mobility",
  PILATES: "mobility",
  STRETCHING: "mobility",
  FLEXIBILITY: "mobility",
  MOBILITY: "mobility",
});

function stripAccents(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function classify(type, exerciseType = "") {
  const enumKey = String(exerciseType || "").trim().toUpperCase();
  if (enumKey && EXERCISE_TYPE_KIND[enumKey]) return EXERCISE_TYPE_KIND[enumKey];

  const typeAsEnum = stripAccents(String(type || "").trim()).toUpperCase().replace(/[\s-]+/g, "_");
  if (typeAsEnum && EXERCISE_TYPE_KIND[typeAsEnum]) return EXERCISE_TYPE_KIND[typeAsEnum];

  const t = stripAccents(type).replace(/_/g, " ").toLowerCase();
  if (/\brun|\bcorr|\bcarrera|\btrote|\bjog/.test(t)) return "run";
  if (/\bcycl|\bbici|\bbik|\bciclis|\bspinning|\bride\b/.test(t)) return "bike";
  if (/\bwalk|\bcamin|\bhik|\bsenderis/.test(t)) return "walk";
  if (/\byoga|\bpilates|\bstretch|\bestiram|\bflexib|\bmovilid|\bmobility/.test(t)) return "mobility";
  if (/\bsoccer|\bfutbol|\bfootball|\bbasket|\bbasquet|\bbaloncesto|\bvolley|\bvoleib|\btenis|\btennis|\bpadel|\bbadminton|\bsquash|\bracquet|\braquet|\bracket|\btable.?tennis|\bping.?pong|\bbaseball|\bbeisbol|\bsoftbol|\bsoftball|\bcricket|\bcriquet|\brugby|\bhockey|\bmartial|\bartes marcial|\bbox(eo|ing)?\b|\bkickbox|\bwrestl|\blucha\b|\bfenc|\besgrima|\bgolf\b|\bdeporte\b|\bsport\b/.test(t)) return "sport";
  if (/\bswim|\bnatac|\baguas abiertas|\browing|\bremo\b|\bkayak|\bpaddleboard|\bcano[ea]|\belliptic|\beliptic|\bstair|\bescalador|\bhiit\b|\binterval|\bjump.?rope|\bsaltar cuerda|\bcomba|\bdanc|\bbail|\baerobic|\bski|\besqui|\bsnowboard|\bskat|\bpatin|\bcardio/.test(t)) return "cardio";
  if (/\bstrength|\bfuerza|\bfuncional|\bfunctional|\bcore\b|\bcrossfit|\bcalisten|\bcalisthenics|\bpesas|\bweight|\bcircuit|\bbootcamp|\bmaquinas?\b|\bkettlebell|\bhalterofil/.test(t)) return "strength";
  return "other";
}

export function parseDuration(text, start, end) {
  const s = String(text || "").trim().toLowerCase().replace(",", ".");
  let min = null;
  const hms = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (hms) min = hms[3] != null ? Number(hms[1]) * 60 + Number(hms[2]) + Number(hms[3]) / 60 : Number(hms[1]) + Number(hms[2]) / 60;
  else {
    const h = /(\d+(?:\.\d+)?)\s*(h|hr|hora)/.exec(s);
    const m = /(\d+(?:\.\d+)?)\s*(min|m\b)/.exec(s);
    const sec = /(\d+(?:\.\d+)?)\s*(s|seg|sec)\b/.exec(s);
    if (h || m || sec) min = (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0) + (sec ? Number(sec[1]) / 60 : 0);
    else if (/^\d+(?:\.\d+)?$/.test(s)) min = Number(s) > 600 ? Number(s) / 60 : Number(s); // número solo: segundos si es grande
  }
  if ((min == null || !Number.isFinite(min) || min <= 0) && start && end) min = (new Date(end) - new Date(start)) / 60000;
  return Number.isFinite(min) && min > 0 ? Math.round(min) : null;
}

export function parseLine(line) {
  const parts = String(line).split("|").map((x) => x.trim());
  if (parts.length < 2 || !parts[0]) return null;
  const [type, startRaw, endRaw = "", durRaw = ""] = parts;
  const start = new Date(startRaw);
  if (isNaN(start)) return null;
  const end = endRaw && !isNaN(new Date(endRaw)) ? new Date(endRaw) : null;
  const min = parseDuration(durRaw, start, end);
  const iso = start.toISOString();
  return {
    id: `${iso.slice(0, 16)}-${classify(type)}`,
    type,
    kind: classify(type),
    start: iso,
    end: end ? end.toISOString() : null,
    min,
  };
}

export function parseInbox(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map(parseLine)
    .filter(Boolean);
}

export function mergeWorkouts(current, incoming, now = new Date()) {
  const byId = new Map();
  const googleByMinute = new Map();
  const mergeRecord = (prev, next) => {
    const merged = { ...prev, ...next };
    if ((next.avgHr != null || next.zones) && next.noHr !== true) {
      delete merged.noHr;
    }
    return merged;
  };
  const googleMinuteKey = (w) => (w && w.source === "google" && typeof w.start === "string" ? w.start.slice(0, 16) : null);

  for (const w of Array.isArray(current) ? current : []) {
    if (!w || !w.id) continue;
    const minKey = googleMinuteKey(w);
    if (minKey && googleByMinute.has(minKey)) {
      const oldId = googleByMinute.get(minKey);
      const prev = byId.get(oldId);
      if (oldId !== w.id) byId.delete(oldId);
      byId.set(w.id, prev ? mergeRecord(prev, w) : w);
      googleByMinute.set(minKey, w.id);
    } else {
      const prev = byId.get(w.id);
      byId.set(w.id, prev ? mergeRecord(prev, w) : w);
      if (minKey) googleByMinute.set(minKey, w.id);
    }
  }

  let added = 0;
  for (const w of Array.isArray(incoming) ? incoming : []) {
    if (!w || !w.id) continue;
    const minKey = googleMinuteKey(w);
    if (byId.has(w.id)) {
      byId.set(w.id, mergeRecord(byId.get(w.id), w));
      if (minKey) googleByMinute.set(minKey, w.id);
    } else if (minKey && googleByMinute.has(minKey)) {
      const oldId = googleByMinute.get(minKey);
      const prev = byId.get(oldId);
      byId.delete(oldId);
      byId.set(w.id, prev ? mergeRecord(prev, w) : w);
      googleByMinute.set(minKey, w.id);
    } else {
      added++;
      byId.set(w.id, w);
      if (minKey) googleByMinute.set(minKey, w.id);
    }
  }
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 86400000).toISOString();
  const list = [...byId.values()].filter((w) => w.start >= cutoff).sort((a, b) => b.start.localeCompare(a.start));
  return { list, added };
}

// Fusiona entrenos nuevos en health/workouts.json (copia maestra) y en la clave «workouts» de data.json.
// La usan este receptor y el de Google Health (scripts/google-health.mjs).
export function applyWorkouts({ root = process.cwd(), incoming = [], now = new Date() } = {}) {
  const dataPath = path.join(root, "data.json");
  const data = fs.existsSync(dataPath) ? JSON.parse(fs.readFileSync(dataPath, "utf8")) : {};
  // health/workouts.json es la copia maestra: si un dispositivo con una versión vieja de la app
  // borra la clave de data.json al sincronizar, aquí se repone.
  const storePath = path.join(root, "health", "workouts.json");
  const stored = fs.existsSync(storePath) ? JSON.parse(fs.readFileSync(storePath, "utf8")) : [];
  const base = mergeWorkouts(stored, (data.workouts && data.workouts.v) || [], now).list;
  const { list, added } = mergeWorkouts(base, incoming, now);
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  fs.writeFileSync(storePath, JSON.stringify(list, null, 1) + "\n");
  const inData = (data.workouts && data.workouts.v) || null;
  const repaired = !inData || inData.length !== list.length;
  // También cuando un entreno ya conocido llega enriquecido (pulso, zonas, kcal):
  // antes solo se escribía si había entrenos nuevos y la app nunca veía las zonas.
  const changed = repaired || JSON.stringify(inData) !== JSON.stringify(list);
  if (added > 0 || changed) {
    data.workouts = { v: list, at: now.getTime() };
    fs.writeFileSync(dataPath, JSON.stringify(data));
  }
  return { list, added, repaired };
}

export function main({ root = process.cwd(), now = new Date() } = {}) {
  const inbox = path.join(root, "health", "inbox");
  const files = fs.existsSync(inbox) ? fs.readdirSync(inbox).filter((f) => !f.startsWith(".")) : [];
  const incoming = files.flatMap((f) => parseInbox(fs.readFileSync(path.join(inbox, f), "utf8")));
  const { list, added, repaired } = applyWorkouts({ root, incoming, now });
  for (const f of files) fs.unlinkSync(path.join(inbox, f));
  // Solo conteos en el registro.
  console.log(`archivos: ${files.length} · líneas válidas: ${incoming.length} · nuevos: ${added} · total: ${list.length}${repaired && !added ? " · data.json reparado" : ""}`);
  return { files: files.length, added, total: list.length, repaired };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main();
