import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Dumbbell, Activity, Sunrise, Settings, LayoutDashboard } from "lucide-react";
import { Sync, LS, usePersisted, useSyncStatus } from "./lib/storage.js";
import {
  triggerFitbitSync,
  shouldAutoSyncFitbit,
  readFitbitSyncMeta,
  getTodayFitbitStatus,
  isFitbitSyncInFlight,
} from "./lib/fitbitSync.js";
import { triggerWeeklyEmail, isWeeklyEmailInFlight } from "./lib/weeklyEmail.js";
import { dkey, addDays } from "./lib/dates.js";
import { DEFAULT_HABIT_DEFS, CREATINE_ID, isHabitDoneOrMini } from "./data/habits.js";
import { toggleHabitForDate } from "./lib/habits.js";
import { addMealEntry, createCustomFood, createMealEntry, nutritionTargets, removeMealEntry } from "./lib/nutrition.js";
import { hideAiMeal, mergeAiMeals } from "./lib/aiMeals.js";
import { useWeekPlan } from "./lib/planner.js";
import { DEFAULT_HEALTH_PREFS, computeBevelHistory } from "./lib/bevel.js";
import { DEFAULT_LAYOUT_PREFS } from "./lib/layoutPrefs.js";
import { useCalendarSync } from "./lib/calendar.js";
import { validWorkouts } from "./lib/workouts.js";
import { unlockTimerAudio, REST_TIMER_STORAGE_KEY, sanitizeRestoredTimer } from "./lib/timerSound.js";
import { SyncBadge } from "./components/ui.jsx";
import { RestTimer } from "./components/RestTimer.jsx";
import { WarmupSheet } from "./components/WarmupSheet.jsx";
import { MealLogSheet } from "./components/MealLogSheet.jsx";
import { SessionAnalysisSheet } from "./components/SessionAnalysisSheet.jsx";
import { TrainView } from "./views/TrainView.jsx";
import { HomeView } from "./views/HomeView.jsx";
import { ReviewView } from "./views/ReviewView.jsx";
import { DashboardView } from "./views/DashboardView.jsx";
import { HabitsView } from "./views/HabitsView.jsx";
import { useHabitReminders, ReminderCard } from "./lib/reminder.jsx";
import { SettingsView } from "./views/SettingsView.jsx";

export const TABS = [
  { id: "home", label: "Inicio", icon: LayoutDashboard },
  { id: "train", label: "Entreno", icon: Dumbbell },
  { id: "fitbit", label: "Salud", icon: Activity },
  { id: "habits", label: "Hábitos", icon: Sunrise },
  { id: "settings", label: "Ajustes", icon: Settings },
];

