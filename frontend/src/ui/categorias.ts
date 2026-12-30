// Imagen de una categoría: la foto que eligió el negocio, la ilustración que eligió
// o, si no eligió ninguna, una según su nombre. Si ninguna aplica, quien la pinta usa la foto de un producto.
import { mediaUrl } from "../api/client";

/** Texto sin acentos ni mayúsculas, para comparar "Café" con "cafe". */
export const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Gana la primera que coincida: "Bebidas calientes" es café, no bebida fría.
const POR_NOMBRE: [RegExp, string][] = [
  [/paquete|combo|promo|bundle/, "paquetes"],
  [/desayun|breakfast|huevo|brunch/, "desayunos"],
  [/hamburgues|burger/, "hamburguesa"],
  [/pizza/, "pizza"],
  [/taco/, "tacos"],
  [/sushi|maki|nigiri/, "sushi"],
  [/\bsopas?\b|soup|caldo|ramen|pozole/, "sopa"],
  [/\bpapas?\b|fries|botana|snack/, "papas"],
  [/helado|nieve|ice cream|paleta/, "helado"],
  [/\bdonas?\b|donut|doughnut/, "dona"],
  [/labial|maquillaje|makeup|belleza|beauty|cosmetic/, "labial"],
  [/cafe|coffee|\bte\b|\btes\b|\btea|calient|\bhot\b/, "cafe"],
  [/bebida|drink|jugo|juice|refresco|\baguas?\b|smoothie|licuado|frappe|limonada/, "bebidas"],
  [/postre|dessert|pastel|cake|galleta|dulce/, "postres"],
  [/comida|lunch|ensalada|salad|platillo|plato|fuerte|entrada/, "comidas"],
];

/** Las que el dueño puede elegir. El servidor acepta estas mismas (catalog.models.Ilustracion). */
export const ILUSTRACIONES: [string, string][] = [
  ["paquetes", "Paquetes"], ["desayunos", "Desayunos"], ["comidas", "Comidas"], ["cafe", "Café"],
  ["bebidas", "Bebidas"], ["postres", "Postres"], ["hamburguesa", "Hamburguesas"], ["pizza", "Pizza"],
  ["tacos", "Tacos"], ["papas", "Papas"], ["sopa", "Sopas"], ["sushi", "Sushi"],
  ["helado", "Helados"], ["dona", "Donas"], ["labial", "Belleza"], ["bolsa", "Tienda"],
];
export const urlIlustracion = (clave: string) => `/ilustra/${clave}.svg`;

export function imagenCategoria(c: { nombre: string; imagen: string | null; ilustracion: string }): { src: string; foto: boolean } | null {
  if (c.imagen) return { src: mediaUrl(c.imagen) ?? "", foto: true };
  if (c.ilustracion) return { src: urlIlustracion(c.ilustracion), foto: false };
  const nombre = plano(c.nombre);
  const hallada = POR_NOMBRE.find(([re]) => re.test(nombre));
  return hallada ? { src: urlIlustracion(hallada[1]), foto: false } : null;
}
