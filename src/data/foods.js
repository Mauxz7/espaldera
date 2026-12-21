// Catálogo de alimentos típicos de Costa Rica con porciones «de mano» y guía rápida (0 React, 0 JSX).

export const FOOD_GROUPS = [
  { id: "proteina", label: "Proteína" },
  { id: "carbo", label: "Carbos" },
  { id: "plato", label: "Platos" },
  { id: "grasa", label: "Grasas" },
  { id: "snack", label: "Snacks" },
  { id: "bebida", label: "Bebidas" },
  { id: "alcohol", label: "Alcohol" },
  { id: "suplemento", label: "Suplementos" },
];

export const HAND_PORTION_GUIDE = [
  {
    id: "palma",
    hand: "Palma",
    emoji: "✋",
    macro: "Proteína",
    detail: "Pollo, res, cerdo o pescado (~120 g cocido)",
  },
  {
    id: "puno",
    hand: "Puño",
    emoji: "✊",
    macro: "Carbos y verduras",
    detail: "Arroz, frijoles, pasta, papa o ensalada (~1 taza)",
  },
  {
    id: "mano_ahuecada",
    hand: "Mano ahuecada",
    emoji: "🤲",
    macro: "Snacks",
    detail: "Galletas, fruta picada o paquete pequeño",
  },
  {
    id: "pulgar",
    hand: "Pulgar",
    emoji: "👍",
    macro: "Grasas",
    detail: "Aceite, mantequilla o aderezo (~1 cda)",
  },
];

export const DEFAULT_FAVORITE_IDS = [
  "arroz",
  "frijoles",
  "pollo",
  "huevo",
  "gallo_pinto",
  "casado",
  "pizza",
  "whey",
];

