import test from "node:test";
import assert from "node:assert/strict";
import { leerAjustes, medidaReducida, barajar, debeVolver, textoReloj, urlSanada, DEFAULTS } from "../src/lib/marco.js";

test("leerAjustes usa la dirección y descarta valores fuera de rango", () => {
  assert.deepEqual(leerAjustes(""), DEFAULTS);
  assert.deepEqual(leerAjustes("?segundos=30&minutos=5"), { segundos: 30, minutos: 5 });
  assert.deepEqual(leerAjustes("?segundos=1&minutos=abc"), DEFAULTS);
  assert.deepEqual(leerAjustes("?minutos=999"), DEFAULTS);
});

test("medidaReducida conserva la proporción y nunca agranda", () => {
  assert.deepEqual(medidaReducida(4000, 3000), { ancho: 1920, alto: 1440 });
  assert.deepEqual(medidaReducida(3000, 4000), { ancho: 1440, alto: 1920 });
  assert.deepEqual(medidaReducida(800, 600), { ancho: 800, alto: 600 });
  assert.deepEqual(medidaReducida(0, 600), { ancho: 0, alto: 0 });
});

test("barajar devuelve todos los índices una vez y no repite la foto actual", () => {
  for (let k = 0; k < 50; k++) {
    const o = barajar(5, 2);
    assert.deepEqual([...o].sort(), [0, 1, 2, 3, 4]);
    assert.notEqual(o[0], 2);
  }
  assert.deepEqual(barajar(1, 0), [0]);
  assert.deepEqual(barajar(0), []);
});

test("debeVolver solo con la app abierta y tras los minutos sin tocar", () => {
  const base = { ultimoToque: 0, minutos: 2 };
  assert.equal(debeVolver({ ...base, modo: "app", ahora: 119999 }), false);
  assert.equal(debeVolver({ ...base, modo: "app", ahora: 120000 }), true);
  assert.equal(debeVolver({ ...base, modo: "fotos", ahora: 999999 }), false);
});

test("textoReloj da la fecha con mayúscula inicial", () => {
  const { hora, dia } = textoReloj(new Date(2026, 10, 29, 9, 5));
  assert.match(hora, /9:05/);
  assert.match(dia, /^D/); // domingo
  assert.match(dia, /29/);
});

test("urlSanada recarga una vez si el origen es null y no entra en bucle", () => {
  const base = { ruta: "/espaldera/marco.html", ahora: 1000000 };
  assert.equal(urlSanada({ ...base, origen: "https://mauxz7.github.io", search: "" }), null);
  assert.equal(urlSanada({ ...base, origen: "null", search: "?minutos=5" }), "/espaldera/marco.html?minutos=5&_r=1000000");
  assert.equal(urlSanada({ ...base, origen: "null", search: "?_r=990000" }), null);
  assert.equal(urlSanada({ ...base, origen: "null", search: "?_r=900000" }), "/espaldera/marco.html?_r=1000000");
});
