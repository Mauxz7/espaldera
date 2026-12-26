import { useMemo } from "react";
import { Vote } from "lucide-react";
import { usePersisted } from "../lib/storage.js";
import { DEFAULT_IDENTITIES } from "../data/identities.js";
import { DEFAULT_DOPAMINE_DEFS } from "../data/dopamine.js";
import { weekVotes, topIdentity, votesPhrase } from "../lib/identity.js";
import { Card, CardHeader } from "./ui.jsx";

// Votos de la semana por identidad, ordenados como en la tarjeta (solo lectura).
export function useIdentityVotes({ wp, log, habits, habitDefs, setLog = null, workoutLinks = null }) {
  const [identities] = usePersisted("identities", DEFAULT_IDENTITIES);
  const [dopamine] = usePersisted("dopamine", {});
  const [dopamineDefs] = usePersisted("dopamineDefs", DEFAULT_DOPAMINE_DEFS);
  const [sleep] = usePersisted("sleep", null);
  return useMemo(
    () => weekVotes({ keys: wp.keys, todayIdx: wp.todayIdx, habits, habitDefs, identities, log, setLog, fromFitbit: wp.fromFitbit, workoutLinks, dopamine, dopamineDefs, sleep }),
    [wp.keys, wp.todayIdx, habits, habitDefs, identities, log, setLog, wp.fromFitbit, workoutLinks, dopamine, dopamineDefs, sleep],
  );
}

// Tarjeta de Inicio: votos de la semana por identidad (barras horizontales)
// y la frase de la identidad con más votos.
export function IdentityCard(props) {
  const rows = useIdentityVotes(props);
  const top = topIdentity(rows);
  const max = Math.max(1, ...rows.map((r) => r.votes));

  return (
    <Card className="h-full min-w-0" source="Google Health + Shift">
      <CardHeader
        title="Identidad"
        right={<span className="inline-flex items-center gap-1 text-xs text-faint"><Vote size={12} aria-hidden="true" />Votos de la semana</span>}
      />
      <p className="mb-3 text-sm font-medium leading-snug">
          {top && top.emoji ? <span aria-hidden="true">{top.emoji} </span> : null}
          {votesPhrase(top)}
        </p>
        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-3 text-center text-xs text-muted">Agrega identidades en Ajustes.</p>
        ) : (
          <ul className="space-y-2.5">
            {rows.map((r) => (
              <li key={r.id}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate">
                    {r.emoji ? <span aria-hidden="true" className="mr-1.5">{r.emoji}</span> : null}{r.label}
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                    <span className="font-bold text-fg">{r.votes}</span> {r.votes === 1 ? "voto" : "votos"}
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface2" aria-hidden="true">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${(r.votes / max) * 100}%`, backgroundColor: `rgb(var(--c-${r.color}))` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">Cada hábito cumplido, cada sesión (en Shift o con Fitbit) y cada día con dopamina buena y cada noche de buen sueño (Fitbit) es un voto.</p>
    </Card>
  );
}
