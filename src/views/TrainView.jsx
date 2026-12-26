import { useState, useEffect, useRef, useMemo } from "react";
import { Check, Zap, BatteryLow, ChevronDown, ChevronRight, MoreHorizontal, Sparkles, Trophy, Watch, Play, Flag, Dumbbell, Link2, Plus } from "lucide-react";
import { dkey, pruneDays } from "../lib/dates.js";
import { usePersisted } from "../lib/storage.js";
import { MAIN, DEFAULT_WEEK_TARGETS, countMainCodes } from "../lib/planner.js";
import {
  getLastExerciseLog,
  resolveDefaultSet,
  recordSet,
  recordWarmupSet,
  removeSet,
  removeWarmupSet,
  updateExerciseLoad,
  splitSeries,
} from "../lib/setLog.js";
import { DEFAULT_RUN_LEVEL, getDisplayRunLevel, undoRunSession, hasInactivityDecay, applyInactivityDecay, recordRunSession, didActualRun } from "../lib/runProgress.js";
import { ROUTINES, BLOCK_WEEKS, effSets, routineById, variantsFor } from "../data/program.js";
import { altFor } from "../data/subs.js";
import {
  resolveVariantId,
  setRoutineVariant,
  toggleSkipExercise,
  computeRoutineProgress,
  exerciseAliasIds,
  getRoutineExtrasForDay,
  effectiveExerciseSets,
  addExercisesToRoutineDay,
  removeExerciseFromRoutineDay,
  addExtraSetToExercise,
  removeExtraSetFromExercise,
  resolveRoutineExercises,
  getExerciseNote,
  setExerciseNote,
} from "../lib/routines.js";
import { ProgressBar, Card, ScreenHeadline, StatusDot, btnCls } from "../components/ui.jsx";
import { SwapModal, ExerciseCard, withAlt } from "../components/ExerciseCard.jsx";
import { WorkoutMode } from "../components/WorkoutMode.jsx";
import { WorkoutSummary } from "../components/WorkoutSummary.jsx";
import { FreeWorkoutView } from "../components/FreeWorkoutView.jsx";
import { ExercisePickerSheet } from "../components/ExercisePickerSheet.jsx";
import { touchSession, finishSession, buildWorkoutSummary, nextPendingExercise, groupExercisesBySuperset } from "../lib/workout.js";
import { useFitbitShortcut, buildFitbitShortcutUrl } from "../components/FitbitShortcutCard.jsx";
import { TrainRecommendation } from "../components/TrainRecommendation.jsx";
import { WeeklySetsCard, WeeklyE1rmCard, WeeklyVolumeCard } from "../components/WeeklyProgressCard.jsx";
import { RunCoachCard } from "../components/RunCoachCard.jsx";
import { computeRunCoach } from "../lib/runCoach.js";
import { weeklyStrengthProgress, normalizeE1rmSeries } from "../lib/weeklyProgress.js";
import { RoutineList, ExerciseSheet } from "../components/RoutineCompact.jsx";
import { SheetDialog } from "../components/SheetDialog.jsx";
import { Tile, TileBar, TileColumns, TileSpark } from "../components/Tile.jsx";
import { useMedia } from "../lib/useMedia.js";
import { trainHeadline, calendarHeadline } from "../lib/headlines.js";
import { buildCalendarMonth, shiftMonth } from "../lib/calendarMonth.js";
import { fromKey } from "../lib/dates.js";
import { CalendarTab } from "../components/CalendarTab.jsx";
import { muscleGroups, recommendTraining, effectiveWeekDone, hasFreeWorkout } from "../lib/metrics.js";
import {
  getFreeExIds,
  normalizeFreeSupersets,
  toggleFreeSuperset,
  addExercisesToFreeSession,
  removeExerciseFromFreeSession,
  moveExerciseInFreeSession,
  setFreeExerciseSeries,
  removeFreeExerciseFromSetLog,
  createCustomExercise,
  buildFreeWorkoutSummary,
} from "../lib/freeWorkout.js";

