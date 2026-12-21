import { Watch, Check, RotateCcw } from "lucide-react";
import { KIND_LABELS } from "../lib/workouts.js";
import { TAG } from "../lib/planner.js";
import { SheetDialog } from "./SheetDialog.jsx";
import { btnCls } from "./ui.jsx";

const LINK_OPTIONS = [
  {
    value: "d3",
    tag: TAG.d3,
    label: "Cardio / Running (d3)",
    sub: "Cuenta para tu meta semanal de cardio",
  },
  {
    value: "d1",
    tag: TAG.d1,
    label: "Empuje (d1)",
    sub: "Cubre tu sesión de empuje de esta semana",
  },
  {
    value: "d5",
    tag: TAG.d5,
    label: "Tracción (d5)",
    sub: "Cubre tu sesión de tracción de esta semana",
  },
  {
    value: "d2",
    tag: TAG.d2,
    label: "Pierna & Core (d2)",
    sub: "Cubre tu sesión de pierna de esta semana",
  },
  {
    value: "d4",
    tag: TAG.d4,
    label: "Torso (d4)",
    sub: "Cubre tu sesión de torso de esta semana",
  },
  {
    value: "none",
    tag: null,
    label: "Solo actividad extra (no sustituye rutina)",
    sub: "Suma minutos y fatiga sin ocupar un día del plan",
  },
];

/**
 * Hoja modal de 1 toque para asociar o desvincular un entreno de Fitbit con un slot semanal.
 */
export function WorkoutLinkSheet({
  workout,
  resolvedSlot = null,
  linkSource = "none",
  manualLink = null,
  dayLabel = "",
  onSelect,
  onResetAuto,
  onClose,
}) {
  if (!workout) return null;

  const activeValue = manualLink === "none"
    ? "none"
    : resolvedSlot || (manualLink || "none");
  const isNonRun = workout.kind !== "run";
  const subtitleParts = [
    dayLabel || null,
    workout.min > 0 ? `${workout.min} min` : null,
    KIND_LABELS[workout.kind] || "Entreno",
  ].filter(Boolean);

  const handlePick = (val) => {
    onSelect?.(workout.id, val);
    onClose?.();
  };

  const handleReset = () => {
    onResetAuto?.(workout.id);
    onClose?.();
  };

  const footer = (
    <div className="flex flex-wrap items-center gap-2">
      {manualLink ? (
        <button
          type="button"
          onClick={handleReset}
          className={btnCls("ghost", "min-h-[44px] flex-1 px-3 text-xs")}
        >
          <RotateCcw size={15} aria-hidden="true" />
          Volver a automático
        </button>
      ) : null}
      <button
        type="button"
        onClick={onClose}
        className={btnCls("ghost", `min-h-[44px] px-4 text-sm ${manualLink ? "" : "w-full"}`)}
      >
        Cerrar
      </button>
    </div>
  );

  return (
    <SheetDialog
      eyebrow="Asociar entreno"
      icon={Watch}
      accent="text-good"
      title={workout.type || "Entreno"}
      subtitle={subtitleParts.join(" · ")}
      footer={footer}
      onClose={onClose}
    >
      <div className="space-y-3">
        <div className="space-y-2" role="group" aria-label="Elegir qué cubre este entreno">
          {LINK_OPTIONS.map((opt) => {
            const active = activeValue === opt.value;
            const statusText = active
              ? linkSource === "manual" || manualLink === opt.value
                ? "Manual"
                : linkSource === "auto"
                  ? "Auto"
                  : null
              : null;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => handlePick(opt.value)}
                aria-pressed={active}
                className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left transition active:scale-[0.99] ${
                  active
                    ? "bg-accent/15 ring-1 ring-inset ring-accent/55"
                    : "bg-white/[0.05] hover:bg-white/[0.09]"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {opt.tag && (
                      <span className="inline-flex rounded-md bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent">
                        {opt.tag}
                      </span>
                    )}
                    <span className={`text-sm font-semibold ${active ? "text-fg" : "text-fg/95"}`}>
                      {opt.label}
                    </span>
                    {statusText && (
                      <span className="rounded-full bg-good/15 px-2 py-0.5 text-[10px] font-semibold text-good">
                        {statusText}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">{opt.sub}</div>
                </div>
                {active && (
                  <Check size={17} className="shrink-0 text-accent" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        {isNonRun && (
          <p
            className={`rounded-2xl px-3.5 py-2.5 text-xs leading-snug ${
              activeValue === "d3"
                ? "bg-good/12 text-good"
                : "bg-white/[0.05] text-muted"
            }`}
          >
            Cuenta para tu meta semanal de Cardio sin subir tu nivel de running.
          </p>
        )}
      </div>
    </SheetDialog>
  );
}
