import { useMemo } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { dayTotals, nutritionTargets } from "../lib/nutrition.js";
import { fmtInt } from "../lib/dates.js";
import { Card, SectionTitle, btnCls } from "./ui.jsx";

function CompactBar({ label, value, target, unit, barClass }) {
  const pct = target > 0 ? Math.max(0, Math.min(100, Math.round((value / target) * 100))) : 0;
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-muted">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-fg">
          {fmtInt(value)} <span className="font-normal text-muted">/ {fmtInt(target)} {unit}</span>
        </span>
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-surface2"
        role="progressbar"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={target}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${barClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/**
 * Tarjeta compacta «Nutrición de hoy» para la pestaña Inicio.
 */
export function NutritionHomeCard({
  meals = {},
  health = [],
  nutritionPrefs = {},
  todayKey,
  onOpenMealSheet,
  onOpenNutrition,
}) {
  const targets = useMemo(
    () => nutritionTargets({ health, prefs: nutritionPrefs }),
    [health, nutritionPrefs],
  );
  const today = useMemo(() => dayTotals(meals, todayKey), [meals, todayKey]);

  const protOnGoal = targets.proteinG > 0 && today.protein >= targets.proteinG * 0.9;
  const kcalHigh = targets.kcal > 0 && today.kcal > targets.kcal * 1.15;

  return (
    <div>
      <SectionTitle
        aside={onOpenNutrition ? (
          <button
            type="button"
            onClick={onOpenNutrition}
            className="inline-flex items-center gap-0.5 text-sm font-medium text-muted transition hover:text-fg"
          >
            Ver más
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        ) : null}
      >
        Nutrición de hoy
      </SectionTitle>
      <Card className="min-w-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="min-w-0 flex-1 space-y-2.5">
            <CompactBar
              label="Proteína"
              value={today.protein}
              target={targets.proteinG}
              unit="g"
              barClass={protOnGoal ? "bg-good" : "bg-accent"}
            />
            <CompactBar
              label="Calorías"
              value={today.kcal}
              target={targets.kcal}
              unit="kcal"
              barClass={kcalHigh ? "bg-warn" : "bg-cool"}
            />
          </div>
          <button
            type="button"
            onClick={onOpenMealSheet}
            className={btnCls("primary", "min-h-[44px] w-full shrink-0 px-4 text-sm sm:w-auto")}
          >
            <Plus size={17} aria-hidden="true" />
            Comida
          </button>
        </div>
      </Card>
    </div>
  );
}
