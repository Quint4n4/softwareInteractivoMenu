// Horas y días de las ofertas, en palabras.

/** "18:00" → "6 pm", "09:30" → "9:30 am". */
export function hora12(h: string): string {
  const [hh, mm] = h.split(":");
  const n = Number(hh);
  return `${n % 12 || 12}${mm === "00" ? "" : ":" + mm} ${n < 12 ? "am" : "pm"}`;
}

/** "Hasta las 6 pm" / "Until 6 pm". */
export function hastaHora(h: string, lang: string): string {
  const texto = hora12(h);
  return lang === "en" ? `Until ${texto}` : `Hasta ${/^1\D/.test(texto) ? "la" : "las"} ${texto}`;
}

const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/** Días 0 = lunes … 6 = domingo, ordenados: "Todos los días", "Lunes a viernes", "Lunes y jueves". */
export function resumenDias(dias: number[]): string {
  if (dias.length === 7) return "Todos los días";
  const seguidos = dias.length > 2 && dias[dias.length - 1] - dias[0] === dias.length - 1;
  const nombres = dias.map((d) => DIAS[d]);
  const texto = seguidos ? `${nombres[0]} a ${nombres[nombres.length - 1]}`
    : nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}` : nombres[0] ?? "";
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** "2026-12-31" → "31 de diciembre". */
export const fechaLarga = (f: string) =>
  new Date(f + "T00:00").toLocaleDateString("es-MX", { day: "numeric", month: "long" });
