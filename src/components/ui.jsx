import { Cloud, CloudOff } from "lucide-react";
import { useSyncStatus } from "../lib/storage.js";

// Píldoras de estado Night: fondo al 12 % del color en tonos semánticos y #2a2b2e para neutro.
export function Chip({ children, tone = "plain" }) {
  const tones = {
    plain: "bg-surface2 text-fg",
    muted: "bg-surface2 text-muted",
    accent: "bg-accent/12 text-accent",
    good: "bg-good/12 text-good",
    ready: "bg-ready/12 text-ready",
    cool: "bg-cool/12 text-cool",
    warn: "bg-warn/12 text-warn",
    bad: "bg-bad/12 text-bad",
    sleep: "bg-sleep/12 text-sleep",
    strain: "bg-strain/12 text-strain",
    run: "bg-run/12 text-run",
    str: "bg-str/12 text-str",
    bike: "bg-bike/12 text-bike",
    other: "bg-other/12 text-other",
  };
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-[3px] text-[12px] font-semibold leading-snug ${tones[tone] || tones.plain}`}>
      {children}
    </span>
  );
}

// ───────── Sistema visual «Night» (PR 3) ─────────
// Tarjeta plana con borde sólido de 1 px. `glow` se conserva por compatibilidad sin halo de vidrio.
export function Card({ as: Tag = "section", className = "", glow: _glow = null, source = null, children, ...rest }) {
  return (
    <Tag className={`card ${source ? "flex flex-col" : ""} p-4 md:p-5 ${className}`} {...rest}>
      {source ? (
        <div className="relative z-[2] flex min-h-0 flex-1 flex-col">
          <div className="flex min-w-0 flex-1 flex-col">{children}</div>
          <CardSource>{source}</CardSource>
        </div>
      ) : (
        <div className="relative z-[2]">{children}</div>
      )}
    </Tag>
  );
}

// Encabezado compacto dentro de tarjeta: título discreto a la izquierda y píldora/acción a la derecha.
export function CardHeader({ title, right = null, as: Tag = "h3", className = "" }) {
  return (
    <div className={`card-hd mb-3 ${className}`}>
      <Tag>{title}</Tag>
      {right != null && <div className="shrink-0">{right}</div>}
    </div>
  );
}

// Pie de tarjeta con punto verde y fuente del dato («Google Health», «Shift», «Google Health + Shift»).
export function CardSource({ children, className = "" }) {
  if (!children) return null;
  return (
    <div className={`card-ft ${className}`}>
      <i aria-hidden="true" />
      <span className="min-w-0 truncate">{children}</span>
    </div>
  );
}

// Titular de pantalla de dos partes (normal + ámbar) y línea de datos clave separados por « / ».
export function ScreenHeadline({
  eyebrow = null,
  lead = "",
  accent = "",
  facts = [],
  emptyNote = null,
  as: Tag = "h1",
  aside = null,
  className = "",
}) {
  const safeFacts = Array.isArray(facts) ? facts.filter((f) => f && f.value != null && f.value !== "") : [];
  const headingCls = Tag === "h1" ? "headline-h1 text-fg" : "headline-h2 text-fg";
  return (
    <div className={`px-1 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {eyebrow && (
            <div className="mb-1.5 text-[13px] font-medium text-muted">{eyebrow}</div>
          )}
          <Tag className={headingCls}>
            {lead}{accent ? <> <span className="text-accent">{accent}</span></> : null}
          </Tag>
        </div>
        {aside != null && <div className="shrink-0 pt-0.5">{aside}</div>}
      </div>
      {safeFacts.length > 0 ? (
        <p className="headline-facts">
          {safeFacts.map((f, idx) => (
            <span key={`${f.prefix}-${idx}`}>
              {idx > 0 && <span className="text-faint"> / </span>}
              {f.prefix}
              <b className="font-semibold text-fg tabular-nums">{f.value}</b>
              {f.suffix}
            </span>
          ))}
        </p>
      ) : emptyNote ? (
        <p className="headline-facts">{emptyNote}</p>
      ) : null}
    </div>
  );
}

