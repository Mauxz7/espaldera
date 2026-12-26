import { ChevronLeft, ChevronRight, AlertTriangle, BatteryCharging, Info, RefreshCw, ExternalLink, X } from "lucide-react";
import { dkey, fromKey, addDays, DAYS, fmtShort, hhmm } from "../lib/dates.js";
import { Ring, Card, CardHeader } from "./ui.jsx";
import { Expandable } from "./Expandable.jsx";
import { TileBar } from "./Tile.jsx";

function fmtHM(min) {
  if (typeof min !== "number" || !Number.isFinite(min) || min <= 0) return "—";
  const t = Math.round(min);
  const h = Math.floor(t / 60);
  const m = t % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function formatDayLabel(dateKey, todayKey = dkey()) {
  if (!dateKey) return "Hoy";
  if (dateKey === todayKey) return `Hoy · ${fmtShort(dateKey)}`;
  const yesterday = dkey(addDays(fromKey(todayKey), -1));
  if (dateKey === yesterday) return `Ayer · ${fmtShort(dateKey)}`;
  const d = fromKey(dateKey);
  const dow = DAYS[(d.getDay() + 6) % 7];
  return `${dow} · ${fmtShort(dateKey)}`;
}

export function recoveryTone(score) {
  if (typeof score !== "number" || !Number.isFinite(score)) return "muted";
  if (score >= 67) return "good";
  if (score >= 34) return "warn";
  return "bad";
}

export function recoverySubtitle(rec, isToday = false) {
  if (!rec || rec.mode === "missing" || rec.score == null) return isToday ? "Esperando a Fitbit" : "Sin datos";
  if (rec.mode === "estimated") return "Estimada";
  if (rec.calibration === "ready") return "Base 60d";
  if (rec.calibration === "provisional") return "Provisional";
  return "Calibrando";
}

export function hasAnyBiometricVitals(vitals) {
  if (!vitals || typeof vitals !== "object") return false;
  return Object.values(vitals).some(
    (v) => v && typeof v === "object" && (
      (typeof v.hrv === "number" && v.hrv > 0)
      || (typeof v.rhr === "number" && v.rhr > 0)
    ),
  );
}

export function HealthDayBar({
  selectedDate,
  todayKey,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onToday,
  fitbitSync = null,
  onSyncFitbit = null,
  onDismissFitbitMessage = null,
  onOpenSettings = null,
  hasSyncConfig = false,
}) {
  const isToday = selectedDate === todayKey;
  const fitbitSyncing = Boolean(fitbitSync?.syncing);
  let fitbitStatusLabel = hasSyncConfig ? "Fitbit bajo demanda" : "Conecta GitHub en Ajustes";
  let fitbitStatusTone = "muted";
  if (fitbitSyncing) {
    fitbitStatusLabel = fitbitSync?.statusText || "Enviando…";
    fitbitStatusTone = "accent";
  } else if (fitbitSync?.statusText) {
    fitbitStatusLabel = fitbitSync.statusText;
    fitbitStatusTone = "good";
  } else if (fitbitSync?.lastSyncedAt) {
    fitbitStatusLabel = `Fitbit · ${hhmm(new Date(fitbitSync.lastSyncedAt))}`;
    fitbitStatusTone = "muted";
  }

  return (
    <div className="space-y-3">
      <div className="card flex items-center justify-between gap-2 px-2 py-1.5 sm:gap-3 sm:px-2.5 sm:py-2">
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:justify-start">
          <button
            type="button"
            onClick={onPrev}
            disabled={!canPrev}
            aria-label="Día anterior"
            className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-surface2 text-fg transition hover:bg-line hover:text-accent disabled:opacity-30"
          >
            <ChevronLeft size={18} />
          </button>

          <div className="flex min-w-0 items-center gap-2 text-center">
            <span className="truncate font-mono text-xs font-bold text-fg sm:text-sm">
              {formatDayLabel(selectedDate, todayKey)}
            </span>
            {!isToday && (
              <button
                type="button"
                onClick={onToday}
                className="shrink-0 rounded-full bg-accent/12 px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent/20"
              >
                Hoy
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onNext}
            disabled={!canNext}
            aria-label="Día siguiente"
            className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-surface2 text-fg transition hover:bg-line hover:text-accent disabled:opacity-30"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        {onSyncFitbit && (
          <div className="flex min-w-0 shrink-0 items-center justify-end gap-2">
            <span
              role="status"
              aria-live="polite"
              className={`max-w-[92px] truncate text-xs sm:max-w-none ${
                fitbitStatusTone === "good"
                  ? "font-medium text-good"
                  : fitbitStatusTone === "accent"
                    ? "font-medium text-accent"
                    : "text-muted"
              }`}
            >
              {fitbitStatusLabel}
            </span>
            <button
              type="button"
              onClick={onSyncFitbit}
              disabled={fitbitSyncing}
              aria-busy={fitbitSyncing}
              aria-label="Sincronizar Fitbit"
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-full bg-surface2 px-3.5 py-1.5 text-xs font-semibold text-fg transition hover:bg-line hover:text-accent active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60"
            >
              <RefreshCw size={13} className={fitbitSyncing ? "animate-spin text-accent" : "text-accent"} />
              <span className="hidden sm:inline">Sincronizar Fitbit</span>
            </button>
          </div>
        )}
      </div>

      {fitbitSync?.error && (
        <div role="alert" className="rounded-2xl border border-warn/30 bg-warn/12 px-3.5 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="leading-relaxed text-fg/95">{fitbitSync.error.message}</p>
              <div className="flex flex-wrap items-center gap-2">
                {(fitbitSync.error.code === "forbidden" || fitbitSync.error.code === "unauthorized" || fitbitSync.error.code === "no_config") && onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="rounded-full bg-warn/20 px-2.5 py-1 text-[11px] font-semibold text-warn transition hover:bg-warn/30"
                  >
                    Abrir Ajustes
                  </button>
                )}
                {fitbitSync.error.runUrl && (
                  <a
                    href={fitbitSync.error.runUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-surface2 px-2.5 py-1 text-[11px] font-semibold text-fg/90 hover:bg-line"
                  >
                    <ExternalLink size={11} />Ver corrida en GitHub
                  </a>
                )}
              </div>
            </div>
            {onDismissFitbitMessage && (
              <button
                type="button"
                onClick={onDismissFitbitMessage}
                aria-label="Cerrar aviso"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface2 hover:text-fg"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {!fitbitSync?.error && fitbitSync?.notice && (
        <div role="status" className="flex items-start gap-2.5 rounded-2xl border border-line bg-surface3 px-3.5 py-3 text-xs text-muted">
          <Info size={15} className="mt-0.5 shrink-0 text-cool" />
          <p className="min-w-0 flex-1 leading-relaxed text-fg/90">{fitbitSync.notice.message}</p>
          {onDismissFitbitMessage && (
            <button
              type="button"
              onClick={onDismissFitbitMessage}
              aria-label="Cerrar aviso"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface2 hover:text-fg"
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function HealthRings({
  day,
  selectedDate,
  todayKey,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onToday,
  onOpenSheet,
  vitals,
  fitbitSync = null,
  onSyncFitbit = null,
  onDismissFitbitMessage = null,
  hasSyncConfig = false,
  onOpenSettings = null,
  showDateBar = true,
}) {
  const sleep = day?.sleep || null;
  const recovery = day?.recovery || null;
  const strain = day?.strain || null;
  const bank = day?.energyBank || null;

  const isToday = selectedDate === todayKey;
  const recScore = recovery && typeof recovery.score === "number" ? recovery.score : null;
  const recColor = recoveryTone(recScore);
  const recSub = recoverySubtitle(recovery, isToday);

  const sleepScore = sleep && typeof sleep.score === "number" ? sleep.score : null;
  const sleepSub = sleep && sleep.min > 0
    ? `${fmtHM(sleep.min)} / ${fmtHM(sleep.need?.needMin)}`
    : (sleep?.need?.needMin ? `Meta ${fmtHM(sleep.need.needMin)}` : "Sin registro");

  const strainScore = strain && typeof strain.score === "number" ? strain.score : 0;
  const strainTarget = strain?.target || { min: 35, max: 60, zone: "mid", label: "Moderado" };
  const strainSub = `Meta ${strainTarget.min}–${strainTarget.max}%`;

  const hasBiometrics = hasAnyBiometricVitals(vitals);

  const bankNow = bank && typeof bank.now === "number" ? bank.now : null;
  const bankStart = bank && typeof bank.start === "number" ? bank.start : null;
  const bankBarColor = bankNow == null
    ? "bg-muted"
    : bankNow >= 50
      ? "bg-good"
      : bankNow >= 25
        ? "bg-accent"
        : "bg-warn";
  const bankTextColor = bankNow == null
    ? "text-muted"
    : bankNow >= 50
      ? "text-good"
      : bankNow >= 25
        ? "text-accent"
        : "text-warn";

  return (
    <div className="space-y-4 flat-m">
      {showDateBar && (
        <HealthDayBar
          selectedDate={selectedDate}
          todayKey={todayKey}
          canPrev={canPrev}
          canNext={canNext}
          onPrev={onPrev}
          onNext={onNext}
          onToday={onToday}
          fitbitSync={fitbitSync}
          onSyncFitbit={onSyncFitbit}
          onDismissFitbitMessage={onDismissFitbitMessage}
          hasSyncConfig={hasSyncConfig}
          onOpenSettings={onOpenSettings}
        />
      )}

      <div className="bento-grid flat-m">
        {/* Hero de 3 anillos interactivos */}
        <div className="c2 min-w-0 wide-m first-m">
          <Card className="h-full min-w-0 p-3 sm:p-4" source="Google Health + Shift">
            <CardHeader title="Anillos del día" />
            <div className="grid grid-cols-3 gap-1 pt-1">
              <button
                type="button"
                onClick={() => onOpenSheet("recovery")}
                aria-label={`Recuperación: ${recScore != null ? `${recScore}%` : "sin datos"}. ${recSub}. Ver detalle`}
                className="flex min-w-0 flex-col items-center rounded-2xl px-1 py-2 transition hover:bg-surface3 active:scale-[0.98]"
              >
                <Ring
                  value={recScore}
                  goal={100}
                  display={recScore != null ? `${recScore}%` : "—"}
                  srText=""
                  label="Recuperación"
                  sub={recSub}
                  color={recColor === "good" ? "ready" : recColor}
                  size="xl"
                />
              </button>

              <button
                type="button"
                onClick={() => onOpenSheet("sleep")}
                aria-label={`Sueño: ${sleepScore != null ? `${sleepScore}%` : "sin datos"}. ${sleepSub}. Ver detalle`}
                className="flex min-w-0 flex-col items-center rounded-2xl px-1 py-2 transition hover:bg-surface3 active:scale-[0.98]"
              >
                <Ring
                  value={sleepScore}
                  goal={100}
                  display={sleepScore != null ? `${sleepScore}%` : "—"}
                  srText=""
                  label="Sueño"
                  sub={sleepSub}
                  color={sleepScore == null ? "muted" : "sleep"}
                  size="xl"
                />
              </button>

              <button
                type="button"
                onClick={() => onOpenSheet("strain")}
                aria-label={`Strain: ${strainScore}%. ${strainSub}. Ver detalle`}
                className="flex min-w-0 flex-col items-center rounded-2xl px-1 py-2 transition hover:bg-surface3 active:scale-[0.98]"
              >
                <Ring
                  value={strainScore}
                  goal={100}
                  display={`${strainScore}%`}
                  srText=""
                  label="Strain"
                  sub={strainSub}
                  color="strain"
                  targetRange={{ min: strainTarget.min, max: strainTarget.max }}
                  size="xl"
                />
              </button>
            </div>
            <p className="mt-2 hidden text-center text-xs text-muted md:block">
              Toca un anillo para abrir el desglose y la tendencia de 14 días.
            </p>
          </Card>
        </div>

        <Expandable kind="tile" title="Energy Bank" value={bankNow != null ? bankNow : "—"} unit={bankNow != null ? "%" : null} visual={<TileBar pct={bankNow || 0} color={bankNow == null ? "var(--faint)" : bankNow >= 50 ? "var(--good)" : bankNow >= 25 ? "var(--accent)" : "var(--warn)"} />}>
{/* Tarjeta compacta de Energy Bank */}
        <div className="c2 min-w-0">
          <Card className="h-full min-w-0" source="Google Health + Shift">
            <CardHeader
              title="Energy Bank"
              right={bankStart != null && bankNow != null ? <span className="text-xs font-medium text-faint">Inicio {bankStart}%</span> : null}
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BatteryCharging size={18} className={bankTextColor} />
                <span className="text-sm font-semibold text-fg">Reserva del día</span>
              </div>
              {bankStart != null && bankNow != null ? (
                <div className="flex items-baseline gap-1.5 font-mono text-xs tabular-nums">
                  <span className="text-muted">Inicio {bankStart}%</span>
                  <span className="text-muted">→</span>
                  <span className={`font-bold ${bankTextColor}`}>Ahora {bankNow}%</span>
                </div>
              ) : (
                <span className="text-xs text-muted">Sin datos de recuperación</span>
              )}
            </div>
            <div
              className="relative mt-3 h-2.5 w-full overflow-hidden rounded-full bg-surface2"
              role="progressbar"
              aria-label="Energy Bank actual"
              aria-valuenow={bankNow ?? 0}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              {bankStart != null && (
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-fg/15"
                  style={{ width: `${Math.min(100, Math.max(0, bankStart))}%` }}
                />
              )}
              {bankNow != null && (
                <div
                  className={`relative h-full rounded-full transition-all duration-500 ${bankBarColor}`}
                  style={{ width: `${Math.min(100, Math.max(0, bankNow))}%` }}
                />
              )}
            </div>
            <p className="mt-2.5 text-xs text-muted">
              {bankStart != null && bankNow != null
                ? "Arranca con tu Recuperación matutina y baja conforme acumulas Strain durante el día."
                : "Registra tu sueño o sincroniza Fitbit para calcular tu reserva diaria de energía."}
            </p>
          </Card>
        </div>
</Expandable>
{/* Banner de alerta biométrica (biometrics_off) */}
        {recovery?.alert === "biometrics_off" && (
          <div role="alert" className="c4 wide-m rounded-[22px] border border-warn/30 bg-warn/12 p-4 text-sm">
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-warn" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-warn">
                  Señales biométricas fuera de rango{recovery.penalty > 0 ? ` (−${recovery.penalty} pts)` : ""}
                </div>
                {Array.isArray(recovery.alertReasons) && recovery.alertReasons.length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-xs text-fg/90">
                    {recovery.alertReasons.map((reason) => (
                      <li key={reason}>· {reason}</li>
                    ))}
                  </ul>
                )}
                <p className="mt-1 text-xs text-muted">
                  Conviene bajar la carga hoy (meta de Strain {strainTarget.min}–{strainTarget.max}%), hidratarte bien y priorizar el sueño.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Aviso discreto si aún no hay vitals sincronizados */}
        {!hasBiometrics && (
          <div className="c4 wide-m flex items-start gap-2.5 rounded-2xl border border-line bg-surface3 px-4 py-3 text-xs text-muted">
            <Info size={15} className="mt-0.5 shrink-0 text-cool" />
            <p className="min-w-0 leading-relaxed">
              La Recuperación está en modo <strong className="font-semibold text-fg">Estimada</strong> (sueño y carga reciente). Cuando actualices los scripts en <span className="font-mono text-fg/90">espaldera-data</span> y ejecutes <span className="font-mono text-fg/90">--solo-fitbit</span>, pasará automáticamente a biométrica real (HRV, RHR, SpO₂, FR y temperatura).
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
