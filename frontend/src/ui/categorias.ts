// Imagen de una categoría: la que subió el negocio o, si no hay, una ilustración
// según su nombre. Si ninguna aplica, quien la pinta usa la foto de un producto.
import { mediaUrl } from "../api/client";

/** Texto sin acentos ni mayúsculas, para comparar "Café" con "cafe". */
export const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Gana la primera que coincida: "Bebidas calientes" es café, no bebida fría.
const ILUSTRACIONES: [RegExp, string][] = [
  [/paquete|combo|promo|bundle/, "paquetes"],
  [/desayun|breakfast|huevo|brunch/, "desayunos"],
  [/cafe|coffee|\bte\b|\btes\b|\btea|calient|\bhot\b/, "cafe"],
  [/bebida|drink|jugo|juice|refresco|\baguas?\b|smoothie|licuado|frappe|limonada/, "bebidas"],
  [/postre|dessert|pastel|cake|helado|galleta|dulce/, "postres"],
  [/comida|lunch|ensalada|salad|platillo|plato|fuerte|entrada/, "comidas"],
];

export function imagenCategoria(c: { nombre: string; imagen: string | null }): { src: string; foto: boolean } | null {
  if (c.imagen) return { src: mediaUrl(c.imagen) ?? "", foto: true };
  const nombre = plano(c.nombre);
  const hallada = ILUSTRACIONES.find(([re]) => re.test(nombre));
  return hallada ? { src: `/ilustra/${hallada[1]}.svg`, foto: false } : null;
}
