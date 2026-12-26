# Shift MCP (Cloudflare Workers + Local stdio)

Servidor **MCP (Model Context Protocol)** que lee tus datos y, en la versión Cloud, anota comidas. Sirve para conectar tus datos de **Shift** con **Gemini** (MacBook y iPhone mediante Cloud MCP), **Gemini CLI**, **Antigravity / Orca** o **Claude**, reutilizando el mismo motor puro `src/lib/insights.js` con **cero dependencias externas de runtime** y **$0 de costo**.

## Qué expone

- **9 herramientas de solo lectura (`readOnlyHint: true`)**:
  1. `get_today_snapshot` — Foto completa de hoy (recuperación, sueño, energy bank, strain, estrés, frescura muscular, recomendación, hábitos y calendario sin títulos).
  2. `get_bevel_summary` — Tendencias biométricas, estrés, cargas cardio/muscular y `cardioFocus` (reporta `null` si faltan zonas de pulso).
  3. `compare_periods` — Comparación de dos ventanas (`7d_vs_prev7d`, `14d_vs_prev14d`, `30d_vs_prev30d`, `week_vs_prev`, `month_vs_prev` o rangos personalizados).
  4. `get_strength_progression` — Progresión de fuerza por ejercicio, 1RM estimado, estancamientos y próxima meta.
  5. `get_muscle_readiness` — Frescura de los 11 grupos musculares hoy, proyección teórica «mañana» (+24 h, con `assumePlannedToday` opcional) y ranking de rutinas `d1`–`d4` / `low`.
  6. `get_habit_correlations` — Rachas, tasas 30 d, `missedYesterday`, balance de dopamina y correlaciones con `n` y `reliable`.
  7. `get_weekly_review` — Resumen semanal determinista, votos por identidad y cumplimiento (**omite notas y logros por defecto**).
  8. `get_long_term_health` — Histórico largo semanal de Google Health + entrenos de Fitbit.
  9. `get_raw_day_detail` — Detalle día por día (máximo 14 días; **omite diario por defecto**).
- **4 herramientas de comidas (solo Cloud MCP)**:
  - `get_meals` — Comidas, totales, metas y lo que falta del día.
  - `log_meal` — Anota una comida desde una foto o descripción; suma los totales y evita duplicados.
  - `update_meal` / `delete_meal` — Corrigen o borran una comida anotada por Gemini. Las que anotas a mano solo se cambian en Shift.
- **3 recursos**: `shift://digest/latest`, `shift://schema/metrics`, `shift://catalog/exercises`.
- **2 prompts**: `weekly_coaching_review` y `monthly_deep_dive`.

---

## 1. Crea un Fine-Grained PAT en GitHub

1. Abre **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Ponle un nombre claro (por ejemplo, `shift-mcp`) y elige la expiración que prefieras.
3. En **Repository access**, selecciona **Only select repositories** → `Mauxz7/espaldera-data`.
4. En **Repository permissions**, activa únicamente:
   - **Contents**: **Read and write** (necesario para anotar comidas; con **Read-only** funciona todo lo demás)
   - Deja todos los demás permisos en **No access**.
5. Genera el token y cópialo en un gestor de contraseñas (solo se muestra una vez).

---

## 2. Despliega el Cloud MCP gratis en Cloudflare Workers ($0, sin tarjeta)

El plan gratuito de Cloudflare Workers cubre de sobra uso personal (100 000 solicitudes al día, sin tarjeta de crédito).

1. Entra a la carpeta `mcp/` e inicia sesión en Wrangler:

```bash
cd mcp
npx wrangler login
```

2. Genera credenciales seguras en tu terminal (guárdalas en tu gestor de contraseñas):

```bash
# Client ID
openssl rand -hex 16
# Client Secret
openssl rand -hex 24
# Passcode personal para la pantalla /authorize
openssl rand -hex 16
```

3. Carga los **4 secretos obligatorios** en Cloudflare Workers (Wrangler te pedirá pegar cada valor):

```bash
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put MCP_CLIENT_ID
npx wrangler secret put MCP_CLIENT_SECRET
npx wrangler secret put MCP_PASSCODE
```

*(Opcional)* Si quieres una clave HMAC independiente para firmar tokens OAuth, también puedes definir:

```bash
npx wrangler secret put MCP_SIGNING_SECRET
```

4. Despliega el Worker:

```bash
npx wrangler deploy
```

Wrangler imprimirá la URL de tu Worker, por ejemplo:

```text
https://shift-mcp.<tu-subdominio>.workers.dev
```

Tu endpoint MCP quedará listo en:

```text
https://shift-mcp.<tu-subdominio>.workers.dev/mcp
```

