import { useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, FlaskConical, Minus, Plus, Search, Utensils, X } from "lucide-react";
import { FOOD_GROUPS, HAND_PORTION_GUIDE } from "../data/foods.js";
import {
  buildFoodCatalog,
  dayTotals,
  filterFoods,
  formatPortion,
  getFavoriteFoods,
  normalizePortion,
  PORTION_STEP,
} from "../lib/nutrition.js";
import { fmtInt } from "../lib/dates.js";
import { SheetDialog } from "./SheetDialog.jsx";
import { Chip, btnCls } from "./ui.jsx";

const EMPTY_FORM = {
  name: "",
  portion: "",
  kcal: "",
  protein: "",
  group: "plato",
};

function validateFoodField(field, value) {
  if (field === "name") {
    return String(value || "").trim() ? "" : "Escribe el nombre del alimento.";
  }
  if (field === "portion") {
    return String(value || "").trim() ? "" : "Indica la porción (ej. 1 plato o 1 taza).";
  }
  if (field === "kcal") {
    const raw = String(value ?? "").trim();
    const num = raw === "" ? NaN : Number(raw.replace(",", "."));
    return Number.isFinite(num) && num >= 0 && num <= 5000 ? "" : "Ingresa calorías entre 0 y 5000.";
  }
  if (field === "protein") {
    const raw = String(value ?? "").trim();
    const num = raw === "" ? NaN : Number(raw.replace(",", "."));
    return Number.isFinite(num) && num >= 0 && num <= 300 ? "" : "Ingresa proteína entre 0 y 300 g.";
  }
  return "";
}

/**
 * Hoja modal para anotar varias comidas seguidas con porciones de ½,
 * marcar creatina vía el hábito o_creatine o crear alimentos propios.
 */
