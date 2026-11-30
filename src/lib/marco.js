// Modo marco: lógica pura (sin DOM) de la pantalla de fotos que abre Shift al tocarla.
// La usa src/marco.js; las pruebas están en tests/marco.test.mjs.

export const DEFAULTS = { segundos: 20, minutos: 2 }; // cambio de foto · inactividad antes de volver a las fotos
export const MAX_LADO = 1920; // las fotos se reducen a este lado mayor para no llenar la memoria del marco

const entero = (v, min, max, def) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= min && n <= max ? n : def;
};

// Lee ?segundos=…&minutos=… de la dirección; valores raros vuelven al valor por defecto.
export function leerAjustes(search) {
  const p = new URLSearchParams(search || "");
  return {
    segundos: entero(p.get("segundos"), 5, 3600, DEFAULTS.segundos),
    minutos: entero(p.get("minutos"), 1, 120, DEFAULTS.minutos),
  };
}

// Tamaño al que se reduce una foto: conserva la proporción y nunca la agranda.
export function medidaReducida(ancho, alto, max = MAX_LADO) {
  if (!(ancho > 0 && alto > 0)) return { ancho: 0, alto: 0 };
  const f = Math.min(1, max / Math.max(ancho, alto));
  return { ancho: Math.round(ancho * f), alto: Math.round(alto * f) };
}

// Orden aleatorio de los índices 0..n-1 que no empieza por `evitar` (la foto que ya está en pantalla).
export function barajar(n, evitar = -1, azar = Math.random) {
  const orden = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [orden[i], orden[j]] = [orden[j], orden[i]];
  }
  if (n > 1 && orden[0] === evitar) [orden[0], orden[n - 1]] = [orden[n - 1], orden[0]];
  return orden;
}

// ¿Toca volver a las fotos? Solo si la app está abierta y nadie la ha tocado en `minutos`.
export function debeVolver({ modo, ultimoToque, ahora, minutos }) {
  return modo === "app" && ahora - ultimoToque >= minutos * 60000;
}

// Hora y fecha del reloj que se ve sobre las fotos, en español.
export function textoReloj(fecha) {
  const hora = fecha.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" });
  const dia = fecha.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
  return { hora, dia: dia.charAt(0).toUpperCase() + dia.slice(1) };
}