Puedes comprobar que respondió correctamente (sin exponer datos personales) abriendo:

```text
https://shift-mcp.<tu-subdominio>.workers.dev/health
```

---

## 3. Conecta en Gemini (MacBook y sincronizado en iPhone)

1. Abre **Gemini** en tu MacBook y entra a **Connectors → + Custom → Cloud MCP**.
2. Completa los campos:
   - **Name**: `Shift`
   - **Server URL**: `https://shift-mcp.<tu-subdominio>.workers.dev/mcp`
   - **Client ID**: el mismo valor que guardaste en `MCP_CLIENT_ID`.
   - **Client secret**: el mismo valor que guardaste en `MCP_CLIENT_SECRET`.
3. Inicia la autorización: Gemini abrirá la pantalla oscura `/authorize` de tu Worker.
4. Escribe tu `MCP_PASSCODE` y toca **Autorizar acceso**.
5. Una vez conectado en tu cuenta de Gemini, el conector queda disponible tanto en tu MacBook como en tu iPhone.

---

### Si ya lo tenías conectado en solo lectura

1. Crea el PAT nuevo (sección 1) y cárgalo con `npx wrangler secret put GITHUB_TOKEN`.
2. Publica la versión nueva con `npx wrangler deploy`.
3. En Gemini, desconecta Shift y vuelve a conectarlo: las autorizaciones anteriores siguen siendo de solo lectura.
4. Revoca el PAT anterior en GitHub.

---

## 4. Opción alternativa o complementaria: Local MCP (`stdio`) en MacBook

Si prefieres ejecutar el servidor localmente por `stdio` (sin pasar por Cloudflare), funciona de inmediato con Node 22+ sin instalar paquetes dentro de `mcp/`. Esta opción es de solo lectura: no incluye las herramientas de comidas.

```bash
node /ruta/a/espaldera/mcp/server.mjs
```

### Cómo obtiene tus datos el servidor local

En orden de prioridad (con caché en memoria de 60 segundos; `refresh: true` fuerza recarga):

1. **`ESPALDERA_DATA_DIR`**: si defines esta variable de entorno apuntando a una copia local de tu repositorio privado de datos (donde vive `data.json` y opcionalmente `health/workouts.json`, `health/sleep.json` o `health/vitals.json`), lee directo del disco.
2. **`gh` CLI**: si ya iniciaste sesión con `gh auth login`, usa `gh api repos/Mauxz7/espaldera-data/contents/data.json` (detecta automáticamente `gh`, `/opt/homebrew/bin/gh` y `/usr/local/bin/gh`, incluso desde apps GUI con `PATH` mínimo).
3. **`GITHUB_TOKEN`**: si defines un Fine-Grained PAT de solo lectura en el entorno, consulta la API REST de GitHub vía `fetch`.

### Ejemplo de configuración JSON (Gemini Desktop Local MCP / Gemini CLI / Antigravity / Claude)

```json
{
  "mcpServers": {
    "shift": {
      "command": "node",
      "args": ["/ruta/a/espaldera/mcp/server.mjs"],
      "env": {
        "ESPALDERA_REPO": "Mauxz7/espaldera-data"
      }
    }
  }
}
```

Si quieres leer desde una carpeta local en lugar de GitHub, añade `"ESPALDERA_DATA_DIR": "/ruta/a/espaldera-data"` dentro de `"env"`.

---

## 5. Privacidad y rotación de secretos

- **Escritura limitada a comidas**: el código solo escribe `nutrition/gemini.json`; ninguna herramienta modifica `data.json`, tus hábitos ni tus rutinas. El PAT sí permite escribir en todo `espaldera-data` (GitHub no permite limitarlo a un archivo), así que guárdalo solo como secreto del Worker.
- **Notas y logros ocultos por defecto**: `reviews` y `wins` no se incluyen en `get_today_snapshot`, `get_weekly_review`, `get_raw_day_detail` ni en el recurso `shift://digest/latest` salvo que pidas explícitamente `includeNotes: true` o `includeJournal: true`.
- **Calendario sin títulos**: `get_today_snapshot` solo expone indicadores booleanos (`nightBusy`, `examToday`, `examTomorrow`), nunca títulos ni descripciones de eventos.
- **Rotación de secretos**:
  - Para revocar sesiones activas en el Cloud Worker, rota `MCP_PASSCODE` (o `MCP_SIGNING_SECRET`) con `npx wrangler secret put ...`: todos los tokens firmados con el secreto anterior quedan invalidados al instante.
  - Cuando venza tu PAT de GitHub, genera uno nuevo con los permisos de la sección 1 y actualiza `npx wrangler secret put GITHUB_TOKEN`.
