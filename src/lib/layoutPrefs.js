/**
 * Lógica pura para ordenar y ocultar widgets en Inicio y Salud (0 React, 0 DOM).
 */

export const LAYOUT_SECTIONS = {
  home: [
    { id: "rings", label: "Recuperación", description: "Recuperación, sueño, VFC y strain de hoy" },
    { id: "today", label: "Recomendado hoy", description: "Sesión recomendada o descanso del día" },
    { id: "weekRings", label: "Esta semana", description: "Minutos, barras diarias, sesiones y hábitos" },
    { id: "lastWorkout", label: "Último entreno", description: "Última sesión registrada en Fitbit o Shift" },
    { id: "habits", label: "Hábitos de hoy", description: "Checklist diario obligatorio y bonus" },
    { id: "hrv30", label: "VFC 30 días", description: "Variabilidad cardíaca frente a tu línea base" },
    { id: "nutrition", label: "Nutrición de hoy", description: "Proteína y calorías de hoy contra tu meta" },
    { id: "weekPlan", label: "Mi semana", description: "Calendario de sesiones, oficina y Fitbit" },
    { id: "body", label: "Cuerpo hoy", description: "Mapa muscular de hoy, proyección mañana y opciones para entrenar" },
    { id: "identity", label: "Identidad", description: "Votos semanales por hábito y entreno" },
    { id: "review", label: "Revisión semanal", description: "Frasco de logros y cierre semanal" },
    { id: "block", label: "Bloque de 4 semanas", description: "Fase actual del mesociclo y RIR" },
  ],
  health: [
    { id: "rings", label: "Anillos de salud", description: "Recuperación, sueño y strain con navegación por día" },
    { id: "monitor", label: "Monitor diario", description: "VFC, FC en reposo, SpO2, respiración y temperatura" },
    { id: "fitness", label: "Forma física y músculos", description: "Recomendación del día y mapa muscular" },
    { id: "biomarkers", label: "Biomarcadores y tendencias", description: "Tendencias y comparación frente a tu base" },
    { id: "workouts", label: "Entrenos recientes", description: "Historial y gráfica de las últimas 8 semanas" },
  ],
};

/**
 * Devuelve la configuración por defecto (copias frescas) para una sección.
 */
export function defaultSectionLayout(section) {
  const items = LAYOUT_SECTIONS[section];
  if (!Array.isArray(items)) return { order: [], hidden: [] };
  return {
    order: items.map((w) => w.id),
    hidden: [],
  };
}

export const DEFAULT_LAYOUT_PREFS = {
  home: defaultSectionLayout("home"),
  health: defaultSectionLayout("health"),
};

/**
 * Normaliza el layout de una sección: elimina duplicados e IDs desconocidos,
 * agrega al final widgets oficiales faltantes y garantiza al menos 1 visible.
 */
export function normalizeSectionLayout(section, raw) {
  const items = LAYOUT_SECTIONS[section];
  if (!Array.isArray(items)) return { order: [], hidden: [] };

  const officialIds = items.map((w) => w.id);
  const validSet = new Set(officialIds);
  const src = raw && typeof raw === "object" ? raw : {};

  const order = [];
  const seenOrder = new Set();
  if (Array.isArray(src.order)) {
    for (const id of src.order) {
      if (typeof id === "string" && validSet.has(id) && !seenOrder.has(id)) {
        seenOrder.add(id);
        order.push(id);
      }
    }
  }
  for (const id of officialIds) {
    if (!seenOrder.has(id)) {
      seenOrder.add(id);
      order.push(id);
    }
  }

  let hidden = [];
  const seenHidden = new Set();
  if (Array.isArray(src.hidden)) {
    for (const id of src.hidden) {
      if (typeof id === "string" && validSet.has(id) && !seenHidden.has(id)) {
        seenHidden.add(id);
        hidden.push(id);
      }
    }
  }

  // Garantiza que siempre quede al menos 1 widget visible.
  if (order.length > 0 && hidden.length >= order.length) {
    hidden = hidden.filter((id) => id !== order[0]);
  }

  return { order, hidden };
}