export function MealLogSheet({
  meals = {},
  customFoods = [],
  todayKey,
  targets = null,
  creatineDone = false,
  onLogFood,
  onCreateFood,
  onToggleCreatine,
  onClose,
}) {
  const [mode, setMode] = useState("pick"); // "pick" | "create"
  const [query, setQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [selectedFood, setSelectedFood] = useState(null);
  const [portions, setPortions] = useState(1);
  const [sessionCount, setSessionCount] = useState(0);
  const [statusMsg, setStatusMsg] = useState("");

  // Estado del formulario «Crear alimento»
  const [form, setForm] = useState(EMPTY_FORM);
  const [touched, setTouched] = useState({});
  const [errors, setErrors] = useState({});

  const searchId = useId();
  const nameId = useId();
  const portionId = useId();
  const kcalId = useId();
  const proteinId = useId();
  const nameErrId = useId();
  const portionErrId = useId();
  const kcalErrId = useId();
  const proteinErrId = useId();

  const nameRef = useRef(null);
  const portionRef = useRef(null);
  const kcalRef = useRef(null);
  const proteinRef = useRef(null);

  const catalog = useMemo(() => buildFoodCatalog(customFoods), [customFoods]);
  const favorites = useMemo(() => getFavoriteFoods(meals, catalog, { limit: 8 }), [meals, catalog]);
  const filtered = useMemo(
    () => filterFoods(catalog, { query, group: groupFilter }),
    [catalog, query, groupFilter],
  );
  const today = useMemo(() => dayTotals(meals, todayKey), [meals, todayKey]);

  const subtitle = targets
    ? `Hoy: ${today.protein}/${targets.proteinG} g prot · ${fmtInt(today.kcal)}/${fmtInt(targets.kcal)} kcal`
    : `Hoy: ${today.protein} g prot · ${fmtInt(today.kcal)} kcal`;

  const selectFood = (food) => {
    setSelectedFood(food);
    setPortions(1);
    setStatusMsg("");
  };

  const adjustPortions = (delta) => {
    setPortions((cur) => normalizePortion(cur + delta));
  };

  const handleAddSelected = () => {
    if (!selectedFood || selectedFood.id === "creatina") return;
    const p = normalizePortion(portions);
    onLogFood?.(selectedFood, p);
    const kcal = Math.round((Number(selectedFood.kcal) || 0) * p);
    const protein = Math.round((Number(selectedFood.protein) || 0) * p);
    setSessionCount((c) => c + 1);
    setStatusMsg(`Agregado: ${formatPortion(p)} × ${selectedFood.name} (${protein} g · ${kcal} kcal)`);
    setSelectedFood(null);
    setPortions(1);
  };

  const handleCreatineFromSheet = () => {
    const nextDone = !creatineDone;
    onToggleCreatine?.();
    setStatusMsg(nextDone ? "Creatina marcada en tus hábitos de hoy." : "Creatina desmarcada en tus hábitos de hoy.");
    setSelectedFood(null);
  };

  const openCreateMode = (prefillName = "") => {
    setForm({
      ...EMPTY_FORM,
      name: prefillName,
      group: groupFilter !== "all" ? groupFilter : "plato",
    });
    setTouched({});
    setErrors({});
    setMode("create");
  };

  const handleFieldChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field] && !validateFoodField(field, value)) {
      setErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const handleFieldBlur = (field) => {
    if (!String(form[field] ?? "").trim() && !touched[field]) return;
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({ ...prev, [field]: validateFoodField(field, form[field]) }));
  };

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    const fields = ["name", "portion", "kcal", "protein"];
    const nextErrors = {};
    const nextTouched = {};
    for (const f of fields) {
      nextTouched[f] = true;
      const err = validateFoodField(f, form[f]);
      if (err) nextErrors[f] = err;
    }
    setTouched(nextTouched);
    setErrors(nextErrors);

    const refs = { name: nameRef, portion: portionRef, kcal: kcalRef, protein: proteinRef };
    const firstBad = fields.find((f) => nextErrors[f]);
    if (firstBad) {
      refs[firstBad]?.current?.focus();
      return;
    }

    const res = onCreateFood?.({
      name: form.name,
      portion: form.portion,
      kcal: form.kcal,
      protein: form.protein,
      group: form.group,
    });
    if (!res || res.error) {
      const targetField = res?.field || "name";
      setErrors((prev) => ({ ...prev, [targetField]: res?.error || "No se pudo guardar el alimento." }));
      setTouched((prev) => ({ ...prev, [targetField]: true }));
      refs[targetField]?.current?.focus();
      return;
    }

    setMode("pick");
    setQuery("");
    setGroupFilter("all");
    setSelectedFood(res);
    setPortions(1);
    setStatusMsg(`Alimento guardado: ${res.name}. Elige porción y toca Agregar.`);
  };

  const calcKcal = selectedFood ? Math.round((Number(selectedFood.kcal) || 0) * portions) : 0;
  const calcProtein = selectedFood ? Math.round((Number(selectedFood.protein) || 0) * portions) : 0;

  const footer = mode === "pick" ? (
    selectedFood ? (
      selectedFood.id === "creatina" ? (
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[15px] font-semibold text-fg">
                <FlaskConical size={16} className="shrink-0 text-good" aria-hidden="true" />
                <span>{selectedFood.name}</span>
              </div>
              <p className="mt-0.5 text-xs text-muted">
                Se registra en tu hábito diario de creatina para no duplicarlo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedFood(null)}
              aria-label="Cancelar selección"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface2 text-muted hover:bg-line hover:text-fg"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={btnCls("ghost", "min-h-[48px] px-4")}>
              Listo
            </button>
            <button
              type="button"
              onClick={handleCreatineFromSheet}
              className={btnCls(creatineDone ? "soft-good" : "primary", "min-h-[48px] min-w-0 flex-1")}
            >
              <Check size={17} aria-hidden="true" />
              {creatineDone ? "Hecho hoy · Desmarcar" : "Marcar creatina de hoy"}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[15px] font-semibold text-fg">
                {selectedFood.emoji ? `${selectedFood.emoji} ` : ""}{selectedFood.name}
              </div>
              <div className="mt-0.5 text-xs text-muted">
                Porción base: {selectedFood.portion}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedFood(null)}
              aria-label="Cancelar selección"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface2 text-muted hover:bg-line hover:text-fg"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface3 px-3 py-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => adjustPortions(-PORTION_STEP)}
                disabled={portions <= PORTION_STEP}
                aria-label="Restar media porción"
                className="grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-xl bg-surface2 text-fg transition hover:bg-line active:scale-[0.97] disabled:pointer-events-none disabled:opacity-30"
              >
                <Minus size={17} aria-hidden="true" />
              </button>
              <div className="min-w-[4.5rem] text-center">
                <span aria-live="polite" className="block font-mono text-lg font-bold tabular-nums leading-tight text-fg">
                  {formatPortion(portions)}
                </span>
                <span className="block text-[10px] text-muted">{portions === 1 ? "porción" : "porciones"}</span>
              </div>
              <button
                type="button"
                onClick={() => adjustPortions(PORTION_STEP)}
                disabled={portions >= 20}
                aria-label="Sumar media porción"
                className="grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-xl bg-surface2 text-fg transition hover:bg-line active:scale-[0.97] disabled:pointer-events-none disabled:opacity-30"
              >
                <Plus size={17} aria-hidden="true" />
              </button>
            </div>
            <div className="text-right font-mono text-sm tabular-nums">
              <div className="font-bold text-good">{calcProtein} g prot</div>
              <div className="text-xs text-muted">{fmtInt(calcKcal)} kcal</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={btnCls("ghost", "min-h-[48px] px-4")}>
              Listo
            </button>
            <button
              type="button"
              onClick={handleAddSelected}
              className={btnCls("primary", "min-h-[48px] min-w-0 flex-1")}
            >
              <Plus size={18} aria-hidden="true" />
              Agregar
            </button>
          </div>
        </div>
      )
    ) : (
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 text-xs text-muted">
          {sessionCount > 0 ? (
            <span className="font-semibold text-good">
              {sessionCount} {sessionCount === 1 ? "registro agregado" : "registros agregados"}
            </span>
          ) : (
            <span>Toca un alimento para elegir porción</span>
          )}
        </div>
        <button type="button" onClick={onClose} className={btnCls("primary", "min-h-[48px] shrink-0 px-6")}>
          Listo
        </button>
      </div>
    )
  ) : (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setMode("pick")}
        className={btnCls("ghost", "min-h-[48px] px-4")}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Volver
      </button>
      <button
        type="submit"
        form="create-custom-food-form"
        className={btnCls("primary", "min-h-[48px] min-w-0 flex-1")}
      >
        <Check size={18} aria-hidden="true" />
        Guardar alimento
      </button>
    </div>
  );

  return (
    <SheetDialog
      eyebrow="Nutrición"
      icon={Utensils}
      title={mode === "pick" ? "Anotar comida" : "Crear alimento"}
      subtitle={subtitle}
      headerExtra={mode === "pick" ? (
        <button
          type="button"
          onClick={() => openCreateMode("")}
          className="inline-flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-full bg-accent/12 px-3 text-xs font-semibold text-accent transition hover:bg-accent/20"
        >
          <Plus size={14} aria-hidden="true" />
          Crear alimento
        </button>
      ) : null}
      footer={footer}
      onClose={onClose}
    >
      {mode === "pick" ? (
        <div className="space-y-3">
          {statusMsg && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 rounded-2xl bg-good/12 px-3.5 py-2 text-xs font-semibold text-good"
            >
              <Check size={14} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">{statusMsg}</span>
            </div>
          )}

          <search>
            <form onSubmit={(e) => e.preventDefault()} className="relative">
              <label htmlFor={searchId} className="sr-only">Buscar alimento o porción</label>
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input
                id={searchId}
                name="q"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar alimento (pollo, arroz, pizza…)"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
                className="min-h-[48px] w-full rounded-2xl border border-line bg-surface3 pl-10 pr-10 text-base text-fg placeholder:text-muted/60 focus:border-accent focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-surface2 hover:text-fg"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </form>
          </search>

          {!query.trim() && groupFilter === "all" && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted">Favoritos</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Alimentos favoritos">
                {favorites.map((food) => {
                  const active = selectedFood?.id === food.id;
                  return (
                    <button
                      key={food.id}
                      type="button"
                      onClick={() => selectFood(food)}
                      aria-pressed={active}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
                        active
                          ? "bg-accent/18 text-accent ring-1 ring-inset ring-accent/50"
                          : "bg-surface2 text-fg hover:bg-line"
                      }`}
                    >
                      {food.emoji && <span aria-hidden="true">{food.emoji}</span>}
                      <span>{food.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div
            className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1"
            role="group"
            aria-label="Filtrar por grupo de alimentos"
          >
            <button
              type="button"
              onClick={() => setGroupFilter("all")}
              aria-pressed={groupFilter === "all"}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                groupFilter === "all"
                  ? "bg-accent/18 text-accent ring-1 ring-inset ring-accent/45"
                  : "bg-surface2 text-muted hover:text-fg"
              }`}
            >
              Todos
            </button>
            {FOOD_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGroupFilter(g.id)}
                aria-pressed={groupFilter === g.id}
                className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  groupFilter === g.id
                    ? "bg-accent/18 text-accent ring-1 ring-inset ring-accent/45"
                    : "bg-surface2 text-muted hover:text-fg"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-muted">
            <span>{filtered.length} {filtered.length === 1 ? "alimento" : "alimentos"}</span>
            <button
              type="button"
              onClick={() => openCreateMode(query.trim())}
              className="font-semibold text-accent hover:underline"
            >
              + Nuevo alimento
            </button>
          </div>

          {filtered.length > 0 ? (
            <ul className="space-y-1.5">
              {filtered.map((food) => {
                const active = selectedFood?.id === food.id;
                const isCreatine = food.id === "creatina";
                return (
                  <li key={food.id}>
                    <button
                      type="button"
                      onClick={() => selectFood(food)}
                      aria-pressed={active}
                      className={`flex min-h-[54px] w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left transition active:scale-[0.99] ${
                        active
                          ? "bg-accent/12 ring-1 ring-inset ring-accent/55"
                          : "bg-surface3 hover:bg-surface2"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span className="shrink-0 text-lg leading-none" aria-hidden="true">
                          {food.emoji || "🍴"}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-[14px] font-semibold text-fg">{food.name}</span>
                            {food.custom && <Chip tone="cool">Propio</Chip>}
                            {isCreatine && (
                              <Chip tone={creatineDone ? "good" : "muted"}>
                                {creatineDone ? "Hecho hoy" : "Hábito diario"}
                              </Chip>
                            )}
                          </div>
                          <div className="mt-0.5 truncate text-xs text-muted">{food.portion}</div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono text-xs tabular-nums">
                        <div className="font-bold text-good">{food.protein} g</div>
                        <div className="text-muted">{fmtInt(food.kcal)} kcal</div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="rounded-2xl border border-dashed border-line p-5 text-center">
              <p className="text-sm text-muted">No encontramos «{query.trim()}» en la lista.</p>
              <button
                type="button"
                onClick={() => openCreateMode(query.trim())}
                className={btnCls("ghost", "mt-3 w-full text-accent")}
              >
                <Plus size={16} aria-hidden="true" />
                Crear «{query.trim() || "alimento"}»
              </button>
            </div>
          )}

          <details className="rounded-2xl border border-line bg-surface3 px-3.5 py-2.5">
            <summary className="cursor-pointer text-xs font-semibold text-muted">
              Guía rápida de porciones de mano
            </summary>
            <ul className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {HAND_PORTION_GUIDE.map((item) => (
                <li key={item.id} className="flex items-start gap-2 text-xs">
                  <span className="text-base leading-none" aria-hidden="true">{item.emoji}</span>
                  <div>
                    <span className="font-semibold text-fg">{item.hand} = {item.macro}</span>
                    <div className="text-[11px] text-muted">{item.detail}</div>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        </div>
      ) : (
        <form id="create-custom-food-form" onSubmit={handleCreateSubmit} noValidate className="space-y-4">
          <p className="text-xs leading-relaxed text-muted">
            Guarda un alimento o plato que comes seguido con sus valores aproximados por porción.
          </p>

          <div>
            <label htmlFor={nameId} className="mb-1.5 block text-[13px] font-medium text-fg">
              Nombre <span className="text-accent" aria-hidden="true">*</span>
            </label>
            <input
              ref={nameRef}
              id={nameId}
              name="foodName"
              type="text"
              required
              maxLength={60}
              value={form.name}
              onChange={(e) => handleFieldChange("name", e.target.value)}
              onBlur={() => handleFieldBlur("name")}
              placeholder="Ej. Bowl de pollo y quinoa"
              aria-invalid={touched.name && Boolean(errors.name)}
              aria-describedby={touched.name && errors.name ? nameErrId : undefined}
              autoFocus
              className={`min-h-[48px] w-full rounded-2xl border bg-surface3 px-3.5 py-2.5 text-base text-fg placeholder:text-muted/60 focus:outline-none ${
                touched.name && errors.name ? "border-warn focus:border-warn" : "border-line focus:border-accent"
              }`}
            />
            {touched.name && errors.name && (
              <p id={nameErrId} role="alert" className="mt-1.5 text-xs font-medium text-warn">
                {errors.name}
              </p>
            )}
          </div>

          <div>
            <label htmlFor={portionId} className="mb-1.5 block text-[13px] font-medium text-fg">
              Porción <span className="text-accent" aria-hidden="true">*</span>
            </label>
            <input
              ref={portionRef}
              id={portionId}
              name="foodPortion"
              type="text"
              required
              maxLength={60}
              value={form.portion}
              onChange={(e) => handleFieldChange("portion", e.target.value)}
              onBlur={() => handleFieldBlur("portion")}
              placeholder="Ej. 1 plato, 1 taza, 1 puño"
              aria-invalid={touched.portion && Boolean(errors.portion)}
              aria-describedby={touched.portion && errors.portion ? portionErrId : undefined}
              className={`min-h-[48px] w-full rounded-2xl border bg-surface3 px-3.5 py-2.5 text-base text-fg placeholder:text-muted/60 focus:outline-none ${
                touched.portion && errors.portion ? "border-warn focus:border-warn" : "border-line focus:border-accent"
              }`}
            />
            {touched.portion && errors.portion && (
              <p id={portionErrId} role="alert" className="mt-1.5 text-xs font-medium text-warn">
                {errors.portion}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={kcalId} className="mb-1.5 block text-[13px] font-medium text-fg">
                Calorías (kcal) <span className="text-accent" aria-hidden="true">*</span>
              </label>
              <input
                ref={kcalRef}
                id={kcalId}
                name="foodKcal"
                type="number"
                inputMode="numeric"
                min="0"
                max="5000"
                required
                value={form.kcal}
                onChange={(e) => handleFieldChange("kcal", e.target.value)}
                onBlur={() => handleFieldBlur("kcal")}
                placeholder="Ej. 450"
                aria-invalid={touched.kcal && Boolean(errors.kcal)}
                aria-describedby={touched.kcal && errors.kcal ? kcalErrId : undefined}
                className={`min-h-[48px] w-full rounded-2xl border bg-surface3 px-3.5 py-2.5 font-mono text-base tabular-nums text-fg placeholder:text-muted/60 focus:outline-none ${
                  touched.kcal && errors.kcal ? "border-warn focus:border-warn" : "border-line focus:border-accent"
                }`}
              />
              {touched.kcal && errors.kcal && (
                <p id={kcalErrId} role="alert" className="mt-1.5 text-xs font-medium text-warn">
                  {errors.kcal}
                </p>
              )}
            </div>

            <div>
              <label htmlFor={proteinId} className="mb-1.5 block text-[13px] font-medium text-fg">
                Proteína (g) <span className="text-accent" aria-hidden="true">*</span>
              </label>
              <input
                ref={proteinRef}
                id={proteinId}
                name="foodProtein"
                type="number"
                inputMode="numeric"
                min="0"
                max="300"
                required
                value={form.protein}
                onChange={(e) => handleFieldChange("protein", e.target.value)}
                onBlur={() => handleFieldBlur("protein")}
                placeholder="Ej. 30"
                aria-invalid={touched.protein && Boolean(errors.protein)}
                aria-describedby={touched.protein && errors.protein ? proteinErrId : undefined}
                className={`min-h-[48px] w-full rounded-2xl border bg-surface3 px-3.5 py-2.5 font-mono text-base tabular-nums text-fg placeholder:text-muted/60 focus:outline-none ${
                  touched.protein && errors.protein ? "border-warn focus:border-warn" : "border-line focus:border-accent"
                }`}
              />
              {touched.protein && errors.protein && (
                <p id={proteinErrId} role="alert" className="mt-1.5 text-xs font-medium text-warn">
                  {errors.protein}
                </p>
              )}
            </div>
          </div>

          <fieldset>
            <legend className="mb-2 text-[13px] font-medium text-fg">Grupo</legend>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {FOOD_GROUPS.map((g) => {
                const active = form.group === g.id;
                return (
                  <label
                    key={g.id}
                    className={`flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl px-2 py-2 text-center text-xs font-semibold transition ${
                      active
                        ? "bg-accent/18 text-accent ring-1 ring-inset ring-accent/55"
                        : "bg-surface2 text-muted hover:bg-line hover:text-fg"
                    }`}
                  >
                    <input
                      type="radio"
                      name="foodGroup"
                      value={g.id}
                      checked={active}
                      onChange={() => handleFieldChange("group", g.id)}
                      className="sr-only"
                    />
                    {g.label}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </form>
      )}
    </SheetDialog>
  );
}
