import { sparkPoints } from "../lib/homeTiles.js";

// Cuadro compacto de vidrio: título, dato clave y un apoyo visual. Al tocarlo se abre su ventana.
// `stale` ("ayer") atenúa el dato y dice de cuándo es cuando todavía no hay lectura de hoy.
export function Tile({ title, value = null, unit = null, stale = null, small = false, className = "", children, ...rest }) {
  return (
    <button type="button" className={`card tile ${small ? "tile-small" : ""} ${className}`} {...rest}>
      <span className="tile-title">{title}</span>
      {value != null && (
        <span className={`tile-value ${stale ? "is-stale" : ""}`}>
          {value}{unit != null && <small> {unit}</small>}{stale && <small className="tile-stale"> {stale}</small>}
        </span>
      )}
      {children}
    </button>
  );
}

export function TileBar({ pct, color = "var(--accent)" }) {
  const w = Math.max(0, Math.min(100, Math.round(pct || 0)));
  return <span className="tile-bar" aria-hidden="true"><i style={{ width: `${w}%`, background: color }} /></span>;
}

// Puntos en fila: cada uno es "done", "today", "planned" o "rest".
export function TileDots({ states }) {
  return <span className="tile-dots" aria-hidden="true">{states.map((s, i) => <i key={i} className={`dot-${s}`} />)}</span>;
}

export function TileColumns({ items }) {
  return (
    <span className="tile-cols" aria-hidden="true">
      {items.map((it) => <i key={it.key} style={{ height: `${Math.max(12, it.pct)}%`, background: it.color }} />)}
    </span>
  );
}

export function TileSpark({ values, color = "var(--accent)" }) {
  const pts = sparkPoints(values, 150, 30);
  if (!pts.length) return null;
  const last = pts[pts.length - 1];
  return (
    <svg viewBox="0 0 150 30" className="block w-full" aria-hidden="true">
      <polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last.x} cy={last.y} r="4" fill="var(--fg)" />
    </svg>
  );
}
