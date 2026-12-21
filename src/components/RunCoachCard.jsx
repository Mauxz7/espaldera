import { HeartPulse, Droplets, AlertTriangle, ChevronRight } from "lucide-react";
import { Card, CardHeader, Chip, StatusDot, ProgressBar } from "./ui.jsx";
import { MAX_RUN_STEP, HR_TARGET, HR_CAP, GOAL_KM, runPrescription } from "../lib/runCoach.js";

const VERDICT = {
  green: { tone: "good", label: "Sube" },
  yellow: { tone: "warn", label: "Repite" },
  nohr: { tone: "muted", label: "Sin FC" },
  red: { tone: "bad", label: "Baja" },
};

const fmtDay = (k) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short" });
};

/**
 * Plan 10K: la carrera que toca (por tiempo), el veredicto de la última según la FC que
 * sincronizó Google Health, los electrolitos y el botón para marcar síntomas.
 */
export function RunCoachCard({ coach, symptoms, onToggleSymptoms, onInspectRun = null }) {
  if (!coach) return null;
  const { next, last, step, history, bestKm, reached10k, electrolytes, idle } = coach;
  const goalLong = runPrescription(MAX_RUN_STEP, "long").totalMin;
  const recent = history.slice(-4).reverse();
  const lastMarked = last ? Boolean(symptoms && symptoms[last.date]) : false;

  return (
    <Card glow="cool" className="h-full min-w-0" source="Google Health + Shift">
      <CardHeader
        title={`Plan 10K · escalón ${step} de ${MAX_RUN_STEP}`}
        right={<Chip tone="run">{next.kind === "long" ? "Larga" : "Base"} · {next.totalMin} min</Chip>}
      />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight">
            {next.kind === "long" ? "Larga" : "Base"}: {next.totalMin} min de trote
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {next.runBlock ? `${next.blocks} × (${next.runBlock} min trote + 1 min caminando)` : "Continuo, caminando solo si el pulso sube"}
            {" "}+ {next.warmupMin} min de entrada y {next.cooldownMin} de salida
          </p>
        </div>
        <HeartPulse size={20} className="mt-1 shrink-0 text-run" aria-hidden="true" />
      </div>

      <div className="mt-3 rounded-2xl bg-surface3 p-3 text-sm">
        <div className="font-medium">Meta de pulso: promedio ≈ {HR_TARGET} ppm, sin pasar de {HR_CAP}</div>
        <p className="mt-0.5 text-[13px] text-muted">
          Tu Fitbit no lo muestra en vivo: corre al ritmo en que puedes hablar en frases completas. Al sincronizar, la app revisa tu promedio y los minutos en zona pico y decide el siguiente paso.
        </p>
      </div>

      {idle && (
        <p className="mt-2 text-[13px] text-warn">Pasaron 2 semanas o más sin correr: bajamos un escalón para volver con calma.</p>
      )}

      {last && (
        <div className="mt-3">
          <div className="mb-1.5 text-[13px] font-medium text-muted">Últimas carreras</div>
          <ul className="space-y-1">
            {recent.map((h) => {
              const v = VERDICT[h.verdict] || VERDICT.nohr;
              const inner = (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate">
                      <span className="font-medium capitalize">{fmtDay(h.date)}</span>
                      <span className="text-muted"> · {h.kind === "long" ? "larga" : "base"} · {h.min} min{h.km ? ` · ${h.km} km` : ""}</span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1">
                      <StatusDot tone={v.tone}>{v.label}</StatusDot>
                      {onInspectRun && <ChevronRight size={14} className="text-muted" aria-hidden="true" />}
                    </span>
                  </div>
                  <p className="text-[12px] text-faint">{h.reason}</p>
                </>
              );
              return (
                <li key={h.date} className="text-sm">
                  {onInspectRun ? (
                    <button
                      type="button"
                      onClick={() => onInspectRun(h.date)}
                      className="-mx-2 w-[calc(100%+1rem)] rounded-xl px-2 py-2 text-left transition hover:bg-surface2"
                    >
                      {inner}
                    </button>
                  ) : (
                    <div className="py-1">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => onToggleSymptoms(last.date)}
            aria-pressed={lastMarked}
            className={`mt-2.5 inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors ${lastMarked ? "bg-bad/12 text-bad ring-1 ring-inset ring-bad/40" : "bg-surface2 text-muted hover:bg-line hover:text-fg"}`}
          >
            <AlertTriangle size={14} />
            {lastMarked ? "Marcado: mareo o falta de aire" : "Sentí mareo o falta de aire en la última"}
          </button>
        </div>
      )}

      <div className="mt-4">
        <div className="mb-1 flex items-baseline justify-between text-[13px]">
          <span className="font-medium text-muted">Hacia los 10 km</span>
          <span className="font-mono tabular-nums text-muted">{reached10k ? "¡10 km logrados!" : `mejor: ${bestKm || 0} de ${GOAL_KM} km`}</span>
        </div>
        <ProgressBar value={Math.min(1, next.kind === "long" ? next.totalMin / goalLong : runPrescription(step, "long").totalMin / goalLong)} />
        <p className="mt-1 text-[11px] text-faint">La larga sube 5 min por escalón hasta {goalLong} min continuos (≈ 10 km a ritmo cómodo). Dos carreras verdes seguidas = sube un escalón.</p>
      </div>

      <div className="mt-4 border-t border-line pt-3">
        <div className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-run"><Droplets size={14} />Electrolitos</div>
        <ul className="space-y-1 text-[13px] text-muted">
          {electrolytes.map((t) => <li key={t}>{t}</li>)}
        </ul>
        <p className="mt-2 text-[11px] text-faint">Los umbrales de {HR_TARGET}/{HR_CAP} ppm son una estimación: confírmalos con tu cardiólogo.</p>
      </div>
    </Card>
  );
}
