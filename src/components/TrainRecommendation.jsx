import { Sparkles, Check, ChevronRight, BatteryLow } from "lucide-react";
import { routineById } from "../data/program.js";
import { resolveVariantId } from "../lib/routines.js";
import { Card, CardHeader, Chip, StatusDot, btnCls } from "./ui.jsx";

const TONE = { recovered: "good", fatigued: "accent", depleted: "warn" };

/**
 * Tarjeta «Recomendado hoy» de Entreno. La lógica vive en metrics.recommendTraining();
 * aquí solo se pinta y se ofrece cambiar a la rutina sugerida.
 */
export function TrainRecommendation({ rec, rid, plannedRid, routineVariants, runLevel, onPick }) {
  if (!rec) return null;
  if (rec.kind === "done") {
    return (
      <Card className="py-3.5" source="Shift">
        <div className="flex items-center gap-2 text-sm">
          <Check size={16} className="shrink-0 text-good" />
          <p className="min-w-0 text-muted"><span className="font-semibold text-fg">Ya entrenaste hoy.</span> Mañana te sugiero según cómo amanezcan tus músculos.</p>
        </div>
      </Card>
    );
  }
  const routine = routineById(rec.rid, runLevel, resolveVariantId(rec.rid, routineVariants));
  const selected = rec.rid === rid;
  const isLow = rec.kind === "low";
  return (
    <Card glow={isLow ? "cool" : "good"} source="Shift">
      <CardHeader
        title="Recomendado hoy"
        right={!isLow && rec.readiness != null
          ? <Chip tone={rec.readiness >= 75 ? "good" : "accent"}>{rec.readiness} % listos</Chip>
          : isLow
            ? <Chip tone="cool">Suave</Chip>
            : null}
      />
      <div className={`inline-flex items-center gap-1.5 text-xs font-medium ${isLow ? "text-cool" : "text-good"}`}>
        {isLow ? <BatteryLow size={14} /> : <Sparkles size={14} />}
        {plannedRid && plannedRid !== rec.rid ? <span className="font-normal text-faint">Tu plan decía {routineById(plannedRid).short}</span> : <span>{isLow ? "Sesión recomendada" : "Según frescura muscular"}</span>}
      </div>
      <div className="mt-1 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[20px] font-bold leading-tight tracking-tight">{routine.short} · {routine.name}</h2>
          <p className="mt-1 text-sm leading-snug text-muted">{rec.reason}</p>
        </div>
      </div>
      {rec.fresh.length > 0 && !isLow && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {rec.fresh.map((g) => <StatusDot key={g.group} tone={TONE[g.status]}>{g.label} {g.pct}%</StatusDot>)}
        </div>
      )}
      {selected ? (
        <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-good"><Check size={15} />Es la que tienes abierta</p>
      ) : (
        <button type="button" onClick={() => onPick(rec.rid)} className={btnCls(isLow ? "soft-cool" : "ghost", "mt-3 w-full")}>
          Abrir {routine.short}<ChevronRight size={16} />
        </button>
      )}
    </Card>
  );
}