export function TrainView({
  sets,
  setSets,
  seriesLog: seriesLogProp,
  setSeriesLog: setSeriesLogProp,
  log,
  setLog,
  block,
  swaps,
  setSwaps,
  loads,
  setLoads,
  lastLoads,
  setLastLoads,
  routineVariants,
  setRoutineVariants,
  skips,
  setSkips,
  routineExtras: routineExtrasProp,
  setRoutineExtras: setRoutineExtrasProp,
  exerciseNotes: exerciseNotesProp,
  setExerciseNotes: setExerciseNotesProp,
  customExercises: customExercisesProp,
  setCustomExercises: setCustomExercisesProp,
  freeSessions: freeSessionsProp,
  setFreeSessions: setFreeSessionsProp,
  soreness: sorenessProp,
  timer,
  setTimer,
  startTimer,
  openWarmup,
  wp,
  initialRid,
  bevelHistory,
  subTab: controlledSubTab = null,
  onChangeSubTab = null,
  calBusy: calBusyProp = undefined,
  workoutLinks: workoutLinksProp = undefined,
  runSymptoms: runSymptomsProp = undefined,
  setRunSymptoms: setRunSymptomsProp = null,
  onInspectWorkout = null,
  onRoutineOpen = null,
}) {
  const today = dkey();
  const compact = useMedia("(max-width: 767px)");
  const [openExId, setOpenExId] = useState(null); // ejercicio abierto en su ventana (celular)
  // La rutina sale cerrada para no tapar el progreso semanal; null = automático (abierta si vas a medias).
  const [listOpen, setListOpen] = useState(null);
  const [sheet, setSheet] = useState(null); // options | rec | sets | volume | e1rm | run
  const [localSubTab, setLocalSubTab] = useState("routine"); // "routine" | "calendar"
  const subTab = controlledSubTab ?? localSubTab;
  const setSubTab = onChangeSubTab || setLocalSubTab;
  const [calMonth, setCalMonth] = useState(() => {
    const d = fromKey(today);
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  // Se lee aquí y no en App: usePersisted no avisa a otras copias de los cambios locales, y una copia
  // siempre montada dejaría el calendario viejo tras mover sesiones en Inicio. Esta vista se monta al abrirla.
  const [weekPlan] = usePersisted("weekPlan", {});
  const [localCalBusy] = usePersisted("calBusy", null);
  const [localWorkoutLinks] = usePersisted("workoutLinks", {});
  const calBusy = calBusyProp !== undefined ? calBusyProp : localCalBusy;
  const workoutLinks = workoutLinksProp !== undefined ? workoutLinksProp : localWorkoutLinks;
  const [localSeriesLog, setLocalSeriesLog] = usePersisted("setLog", {});
  const seriesLog = seriesLogProp !== undefined ? seriesLogProp : localSeriesLog;
  const setSeriesLog = setSeriesLogProp || setLocalSeriesLog;
  const [localCustomExercises, setLocalCustomExercises] = usePersisted("customExercises", []);
  const customExercises = customExercisesProp !== undefined ? customExercisesProp : localCustomExercises;
  const setCustomExercises = setCustomExercisesProp || setLocalCustomExercises;
  const [localFreeSessions, setLocalFreeSessions] = usePersisted("freeSessions", {});
  const freeSessions = freeSessionsProp !== undefined ? freeSessionsProp : localFreeSessions;
  const setFreeSessions = setFreeSessionsProp || setLocalFreeSessions;
  const [localRoutineExtras, setLocalRoutineExtras] = usePersisted("routineExtras", {});
  const routineExtras = routineExtrasProp !== undefined ? routineExtrasProp : localRoutineExtras;
  const setRoutineExtras = setRoutineExtrasProp || setLocalRoutineExtras;
  const [localExerciseNotes, setLocalExerciseNotes] = usePersisted("exerciseNotes", {});
  const exerciseNotes = exerciseNotesProp !== undefined ? exerciseNotesProp : localExerciseNotes;
  const setExerciseNotes = setExerciseNotesProp || setLocalExerciseNotes;
  const [localSoreness] = usePersisted("soreness", {});
  const soreness = sorenessProp !== undefined ? sorenessProp : localSoreness;
  const [workouts] = usePersisted("workouts", []);
  const [healthWeeks] = usePersisted("health", []);
  // Peso corporal más reciente (resumen semanal de Fitbit) para el 1RM de dominadas y fondos con lastre.
  const bodyKg = useMemo(() => {
    const list = Array.isArray(healthWeeks) ? healthWeeks : [];
    const last = [...list].reverse().find((w) => w && typeof w.weightKg === "number" && w.weightKg > 0);
    return last ? last.weightKg : null;
  }, [healthWeeks]);
  const hasFreeToday = hasFreeWorkout(seriesLog, today);
  const doneToday = log[today]?.r || wp.fromFitbit?.[wp.todayIdx] || (hasFreeToday ? "free" : null);
  // Recomendación del día: frescura muscular + recuperación + metas flexibles de esta semana.
  const plannedRid = wp.arr[wp.todayIdx] || null;
  const weekTargets = wp.targets || DEFAULT_WEEK_TARGETS;
  // Incluye las segundas sesiones del día (p. ej. fútbol en la noche que cuenta como run).
  const weekDoneCounts = useMemo(() => countMainCodes([...Object.values(wp.fixed || {}), ...Object.values(wp.extraDone || {})]), [wp.fixed, wp.extraDone]);
  const weekTotalTarget = wp.totalTarget || 4;
  const weekDoneCount = wp.doneCount ?? MAIN.reduce((acc, c) => acc + Math.min(weekDoneCounts[c] || 0, weekTargets[c] || 0), 0);
  const rec = useMemo(() => {
    const { groups } = muscleGroups(seriesLog, today, { log, workouts, customExercises, soreness });
    const r = bevelHistory?.byDate?.[today]?.recovery;
    const recovery = r && r.mode !== "missing" && typeof r.score === "number" ? r.score : null;
    // Solo marca como ya cubiertas las rutinas cuya meta semanal ya llegó a 0 (soporta 2× o 3× de la misma rutina).
    const priorDoneCodes = (wp.keys || [])
      .filter((k) => k < today)
      .flatMap((k, idx) => [log[k]?.r || wp.fromFitbit?.[idx], wp.extraDone?.[idx]])
      .filter(Boolean);
    const weekDoneForRec = effectiveWeekDone({ doneCodes: priorDoneCodes, targets: weekTargets });
    return recommendTraining({ groups, recovery, plannedRid, doneToday, weekDone: weekDoneForRec, routineVariants, setLog: seriesLog, today, workouts });
  }, [seriesLog, log, workouts, customExercises, soreness, bevelHistory, today, plannedRid, doneToday, wp.keys, wp.fromFitbit, wp.extraDone, weekTargets, routineVariants]);
  const [rid, setRid] = useState(() => initialRid || log[dkey()]?.r || (hasFreeWorkout(seriesLog, dkey()) ? "free" : null) || (rec && rec.rid) || plannedRid || wp.nextRid || "d1");
  const [swapFor, setSwapFor] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [runLevel, setRunLevel] = usePersisted("runLevel", DEFAULT_RUN_LEVEL);
  const [fitbitShortcut] = useFitbitShortcut();
  // Hora de inicio y fin del entreno de hoy (solo en este dispositivo, para la duración del resumen).
  const [session, setSession] = usePersisted("trainSession", null);
  const [mode, setMode] = useState(null); // modo entreno abierto: { start: índice del ejercicio }
  const [summaryOpen, setSummaryOpen] = useState(false);
  const isFree = rid === "free";
  // Plan 10K: la carrera que toca sale de las carreras sincronizadas y su FC (lib/runCoach.js).
  const [localRunSymptoms, setLocalRunSymptoms] = usePersisted("runSymptoms", {});
  const runSymptoms = runSymptomsProp !== undefined ? runSymptomsProp : localRunSymptoms;
  const setRunSymptoms = setRunSymptomsProp || setLocalRunSymptoms;
  const runCoach = useMemo(() => computeRunCoach(workouts, { today, symptoms: runSymptoms }), [workouts, today, runSymptoms]);
  const activeRunLevel = runCoach.next;
  const toggleRunSymptoms = (date) => setRunSymptoms((prev) => {
    const n = { ...(prev || {}) };
    if (n[date]) delete n[date]; else n[date] = true;
    return n;
  });
  const variants = isFree ? [] : variantsFor(rid);
  const activeVariantId = isFree ? null : resolveVariantId(rid, routineVariants);
  const routine = isFree
    ? { id: "free", short: "Libre", name: "Entreno libre", exercises: [], low: false }
    : routineById(rid, activeRunLevel, activeVariantId);
  const week = block.week || 1;
  const effectiveExercises = useMemo(
    () => (isFree ? [] : resolveRoutineExercises(routine.exercises, { routineExtras, date: today, rid, customExercises })),
    [isFree, routine.exercises, routineExtras, today, rid, customExercises],
  );
  const dayExtras = useMemo(
    () => (isFree ? { added: [], extraSets: {} } : getRoutineExtrasForDay(routineExtras, today, rid)),
    [isFree, routineExtras, today, rid],
  );
  const dayExtraSets = dayExtras.extraSets;
  const daySets = (sets[today] || {})[rid] || {};
  const daySwaps = (swaps[today] || {})[rid] || {};
  const dayLoads = (loads[today] || {})[rid] || {};
  const daySetLog = (seriesLog[today] || {})[rid] || {};
  const daySkips = ((skips || {})[today] || {})[rid] || {};
  const d3Swaps = (swaps?.[today] || {}).d3 || {};
  const d3Skips = ((skips || {})[today] || {}).d3 || {};

  const pickVariant = (variantId) => {
    if (!setRoutineVariants) return;
    setRoutineVariants((prev) => setRoutineVariant(prev, rid, variantId));
  };

  const handleVariantKeyDown = (e) => {
    if (!variants.length) return;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const curIdx = Math.max(0, variants.findIndex((v) => v.id === activeVariantId));
    let nextIdx = curIdx;
    if (e.key === "ArrowRight") nextIdx = (curIdx + 1) % variants.length;
    else if (e.key === "ArrowLeft") nextIdx = (curIdx - 1 + variants.length) % variants.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = variants.length - 1;
    const target = variants[nextIdx];
    pickVariant(target.id);
    const btn = e.currentTarget.querySelector(`[data-variant-id="${target.id}"]`);
    if (btn) btn.focus();
  };

  const toggleSkip = (exId) => {
    if (!setSkips) return;
    setSkips((all) => toggleSkipExercise(all, { date: today, rid, exId, maxDays: 21 }));
  };

  const setSwap = (exId, altId) => setSwaps((all) => {
    const day = { ...(all[today] || {}) };
    const r = { ...(day[rid] || {}) };
    if (altId) r[exId] = altId; else delete r[exId];
    day[rid] = r;
    return pruneDays({ ...all, [today]: day }, 21);
  });
  // Última carga usada en un día anterior, por ejercicio (o por su sustituto si hay uno activo).
  const loadKey = (exId) => (daySwaps[exId] ? `${exId}:${daySwaps[exId]}` : exId);
  const aliasesFor = (exObj, altObj = null) => {
    if (altObj) return exerciseAliasIds(altObj);
    return exerciseAliasIds(exObj);
  };
  const lastFor = (exObj, altObj = null) => {
    const exId = exObj.id;
    const lookupId = altObj?.id || exId;
    const hist = getLastExerciseLog(seriesLog, lookupId, today, rid, aliasesFor(exObj, altObj));
    if (hist && (hist.load || hist.repsSummary)) {
      return { d: hist.date, v: hist.load, reps: hist.repsSummary, series: hist.series };
    }
    const l = (lastLoads || {})[loadKey(exId)];
    return l && l.d !== today ? l : (l && l.prev) || null;
  };
  const rememberLoad = (exId, v) => setLastLoads((all) => {
    const k = loadKey(exId);
    const cur = (all || {})[k];
    const prev = cur && cur.d !== today ? { v: cur.v, d: cur.d } : (cur && cur.prev) || null;
    const next = { ...(all || {}) };
    if (v) next[k] = { v, d: today, prev }; else if (prev) next[k] = prev; else delete next[k];
    return next;
  });
  const setLoad = (exId, v) => {
    rememberLoad(exId, v);
    setLoadRaw(exId, v);
    setSeriesLog((all) => updateExerciseLoad({
      setLog: all,
      date: today,
      routineId: rid,
      exerciseId: exId,
      load: v,
      maxDays: 90,
    }));
  };
  const setLoadRaw = (exId, v) => setLoads((all) => {
    const day = { ...(all[today] || {}) };
    const r = { ...(day[rid] || {}) };
    if (v) r[exId] = v; else delete r[exId];
    day[rid] = r;
    return pruneDays({ ...all, [today]: day }, 21);
  });
  const swapEx = swapFor ? effectiveExercises.find((e) => e.id === swapFor) : null;

  const { activeExercises, done, total, progress } = computeRoutineProgress(effectiveExercises, {
    daySetLog,
    daySets,
    daySkips,
    dayExtraSets,
    week,
  });
  const skippedCount = effectiveExercises.length - activeExercises.length;
  const logged = log[today];
  const todaySession = session && session.date === today && session.rid === rid ? session : null;
  const touch = () => setSession((s) => touchSession(s, { date: today, routineId: rid, now: Date.now() }));
  const registerSession = () => {
    if (isFree) return;
    setLog((l) => ({
      ...l,
      [today]: { r: rid, ...(activeVariantId ? { v: activeVariantId } : {}), at: Date.now() },
    }));
  };

  // Cada ejercicio con lo que necesitan la tarjeta, el modo entreno y el resumen.
  const items = effectiveExercises.map((ex) => {
    const extraSetsCount = dayExtraSets[ex.id] || 0;
    const n = effectiveExerciseSets(ex, week, dayExtraSets);
    const { working: series, warmups } = splitSeries(daySetLog[ex.id]);
    const boxes = daySets[ex.id] || [];
    const alt = altFor(ex.id, daySwaps[ex.id]);
    const view = withAlt(ex, alt);
    const lookupId = alt?.id || ex.id;
    const aliases = aliasesFor(ex, alt);
    const noteTarget = alt || ex;
    return {
      ex,
      alt,
      n,
      extraSets: extraSetsCount,
      series,
      warmups,
      note: getExerciseNote(exerciseNotes, noteTarget, aliases),
      noteTarget,
      noteAliases: aliases,
      skipped: !!daySkips[ex.id],
      view,
      done: Array.from({ length: n }, (_, i) => !!series[i] || !!boxes[i]),
      currentLoad: dayLoads[ex.id] || (series.slice().reverse().find((s) => s && s.load)?.load) || "",
      last: lastFor(ex, alt),
      lastLog: getLastExerciseLog(seriesLog, lookupId, today, rid, aliases),
    };
  });
  const activeItems = items.filter((it) => !it.skipped);
  const groupedItems = groupExercisesBySuperset(items);

  const routineExistingExIds = useMemo(() => {
    const ids = new Set();
    for (const ex of effectiveExercises) {
      if (!ex || !ex.id) continue;
      ids.add(ex.id);
      for (const a of exerciseAliasIds(ex)) ids.add(a);
    }
    return [...ids];
  }, [effectiveExercises]);

  const openMode = (startExId = null) => {
    if (!activeItems.length) return;
    touch();
    if (startExId != null) {
      const targetIdx = activeItems.findIndex((it) => it.ex.id === startExId);
      setMode({ start: Math.max(0, targetIdx) });
      return;
    }
    const first = nextPendingExercise(activeItems.map((it) => it.done), 0);
    setMode({ start: Math.max(0, first) });
  };
  const finish = () => {
    setSession((s) => finishSession(s, { date: today, routineId: rid, now: Date.now() }));
    setSummaryOpen(true);
  };
  // Al completar la última serie (aquí mismo, no por sincronización) se abre el resumen.
  const prevProgress = useRef({ rid, vid: activeVariantId, progress });
  useEffect(() => {
    const prev = prevProgress.current;
    prevProgress.current = { rid, vid: activeVariantId, progress };
    if (!isFree && prev.rid === rid && prev.vid === activeVariantId && total > 0 && prev.progress < 1 && progress >= 1 && todaySession) finish();
  }, [isFree, rid, activeVariantId, total, progress]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (hasInactivityDecay(runLevel, today)) {
      setRunLevel((prev) => applyInactivityDecay(prev, today));
    }
  }, [runLevel, today, setRunLevel]);

  useEffect(() => {
    if (!isFree && total > 0 && progress >= 1 && (!logged || logged.r !== rid || logged.v !== activeVariantId)) {
      setLog((l) => ({
        ...l,
        [today]: { r: rid, ...(activeVariantId ? { v: activeVariantId } : {}), at: Date.now() },
      }));
    }
  }, [isFree, total, progress, logged, rid, activeVariantId, today, setLog]);

  useEffect(() => {
    if (logged && logged.r === "d3" && didActualRun(d3Swaps, d3Skips)) {
      setRunLevel((prev) => recordRunSession(prev, { date: today, done: true }));
    }
  }, [logged, d3Swaps, d3Skips, today, setRunLevel]);

  // Acciones del modo entreno libre
  const freeExIds = useMemo(() => getFreeExIds(freeSessions, seriesLog, today), [freeSessions, seriesLog, today]);
  const freeSupersets = useMemo(
    () => normalizeFreeSupersets(freeSessions?.[today]?.supersets, freeExIds),
    [freeSessions, today, freeExIds],
  );
  const handleAddFreeExercises = (ids) => {
    if (!Array.isArray(ids) || !ids.length) return;
    setFreeSessions((prev) => addExercisesToFreeSession(prev, { date: today, exIds: ids, maxDays: 90 }));
  };
  const handleCreateCustomExercise = (input) => {
    const res = createCustomExercise(customExercises, input, Date.now());
    if (res.error) return res;
    setCustomExercises(res.list);
    return res.exercise;
  };
  const handleSyncFreeSeries = (exId, rows) => {
    const hasValid = Array.isArray(rows) && rows.some((r) => r && r.reps !== "" && Number.isFinite(Number(r.reps)) && Number(r.reps) > 0);
    if (hasValid) touch();
    setSeriesLog((all) => setFreeExerciseSeries({ setLog: all, date: today, exerciseId: exId, series: rows, maxDays: 90 }));
  };
  const handleMoveFreeExercise = (exId, direction) => {
    setFreeSessions((prev) => moveExerciseInFreeSession(prev, { date: today, exId, direction, fallbackExIds: freeExIds, maxDays: 90 }));
  };
  const handleRemoveFreeExercise = (exId) => {
    setFreeSessions((prev) => removeExerciseFromFreeSession(prev, { date: today, exId, maxDays: 90 }));
    setSeriesLog((all) => removeFreeExerciseFromSetLog({ setLog: all, date: today, exerciseId: exId, maxDays: 90 }));
  };
  const handleToggleFreeSuperset = (exIdA, exIdB) => {
    setFreeSessions((prev) => toggleFreeSuperset(prev, { date: today, exIdA, exIdB, fallbackExIds: freeExIds, maxDays: 90 }));
  };

  // Acciones de edición diaria de rutinas (añadir/quitar ejercicio, series extra, calentamiento y notas)
  const handleAddRoutineExercises = (ids) => {
    if (isFree || !Array.isArray(ids) || !ids.length) return;
    setListOpen(true);
    setRoutineExtras((prev) => addExercisesToRoutineDay(prev, {
      date: today,
      rid,
      exIds: ids,
      excludeIds: routineExistingExIds,
      maxDays: 90,
    }));
  };

  const handleRemoveAddedExercise = (exId) => {
    setRoutineExtras((prev) => removeExerciseFromRoutineDay(prev, { date: today, rid, exId, maxDays: 90 }));
    setSeriesLog((all) => {
      if (!all?.[today]?.[rid]?.[exId]) return all;
      const day = { ...(all[today] || {}) };
      const r = { ...(day[rid] || {}) };
      delete r[exId];
      if (Object.keys(r).length === 0) delete day[rid];
      else day[rid] = r;
      const next = { ...all };
      if (Object.keys(day).length === 0) delete next[today];
      else next[today] = day;
      return pruneDays(next, 90);
    });
    setSets((all) => {
      if (!all?.[today]?.[rid]?.[exId]) return all;
      const day = { ...(all[today] || {}) };
      const r = { ...(day[rid] || {}) };
      delete r[exId];
      if (Object.keys(r).length === 0) delete day[rid];
      else day[rid] = r;
      const next = { ...all };
      if (Object.keys(day).length === 0) delete next[today];
      else next[today] = day;
      return pruneDays(next, 21);
    });
    setLoads((all) => {
      if (!all?.[today]?.[rid]?.[exId]) return all;
      const day = { ...(all[today] || {}) };
      const r = { ...(day[rid] || {}) };
      delete r[exId];
      if (Object.keys(r).length === 0) delete day[rid];
      else day[rid] = r;
      const next = { ...all };
      if (Object.keys(day).length === 0) delete next[today];
      else next[today] = day;
      return pruneDays(next, 21);
    });
    setSwaps((all) => {
      if (!all?.[today]?.[rid]?.[exId]) return all;
      const day = { ...(all[today] || {}) };
      const r = { ...(day[rid] || {}) };
      delete r[exId];
      if (Object.keys(r).length === 0) delete day[rid];
      else day[rid] = r;
      const next = { ...all };
      if (Object.keys(day).length === 0) delete next[today];
      else next[today] = day;
      return pruneDays(next, 21);
    });
    if (setSkips) {
      setSkips((all) => {
        if (!all?.[today]?.[rid]?.[exId]) return all;
        const day = { ...(all[today] || {}) };
        const r = { ...(day[rid] || {}) };
        delete r[exId];
        if (Object.keys(r).length === 0) delete day[rid];
        else day[rid] = r;
        const next = { ...all };
        if (Object.keys(day).length === 0) delete next[today];
        else next[today] = day;
        return pruneDays(next, 21);
      });
    }
  };

  const handleAddExtraSet = (exId) => {
    setRoutineExtras((prev) => addExtraSetToExercise(prev, { date: today, rid, exId, maxDays: 90 }));
  };

  const handleRemoveExtraSet = (ex, currentN) => {
    const extraCount = dayExtraSets[ex.id] || 0;
    if (extraCount <= 0) return;
    const removedIdx = Math.max(0, currentN - 1);
    setRoutineExtras((prev) => removeExtraSetFromExercise(prev, { date: today, rid, exId: ex.id, maxDays: 90 }));
    setSeriesLog((all) => removeSet({
      setLog: all,
      date: today,
      routineId: rid,
      exerciseId: ex.id,
      setIndex: removedIdx,
      warmup: false,
      maxDays: 90,
    }));
    setSets((all) => {
      if (!all?.[today]?.[rid]?.[ex.id]) return all;
      const day = { ...(all[today] || {}) };
      const r = { ...(day[rid] || {}) };
      const trimmed = (r[ex.id] || []).slice(0, removedIdx);
      if (trimmed.length === 0 || !trimmed.some(Boolean)) delete r[ex.id];
      else r[ex.id] = trimmed;
      if (Object.keys(r).length === 0) delete day[rid];
      else day[rid] = r;
      const next = { ...all };
      if (Object.keys(day).length === 0) delete next[today];
      else next[today] = day;
      return pruneDays(next, 21);
    });
  };

  const saveWarmup = (ex, wuIdx, reps, load) => {
    touch();
    setSeriesLog((all) => recordWarmupSet({
      setLog: all,
      date: today,
      routineId: rid,
      exerciseId: ex.id,
      warmupIndex: wuIdx,
      reps,
      load,
      maxDays: 90,
    }));
  };

  const removeWarmup = (ex, wuIdx) => {
    setSeriesLog((all) => removeWarmupSet({
      setLog: all,
      date: today,
      routineId: rid,
      exerciseId: ex.id,
      warmupIndex: wuIdx,
      maxDays: 90,
    }));
  };

  const handleSaveNote = (noteTarget, aliases, text) => {
    setExerciseNotes((prev) => setExerciseNote(prev, noteTarget, text, aliases));
  };

  const toggle = (ex, i, n) => {
    const { working: exSeries } = splitSeries(daySetLog[ex.id]);
    const was = !!exSeries[i] || !!(daySets[ex.id] || [])[i];

    if (was) {
      setSeriesLog((all) => removeSet({
        setLog: all,
        date: today,
        routineId: rid,
        exerciseId: ex.id,
        setIndex: i,
        maxDays: 90,
      }));
      setSets((all) => {
        const day = { ...(all[today] || {}) };
        const r = { ...(day[rid] || {}) };
        const arr = Array.from({ length: n }, (_, k) => !!(r[ex.id] || [])[k]);
        arr[i] = false;
        r[ex.id] = arr;
        day[rid] = r;
        const next = { ...all, [today]: day };
        const keep = Object.keys(next).sort().slice(-21);
        return Object.fromEntries(keep.map((k) => [k, next[k]]));
      });
    } else {
      touch();
      const alt = altFor(ex.id, daySwaps[ex.id]);
      const lookupId = alt?.id || ex.id;
      const lastSession = getLastExerciseLog(seriesLog, lookupId, today, rid, aliasesFor(ex, alt));
      const resolved = resolveDefaultSet({
        series: exSeries,
        setIndex: i,
        exReps: ex.reps,
        currentLoad: dayLoads[ex.id] || (exSeries.slice().reverse().find((s) => s && s.load)?.load) || "",
        lastLog: lastSession,
      });
      setSeriesLog((all) => recordSet({
        setLog: all,
        date: today,
        routineId: rid,
        exerciseId: ex.id,
        setIndex: i,
        reps: resolved.reps,
        load: resolved.load,
        maxDays: 90,
      }));
      if (resolved.load && !dayLoads[ex.id]) {
        rememberLoad(ex.id, resolved.load);
        setLoadRaw(ex.id, resolved.load);
      }
      setSets((all) => {
        const day = { ...(all[today] || {}) };
        const r = { ...(day[rid] || {}) };
        const arr = Array.from({ length: n }, (_, k) => !!(r[ex.id] || [])[k]);
        arr[i] = true;
        r[ex.id] = arr;
        day[rid] = r;
        const next = { ...all, [today]: day };
        const keep = Object.keys(next).sort().slice(-21);
        return Object.fromEntries(keep.map((k) => [k, next[k]]));
      });
      if (ex.emom) startTimer(60);
      else if (ex.rest) startTimer(ex.rest);
    }
  };

  const saveSet = (ex, i, reps, load, n) => {
    const { working: exSeries } = splitSeries(daySetLog[ex.id]);
    const was = !!exSeries[i] || !!(daySets[ex.id] || [])[i];

    touch();
    setSeriesLog((all) => recordSet({
      setLog: all,
      date: today,
      routineId: rid,
      exerciseId: ex.id,
      setIndex: i,
      reps,
      load,
      maxDays: 90,
    }));
    if (load) {
      rememberLoad(ex.id, load);
      setLoadRaw(ex.id, load);
    }
    setSets((all) => {
      const day = { ...(all[today] || {}) };
      const r = { ...(day[rid] || {}) };
      const arr = Array.from({ length: n }, (_, k) => !!(r[ex.id] || [])[k]);
      arr[i] = true;
      r[ex.id] = arr;
      day[rid] = r;
      const next = { ...all, [today]: day };
      const keep = Object.keys(next).sort().slice(-21);
      return Object.fromEntries(keep.map((k) => [k, next[k]]));
    });
    if (!was && ex.emom) startTimer(60);
    else if (!was && ex.rest) startTimer(ex.rest);
  };

  const convertWorkingToWarmup = (ex, workIdx, reps, load, n) => {
    touch();
    setSeriesLog((all) => {
      const removed = removeSet({
        setLog: all,
        date: today,
        routineId: rid,
        exerciseId: ex.id,
        setIndex: workIdx,
        warmup: false,
        maxDays: 90,
      });
      return recordWarmupSet({
        setLog: removed,
        date: today,
        routineId: rid,
        exerciseId: ex.id,
        warmupIndex: null,
        reps,
        load,
        maxDays: 90,
      });
    });
    setSets((all) => {
      if (!all?.[today]?.[rid]?.[ex.id]) return all;
      const day = { ...(all[today] || {}) };
      const r = { ...(day[rid] || {}) };
      const arr = Array.from({ length: n }, (_, k) => !!(r[ex.id] || [])[k]);
      if (workIdx >= 0 && workIdx < arr.length) arr[workIdx] = false;
      r[ex.id] = arr;
      day[rid] = r;
      return pruneDays({ ...all, [today]: day }, 21);
    });
  };

  const convertWarmupToWorking = (ex, wuIdx, reps, load, n) => {
    const { working } = splitSeries(daySetLog[ex.id]);
    const boxes = daySets[ex.id] || [];
    let targetIdx = Array.from({ length: n }, (_, k) => !working[k] && !boxes[k]).findIndex(Boolean);
    if (targetIdx < 0) targetIdx = Math.max(0, n - 1);

    if (wuIdx != null) {
      setSeriesLog((all) => removeWarmupSet({
        setLog: all,
        date: today,
        routineId: rid,
        exerciseId: ex.id,
        warmupIndex: wuIdx,
        maxDays: 90,
      }));
    }
    saveSet(ex, targetIdx, reps, load, n);
  };

  const bw = BLOCK_WEEKS[week - 1];
  const weeklyProg = useMemo(
    () => weeklyStrengthProgress(seriesLog, { today, weeks: 8, customExercises, bodyKg }),
    [seriesLog, today, customExercises, bodyKg],
  );
  const trainHead = useMemo(() => trainHeadline(weeklyProg), [weeklyProg]);
  const todayDateObj = fromKey(today);
  const canNextCalMonth = calMonth.year < todayDateObj.getFullYear()
    || (calMonth.year === todayDateObj.getFullYear() && calMonth.month < todayDateObj.getMonth() + 1);
  const calendarData = useMemo(
    () => buildCalendarMonth({
      year: calMonth.year,
      month: calMonth.month,
      weekPlan,
      log,
      workouts,
      calBusy,
      workoutLinks,
      setLog: seriesLog,
      block,
      today,
    }),
    [calMonth.year, calMonth.month, weekPlan, log, workouts, calBusy, workoutLinks, seriesLog, block, today],
  );
  const calendarHead = useMemo(() => calendarHeadline(calendarData), [calendarData]);
  const handleTrainSubTabKeyDown = (e) => {
    const order = ["routine", "calendar"];
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const curIdx = Math.max(0, order.indexOf(subTab));
    let nextIdx = curIdx;
    if (e.key === "ArrowRight") nextIdx = (curIdx + 1) % order.length;
    else if (e.key === "ArrowLeft") nextIdx = (curIdx - 1 + order.length) % order.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = order.length - 1;
    const next = order[nextIdx];
    setSubTab(next);
    const btn = e.currentTarget.querySelector(`[data-train-tab="${next}"]`);
    if (btn) {
      btn.focus();
      if (typeof btn.scrollIntoView === "function") btn.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };
  const activeHead = subTab === "calendar" ? calendarHead : trainHead;
  useEffect(() => { setOpenExId(null); setSheet(null); setListOpen(null); }, [rid]);
  // La rutina elegida siempre queda a la vista en la tira de rutinas (en el teléfono se sale por la derecha).
  useEffect(() => {
    const el = document.querySelector('[data-routine-chip][aria-pressed="true"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest", inline: "center" });
  }, [rid]);

  useEffect(() => {
    const el = document.querySelector('[data-variant-id][aria-selected="true"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [rid, activeVariantId]);

  // Tarjeta completa de un ejercicio: en la lista (iPad y Mac) o dentro de su ventana (celular).
  const renderExercise = (item, inSheet = false) => {
    const { ex, alt, n, extraSets: exExtra, done: doneArr, series: exSeries, warmups, note, noteTarget, noteAliases, currentLoad, last, skipped } = item;
    return (
      <ExerciseCard
      key={ex.id + week}
      ex={ex}
      alt={alt}
      week={week}
      extraSets={exExtra}
      done={doneArr}
      skipped={skipped}
      series={exSeries}
      warmups={warmups}
      note={note}
      onToggle={(i, count) => toggle(ex, i, count)}
      onSaveSet={(i, reps, load, count) => saveSet(ex, i, reps, load, count)}
      onSaveWarmup={(wuIdx, reps, load) => saveWarmup(ex, wuIdx, reps, load)}
      onRemoveWarmup={(wuIdx) => removeWarmup(ex, wuIdx)}
      onConvertSetToWarmup={(workIdx, reps, load, count) => convertWorkingToWarmup(ex, workIdx, reps, load, count)}
      onConvertWarmupToWorking={(wuIdx, reps, load, count) => convertWarmupToWorking(ex, wuIdx, reps, load, count)}
      onAddExtraSet={() => handleAddExtraSet(ex.id)}
      onRemoveExtraSet={() => handleRemoveExtraSet(ex, n)}
      onRemoveAdded={ex.addedToday ? () => handleRemoveAddedExercise(ex.id) : undefined}
      onSaveNote={(text) => handleSaveNote(noteTarget, noteAliases, text)}
      onSwap={() => setSwapFor(ex.id)}
      onDirectSwap={(altId) => setSwap(ex.id, altId)}
      onRevert={() => setSwap(ex.id, null)}
      onSkip={() => { toggleSkip(ex.id); if (inSheet && !skipped) setOpenExId(null); }}
      load={currentLoad}
      onLoad={(v) => setLoad(ex.id, v)}
      last={last}
      onFocus={() => { setOpenExId(null); openMode(ex.id); }}
      onStartRest={startTimer}
      inSheet={inSheet}
    />
    );
  };

  const variantTabs = variants.length > 1 && (
            <div role="tablist" aria-label="Variantes de rutina" onKeyDown={handleVariantKeyDown} className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
              {variants.map((v) => {
                const active = v.id === activeVariantId;
                return (
                  <button
                    key={v.id}
                    type="button"
                    role="tab"
                    data-variant-id={v.id}
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    onClick={() => pickVariant(v.id)}
                    className={`shrink-0 rounded-xl px-3.5 py-2 text-left text-xs transition ${
                      active
                        ? "bg-accent/12 text-fg"
                        : "bg-surface2 text-muted hover:bg-line hover:text-fg"
                    }`}
                  >
                    <div className={`whitespace-nowrap font-semibold ${active ? "text-accent" : ""}`}>{v.label}</div>
                    <div className="whitespace-nowrap text-[11px] text-muted">~{v.minutes} min</div>
                  </button>
                );
              })}
            </div>
          );

  const sessionActions = (
    <>
          {done > 0 && (
            <button onClick={finish} className="mt-2.5 mr-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-surface2 px-4 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-line">
              <Flag size={14} />Terminar y ver resumen
            </button>
          )}
          {logged ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
              <StatusDot tone="good">Sesión registrada hoy: {routineById(logged.r, undefined, logged.v).name}</StatusDot>
              <button onClick={() => { if (logged.r === "d3") setRunLevel((prev) => undoRunSession(prev, today)); setLog((l) => { const n = { ...l }; delete n[today]; return n; }); }} className="rounded-full px-3 py-1.5 text-xs text-muted hover:bg-surface2 hover:text-fg">Quitar registro</button>
            </div>
          ) : (
            <button onClick={registerSession} className="mt-2.5 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-good/12 px-4 py-1.5 text-xs font-semibold text-good transition-colors hover:bg-good/20">
              <Check size={14} />Ya la hice: registrar sesión de hoy
            </button>
          )}
    </>
  );

  const showList = listOpen ?? (done > 0 && done < total);
  const exercisesVisible = subTab === "routine" && (isFree || showList);
  useEffect(() => { onRoutineOpen?.(exercisesVisible); }, [exercisesVisible, onRoutineOpen]);
  const listToggle = (
    <button type="button" onClick={() => setListOpen(!showList)} aria-expanded={showList} className={btnCls("ghost", "w-full")}>
      {showList ? "Ocultar los ejercicios" : `Ver los ${items.length} ejercicios`}
      <ChevronDown size={17} className={`transition-transform ${showList ? "rotate-180" : ""}`} aria-hidden="true" />
    </button>
  );

  // ───────── Versión compacta (celular) ─────────
  const openEx = openExId ? items.find((it) => it.ex.id === openExId) : null;
  const recDiffers = rec && rec.kind !== "done" && rec.rid !== rid;
  const recRoutine = rec && rec.rid ? routineById(rec.rid, activeRunLevel, resolveVariantId(rec.rid, routineVariants)) : null;
  const strength = useMemo(() => normalizeE1rmSeries(weeklyProg), [weeklyProg]);
  const progressTiles = () => {
    const weeks = Array.isArray(weeklyProg?.weeks) ? weeklyProg.weeks : [];
    const maxSets = Math.max(1, ...weeks.map((w) => w.hardSets || 0));
    const best = strength.bestLift;
    const tons = (weeklyProg?.current?.tonnageKg || 0) / 1000;
    const open = (id) => ({ onClick: () => setSheet(id), "aria-haspopup": "dialog" });
    return (
      <div className="tile-grid">
        <div className="is-half min-w-0">
          <Tile title="Series" value={weeklyProg?.current?.hardSets || 0} unit="esta semana" {...open("sets")}>
            <TileColumns items={weeks.map((w, i) => ({ key: w.mk, pct: ((w.hardSets || 0) / maxSets) * 100, color: i === weeks.length - 1 ? "var(--accent)" : "var(--fill)" }))} />
          </Tile>
        </div>
        <div className="is-half min-w-0">
          <Tile title="Volumen" value={tons.toFixed(1).replace(".", ",")} unit="toneladas" {...open("volume")}>
            <TileSpark values={weeks.map((w) => w.tonnageKg)} />
          </Tile>
        </div>
        <div className={`min-w-0 ${rid === "d3" ? "is-half" : "is-wide"}`}>
          <Tile title="Fuerza, 1RM" value={best ? `${best.pctChange > 0 ? "+" : ""}${Math.round(best.pctChange)} %` : "—"} {...open("e1rm")}>
            <span className="truncate">{best ? best.label : "Faltan más semanas"}</span>
          </Tile>
        </div>
        {rid === "d3" && (
          <div className="is-half min-w-0">
            <Tile title="Plan 10K" value={runCoach.bestKm || 0} unit="de 10 km" {...open("run")}>
              <TileBar pct={(runCoach.bestKm || 0) * 10} color="var(--run)" />
            </Tile>
          </div>
        )}
      </div>
    );
  };

  const compactRoutine = () => (
    <div className="space-y-3">
      {recDiffers && (
        <button type="button" onClick={() => setSheet("rec")} aria-haspopup="dialog" className="card flex min-h-[48px] w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm">
          <Sparkles size={16} className="shrink-0 text-good" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-muted">Hoy te conviene <b className="font-semibold text-fg">{recRoutine.short}</b></span>
          <ChevronRight size={16} className="shrink-0 text-faint" aria-hidden="true" />
        </button>
      )}
      <div className="card p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[21px] font-semibold leading-tight tracking-[-0.02em]">{routine.name}</h2>
            <p className="mt-0.5 text-[13px] text-muted">~{routine.minutes} min, sesión {weekDoneCount} de {weekTotalTarget} hecha</p>
            {rid === "d3" && (
              <p className="mt-0.5 text-[13px] font-medium text-run">{runCoach.next.kind === "long" ? "Larga" : "Base"} de {runCoach.next.totalMin} min, pulso ≈ 140, máx. 150</p>
            )}
          </div>
          <button type="button" onClick={() => setSheet("options")} aria-haspopup="dialog" aria-label="Opciones de la rutina" className="-mr-1 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface2 text-fg">
            <MoreHorizontal size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <ProgressBar value={progress} />
          <span className="shrink-0 font-mono text-sm font-semibold tabular-nums">{done}/{total}</span>
        </div>
        <button type="button" onClick={() => openMode()} disabled={!activeItems.length} className={btnCls("primary", "mt-3 w-full")}>
          <Play size={17} fill="currentColor" />Modo entreno
        </button>
        {sessionActions}
      </div>
      {listToggle}
      {showList && <RoutineList groups={groupedItems} onOpen={setOpenExId} />}
      <p className="px-1 pt-1 text-sm text-muted">{trainHead.lead} {trainHead.accent}</p>
      {progressTiles()}
    </div>
  );

  const SHEET_TITLE = { options: routine?.name, rec: "Recomendado hoy", sets: "Series por músculo", volume: "Volumen semanal", e1rm: "Fuerza, 1RM estimado", run: "Plan 10K" };
  const compactSheets = () => (
    <>
      {openEx && (
        <ExerciseSheet items={items} exId={openExId} onChange={setOpenExId} timer={timer} onClearTimer={setTimer ? () => setTimer(null) : null} onClose={() => setOpenExId(null)}>
          <div key={`${openExId}-${week}`}>{renderExercise(openEx, true)}</div>
        </ExerciseSheet>
      )}
      {sheet && (
        <SheetDialog key={sheet} title={SHEET_TITLE[sheet]} onClose={() => setSheet(null)}>
          {sheet === "options" ? (
            <div className="space-y-2.5">
              <p className="text-sm text-muted">{routine.focus}</p>
              {variantTabs}
              <button type="button" onClick={() => { setSheet(null); setPickerOpen(true); }} className={btnCls("ghost", "w-full")}><Plus size={17} className="text-accent" />Añadir ejercicio a hoy</button>
              {!fitbitShortcut.hidden && (
                <a href={buildFitbitShortcutUrl(fitbitShortcut.name)} className={btnCls("ghost", "w-full")}><Watch size={17} className="text-accent" />Empezar con Fitbit</a>
              )}
              <button type="button" onClick={() => { setSheet(null); openWarmup(); }} className={btnCls("ghost", "w-full")}><Zap size={17} className="text-accent" />Modo Arranque (5 min)</button>
            </div>
          ) : (
            <div className="sheet-block">
              {sheet === "rec" && <TrainRecommendation rec={rec} rid={rid} plannedRid={plannedRid} routineVariants={routineVariants} runLevel={activeRunLevel} onPick={(id) => { setSheet(null); setRid(id); }} />}
              {sheet === "sets" && <WeeklySetsCard progress={weeklyProg} />}
              {sheet === "volume" && <WeeklyVolumeCard progress={weeklyProg} />}
              {sheet === "e1rm" && <WeeklyE1rmCard progress={weeklyProg} bodyKg={bodyKg} />}
              {sheet === "run" && <RunCoachCard coach={runCoach} symptoms={runSymptoms} onToggleSymptoms={toggleRunSymptoms} onInspectRun={onInspectWorkout ? (date) => onInspectWorkout({ date, kind: "run" }) : null} />}
            </div>
          )}
        </SheetDialog>
      )}
    </>
  );

  return (
    <div>
      <div className={`min-w-0 ${compact ? "space-y-3" : "space-y-5"}`}>
        {compact ? (
          <div className="px-1">
            <p className="text-sm text-muted">Semana {week}, {bw.label.toLowerCase()}</p>
            <h1 className="text-[24px] leading-[1.12] tracking-[-0.02em] text-fg">{subTab === "calendar" ? `${calendarHead.lead} ${calendarHead.accent || ""}` : "Entreno"}</h1>
          </div>
        ) : <ScreenHeadline
          eyebrow={subTab === "calendar" ? "Entreno · calendario" : `Entreno · Semana ${week} · ${bw.label}`}
          lead={activeHead.lead}
          accent={activeHead.accent}
          facts={activeHead.facts}
          emptyNote={activeHead.emptyNote}
        />}

        <div role="tablist" aria-label="Vistas de entreno" onKeyDown={handleTrainSubTabKeyDown} className="no-scrollbar flex gap-0.5 overflow-x-auto border-b border-line sm:gap-1">
          <button
            type="button"
            role="tab"
            id="train-tab-routine"
            data-train-tab="routine"
            aria-selected={subTab === "routine"}
            tabIndex={subTab === "routine" ? 0 : -1}
            onClick={() => setSubTab("routine")}
            className={`shrink-0 whitespace-nowrap px-2.5 py-2.5 text-[13px] font-semibold transition sm:px-3.5 sm:text-sm ${subTab === "routine" ? "text-accent" : "text-muted hover:text-fg"}`}
          >
            Rutina
          </button>
          <button
            type="button"
            role="tab"
            id="train-tab-calendar"
            data-train-tab="calendar"
            aria-selected={subTab === "calendar"}
            tabIndex={subTab === "calendar" ? 0 : -1}
            onClick={() => setSubTab("calendar")}
            className={`shrink-0 whitespace-nowrap px-2.5 py-2.5 text-[13px] font-semibold transition sm:px-3.5 sm:text-sm ${subTab === "calendar" ? "text-accent" : "text-muted hover:text-fg"}`}
          >
            Calendario
          </button>
        </div>

        <div role="tabpanel" aria-labelledby="train-tab-calendar" hidden={subTab !== "calendar"}>
          {subTab === "calendar" && (
            <CalendarTab
              monthData={calendarData}
              canNextMonth={canNextCalMonth}
              onPrevMonth={() => setCalMonth((cur) => shiftMonth(cur.year, cur.month, -1))}
              onNextMonth={() => { if (canNextCalMonth) setCalMonth((cur) => shiftMonth(cur.year, cur.month, 1)); }}
              onTodayMonth={() => {
                const d = fromKey(today);
                setCalMonth({ year: d.getFullYear(), month: d.getMonth() });
              }}
              onInspectWorkout={onInspectWorkout}
            />
          )}
        </div>

        <div role="tabpanel" aria-labelledby="train-tab-routine" hidden={subTab !== "routine"}>
          {subTab === "routine" && (
          <div className={compact ? "space-y-3" : "space-y-5"}>

        {!compact && <TrainRecommendation rec={rec} rid={rid} plannedRid={plannedRid} routineVariants={routineVariants} runLevel={activeRunLevel} onPick={setRid} />}

        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {ROUTINES.map((r) => {
            const chipRoutine = routineById(r.id, activeRunLevel, resolveVariantId(r.id, routineVariants));
            const targetCount = MAIN.includes(r.id) ? (weekTargets[r.id] || 0) : 0;
            const doneCount = MAIN.includes(r.id) ? (weekDoneCounts[r.id] || 0) : 0;
            return (
              <button key={r.id} data-routine-chip onClick={() => setRid(r.id)} aria-pressed={r.id === rid}
                className={`shrink-0 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${r.id === rid ? (r.low ? "bg-cool/12 ring-1 ring-inset ring-cool/45" : "bg-accent/12 ring-1 ring-inset ring-accent/45") : "border border-line bg-surface hover:border-[var(--line-hover)]"}`}>
                <div className={`flex items-center gap-1 text-xs font-medium ${r.id === rid ? (r.low ? "text-cool" : "text-accent") : "text-muted"}`}>
                  {r.low && <BatteryLow size={12} />}
                  {r.short}
                  {targetCount > 1 && (
                    <span className={`ml-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${doneCount >= targetCount ? "bg-good/12 text-good" : "bg-surface2 text-fg/85"}`}>
                      {doneCount}/{targetCount}
                    </span>
                  )}
                  {log[today]?.r === r.id && <Check size={12} />}
                </div>
                <div className="whitespace-nowrap text-sm font-medium">
                  {r.low
                    ? (chipRoutine.variantId === "marcy"
                        ? "Torre Marcy · 20 min"
                        : chipRoutine.variantId === "trx_upper"
                          ? "Torso Correas · 20 min"
                          : "Baja energía · 20 min")
                    : chipRoutine.name}
                </div>
              </button>
            );
          })}
          <button
            type="button"
            data-routine-chip
            onClick={() => setRid("free")}
            aria-pressed={isFree}
            className={`shrink-0 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
              isFree ? "bg-accent/12 ring-1 ring-inset ring-accent/45" : "border border-line bg-surface hover:border-[var(--line-hover)]"
            }`}
          >
            <div className={`flex items-center gap-1 text-xs font-medium ${isFree ? "text-accent" : "text-muted"}`}>
              <Dumbbell size={12} />Libre{hasFreeToday && <Check size={12} />}
            </div>
            <div className="whitespace-nowrap text-sm font-medium">Entreno libre</div>
          </button>
        </div>

        {isFree ? (
          <FreeWorkoutView
            today={today}
            exIds={freeExIds}
            supersets={freeSupersets}
            customExercises={customExercises}
            seriesLog={seriesLog}
            exerciseNotes={exerciseNotes}
            onSaveNote={(exObj, text) => handleSaveNote(exObj, exObj?.aliasIds || exerciseAliasIds(exObj), text)}
            fitbitShortcut={fitbitShortcut}
            fitbitUrl={buildFitbitShortcutUrl(fitbitShortcut.name)}
            openWarmup={openWarmup}
            onOpenPicker={() => setPickerOpen(true)}
            onSyncSeries={handleSyncFreeSeries}
            onMoveExercise={handleMoveFreeExercise}
            onRemoveExercise={handleRemoveFreeExercise}
            onToggleSuperset={handleToggleFreeSuperset}
            onFinish={finish}
            startTimer={startTimer}
          />
        ) : compact ? compactRoutine() : (
          <>
            <Card glow={logged && logged.r === rid ? "good" : routine.low ? "cool" : "accent"} source="Shift">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-muted">
                {routine.short} · ~{routine.minutes} min · Semana {week} {bw.label} · {weekDoneCount}/{weekTotalTarget} sesiones
                {MAIN.includes(rid) && (weekTargets[rid] || 0) > 1 ? ` · ${weekDoneCounts[rid] || 0}/${weekTargets[rid]} de esta rutina` : ""}
              </div>
              <h2 className="mt-0.5 text-[28px] font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[32px]">{routine.name}</h2>
              <p className="mt-1 max-w-prose text-sm text-muted">{routine.focus}</p>
              {rid === "d3" && (
                <p className="mt-1.5 text-[13px] font-medium text-run">
                  Escalón {runCoach.next.step} · {runCoach.next.kind === "long" ? "larga" : "base"} de {runCoach.next.totalMin} min · pulso ≈ 140, máx. 150
                </p>
              )}
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <button onClick={() => openMode()} disabled={!activeItems.length} className={btnCls("primary", "w-full sm:w-auto")}>
                <Play size={17} fill="currentColor" />Modo entreno
              </button>
              <button type="button" onClick={() => setPickerOpen(true)} className={btnCls("ghost", "flex-1 basis-[10.5rem] whitespace-nowrap px-3.5 text-sm sm:flex-none")}>
                <Plus size={16} className="text-accent" />Añadir ejercicio
              </button>
              {!fitbitShortcut.hidden && (
                <a
                  href={buildFitbitShortcutUrl(fitbitShortcut.name)}
                  className={btnCls("ghost", "flex-1 basis-[10.5rem] whitespace-nowrap px-3.5 text-sm sm:flex-none")}
                >
                  <Watch size={16} className="text-accent" />
                  Empezar con Fitbit
                </a>
              )}
              <button onClick={openWarmup} className={btnCls("ghost", "flex-1 basis-[10.5rem] whitespace-nowrap px-3.5 text-sm sm:flex-none")}><Zap size={16} className="text-accent" />Modo Arranque (5 min)</button>
            </div>
          </div>

          {variantTabs}

          <div className="mt-4 flex items-center gap-3">
            <ProgressBar value={progress} />
            <span className="shrink-0 font-mono text-sm font-bold tabular-nums">{done}/{total}</span>
          </div>
          {skippedCount > 0 && (
            <div className="mt-1.5 text-xs text-muted">
              {skippedCount === 1 ? "1 bloque saltado hoy." : `${skippedCount} bloques saltados hoy.`}
            </div>
          )}
          {sessionActions}
        </Card>

            {listToggle}
            {showList && <div className="grid gap-3 2xl:grid-cols-2">
              {groupedItems.map((group) => {
                if (group.kind === "superset") {
                  const blocksLabel = group.items.map((it) => it.ex.block).join(" ↔ ");
                  return (
                    <section
                      key={`ss-${group.key}-${group.items.map((it) => it.ex.id).join("-")}`}
                      className="min-w-0 rounded-3xl border border-accent/25 bg-surface3/70 p-2.5 sm:p-3 2xl:col-span-2"
                    >
                      <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
                        <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-accent">
                          <Link2 size={14} className="shrink-0" />
                          <span className="truncate">Superset {group.key} · Alterna {blocksLabel}</span>
                        </span>
                        <span className="shrink-0 rounded-full bg-surface2 px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-fg/85">
                          Ronda {group.roundDone}/{group.roundTotal}
                        </span>
                      </div>
                      <div className="grid gap-3 lg:grid-cols-2">
                        {group.items.map((it) => renderExercise(it))}
                      </div>
                    </section>
                  );
                }
                return renderExercise(group.item);
              })}
            </div>}
            {showList && <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className={btnCls("ghost", "w-full sm:w-auto")}
              >
                <Plus size={17} className="text-accent" />Añadir ejercicio a hoy
              </button>
            </div>}
            <div className="bento-grid">
              <div className="c2 min-w-0">
                <WeeklySetsCard progress={weeklyProg} />
              </div>
              <div className="c2 min-w-0">
                <WeeklyVolumeCard progress={weeklyProg} />
              </div>
              <div className="c4 min-w-0">
                <WeeklyE1rmCard progress={weeklyProg} bodyKg={bodyKg} />
              </div>
              {rid === "d3" && (
                <div className="c4 min-w-0">
                  <RunCoachCard
                    coach={runCoach}
                    symptoms={runSymptoms}
                    onToggleSymptoms={toggleRunSymptoms}
                    onInspectRun={onInspectWorkout ? (date) => onInspectWorkout({ date, kind: "run" }) : null}
                  />
                </div>
              )}
            </div>
          </>
        )}
          </div>
          )}
        </div>
        {compact && !isFree && subTab === "routine" && compactSheets()}
        {mode && !isFree && activeItems.length > 0 && (
          <WorkoutMode
            key={`${rid}:${activeVariantId || "base"}`}
            routine={routine}
            week={week}
            items={activeItems}
            startIndex={mode.start}
            session={todaySession}
            timer={timer}
            startTimer={startTimer}
            onClearTimer={setTimer ? () => setTimer(null) : undefined}
            onSaveSet={(it, i, reps, load) => saveSet(it.ex, i, reps, load, it.n)}
            onRemoveSet={(it, i) => toggle(it.ex, i, it.n)}
            onSaveWarmup={(it, wuIdx, reps, load) => saveWarmup(it.ex, wuIdx, reps, load)}
            onRemoveWarmup={(it, wuIdx) => removeWarmup(it.ex, wuIdx)}
            onConvertSetToWarmup={(it, workIdx, reps, load) => convertWorkingToWarmup(it.ex, workIdx, reps, load, it.n)}
            onConvertWarmupToWorking={(it, wuIdx, reps, load) => convertWarmupToWorking(it.ex, wuIdx, reps, load, it.n)}
            onAddExtraSet={(it) => handleAddExtraSet(it.ex.id)}
            onRemoveExtraSet={(it) => handleRemoveExtraSet(it.ex, it.n)}
            onSaveNote={(it, text) => handleSaveNote(it.noteTarget, it.noteAliases, text)}
            onSwap={(exId) => setSwapFor(exId)}
            onDirectSwap={(exId, altId) => setSwap(exId, altId)}
            onSkip={(exId) => toggleSkip(exId)}
            onClose={() => setMode(null)}
            onFinish={finish}
          />
        )}
        {summaryOpen && (
          <WorkoutSummary
            routine={routine}
            isFree={isFree}
            summary={isFree
              ? buildFreeWorkoutSummary({ exIds: freeExIds, customExercises, setLog: seriesLog, date: today, session, now: Date.now() })
              : buildWorkoutSummary({
                  exercises: activeItems.map((it) => ({
                    id: it.ex.id,
                    name: it.view.name,
                    reps: it.view.reps,
                    sets: it.n,
                    loadUnit: it.view.loadUnit,
                    plateLb: it.view.plateLb,
                    aliasIds: aliasesFor(it.ex, it.alt),
                  })),
                  setLog: seriesLog, sets, loads, date: today, routineId: rid, session, now: Date.now(),
                })}
            logged={!isFree && !!logged && logged.r === rid}
            skippedCount={isFree ? 0 : skippedCount}
            onRegister={registerSession}
            onContinue={() => { setSummaryOpen(false); if (!isFree && !mode) openMode(); }}
            onClose={() => setSummaryOpen(false)}
            onDone={() => { setSummaryOpen(false); setMode(null); }}
          />
        )}
        {pickerOpen && (
          <ExercisePickerSheet
            eyebrow={isFree ? "Entreno libre" : `${routine.short} · solo hoy`}
            customExercises={customExercises}
            existingExIds={isFree ? freeExIds : routineExistingExIds}
            onAddExercises={isFree ? handleAddFreeExercises : handleAddRoutineExercises}
            onCreateExercise={handleCreateCustomExercise}
            onClose={() => setPickerOpen(false)}
          />
        )}
        {swapEx && !isFree && (
          <SwapModal
            ex={swapEx}
            week={week}
            totalSets={effectiveExerciseSets(swapEx, week, dayExtraSets)}
            current={daySwaps[swapEx.id]}
            skipped={!!daySkips[swapEx.id]}
            onPick={(altId) => { setSwap(swapEx.id, altId); setSwapFor(null); }}
            onSkip={() => toggleSkip(swapEx.id)}
            onClose={() => setSwapFor(null)}
          />
        )}
      </div>

    </div>
  );
}
