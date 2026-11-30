// Modo marco (marco.html): fotos a pantalla completa; al tocar, se abre Shift encima.
// Tras unos minutos sin tocar, vuelve a las fotos. Las fotos se guardan solo en este
// dispositivo (IndexedDB): nunca se suben a GitHub ni a ningún otro lado.
import { leerAjustes, medidaReducida, barajar, debeVolver, textoReloj, urlSanada, MAX_LADO } from "./lib/marco.js";

const sana = urlSanada({ origen: location.origin, ruta: location.pathname, search: location.search, ahora: Date.now() });
if (sana) location.replace(sana);

const ajustes = leerAjustes(location.search);
const $ = (id) => document.getElementById(id);
const capas = [$("foto-a"), $("foto-b")];
const app = $("app");
const frame = $("app-frame");

// ---------- Almacén de fotos (IndexedDB) ----------
const DB = "shift-marco", STORE = "fotos";
function abrirDB() {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { autoIncrement: true });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}
async function tx(modo, fn) {
  const db = await abrirDB();
  return new Promise((ok, mal) => {
    const t = db.transaction(STORE, modo);
    const res = fn(t.objectStore(STORE));
    t.oncomplete = () => ok(res && "result" in res ? res.result : undefined);
    t.onerror = () => mal(t.error);
  });
}
const leerFotos = () => tx("readonly", (s) => s.getAll());
const guardarFoto = (blob) => tx("readwrite", (s) => s.add({ blob, fecha: Date.now() }));
const borrarFotos = () => tx("readwrite", (s) => s.clear());

// Reduce la foto antes de guardarla: los marcos viejos tienen poca memoria.
function reducir(file) {
  return new Promise((ok) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const { ancho, alto } = medidaReducida(img.naturalWidth, img.naturalHeight, MAX_LADO);
      const c = document.createElement("canvas");
      c.width = ancho; c.height = alto;
      c.getContext("2d").drawImage(img, 0, 0, ancho, alto);
      URL.revokeObjectURL(url);
      c.toBlob((b) => ok(b || file), "image/jpeg", 0.86);
    };
    img.onerror = () => { URL.revokeObjectURL(url); ok(null); }; // formato que el navegador no lee (p. ej. HEIC)
    img.src = url;
  });
}

// ---------- Presentación de fotos ----------
let urls = [], orden = [], pos = 0, visible = 0, actual = -1, timerFotos = 0;

async function cargarFotos() {
  urls.forEach((u) => URL.revokeObjectURL(u));
  const fotos = await leerFotos().catch(() => []);
  urls = fotos.map((f) => URL.createObjectURL(f.blob));
  $("vacio").hidden = urls.length > 0;
  $("cuenta").textContent = urls.length === 1 ? "1 foto guardada" : `${urls.length} fotos guardadas`;
  orden = []; pos = 0;
  capas.forEach((c) => { c.classList.remove("on"); c.removeAttribute("src"); });
  siguiente();
}

function siguiente() {
  clearTimeout(timerFotos);
  if (!urls.length) return;
  if (pos >= orden.length) { orden = barajar(urls.length, actual); pos = 0; }
  actual = orden[pos++];
  const entra = capas[1 - visible], sale = capas[visible];
  entra.onload = () => { entra.classList.add("on"); sale.classList.remove("on"); visible = 1 - visible; };
  entra.src = urls[actual];
  if (urls.length > 1) timerFotos = setTimeout(siguiente, ajustes.segundos * 1000);
}

function reloj() {
  const { hora, dia } = textoReloj(new Date());
  $("hora").textContent = hora;
  $("dia").textContent = dia;
}

// ---------- Cambio entre fotos y app ----------
let modo = "fotos", ultimoToque = Date.now();
const inicio = Date.now();
const toque = () => { ultimoToque = Date.now(); };

function abrirApp() {
  pantallaCompleta();
  mantenerEncendida();
  if (!frame.getAttribute("src")) frame.src = "./";
  modo = "app"; toque();
  app.classList.add("on");
  clearTimeout(timerFotos);
}
function volverAFotos() {
  modo = "fotos";
  app.classList.remove("on");
  $("ajustes").hidden = true;
  siguiente();
}

// La app vive en el mismo origen, así que comparte tus datos y podemos oír sus toques.
frame.addEventListener("load", () => {
  try {
    const d = frame.contentWindow.document;
    ["pointerdown", "touchstart", "keydown", "wheel", "input"].forEach((ev) => d.addEventListener(ev, toque, { capture: true, passive: true }));
    d.addEventListener("scroll", toque, { capture: true, passive: true });
  } catch (e) { /* si no se puede, igual vuelve por tiempo */ }
});
setInterval(() => {
  if (debeVolver({ modo, ultimoToque, ahora: Date.now(), minutos: ajustes.minutos })) volverAFotos();
  // Un marco queda encendido días: recarga cada 6 h (solo en fotos) para tomar versiones nuevas.
  if (modo === "fotos" && Date.now() - inicio > 6 * 3600000) location.reload();
}, 5000);

// ---------- Pantalla encendida y completa ----------
let candado = null;
async function mantenerEncendida() {
  try { if ("wakeLock" in navigator && !candado) { candado = await navigator.wakeLock.request("screen"); candado.addEventListener("release", () => { candado = null; }); } } catch (e) { /* no disponible */ }
}
function pantallaCompleta() {
  const el = document.documentElement;
  const pedir = el.requestFullscreen || el.webkitRequestFullscreen;
  if (pedir && !(document.fullscreenElement || document.webkitFullscreenElement)) { try { const p = pedir.call(el); if (p && p.catch) p.catch(() => {}); } catch (e) { /* sin pantalla completa */ } }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) mantenerEncendida(); });

// ---------- Eventos ----------
$("fotos").addEventListener("click", abrirApp);
$("btn-fotos").addEventListener("click", volverAFotos);
$("btn-ajustes").addEventListener("click", (e) => { e.stopPropagation(); $("ajustes").hidden = false; });
$("ajustes").addEventListener("click", (e) => { e.stopPropagation(); if (e.target === $("ajustes")) $("ajustes").hidden = true; });
$("cerrar").addEventListener("click", () => { $("ajustes").hidden = true; });
$("agregar").addEventListener("click", () => $("archivo").click());
$("archivo").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  let n = 0, fallidas = 0;
  for (const f of files) {
    $("estado").textContent = `Guardando ${++n} de ${files.length}…`;
    const b = await reducir(f);
    if (b) await guardarFoto(b).catch(() => { fallidas++; }); else fallidas++;
  }
  $("estado").textContent = fallidas ? `${fallidas} no se pudieron guardar (formato no compatible o sin espacio).` : "Listo.";
  await cargarFotos();
});
$("borrar").addEventListener("click", async () => {
  if (!confirm("¿Borrar todas las fotos de este marco?")) return;
  await borrarFotos();
  $("estado").textContent = "Fotos borradas.";
  await cargarFotos();
});

reloj();
setInterval(reloj, 15000);
cargarFotos();
// Precarga la app en segundo plano para que abra al instante al tocar.
setTimeout(() => { if (!frame.getAttribute("src")) frame.src = "./"; }, 1500);
