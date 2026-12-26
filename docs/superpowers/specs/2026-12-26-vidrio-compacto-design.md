# Shift compacto y de vidrio

**Estado:** aprobado por el usuario sobre un demo interactivo (26 dic 2026).

## Por qué
La app se usa en el celular y encontrar un dato exige demasiado scroll. Alto medido a 375 × 812 antes del cambio: Inicio 6.5 pantallas, Entreno 7.0, Salud 7.8, Hábitos 5.1, Ajustes 7.1.

## Metas
- Inicio en unas 1–1.5 pantallas; Entreno y Salud en 2; Hábitos en 1.5; Ajustes en 1.
- Aspecto elegante y futurista: vidrio translúcido sobre luz azul («Hielo» oscuro).
- Modo claro u oscuro automático según el dispositivo.

**No son metas:** cambiar cálculos, datos guardados o el diseño de iPad y Mac más allá de colores y letra.
**Sería un fracaso si:** se pierde una función al compactar, cuesta leer sobre el vidrio o el celular se siente lento.

## Decisiones del usuario
- Cuadros pequeños en dos columnas; al tocar, el detalle se abre en una ventana desde abajo.
- Paleta Hielo, más oscura que la primera versión.
- Letra «Deportiva»: la del sistema para el texto y números estilo DIN.

## Alternativas consideradas
- **Secciones plegables:** menos cambio, pero al abrirlas vuelve el scroll.
- **Más subpestañas:** pantallas cortas, pero hay que recordar dónde está cada dato.
- **Cuadros con ventanas (elegida):** todo a la vista y el detalle a un toque.

## Cómo se construye
- Los colores siguen en los tokens `--c-*` de `app.css`; el modo claro los redefine con `prefers-color-scheme`.
- El desenfoque real va solo en la barra inferior y las ventanas. Las tarjetas usan degradado y borde.
- La luz del fondo se vuelve cálida cuando la recuperación es baja (< 34).
- Barlow (OFL) autoalojada para los números; el texto usa la letra del sistema, que en Apple es SF Pro.
- En móvil (< 768 px) cada cuadro abre el bloque completo ya existente, sin duplicar su lógica.
- El orden guardado se respeta dentro de cada tamaño de cuadro; los bloques ocultos siguen ocultos.

## Orden de trabajo
1. Base visual en toda la app + Inicio.
2. Entreno. 3. Salud. 4. Hábitos y Ajustes.

El registro de comidas desde Gemini es un proyecto aparte.