export default function App() {
  // Siempre abre en Inicio, salvo ?ver=revision o si se cerró a mitad de un entreno hace menos de 2 horas.
  const [tab, setTab] = useState(() => {
    try {
      if (new URLSearchParams(window.location.search).get("ver") === "revision") return "review";
      const last = localStorage.getItem("fitpanel:tab");
      const at = Number(localStorage.getItem("fitpanel:tabAt")) || 0;
      return last === "train" && Date.now() - at < 2 * 3600000 ? "train" : "home";
    } catch (e) { return "home"; }
  });
  const [trainRid, setTrainRid] = useState(null);
  const [trainSubTab, setTrainSubTab] = useState("routine");
  const [healthSubTab, setHealthSubTab] = useState("daily");
  const [routineOpen, setRoutineOpen] = useState(false); // hay ejercicios a la vista en Entreno
  const [mealSheetOpen, setMealSheetOpen] = useState(false);
  const [sessionModal, setSessionModal] = useState(null);
  const goTrain = useCallback((rid) => { setTrainRid(rid || null); setTrainSubTab("routine"); setTab("train"); window.scrollTo(0, 0); }, []);
  const goHealth = useCallback(() => { setHealthSubTab("daily"); setTab("fitbit"); window.scrollTo(0, 0); }, []);
  const goNutrition = useCallback(() => { setHealthSubTab("nutrition"); setTab("fitbit"); window.scrollTo(0, 0); }, []);
  const openReview = useCallback(() => { setTab("review"); window.scrollTo(0, 0); }, []);
  const goHome = useCallback(() => { setTab("home"); window.scrollTo(0, 0); }, []);
  const goSettings = useCallback(() => { setTab("settings"); window.scrollTo(0, 0); }, []);
  const [sets, setSets] = usePersisted("sets", {});
  const [seriesLog, setSeriesLog] = usePersisted("setLog", {});
  const [log, setLog] = usePersisted("log", {});
  const [habits, setHabits] = usePersisted("habits", {});
  const [habitDefs, setHabitDefs] = usePersisted("habitDefs", DEFAULT_HABIT_DEFS);
  const [health, setHealth] = usePersisted("health", []);
  const [block, setBlock] = usePersisted("block", { week: 1 });
  const [swaps, setSwaps] = usePersisted("swaps", {});
  const [loads, setLoads] = usePersisted("loads", {});
  const [lastLoads, setLastLoads] = usePersisted("lastLoads", {});
  const [wins, setWins] = usePersisted("wins", []);
  const [reviews, setReviews] = usePersisted("reviews", {});
  const [routineVariants, setRoutineVariants] = usePersisted("routineVariants", {});
  const [skips, setSkips] = usePersisted("skips", {});
  const [routineExtras, setRoutineExtras] = usePersisted("routineExtras", {});
  const [exerciseNotes, setExerciseNotes] = usePersisted("exerciseNotes", {});
  const [customExercises, setCustomExercises] = usePersisted("customExercises", []);
  const [freeSessions, setFreeSessions] = usePersisted("freeSessions", {});
  const [soreness, setSoreness] = usePersisted("soreness", {});
  const [workoutLinks, setWorkoutLinks] = usePersisted("workoutLinks", {});
  const [sleep] = usePersisted("sleep", {}); // de Fitbit; solo lectura
  const [workouts] = usePersisted("workouts", []); // de Fitbit; solo lectura
  const [vitals] = usePersisted("vitals", {}); // de Fitbit; solo lectura
  const [calBusy] = usePersisted("calBusy", null); // de Google Calendar; solo lectura
  const [runSymptoms, setRunSymptoms] = usePersisted("runSymptoms", {});
  const [healthPrefs, setHealthPrefs] = usePersisted("healthPrefs", DEFAULT_HEALTH_PREFS);
  const [layoutPrefs, setLayoutPrefs] = usePersisted("layoutPrefs", DEFAULT_LAYOUT_PREFS);
  const [ownMeals, setMeals] = usePersisted("meals", {});
  const [aiMeals] = usePersisted("aiMeals", null); // las escribe Gemini por el MCP; solo lectura
  const [mealsHidden, setMealsHidden] = usePersisted("mealsHidden", {});
  const meals = useMemo(() => mergeAiMeals(ownMeals, aiMeals, mealsHidden), [ownMeals, aiMeals, mealsHidden]);
  const [customFoods, setCustomFoods] = usePersisted("customFoods", []);
  const [nutritionPrefs, setNutritionPrefs] = usePersisted("nutritionPrefs", {});
  const today = dkey();
  const openSessionAnalysis = useCallback((workoutOrQuery, opts = {}) => {
    if (!workoutOrQuery) return;
    const normalizedList = validWorkouts(workouts);
    let match = null;
    if (workoutOrQuery.id) {
      match = normalizedList.find((w) => w.id === workoutOrQuery.id) || null;
    }
    if (!match && workoutOrQuery.date) {
      const candidates = normalizedList.filter(
        (w) => w.date === workoutOrQuery.date && (!workoutOrQuery.kind || w.kind === workoutOrQuery.kind),
      );
      if (candidates.length > 0) {
        match = candidates.sort((a, b) => (b.min || 0) - (a.min || 0) || (b.zones && !a.zones ? 1 : 0))[0];
      }
    }
    const target = match || (workoutOrQuery.start ? workoutOrQuery : null);
    if (!target) return;
    setSessionModal({ workout: target, onOpenLink: opts.onOpenLink || null });
  }, [workouts]);
  const nutritionTargetsToday = useMemo(
    () => nutritionTargets({ health, prefs: nutritionPrefs }),
    [health, nutritionPrefs],
  );
  const creatineDef = useMemo(() => {
    const defs = Array.isArray(habitDefs) && habitDefs.length ? habitDefs : DEFAULT_HABIT_DEFS;
    return defs.find((d) => d && d.id === CREATINE_ID) || { id: CREATINE_ID, kind: "check", target: 1 };
  }, [habitDefs]);
  const creatineDoneToday = isHabitDoneOrMini(creatineDef, (habits && habits[today]) || {});
  const handleLogFood = useCallback((food, n = 1) => {
    if (!food) return;
    setMeals((prev) => addMealEntry(prev, dkey(), createMealEntry(food, n)));
  }, [setMeals]);
  const handleRemoveMeal = useCallback((entryId) => {
    // Las propias se quitan; las de Gemini viven en otro archivo y solo se ocultan.
    if (Object.values(aiMeals?.days || {}).some((list) => list.some((m) => m.id === entryId))) {
      setMealsHidden((prev) => hideAiMeal(prev, entryId));
    } else {
      setMeals((prev) => removeMealEntry(prev, dkey(), entryId));
    }
  }, [aiMeals, setMeals, setMealsHidden]);
  const handleCreateFood = useCallback((draft) => {
    const res = createCustomFood(customFoods, draft);
    if (res.error) return res;
    setCustomFoods(res.list);
    return res.food;
  }, [customFoods, setCustomFoods]);
  const handleToggleCreatine = useCallback(() => {
    setHabits((all) => toggleHabitForDate(all, dkey(), creatineDef));
  }, [setHabits, creatineDef]);
  const bevelHistory = useMemo(
    () => computeBevelHistory({ sleep, workouts, vitals, setLog: seriesLog, sets, loads, log, block, healthPrefs, today }),
    [sleep, workouts, vitals, seriesLog, sets, loads, log, block, healthPrefs, today],
  );
  const wp = useWeekPlan(log, { bevel: bevelHistory, workoutLinks, setWorkoutLinks });
  useCalendarSync(wp.upcoming, routineVariants); // plan → cal/plan.json → calendario «Shift» (repo privado)
  const [timer, setTimer] = useState(() => {
    try {
      const raw = localStorage.getItem(REST_TIMER_STORAGE_KEY);
      return raw ? sanitizeRestoredTimer(JSON.parse(raw), Date.now()) : null;
    } catch (e) {
      return null;
    }
  });
  const [warmup, setWarmup] = useState(false);

  useEffect(() => {
    try {
      if (timer) localStorage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify(timer));
      else localStorage.removeItem(REST_TIMER_STORAGE_KEY);
    } catch (e) {}
  }, [timer]);

  useEffect(() => {
    const save = () => { try { localStorage.setItem("fitpanel:tab", tab); localStorage.setItem("fitpanel:tabAt", String(Date.now())); } catch (e) {} };
    save();
    if (tab !== "train") return;
    const id = setInterval(save, 60000); // mientras entrenas, mantiene fresca la marca de tiempo
    return () => clearInterval(id);
  }, [tab]);
  // El navegador solo deja sonar audio después de un toque: se desbloquea con el primero.
  useEffect(() => { window.addEventListener("pointerdown", unlockTimerAudio); return () => window.removeEventListener("pointerdown", unlockTimerAudio); }, []);
  const startTimer = useCallback((sec) => {
    unlockTimerAudio();
    const now = Date.now();
    setTimer({ id: now, endAt: now + sec * 1000, duration: sec * 1000 });
  }, []);

  // Limpia ?ver=revision tras abrir la vista y escucha mensajes del service worker al tocar un aviso.
  useEffect(() => {
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.get("ver") === "revision") {
        u.searchParams.delete("ver");
        window.history.replaceState(null, "", `${u.pathname}${u.search}${u.hash}`);
      }
    } catch (e) {}
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (e) => {
      const d = e && e.data;
      if (!d || d.type !== "open" || !d.url) return;
      try {
        const target = new URL(d.url, window.location.href);
        if (target.searchParams.get("ver") === "revision") {
          setTab("review");
          window.scrollTo(0, 0);
        }
      } catch (err) {}
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  // Sincroniza al abrir, al volver a la app y cada minuto mientras está a la vista.
  useEffect(() => {
    Sync.run();
    const onVis = () => { if (!document.hidden) Sync.run(); };
    document.addEventListener("visibilitychange", onVis);
    const id = setInterval(() => { if (!document.hidden) Sync.run(); }, 60000);
    return () => { document.removeEventListener("visibilitychange", onVis); clearInterval(id); };
  }, []);

  const syncStatus = useSyncStatus();
  const [fitbitSync, setFitbitSync] = useState(() => {
    const meta = readFitbitSyncMeta();
    return {
      syncing: false,
      statusText: "",
      error: null,
      notice: null,
      lastSyncedAt: meta.lastSuccessMs || null,
    };
  });
  const fitbitInFlightRef = useRef(false);

  const dismissFitbitMessage = useCallback(() => {
    setFitbitSync((cur) => ({ ...cur, error: null, notice: null }));
  }, []);

  const syncFitbitNow = useCallback(async ({ manual = false } = {}) => {
    const cfg = Sync.cfg();
    if (!cfg) {
      if (manual) {
        setFitbitSync((cur) => ({
          ...cur,
          syncing: false,
          statusText: "",
          error: {
            code: "no_config",
            message: "Conecta primero tu repositorio privado de GitHub en Ajustes para sincronizar Fitbit.",
            runUrl: null,
          },
          notice: null,
        }));
      }
      return { ok: false, code: "no_config" };
    }
    if (fitbitInFlightRef.current || isFitbitSyncInFlight()) {
      return { ok: false, code: "in_flight" };
    }
    fitbitInFlightRef.current = true;
    setFitbitSync((cur) => ({
      ...cur,
      syncing: true,
      statusText: "Enviando…",
      error: null,
      notice: null,
    }));
    try {
      const res = await triggerFitbitSync({
        repo: cfg.repo,
        token: cfg.token,
        onStatus: (st) => {
          setFitbitSync((cur) => ({ ...cur, statusText: st?.text || cur.statusText }));
        },
      });
      if (!res.ok) {
        setFitbitSync((cur) => ({
          ...cur,
          syncing: false,
          statusText: "",
          error: { code: res.code, message: res.message, runUrl: res.runUrl || null },
          notice: null,
        }));
        return res;
      }
      setFitbitSync((cur) => ({ ...cur, statusText: "Actualizando datos…" }));
      const pullRes = await Sync.pullNow();
      const currentToday = dkey();
      const todayStatus = getTodayFitbitStatus(currentToday, LS.get("sleep"), LS.get("vitals"));
      if (res.pending) {
        setFitbitSync((cur) => ({
          ...cur,
          syncing: false,
          statusText: "",
          error: null,
          notice: { kind: "info", message: res.message },
        }));
      } else if (!pullRes.ok) {
        setFitbitSync((cur) => ({
          ...cur,
          syncing: false,
          statusText: "",
          error: {
            code: "pull_failed",
            message: "Fitbit terminó en GitHub, pero falló la recarga local. Toca de nuevo para actualizar.",
            runUrl: res.runUrl || null,
          },
          notice: null,
        }));
      } else {
        let notice = null;
        if (!todayStatus.hasSleep) {
          notice = {
            kind: "info",
            message: "Sincronización completada, pero Fitbit aún no ha subido el sueño de hoy desde tu reloj. Abre la app de Fitbit y vuelve a intentar en un minuto.",
          };
        } else if (!todayStatus.hasVitals) {
          notice = {
            kind: "info",
            message: "Sueño actualizado; Fitbit aún no reporta HRV ni FC en reposo de hoy.",
          };
        }
        setFitbitSync({
          syncing: false,
          statusText: "Actualizado",
          error: null,
          notice,
          lastSyncedAt: Date.now(),
        });
      }
      return res;
    } finally {
      fitbitInFlightRef.current = false;
    }
  }, []);

  // Dispara sincronización automática de Fitbit al abrir Salud si faltan datos de hoy y pasó el cooldown.
  useEffect(() => {
    if (tab !== "fitbit") return;
    const cfg = Sync.cfg();
    if (!cfg) return;
    if (syncStatus.state === "syncing" || syncStatus.state === "off") return;
    const meta = readFitbitSyncMeta();
    const should = shouldAutoSyncFitbit({
      todayKey: today,
      sleep,
      vitals,
      nowMs: Date.now(),
      lastAttemptMs: meta.lastAttemptMs,
      lastForbiddenMs: meta.lastForbiddenMs,
      hasSyncConfig: Boolean(cfg),
      inFlight: fitbitInFlightRef.current || isFitbitSyncInFlight(),
    });
    if (should) syncFitbitNow({ manual: false });
  }, [tab, today, sleep, vitals, syncStatus.state, syncFitbitNow]);

  const [weeklyEmail, setWeeklyEmail] = useState({
    sending: false,
    stage: "idle",
    statusText: "",
    semana: "anterior",
    error: null,
    notice: null,
    sentAt: null,
    runUrl: null,
  });
  const weeklyEmailInFlightRef = useRef(false);

  const dismissWeeklyEmailMessage = useCallback(() => {
    setWeeklyEmail((cur) => ({
      ...cur,
      stage: cur.sending ? cur.stage : "idle",
      statusText: cur.sending ? cur.statusText : "",
      error: null,
      notice: null,
    }));
  }, []);

  const sendWeeklyEmailNow = useCallback(async (semana = "anterior") => {
    const cfg = Sync.cfg();
    if (!cfg) {
      setWeeklyEmail((cur) => ({
        ...cur,
        sending: false,
        stage: "error",
        statusText: "",
        semana,
        error: {
          code: "no_config",
          message: "Conecta primero tu repositorio privado de GitHub en Ajustes para enviar el resumen por correo.",
          runUrl: null,
        },
        notice: null,
      }));
      return { ok: false, code: "no_config" };
    }
    if (weeklyEmailInFlightRef.current || isWeeklyEmailInFlight()) {
      return { ok: false, code: "in_flight" };
    }
    weeklyEmailInFlightRef.current = true;
    setWeeklyEmail((cur) => ({
      ...cur,
      sending: true,
      stage: "dispatching",
      statusText: "Enviando…",
      semana,
      error: null,
      notice: null,
      runUrl: null,
    }));
    try {
      const res = await triggerWeeklyEmail({
        repo: cfg.repo,
        token: cfg.token,
        semana,
        onStatus: (st) => {
          setWeeklyEmail((cur) => ({
            ...cur,
            stage: st?.stage || cur.stage,
            statusText: st?.text || cur.statusText,
          }));
        },
      });
      if (!res.ok) {
        setWeeklyEmail((cur) => ({
          ...cur,
          sending: false,
          stage: "error",
          statusText: "",
          semana: res.semana || semana,
          error: { code: res.code, message: res.message, runUrl: res.runUrl || null },
          notice: null,
          runUrl: res.runUrl || null,
        }));
        return res;
      }
      if (res.pending) {
        setWeeklyEmail((cur) => ({
          ...cur,
          sending: false,
          stage: "pending",
          statusText: "",
          semana: res.semana || semana,
          error: null,
          notice: { message: res.message },
          runUrl: res.runUrl || null,
        }));
        return res;
      }
      setWeeklyEmail({
        sending: false,
        stage: "sent",
        statusText: "Enviado a tu correo ✓",
        semana: res.semana || semana,
        error: null,
        notice: null,
        sentAt: Date.now(),
        runUrl: res.runUrl || null,
      });
      return res;
    } finally {
      weeklyEmailInFlightRef.current = false;
    }
  }, []);

  // Brillo radial que sigue al cursor en tarjetas planas (solo puntero fino).
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMove = (e) => {
      if (e.pointerType === "touch" || !fine.matches || reduced.matches) return;
      const card = e.target && e.target.closest ? e.target.closest(".card") : null;
      if (!card) return;
      const r = card.getBoundingClientRect();
      if (!r.width || !r.height) return;
      card.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
      card.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => document.removeEventListener("pointermove", onMove);
  }, []);

  // La luz del fondo sigue a la recuperación de hoy: cálida cuando es baja.
  const recoveryToday = bevelHistory?.byDate?.[today]?.recovery;
  const lowRecovery = typeof recoveryToday?.score === "number" && recoveryToday.mode !== "missing" && recoveryToday.score < 34;
  useEffect(() => {
    if (lowRecovery) document.documentElement.dataset.luz = "baja";
    else delete document.documentElement.dataset.luz;
  }, [lowRecovery]);

  const rem = useHabitReminders(habitDefs, habits[today] || {});

  return (
    <div className="min-h-full md:flex">
      <nav aria-label="Navegación principal" className="side-nav hidden md:flex md:shrink-0 md:flex-col md:items-center md:gap-1.5 md:border-r md:border-line md:bg-nav">
        <div
          className="mb-3 grid h-10 w-10 place-items-center rounded-[14px] bg-accent text-sm font-bold text-accentInk"
          aria-hidden="true"
          title="Shift"
        >
          S
        </div>
        {TABS.map((t) => {
          const Icon = t.icon;
          const on = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => { if (t.id === "train") { setTrainRid(null); setTrainSubTab("routine"); } setTab(t.id); window.scrollTo(0, 0); }}
              aria-label={t.label}
              aria-current={on ? "page" : undefined}
              className={`nav-item relative grid h-11 w-11 place-items-center rounded-full transition-colors ${on ? "bg-accent text-accentInk" : "text-muted hover:bg-surface hover:text-fg"}`}
            >
              <Icon size={20} aria-hidden="true" />
              <span className="nav-tip" aria-hidden="true">{t.label}</span>
            </button>
          );
        })}
        <div className="mt-auto"><SyncBadge compact /></div>
      </nav>

      <main className="page-main min-w-0 flex-1">
        <header className="mb-1.5 flex items-center justify-between md:hidden">
          <div className="text-[15px] font-bold tracking-tight text-muted">Shift</div>
          <SyncBadge />
        </header>
        <div className="mx-auto max-w-[1400px]">
          {tab === "home" && <HomeView wp={wp} log={log} setLog={seriesLog} habits={habits} setHabits={setHabits} habitDefs={habitDefs} block={block} setBlock={setBlock} goTrain={goTrain} goHealth={goHealth} goNutrition={goNutrition} wins={wins} setWins={setWins} reviews={reviews} openReview={openReview} routineVariants={routineVariants} bevelHistory={bevelHistory} vitals={vitals} workoutLinks={workoutLinks} onChangeWorkoutLink={wp.setWorkoutLink} customExercises={customExercises} soreness={soreness} setSoreness={setSoreness} layoutPrefs={layoutPrefs} setLayoutPrefs={setLayoutPrefs} meals={meals} health={health} nutritionPrefs={nutritionPrefs} onOpenMealSheet={() => setMealSheetOpen(true)} onInspectWorkout={openSessionAnalysis} />}
          {tab === "review" && <ReviewView wp={wp} log={log} setLog={seriesLog} habits={habits} habitDefs={habitDefs} wins={wins} setWins={setWins} reviews={reviews} setReviews={setReviews} onBack={goHome} weeklyEmail={weeklyEmail} onSendWeeklyEmail={sendWeeklyEmailNow} onDismissWeeklyEmailMessage={dismissWeeklyEmailMessage} hasSyncConfig={Boolean(Sync.cfg())} onOpenSettings={goSettings} workoutLinks={workoutLinks} />}
          {tab === "train" && <TrainView key={trainRid || "auto"} onRoutineOpen={setRoutineOpen} initialRid={trainRid} subTab={trainSubTab} onChangeSubTab={setTrainSubTab} calBusy={calBusy} workoutLinks={workoutLinks} runSymptoms={runSymptoms} setRunSymptoms={setRunSymptoms} onInspectWorkout={openSessionAnalysis} sets={sets} setSets={setSets} seriesLog={seriesLog} setSeriesLog={setSeriesLog} log={log} setLog={setLog} block={block} swaps={swaps} setSwaps={setSwaps} loads={loads} setLoads={setLoads} lastLoads={lastLoads} setLastLoads={setLastLoads} routineVariants={routineVariants} setRoutineVariants={setRoutineVariants} skips={skips} setSkips={setSkips} routineExtras={routineExtras} setRoutineExtras={setRoutineExtras} exerciseNotes={exerciseNotes} setExerciseNotes={setExerciseNotes} customExercises={customExercises} setCustomExercises={setCustomExercises} freeSessions={freeSessions} setFreeSessions={setFreeSessions} soreness={soreness} timer={timer} setTimer={setTimer} startTimer={startTimer} openWarmup={() => setWarmup(true)} wp={wp} bevelHistory={bevelHistory} />}
          {tab === "fitbit" && <DashboardView health={health} setHealth={setHealth} log={log} bevelHistory={bevelHistory} vitals={vitals} sleep={sleep} workouts={workouts} setLog={seriesLog} customExercises={customExercises} soreness={soreness} setSoreness={setSoreness} workoutLinks={workoutLinks} wp={wp} routineVariants={routineVariants} goTrain={goTrain} fitbitSync={fitbitSync} onSyncFitbit={() => syncFitbitNow({ manual: true })} onDismissFitbitMessage={dismissFitbitMessage} hasSyncConfig={Boolean(Sync.cfg())} onOpenSettings={goSettings} habits={habits} setHabits={setHabits} habitDefs={habitDefs} wins={wins} reviews={reviews} onOpenReview={openReview} layoutPrefs={layoutPrefs} setLayoutPrefs={setLayoutPrefs} meals={meals} nutritionPrefs={nutritionPrefs} subTab={healthSubTab} onChangeSubTab={setHealthSubTab} onOpenMealSheet={() => setMealSheetOpen(true)} onLogFood={handleLogFood} onRemoveMeal={handleRemoveMeal} onToggleCreatine={handleToggleCreatine} onInspectWorkout={openSessionAnalysis} />}
          {tab === "settings" && <SettingsView habitDefs={habitDefs} setHabitDefs={setHabitDefs} reminderCard={<ReminderCard rem={rem} />} healthPrefs={healthPrefs} setHealthPrefs={setHealthPrefs} health={health} nutritionPrefs={nutritionPrefs} setNutritionPrefs={setNutritionPrefs} weeklyEmail={weeklyEmail} onSendWeeklyEmail={sendWeeklyEmailNow} onDismissWeeklyEmailMessage={dismissWeeklyEmailMessage} workouts={workouts} sleep={sleep} vitals={vitals} calBusy={calBusy} />}
          {tab === "habits" && <HabitsView habits={habits} setHabits={setHabits} habitDefs={habitDefs} tomorrow={wp.info(dkey(addDays(new Date(), 1)))} tonight={wp.info(dkey())} routineVariants={routineVariants} />}
        </div>
      </main>

      <nav aria-label="Navegación principal" className="bottom-nav fixed z-30 md:hidden">
        <div className="grid grid-cols-5 p-[5px]">
          {TABS.map((t) => {
            const Icon = t.icon;
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => { if (t.id === "train") { setTrainRid(null); setTrainSubTab("routine"); } setTab(t.id); window.scrollTo(0, 0); }}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-full text-[12px] font-semibold transition-colors ${on ? "nav-on text-accent" : "text-muted"}`}
              >
                <Icon size={20} aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <RestTimer timer={timer} setTimer={setTimer} quiet={!(tab === "train" && routineOpen)} />
      {warmup && <WarmupSheet onClose={() => setWarmup(false)} />}
      {mealSheetOpen && (
        <MealLogSheet
          meals={meals}
          customFoods={customFoods}
          todayKey={today}
          targets={nutritionTargetsToday}
          creatineDone={creatineDoneToday}
          onLogFood={handleLogFood}
          onCreateFood={handleCreateFood}
          onToggleCreatine={handleToggleCreatine}
          onClose={() => setMealSheetOpen(false)}
        />
      )}
      {sessionModal?.workout && (
        <SessionAnalysisSheet
          workout={sessionModal.workout}
          workouts={workouts}
          runSymptoms={runSymptoms}
          log={log}
          bevelHistory={bevelHistory}
          today={today}
          onOpenLink={sessionModal.onOpenLink}
          onClose={() => setSessionModal(null)}
        />
      )}
    </div>
  );
}
