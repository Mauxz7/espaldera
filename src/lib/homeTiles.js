// Cuadros compactos de Inicio en el celular (lógica pura; pruebas en tests/homeTiles.test.mjs).

// Tamaño de cada bloque: ancho completo, media fila o un tercio de fila.
const SIZE = Object.freeze({
  rings: "wide",
  today: "wide",
  weekRings: "half",
  weekPlan: "half",
  lastWorkout: "half",
  habits: "half",
  hrv30: "half",
  nutrition: "half",
  body: "half",
  identity: "small",
  review: "small",
  block: "small",
});

const WEEK_BLOCKS = ["weekRings", "weekPlan"];

/**
 * Agrupa los bloques visibles por tamaño y respeta el orden elegido dentro de cada grupo.
 * «Esta semana» y «Mi semana» comparten el cuadro `week`, que abre los que estén visibles.
 * Devuelve `[{ id, size, blocks }]`: primero anchos, luego medios y al final pequeños.
 */
export function homeTiles(visibleIds) {
  const ids = Array.isArray(visibleIds) ? visibleIds.filter((id) => SIZE[id]) : [];
  const week = ids.filter((id) => WEEK_BLOCKS.includes(id));
  const tiles = [];
  for (const id of ids) {
    if (WEEK_BLOCKS.includes(id)) {
      if (id === week[0]) tiles.push({ id: "week", size: "half", blocks: week });
    } else {
      tiles.push({ id, size: SIZE[id], blocks: [id] });
    }
  }
  return ["wide", "half", "small"].flatMap((size) => tiles.filter((t) => t.size === size));
}

/**
 * Estado de cada día para los puntos de la semana: hecho, hoy, planeado o libre.
 */
export function weekDots({ keys = [], todayIdx = 0, fixed = {}, extraDone = {}, planned = [], plannedFitbit = {} } = {}) {
  return keys.map((_, i) => {
    if (fixed?.[i] || extraDone?.[i]) return "done";
    if (i === todayIdx) return "today";
    if (i > todayIdx && (planned?.[i] || plannedFitbit?.[i])) return "planned";
    return "rest";
  });
}

/**
 * Puntos SVG de una línea compacta. Ignora huecos y centra la línea si todos los valores son iguales.
 */
export function sparkPoints(values, width, height, pad = 5) {
  const nums = (Array.isArray(values) ? values : []).filter((v) => typeof v === "number" && Number.isFinite(v));
  if (nums.length < 2) return [];
  const lo = Math.min(...nums);
  const span = Math.max(...nums) - lo;
  return nums.map((v, i) => ({
    x: +(pad + (i * (width - pad * 2)) / (nums.length - 1)).toFixed(1),
    y: +(span ? height - pad - ((v - lo) / span) * (height - pad * 2) : height / 2).toFixed(1),
  }));
}