/**
 * Normaliza la estructura completa de preferencias de layout ("home" y "health").
 */
export function normalizeLayoutPrefs(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    home: normalizeSectionLayout("home", src.home),
    health: normalizeSectionLayout("health", src.health),
  };
}

/**
 * Devuelve los IDs visibles en su orden actual para una sección.
 */
export function getVisibleOrder(section, prefs) {
  const rawSection = prefs && typeof prefs === "object" ? prefs[section] : null;
  const sec = normalizeSectionLayout(section, rawSection);
  const hiddenSet = new Set(sec.hidden);
  return sec.order.filter((id) => !hiddenSet.has(id));
}

/**
 * Mueve un bloque arriba (delta < 0) o abajo (delta > 0) de forma inmutable.
 */
export function moveWidget(prefs, section, widgetId, delta) {
  const norm = normalizeLayoutPrefs(prefs);
  if (!LAYOUT_SECTIONS[section]) return norm;
  if (typeof delta !== "number" || !Number.isFinite(delta) || delta === 0) return norm;

  const sec = norm[section];
  const idx = sec.order.indexOf(widgetId);
  if (idx === -1) return norm;

  const targetIdx = Math.max(0, Math.min(sec.order.length - 1, idx + Math.trunc(delta)));
  if (targetIdx === idx) return norm;

  const nextOrder = [...sec.order];
  nextOrder.splice(idx, 1);
  nextOrder.splice(targetIdx, 0, widgetId);

  return {
    ...norm,
    [section]: normalizeSectionLayout(section, { ...sec, order: nextOrder }),
  };
}

/**
 * Recoloca `fromId` en la posición de `toId` desplazando los bloques intermedios.
 */
export function reorderWidget(prefs, section, fromId, toId) {
  const norm = normalizeLayoutPrefs(prefs);
  if (!LAYOUT_SECTIONS[section] || fromId === toId) return norm;

  const sec = norm[section];
  const fromIdx = sec.order.indexOf(fromId);
  const toIdx = sec.order.indexOf(toId);
  if (fromIdx === -1 || toIdx === -1) return norm;

  const nextOrder = [...sec.order];
  nextOrder.splice(fromIdx, 1);
  nextOrder.splice(toIdx, 0, fromId);

  return {
    ...norm,
    [section]: normalizeSectionLayout(section, { ...sec, order: nextOrder }),
  };
}

/**
 * Alterna la visibilidad de un bloque sin permitir ocultar el último visible.
 */
export function toggleWidgetVisibility(prefs, section, widgetId) {
  const norm = normalizeLayoutPrefs(prefs);
  if (!LAYOUT_SECTIONS[section]) return norm;

  const sec = norm[section];
  if (!sec.order.includes(widgetId)) return norm;

  const hiddenSet = new Set(sec.hidden);
  let nextHidden;
  if (hiddenSet.has(widgetId)) {
    nextHidden = sec.hidden.filter((id) => id !== widgetId);
  } else {
    const visibleCount = sec.order.length - hiddenSet.size;
    if (visibleCount <= 1) return norm;
    nextHidden = [...sec.hidden, widgetId];
  }

  return {
    ...norm,
    [section]: normalizeSectionLayout(section, { ...sec, hidden: nextHidden }),
  };
}

/**
 * Restaura el orden y visibilidad por defecto de una sección sin tocar la otra.
 */
export function resetSectionLayout(prefs, section) {
  const norm = normalizeLayoutPrefs(prefs);
  if (!LAYOUT_SECTIONS[section]) return norm;
  return {
    ...norm,
    [section]: defaultSectionLayout(section),
  };
}

/**
 * Indica si el usuario personalizó el orden o escondió algún bloque de la sección.
 */
export function isCustomLayout(section, prefs) {
  if (!LAYOUT_SECTIONS[section]) return false;
  const rawSection = prefs && typeof prefs === "object" ? prefs[section] : null;
  const sec = normalizeSectionLayout(section, rawSection);
  if (sec.hidden.length > 0) return true;
  const def = defaultSectionLayout(section);
  return sec.order.some((id, i) => id !== def.order[i]);
}
