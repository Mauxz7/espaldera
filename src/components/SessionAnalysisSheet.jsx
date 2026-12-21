import { useMemo } from "react";
import { Activity, Info, Link2 } from "lucide-react";
import { analyzeSession } from "../lib/sessionAnalysis.js";
import { fmtInt } from "../lib/dates.js";
import { SheetDialog } from "./SheetDialog.jsx";
import { Card, CardHeader, Chip, StatusDot, btnCls } from "./ui.jsx";
import { WorkoutIcon, workoutKindTone } from "./WorkoutIcon.jsx";

function MetricTile({ label, value, unit = "", accentClass = "text-fg" }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-surface3 p-3">
      <div className="text-[11px] font-medium text-muted">{label}</div>
      <div className={`mt-1 flex items-baseline gap-1 ${accentClass}`}>
        <span className="num-big text-[26px] leading-none">{value}</span>
        {unit && <span className="text-xs font-medium text-muted">{unit}</span>}
      </div>
    </div>
  );
}

/**
 * Hoja modal «Análisis de sesión» para un entreno de Fitbit.
 * Muestra métricas reales, reparto de zonas de FC, veredicto Plan 10K (si aplica)
 * y una nota honesta sobre la ausencia de curva minuto a minuto.
 */
export function SessionAnalysisSheet({
  workout,
  workouts = [],
  runSymptoms = {},
  log = null,
  bevelHistory = null,
  today,
  onOpenLink = null,
  onClose,
}) {
  const analysis = useMemo(
    () => analyzeSession(workout, { workouts, runSymptoms, today, log, bevelHistory }),
    [workout, workouts, runSymptoms, today, log, bevelHistory],
  );

  if (!analysis) return null;

  const tone = workoutKindTone(analysis.workout);
  const HeaderIcon = ({ size = 13, ...props }) => (
    <WorkoutIcon workout={analysis.workout} size={size} {...props} />
  );

  const metrics = [
    {
      label: "Duración",
      value: analysis.durationMin != null ? fmtInt(analysis.durationMin) : "—",
      unit: analysis.durationMin != null ? "min" : "",
    },
  ];
  if (analysis.km != null) {
    metrics.push({
      label: "Distancia",
      value: analysis.km.toFixed(2).replace(".", ","),
      unit: "km",
      accentClass: "text-run",
    });
  }
  if (analysis.paceLabel) {
    metrics.push({
      label: "Ritmo medio",
      value: analysis.paceLabel.replace(" min/km", ""),
      unit: "min/km",
      accentClass: "text-run",
    });
  }
  metrics.push({
    label: "FC media",
    value: analysis.avgHr != null ? `${analysis.avgHr}` : "—",
    unit: analysis.avgHr != null ? "lpm" : "",
    accentClass: analysis.avgHr != null ? "text-hr" : "text-fg",
  });
  metrics.push({
    label: "Calorías",
    value: analysis.kcal != null ? fmtInt(analysis.kcal) : "—",
    unit: analysis.kcal != null ? "kcal" : "",
    accentClass: analysis.kcal != null ? "text-bike" : "text-fg",
  });
  if (analysis.strainPct != null) {
    metrics.push({
      label: "Strain",
      value: `${analysis.strainPct}`,
      unit: "%",
      accentClass: "text-strain",
    });
  } else if (analysis.azm != null) {
    metrics.push({
      label: "Zona activa",
      value: `${analysis.azm}`,
      unit: "AZM",
      accentClass: "text-accent",
    });
  }

  const footer = (
    <div className="flex flex-wrap items-center gap-2">
      {onOpenLink && (
        <button
          type="button"
          onClick={() => {
            const cb = onOpenLink;
            onClose?.();
            cb();
          }}
          className={btnCls("ghost", "min-h-[44px] flex-1 px-4 text-sm")}
        >
          <Link2 size={15} aria-hidden="true" />
          Cambiar asociación
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        className={btnCls("primary", `min-h-[44px] px-5 text-sm ${onOpenLink ? "" : "w-full"}`)}
      >
        Cerrar
      </button>
    </div>
  );

  const verdict = analysis.runCoachVerdict;

  return (
    <SheetDialog
      wide
      eyebrow="Análisis de sesión"
      icon={analysis.workout ? HeaderIcon : Activity}
      accent={tone.textCls}
      title={analysis.workout.type}
      subtitle={analysis.headline.accent}
      footer={footer}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {metrics.map((m) => (
            <MetricTile
              key={m.label}
              label={m.label}
              value={m.value}
              unit={m.unit}
              accentClass={m.accentClass}
            />
          ))}
        </div>

        <Card className="min-w-0" source="Google Health · zonas de FC">
          <div className="space-y-3">
            <CardHeader
              title="Tiempo en zonas"
              className="!mb-0"
              right={(
                <Chip tone={analysis.hasZones ? "plain" : "muted"}>
                  {analysis.hasZones ? `${Math.round(analysis.zonesTotalMin)} min` : "Sin zonas"}
                </Chip>
              )}
            />
            {analysis.hasZones ? (
              <>
                <div
                  className="flex h-4 w-full overflow-hidden rounded-full bg-surface2"
                  role="img"
                  aria-label={`Distribución por zonas: ${analysis.zoneRows.map((z) => `${z.label} ${z.min} min`).join(", ")}`}
                >
                  {analysis.zoneRows.map((z) => (
                    z.min > 0 ? (
                      <div
                        key={z.key}
                        style={{ flexGrow: z.min, background: z.color }}
                        title={`${z.label}: ${z.min} min (${z.pct}%)`}
                      />
                    ) : null
                  ))}
                </div>
                <div className="space-y-2">
                  {analysis.zoneRows.map((z) => (
                    <div key={z.key} className="hrow">
                      <span className="truncate text-muted">{z.label}</span>
                      <div className="hrow-track" aria-hidden="true">
                        <div className="hrow-fill" style={{ width: `${z.relPct}%`, background: z.color }} />
                      </div>
                      <b className="text-right font-mono text-xs font-semibold tabular-nums text-fg">
                        {Math.round(z.min)} min ({z.pct}%)
                      </b>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-sm text-muted">
                Este entreno no trae desglose por zonas de frecuencia cardiaca.
              </p>
            )}
          </div>
        </Card>

        {verdict && (
          <Card className="min-w-0" source="Shift · Plan 10K">
            <div className="space-y-2.5">
              <CardHeader
                title={`Plan 10K · escalón ${verdict.step}`}
                className="!mb-0"
                right={<StatusDot tone={verdict.tone}>{verdict.label}</StatusDot>}
              />
              <p className="text-sm leading-relaxed text-fg">{verdict.reason}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <span>Carrera {verdict.kind === "long" ? "larga" : "base"}</span>
                <span className="text-faint">·</span>
                <span className="tabular-nums">Meta {verdict.plannedMin} min</span>
                <span className="text-faint">·</span>
                <span className="tabular-nums">Próximo paso: escalón {verdict.nextStep}</span>
              </div>
            </div>
          </Card>
        )}

        <Card className="min-w-0" source="Google Health">
          <div className="flex items-start gap-2.5">
            <Info size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
            <p className="text-xs leading-relaxed text-muted">{analysis.honestNote}</p>
          </div>
        </Card>
      </div>
    </SheetDialog>
  );
}
