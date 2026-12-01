// Explicaciones breves en español («tú») sobre qué mide cada métrica de Salud y por qué importa seguirla.
// Reutilizado en las hojas emergentes de Salud (anillos, monitor biométrico, carga y grupos musculares).

export const HEALTH_METRIC_GUIDES = Object.freeze({
  // Anillos principales (HealthSheets.jsx)
  recovery: {
    what: "Combina tu HRV, FC en reposo, sueño y señales nocturnas frente a tu línea base personal de 60 días.",
    why: "Te indica cuánta capacidad tiene hoy tu sistema nervioso para asimilar un entreno exigente o si conviene priorizar descanso.",
  },
  sleep: {
    what: "Evalúa cuánto dormiste frente a tu necesidad real (meta base + Strain de ayer + deuda de 7 días), junto con fases, eficiencia y caída nocturna del pulso.",
    why: "Durante el sueño se repara el músculo, se consolida la memoria y se recarga el sistema nervioso; acumular deuda frena tu recuperación.",
  },
  strain: {
    what: "Resume el esfuerzo físico total del día sumando carga cardiovascular (zonas de FC), carga muscular de tus series y actividad pasiva.",
    why: "Compararlo con tu rango meta te ayuda a estimular progreso sin pasarte hacia fatiga crónica o lesión.",
  },

  // Biomarcadores y Monitor de salud (TrendDetailSheet.jsx + HealthSheets.jsx)
  hrv: {
    what: "Variabilidad de la frecuencia cardíaca (ms): pequeñas diferencias de tiempo entre latidos mientras duermes.",
    why: "Un HRV alto suele reflejar buena recuperación del sistema nervioso autónomo; caídas varios días seguidos avisan fatiga, estrés o enfermedad.",
  },
  hrv90: {
    what: "Tu tendencia de HRV a 90 días compara tu sistema nervioso actual contra tu rango personal de largo plazo.",
    why: "Verla subir con los meses confirma adaptación positiva al entrenamiento y al descanso; una caída prolongada pide revisar carga y sueño.",
  },
  rhr: {
    what: "Frecuencia cardíaca en reposo (lpm): los latidos por minuto más bajos de tu corazón al descansar.",
    why: "Un pulso en reposo más bajo indica mejor eficiencia cardiovascular; subidas de varios lpm suelen alertar de cansancio, deshidratación o mal sueño.",
  },
  rhr90: {
    what: "Tu línea base de FC en reposo a 90 días muestra cómo evoluciona tu condición aeróbica de fondo.",
    why: "Una tendencia descendente refleja mejor forma física; si se mantiene elevada por semanas, señala estrés sostenido o falta de recuperación.",
  },
  resp: {
    what: "Frecuencia respiratoria nocturna (respiraciones por minuto mientras duermes).",
    why: "Normalmente varía muy poco noche a noche; un aumento fuera de tu rango suele ser una de las señales más tempranas de infección o sobrecarga.",
  },
  spo2: {
    what: "Saturación de oxígeno en sangre (SpO₂) medida durante la noche.",
    why: "Suele mantenerse estable entre 95 % y 100 %; caídas inusuales pueden indicar congestión, mala ventilación al dormir o cambios de altitud.",
  },
  tempDev: {
    what: "Desviación de tu temperatura cutánea nocturna respecto a tu promedio personal habitual.",
    why: "Subidas sostenidas suelen anticipar inflamación, fiebre o alta fatiga antes incluso de que notes síntomas.",
  },
  sleepDur: {
    what: "Tiempo total efectivamente dormido cada noche (sin contar ratos despierto).",
    why: "La constancia en tus horas de sueño es la palanca con mayor impacto en recuperación, rendimiento cognitivo y control de hábitos.",
  },
  stress: {
    what: "Estima la activación fisiológica del día comparando tu pulso despierto frente a tu pulso en reposo y tu HRV.",
    why: "Te ayuda a notar cuándo el estrés mental o físico estuvo alto aunque no hayas entrenado, para ajustar sueño y descanso.",
  },

  // Sub-explicaciones dentro de Recuperación / Sueño / Strain
  sleepStages: {
    what: "Profundo repara tejido muscular y hormonas, REM consolida memoria y foco, y Ligero conecta los ciclos de sueño.",
    why: "Te permite ver si dormiste suficiente tiempo pero con poca profundidad o demasiados despertares.",
  },
  sleepQuality: {
    what: "Eficiencia mide qué % del tiempo en cama dormiste; HR Dip mide cuánto bajó tu pulso al dormir (ideal 10–15 %).",
    why: "Un buen HR Dip y pocas interrupciones confirman descanso cardiovascular real, no solo horas acostado.",
  },
  strainBreakdown: {
    what: "Cardio mide el esfuerzo por zonas de pulso, Muscular pondera tus series y RIR, y Pasivo suma pasos y movimiento diario.",
    why: "Separar las tres fuentes evita subestimar un día pesado de fuerza o sobreesforzarte cuando ya acumulaste mucha actividad.",
  },

  // Fitness (TrainingLoadSheet.jsx + MuscleGroupsSheet.jsx)
  loadCardio: {
    what: "Compara tu carga cardiovascular de los últimos 7 días contra tu base habitual de 28 días.",
    why: "Mantenerte en la banda verde (razón ~0.8–1.3×) mejora tu resistencia reduciendo el riesgo de fatiga acumulada o lesión.",
  },
  loadMuscular: {
    what: "Compara tu volumen efectivo de fuerza de los últimos 7 días (series, reps y RIR) contra tu tolerancia de 28 días.",
    why: "Te indica si estás aplicando estímulo productivo para ganar fuerza, si te estás quedando corto o si subiste el volumen demasiado rápido.",
  },
  muscleGroups: {
    what: "Frescura estima la recuperación de cada músculo (48–72 h tras entrenar); Carga y Volumen muestran tus reps y series de 7 días.",
    why: "Te ayuda a evitar entrenar músculos agotados en días seguidos y a mantener equilibrio entre empuje, tirón, pierna y core.",
  },
});

// Resúmenes ultracortos (1 línea) para la lista de 6 biomarcadores dentro de la hoja Recuperación.
export const BIOMARKER_INLINE_HINTS = Object.freeze({
  hrv: "Variación entre latidos: más alto indica mejor recuperación nerviosa.",
  rhr: "Pulso en reposo: más bajo refleja mejor forma; subidas avisan fatiga.",
  sleep: "Calidad y duración de tu noche frente a tu necesidad de descanso.",
  resp: "Respiraciones/min al dormir: muy estable; subidas anticipan estrés o malestar.",
  spo2: "Oxígeno nocturno en sangre: normalmente estable (95–100 %).",
  tempDev: "Cambio frente a tu temperatura base: subidas alertan inflamación o cansancio.",
});

export function getTrendMetricGuide(metricId) {
  if (metricId === "sleep") return HEALTH_METRIC_GUIDES.sleepDur;
  return HEALTH_METRIC_GUIDES[metricId] || null;
}
