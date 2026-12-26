# Sistema visual de Shift («Hielo»)

Vidrio translúcido sobre luz azul, con modo claro u oscuro según el dispositivo.
La página modelo es **Inicio** (`src/views/HomeView.jsx`); los componentes viven en
`src/components/ui.jsx` y `src/components/Tile.jsx`.

## Principios
- **Colores:** siempre tokens (`bg-surface`, `text-muted`, `var(--accent)`…). Están en `src/app.css`: valores
  oscuros en `:root` y claros en `@media (prefers-color-scheme: light)`. Un token nuevo se define en los dos.
- **Fondo:** la luz azul ya es global (`#root::before`). Se vuelve cálida si la recuperación es baja. No pintar fondos de página.
- **Tarjetas:** usar `<Card>` (o la clase `card`). El desenfoque real va solo en la barra inferior y las ventanas.
- **Letra:** la del sistema para el texto (SF Pro en Apple) y Barlow para los números, con `font-mono` o `num-big`.
- **Celular primero, poco scroll:** cuadros compactos (`<Tile>`) con el dato clave; el detalle se abre en `<SheetDialog>`.
  En iPad y Mac se mantiene la cuadrícula completa.
  Para una sección existente basta envolverla en `<Expandable>` (cuadro o fila en el celular, igual que siempre en Mac).
- **Dato de hoy pendiente:** mostrar la última lectura con su fecha (`lastReading` + `stale`), nunca un número viejo sin
  etiqueta. Es solo visual: los cálculos usan únicamente el día pedido.
- **Títulos:** tipo oración, nunca MAYÚSCULAS.
- **Botones:** `btnCls("primary")` para la acción principal, `btnCls("ghost")` para secundarias. Área táctil mínima de 44 px.
- **Colores por significado:** `good` bien, `warn` atención, `bad` mal; `accent` es la marca y no expresa un estado de salud.
  Por métrica: sueño `sleep`, strain `strain`, VFC `hrv`, pulso `hr`, correr `run`, fuerza `str`.

## Reglas
- Probar a **375 px** y en escritorio, en claro y en oscuro.
- Sin `color-mix()` ni `light-dark()`: el marco de fotos usa un Firefox antiguo.
- `npm test` y `npm run build` en verde. PR, nunca merge.
