import { Info } from "lucide-react";

/**
 * Caja compacta de guía para ventanas emergentes de Salud:
 * explica en lenguaje claro qué mide una métrica y por qué importa seguirla.
 */
export function MetricGuideBox({ guide, title = "¿Qué mide y por qué importa?" }) {
  if (!guide || (!guide.what && !guide.why)) return null;
  return (
    <section className="rounded-2xl border border-white/[0.06] bg-white/[0.04] px-3.5 py-3 text-xs leading-relaxed">
      <div className="flex items-start gap-2">
        <Info size={14} className="mt-0.5 shrink-0 text-cool" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="font-semibold text-fg/95">{title}</div>
          {guide.what && <p className="text-muted">{guide.what}</p>}
          {guide.why && (
            <p className="text-fg/85">
              <span className="font-semibold text-cool">Por qué importa: </span>
              {guide.why}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