// Título de sección fuera de la tarjeta, en tipo oración, con dato opcional a la derecha.
export function SectionTitle({ children, aside = null, className = "" }) {
  return (
    <div className={`mb-2.5 mt-1 flex items-baseline justify-between gap-2 px-1 ${className}`}>
      <h2 className="text-xl font-semibold tracking-[-0.02em] text-fg">{children}</h2>
      {aside != null && <span className="text-sm font-medium text-muted">{aside}</span>}
    </div>
  );
}

// Estado como píldora Night con punto de color: «● Normal».
export function StatusDot({ tone = "muted", children }) {
  const tones = {
    good: "bg-good/12 text-good",
    ready: "bg-ready/12 text-ready",
    cool: "bg-cool/12 text-cool",
    warn: "bg-warn/12 text-warn",
    bad: "bg-bad/12 text-bad",
    accent: "bg-accent/12 text-accent",
    sleep: "bg-sleep/12 text-sleep",
    strain: "bg-strain/12 text-strain",
    run: "bg-run/12 text-run",
    str: "bg-str/12 text-str",
    bike: "bg-bike/12 text-bike",
    other: "bg-other/12 text-other",
    muted: "bg-surface2 text-muted",
    plain: "bg-surface2 text-fg",
  };
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[12px] font-semibold leading-snug ${tones[tone] || tones.muted}`}>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

// Botones Night: primary = píldora clara #F2F0EC con texto #161616; ghost = #2a2b2e; soft-* = 12 %.
export const btnCls = (variant = "primary", extra = "") => {
  const base = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-colors active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 [&_svg]:shrink-0";
  const v = {
    primary: "bg-fg text-accentInk hover:bg-fg/90",
    ghost: "bg-surface2 text-fg hover:bg-line",
    "soft-warn": "bg-warn/12 text-warn hover:bg-warn/20",
    "soft-cool": "bg-cool/12 text-cool hover:bg-cool/20",
    "soft-good": "bg-good/12 text-good hover:bg-good/20",
  }[variant] || "";
  return `${base} ${v} ${extra}`;
};

// Tema compartido para gráficas Recharts en paleta Night.
export const CHART_TOOLTIP = {
  contentStyle: {
    background: "var(--tooltip-bg)",
    border: "1px solid var(--tooltip-border)",
    borderRadius: 10,
    color: "var(--fg)",
    fontSize: 12.5,
    boxShadow: "0 8px 24px rgba(0,0,0,.4)",
  },
  labelStyle: { color: "var(--muted)", fontWeight: 600 },
  itemStyle: { color: "var(--fg)" },
  cursor: { fill: "rgb(255 255 255 / 0.04)" },
};
export const CHART_AXIS_TICK = { fill: "var(--muted)", fontSize: 11 };
export const CHART_AXIS_LINE = { stroke: "var(--line)" };
export const CHART_GRID_PROPS = { vertical: false, stroke: "var(--line)", strokeDasharray: "3 3" };

// Anillo de progreso reutilizable (Inicio y Salud): valor sobre meta y rango objetivo opcional (Strain).
export function Ring({
  value,
  goal,
  label,
  sub,
  color = "accent",
  display,
  srText,
  targetRange = null,
  size = "md",
}) {
  const numVal = typeof value === "number" && Number.isFinite(value) ? value : null;
  const pct = numVal != null && goal ? Math.max(0, Math.min(1, numVal / goal)) : 0;
  const r = 26;
  const c = 2 * Math.PI * r;
  const strokeColor = color === "muted" ? "rgb(var(--c-muted))" : `rgb(var(--c-${color}))`;

  let targetArc = null;
  if (
    targetRange
    && typeof targetRange.min === "number"
    && typeof targetRange.max === "number"
    && goal > 0
  ) {
    const startFrac = Math.max(0, Math.min(1, targetRange.min / goal));
    const endFrac = Math.max(startFrac, Math.min(1, targetRange.max / goal));
    const spanFrac = endFrac - startFrac;
    if (spanFrac > 0) {
      targetArc = {
        angle: startFrac * 360,
        dashTrack: `${spanFrac * c} ${c}`,
        outerR: 31.5,
        outerDash: `${spanFrac * 2 * Math.PI * 31.5} ${2 * Math.PI * 31.5}`,
      };
    }
  }

  const boxCls = size === "xl" ? "h-[92px] w-[92px] sm:h-[100px] sm:w-[100px]" : size === "lg" ? "h-[78px] w-[78px] sm:h-[86px] sm:w-[86px]" : "h-[68px] w-[68px]";
  const centerCls = size === "xl" ? "num-big text-[24px] sm:text-[26px] text-fg" : size === "lg" ? "num-big text-[21px] sm:text-[23px] text-fg" : "num-big text-[17px] text-fg";
  const shown = display !== undefined ? display : (numVal != null ? numVal : "—");
  const sr = srText !== undefined ? srText : (goal ? ` de ${goal}` : "");

  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <div className={`relative ${boxCls}`}>
        <svg viewBox="0 0 68 68" className="h-full w-full -rotate-90 overflow-visible" aria-hidden="true">
          <circle cx="34" cy="34" r={r} fill="none" strokeWidth="6.5" stroke="var(--surface-2)" />
          {targetArc && (
            <>
              <circle
                cx="34"
                cy="34"
                r={r}
                fill="none"
                strokeWidth="6.5"
                stroke="rgb(var(--c-good) / 0.2)"
                strokeDasharray={targetArc.dashTrack}
                transform={`rotate(${targetArc.angle} 34 34)`}
              />
              <circle
                cx="34"
                cy="34"
                r={targetArc.outerR}
                fill="none"
                strokeWidth="1.8"
                strokeLinecap="round"
                stroke="rgb(var(--c-good) / 0.8)"
                strokeDasharray={targetArc.outerDash}
                transform={`rotate(${targetArc.angle} 34 34)`}
              />
            </>
          )}
          {pct > 0 && (
            <circle
              cx="34"
              cy="34"
              r={r}
              fill="none"
              strokeWidth="6.5"
              strokeLinecap="round"
              stroke={strokeColor}
              strokeDasharray={c}
              strokeDashoffset={c * (1 - pct)}
              style={{ transition: "stroke-dashoffset .5s" }}
            />
          )}
        </svg>
        <div className={`absolute inset-0 grid place-items-center ${centerCls}`}>
          <span>{shown}</span>
          {sr && <span className="sr-only">{sr}</span>}
        </div>
      </div>
      {label && <div className="mt-2 text-[13px] font-medium leading-tight text-fg">{label}</div>}
      {sub && <div className="mt-0.5 max-w-full text-[11px] leading-tight text-muted">{sub}</div>}
    </div>
  );
}

export function ProgressBar({ value }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin="0" aria-valuemax="100">
      <div className="h-full rounded-full bg-accent transition-all duration-500" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

export function SyncBadge({ compact = false }) {
  const s = useSyncStatus();
  const map = {
    off: { icon: CloudOff, text: "Solo en este dispositivo", cls: "text-warn" },
    syncing: { icon: Cloud, text: "Sincronizando…", cls: "text-muted" },
    ok: { icon: Cloud, text: "Sincronizado", cls: "text-good" },
    error: { icon: CloudOff, text: s.code === "red" ? "Sin conexión" : "Error al sincronizar", cls: "text-warn" },
  };
  const m = map[s.state] || map.off;
  const Icon = m.icon;
  if (compact) {
    return (
      <span
        tabIndex={0}
        aria-label={m.text}
        className={`nav-item relative grid h-10 w-10 place-items-center rounded-full bg-surface ${m.cls}`}
      >
        <Icon size={17} aria-hidden="true" />
        <span className="nav-tip" aria-hidden="true">{m.text}</span>
      </span>
    );
  }
  return <span className={`inline-flex items-center gap-1.5 text-xs ${m.cls}`}><Icon size={14} aria-hidden="true" />{m.text}</span>;
}