// 33 alimentos típicos + 4 estimaciones rápidas («no sé qué era»). Valores por porción.
export const FOODS = [
  { id: "arroz", name: "Arroz blanco", group: "carbo", portion: "1 puño (~1 taza cocida)", kcal: 205, protein: 4, emoji: "🍚" },
  { id: "frijoles", name: "Frijoles", group: "carbo", portion: "1 puño (~1 taza)", kcal: 225, protein: 15, emoji: "🫘" },
  { id: "gallo_pinto", name: "Gallo pinto", group: "plato", portion: "1 puño (~1 taza)", kcal: 300, protein: 10, emoji: "🍛" },
  { id: "pollo", name: "Pollo / pechuga", group: "proteina", portion: "1 palma (~120 g cocido)", kcal: 200, protein: 37, emoji: "🍗" },
  { id: "res", name: "Carne de res", group: "proteina", portion: "1 palma", kcal: 260, protein: 31, emoji: "🥩" },
  { id: "cerdo", name: "Cerdo", group: "proteina", portion: "1 palma", kcal: 270, protein: 30, emoji: "🍖" },
  { id: "pescado", name: "Pescado", group: "proteina", portion: "1 palma", kcal: 155, protein: 31, emoji: "🐟" },
  { id: "atun", name: "Atún en lata", group: "proteina", portion: "1 lata escurrida", kcal: 140, protein: 30, emoji: "🥫" },
  { id: "huevo", name: "Huevo", group: "proteina", portion: "1 unidad", kcal: 72, protein: 6, emoji: "🥚" },
  { id: "casado", name: "Casado completo", group: "plato", portion: "1 plato", kcal: 800, protein: 40, emoji: "🍽️" },
  { id: "platano", name: "Plátano maduro", group: "carbo", portion: "1 puño (~3 tajadas)", kcal: 250, protein: 2, emoji: "🍌" },
  { id: "papa", name: "Papa / yuca", group: "carbo", portion: "1 puño", kcal: 140, protein: 3, emoji: "🥔" },
  { id: "pasta", name: "Pasta", group: "carbo", portion: "1 puño (~1 taza)", kcal: 220, protein: 8, emoji: "🍝" },
  { id: "pan", name: "Pan", group: "carbo", portion: "1 rebanada", kcal: 80, protein: 3, emoji: "🍞" },
  { id: "tortilla", name: "Tortilla", group: "carbo", portion: "1 unidad", kcal: 60, protein: 2, emoji: "🫓" },
  { id: "pizza", name: "Pizza", group: "plato", portion: "1 rebanada grande", kcal: 285, protein: 12, emoji: "🍕" },
  { id: "hamburguesa", name: "Hamburguesa", group: "plato", portion: "1 unidad", kcal: 550, protein: 28, emoji: "🍔" },
  { id: "empanada", name: "Empanada", group: "plato", portion: "1 unidad", kcal: 280, protein: 8, emoji: "🥟" },
  { id: "postre", name: "Postre / pastel", group: "snack", portion: "1 porción", kcal: 350, protein: 4, emoji: "🍰" },
  { id: "helado", name: "Helado", group: "snack", portion: "1 bola", kcal: 140, protein: 3, emoji: "🍨" },
  { id: "fruta", name: "Fruta", group: "snack", portion: "1 pieza o puño", kcal: 90, protein: 1, emoji: "🍎" },
  { id: "verduras", name: "Ensalada / verduras", group: "carbo", portion: "1 puño", kcal: 30, protein: 2, emoji: "🥗" },
  { id: "aguacate", name: "Aguacate", group: "grasa", portion: "½ unidad", kcal: 120, protein: 2, emoji: "🥑" },
  { id: "aceite", name: "Aceite / mantequilla", group: "grasa", portion: "1 pulgar (~1 cda)", kcal: 120, protein: 0, emoji: "🫒" },
  { id: "queso", name: "Queso", group: "grasa", portion: "1 rebanada (~30 g)", kcal: 110, protein: 7, emoji: "🧀" },
  { id: "leche", name: "Leche", group: "bebida", portion: "1 taza", kcal: 150, protein: 8, emoji: "🥛" },
  { id: "yogur_griego", name: "Yogur griego", group: "proteina", portion: "1 taza", kcal: 130, protein: 17, emoji: "🥣" },
  { id: "cerveza", name: "Cerveza", group: "alcohol", portion: "1 lata (350 ml)", kcal: 150, protein: 1, emoji: "🍺" },
  { id: "vino", name: "Vino", group: "alcohol", portion: "1 copa", kcal: 125, protein: 0, emoji: "🍷" },
  { id: "trago", name: "Trago (guaro, ron…)", group: "alcohol", portion: "1 shot (45 ml)", kcal: 100, protein: 0, emoji: "🥃" },
  { id: "gaseosa", name: "Gaseosa / fresco azucarado", group: "bebida", portion: "1 vaso o lata", kcal: 140, protein: 0, emoji: "🥤" },
  { id: "whey", name: "Whey", group: "suplemento", portion: "1 scoop (~30 g)", kcal: 120, protein: 24, emoji: "💪" },
  { id: "creatina", name: "Creatina", group: "suplemento", portion: "5 g", kcal: 0, protein: 0, emoji: "🧪" },
  // Comidas «no sé qué era» para estimar en un toque
  { id: "comida_s", name: "Comida pequeña", group: "plato", portion: "1 plato pequeño (estimación)", kcal: 400, protein: 20, emoji: "🥣" },
  { id: "comida_m", name: "Comida normal", group: "plato", portion: "1 plato normal (estimación)", kcal: 700, protein: 35, emoji: "🍽️" },
  { id: "comida_l", name: "Comida grande / buffet", group: "plato", portion: "1 plato grande (estimación)", kcal: 1000, protein: 45, emoji: "🍛" },
  { id: "snack", name: "Snack (galletas, paquete)", group: "snack", portion: "1 paquete o mano ahuecada", kcal: 200, protein: 3, emoji: "🍪" },
];

export const FOOD_BY_ID = Object.fromEntries(FOODS.map((f) => [f.id, f]));
