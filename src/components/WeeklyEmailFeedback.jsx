import { Check, AlertTriangle, Info, ExternalLink, X } from "lucide-react";
import { hhmm } from "../lib/dates.js";

const WEEK_LABELS = {
  anterior: "Semana anterior",
  actual: "Semana actual",
};

// Bloque compartido de estado, confirmación y avisos para el envío del resumen semanal por correo.
export function WeeklyEmailFeedback({
  weeklyEmail = null,
  onDismiss = null,
  onOpenSettings = null,
  showOpenSettings = true,
}) {
  if (!weeklyEmail) return null;

  const sending = Boolean(weeklyEmail.sending);
  const weekLabel = WEEK_LABELS[weeklyEmail.semana] || "Semana anterior";

  if (sending) {
    const label = weeklyEmail.statusText || "Enviando…";
    return (
      <div role="status" aria-live="polite" className="mt-2.5 text-xs text-muted">
        <span className="sr-only">{label}</span>
        <span>
          {weeklyEmail.stage === "waiting"
            ? "GitHub Actions está generando y enviando tu correo…"
            : "Disparando el envío en GitHub Actions…"}
        </span>
      </div>
    );
  }

  if (weeklyEmail.error) {
    const { code, message, runUrl } = weeklyEmail.error;
    const needsSettings = code === "forbidden" || code === "unauthorized" || code === "no_config";
    return (
      <div role="alert" className="mt-3 rounded-2xl border border-warn/30 bg-warn/10 px-3.5 py-3 text-xs">
        <div className="flex items-start gap-2.5">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="leading-relaxed text-fg/95">{message}</p>
            {(needsSettings && showOpenSettings && onOpenSettings) || runUrl ? (
              <div className="flex flex-wrap items-center gap-2">
                {needsSettings && showOpenSettings && onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="rounded-lg bg-warn/20 px-2.5 py-1 text-[11px] font-semibold text-warn transition hover:bg-warn/30"
                  >
                    Abrir Ajustes
                  </button>
                )}
                {runUrl && (
                  <a
                    href={runUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-fg/90 hover:bg-white/[0.14]"
                  >
                    <ExternalLink size={11} />Ver corrida en GitHub
                  </a>
                )}
              </div>
            ) : null}
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Cerrar aviso"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-white/[0.08] hover:text-fg"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>
    );
  }

  if (weeklyEmail.notice) {
    return (
      <div role="status" aria-live="polite" className="mt-3 flex items-start gap-2.5 rounded-2xl bg-white/[0.05] px-3.5 py-3 text-xs text-muted">
        <Info size={15} className="mt-0.5 shrink-0 text-cool" />
        <p className="min-w-0 flex-1 leading-relaxed text-fg/90">{weeklyEmail.notice.message}</p>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Cerrar aviso"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-white/[0.08] hover:text-fg"
          >
            <X size={14} />
          </button>
        )}
      </div>
    );
  }

  if (weeklyEmail.stage === "sent") {
    return (
      <div role="status" aria-live="polite" className="mt-3 rounded-2xl border border-good/30 bg-good/10 px-3.5 py-2.5 text-xs">
        <div className="flex items-start gap-2.5">
          <Check size={15} className="mt-0.5 shrink-0 text-good" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="font-semibold text-good">Enviado a tu correo ✓</div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
              <span>{weekLabel}{weeklyEmail.sentAt ? ` · ${hhmm(new Date(weeklyEmail.sentAt))}` : ""}</span>
              {weeklyEmail.runUrl && (
                <a
                  href={weeklyEmail.runUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-fg/85 hover:text-accent"
                >
                  <ExternalLink size={11} />Ver corrida
                </a>
              )}
            </div>
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Cerrar confirmación"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-white/[0.08] hover:text-fg"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>
    );
  }

  return null;
}
