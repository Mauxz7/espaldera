import { KeyRound } from "lucide-react";
import { Card, CardHeader, Chip } from "./ui.jsx";

/**
 * Vista Ajustes → Fuentes: estado de sincronización en solo lectura de cada fuente ya guardada.
 */
export function SourcesTab({ status }) {
  const sources = Array.isArray(status?.sources) ? status.sources : [];

  return (
    <div className="bento-grid">
      {sources.map((s, idx) => {
        const spanCls = sources.length === 3 && idx === 2 ? "c4" : "c2";
        return (
          <div key={s.id} className={`${spanCls} min-w-0`}>
            <Card className="h-full min-w-0" source={s.footerSource}>
              <div className="space-y-2">
                <CardHeader
                  title={s.name}
                  className="!mb-0"
                  right={<Chip tone={s.tone}>{s.pill}</Chip>}
                />
                {s.big != null ? (
                  <div className="big text-[38px] text-fg">
                    {s.big}
                    {s.unit && (
                      <small className="ml-1 text-[15px] font-medium tracking-normal text-muted">
                        {s.unit}
                      </small>
                    )}
                  </div>
                ) : (
                  <div className="big text-[28px] text-muted">—</div>
                )}
                <div className="text-sm font-medium text-fg/90">{s.description}</div>
                <p className="text-xs leading-relaxed text-muted">{s.detail}</p>
              </div>
            </Card>
          </div>
        );
      })}

      <div className="c4 min-w-0">
        <Card className="min-w-0" source="Shift · recordatorio">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">
              <KeyRound size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <div className="text-sm font-semibold text-fg">{status.reminder}</div>
              <p className="text-xs leading-relaxed text-muted">
                Esta pantalla solo lee los datos que la app ya tiene guardados en este dispositivo; no hace llamadas nuevas a servicios externos.
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
