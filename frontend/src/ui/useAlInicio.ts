import { useEffect } from "react";

/** Las páginas del panel comparten el mismo contenedor con scroll: al abrir una, empieza arriba. */
export function useAlInicio(clave?: unknown): void {
  useEffect(() => { document.querySelector(".acontent")?.scrollTo(0, 0); }, [clave]);
}
