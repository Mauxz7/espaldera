// Última lectura disponible de una serie diaria, solo para mostrarla mientras llega la de hoy.
// No debe alimentar cálculos: recuperación, estrés y recomendaciones usan únicamente el día pedido.
import { dkey, fromKey, addDays } from "./dates.js";

/**
 * Busca el valor de `dateKey` y, si falta, el más reciente de los `maxDays` días anteriores.
 * Devuelve `{ value, date, ago, label }` (label nulo si es del mismo día) o null si no hay ninguno.
 */
export function lastReading(series, dateKey, maxDays = 3) {
  for (let ago = 0; ago <= maxDays; ago++) {
    const date = dkey(addDays(fromKey(dateKey), -ago));
    const value = series?.[date];
    if (typeof value === "number" && Number.isFinite(value)) {
      return { value, date, ago, label: ago === 0 ? null : ago === 1 ? "ayer" : `hace ${ago} días` };
    }
  }
  return null;
}
