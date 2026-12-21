import test from "node:test";
import assert from "node:assert/strict";
import { buildSourcesStatus, sourcesHeadline, GOOGLE_TOKEN_REMINDER } from "../src/lib/sourcesStatus.js";

const HOUR = 3600000;
const NOW = new Date("2026-12-21T15:00:00").getTime();

function assertCleanHeadline(h) {
  const all = [h.lead, h.accent, h.emptyNote, ...(h.facts || []).map((f) => `${f.prefix}${f.value}${f.suffix}`)].join(" ");
  assert.ok(!/\b(undefined|NaN|null)\b/.test(all), `Texto inválido: ${all}`);
}

test("buildSourcesStatus: todo vacío muestra 'sin datos' y oculta Correo semanal", () => {
  const st = buildSourcesStatus({ nowMs: NOW });
  assert.equal(st.reminder, GOOGLE_TOKEN_REMINDER);
  assert.equal(st.sources.length, 3, "sin correo semanal si no hay dato");
  for (const s of st.sources) {
    assert.equal(s.pill, "sin datos");
    assert.equal(s.tone, "muted");
  }
  const h = sourcesHeadline(st);
  assertCleanHeadline(h);
  assert.equal(h.lead, "Sin fuentes sincronizadas.");
});

test("buildSourcesStatus: clasifica <24 h como 'al día' (good) y >=24 h como 'hace X h' (warn)", () => {
  const st = buildSourcesStatus({
    workouts: [
      { id: "w1", type: "Correr", kind: "run", start: new Date(NOW - 3 * HOUR).toISOString(), min: 35 },
    ],
    sleep: { "2026-12-21": { min: 450 } },
    vitals: { "2026-12-21": { hrv: 90, rhr: 52 } },
    calBusy: { days: { "2026-12-21": { nightBusy: true, exam: false } } },
    timestamps: { calBusy: NOW - 30 * HOUR },
    syncStatus: { state: "ok", at: NOW - 1 * HOUR },
    hasSyncConfig: true,
    syncedKeyCount: 18,
    totalSyncKeys: 35,
    health: [{ weekStart: "2026-12-12", avgSteps: 8000, savedAt: NOW - 48 * HOUR }],
    nowMs: NOW,
  });

  assert.equal(st.sources.length, 4, "incluye correo semanal porque existe el dato");

  const gh = st.sources.find((s) => s.id === "google_health");
  assert.equal(gh.pill, "al día");
  assert.equal(gh.tone, "good");

  const cal = st.sources.find((s) => s.id === "google_calendar");
  assert.equal(cal.pill, "hace 30 h");
  assert.equal(cal.tone, "warn");

  const sync = st.sources.find((s) => s.id === "github_sync");
  assert.equal(sync.pill, "al día");
  assert.equal(sync.tone, "good");
  assert.equal(sync.big, 18);

  const email = st.sources.find((s) => s.id === "weekly_email");
  assert.equal(email.pill, "al día", "el correo es semanal: 2 días no es atraso");
  const oldEmail = buildSourcesStatus({ health: [{ weekStart: "2026-11-28", savedAt: NOW - 240 * HOUR }], nowMs: NOW }).sources.find((s) => s.id === "weekly_email");
  assert.equal(oldEmail.tone, "warn");
  assert.match(oldEmail.pill, /^hace \d+ días$/);

  const h = sourcesHeadline(st);
  assertCleanHeadline(h);
  assert.equal(h.lead, "Hay fuentes por actualizar.");
  assert.equal(h.accent, "1 fuente va atrasada.");
});

test("buildSourcesStatus: todo al día produce titular 'Todo sincronizado.'", () => {
  const st = buildSourcesStatus({
    workouts: [{ id: "w1", type: "Pesas", kind: "strength", start: new Date(NOW - 2 * HOUR).toISOString(), min: 40 }],
    calBusy: { days: { "2026-12-21": { nightBusy: false, exam: false } } },
    timestamps: { calBusy: NOW - 5 * HOUR },
    syncStatus: { state: "ok", at: NOW - 1 * HOUR },
    hasSyncConfig: true,
    nowMs: NOW,
  });
  const h = sourcesHeadline(st);
  assertCleanHeadline(h);
  assert.equal(h.lead, "Todo sincronizado.");
  assert.match(h.accent, /hace/);
});

test("buildSourcesStatus: calendario sin marca de lectura no se inventa 'al día'", () => {
  const st = buildSourcesStatus({
    calBusy: { days: { "2026-12-21": { nightBusy: true }, "2026-12-30": { exam: true } } },
    nowMs: NOW,
  });
  const cal = st.sources.find((s) => s.id === "google_calendar");
  assert.equal(cal.pill, "sin fecha");
  assert.equal(cal.tone, "muted");
  assert.equal(cal.ageHours, null);
  assert.match(cal.detail, /sin fecha de lectura/);
  assert.ok(!/undefined|NaN/.test(cal.detail));
});

test("buildSourcesStatus: correo enviado sin semanas importadas no inventa un conteo", () => {
  const st = buildSourcesStatus({ weeklyEmailSentAt: NOW - 2 * HOUR, nowMs: NOW });
  const email = st.sources.find((s) => s.id === "weekly_email");
  assert.equal(email.big, null);
  assert.equal(email.pill, "al día");
});
