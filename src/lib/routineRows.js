// Texto de cada fila en la lista compacta de Entreno (lógica pura; pruebas en tests/routineRows.test.mjs).

/** Resume un ejercicio de la rutina: nombre visible, «3 × 8–10, 40 kg» y series hechas. */
export function exerciseRowInfo(item) {
  const view = item?.view || item?.ex || {};
  const total = Math.max(0, Number(item?.n) || 0);
  const done = Array.isArray(item?.done) ? item.done : [];
  const doneCount = Math.min(total, done.filter(Boolean).length);
  const load = item?.currentLoad || item?.last?.v || "";
  return {
    name: view.name || "",
    detail: [view.reps ? `${total} × ${view.reps}` : `${total} ${total === 1 ? "serie" : "series"}`, load].filter(Boolean).join(", "),
    doneCount,
    total,
    complete: total > 0 && doneCount >= total,
  };
}
