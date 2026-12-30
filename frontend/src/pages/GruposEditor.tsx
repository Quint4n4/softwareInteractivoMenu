import type { Grupo } from "../api/catalog";
import Icon from "../ui/Icon";

const nuevoId = () => Math.random().toString(36).slice(2, 10);
const opcionVacia = () => ({ id: nuevoId(), nombre: "", nombre_en: "", precio: "" });

/** Quita renglones vacíos y ajusta los límites, para enviarlo al servidor. */
export function limpiarGrupos(grupos: Grupo[]): Grupo[] {
  return grupos.flatMap((g) => {
    const opciones = g.opciones.filter((o) => o.nombre.trim())
      .map((o) => ({ ...o, nombre: o.nombre.trim(), nombre_en: o.nombre_en.trim(), precio: o.precio || "0" }));
    if (!g.nombre.trim() && !opciones.length) return [];
    return [{ ...g, nombre: g.nombre.trim(), nombre_en: g.nombre_en.trim(), max: Math.min(g.max, Math.max(1, opciones.length)), opciones }];
  });
}

/** Qué le falta a los grupos para poder guardarse; `null` si están bien. */
export function errorGrupos(grupos: Grupo[]): string | null {
  for (const g of limpiarGrupos(grupos)) {
    if (!g.nombre) return "Escribe la pregunta de cada grupo de opciones.";
    if (!g.opciones.length) return `Agrega al menos una opción en “${g.nombre}”.`;
  }
  return null;
}

/** Preguntas que el cliente responde al pedir el producto. */
export default function GruposEditor({ grupos, onChange, en }: { grupos: Grupo[]; onChange: (g: Grupo[]) => void; en: boolean }) {
  const cambia = (i: number, p: Partial<Grupo>) => onChange(grupos.map((g, j) => (j === i ? { ...g, ...p } : g)));
  const cambiaOp = (i: number, k: number, p: Partial<Grupo["opciones"][number]>) =>
    cambia(i, { opciones: grupos[i].opciones.map((o, j) => (j === k ? { ...o, ...p } : o)) });

  return (
    <div className="grupos">
      <div>
        <span className="flabel" style={{ margin: 0 }}>Opciones para el cliente</span>
        <div className="fhint" style={{ margin: "2px 0 0" }}>Lo que elige al pedirlo: término, salsa, extras… El precio se suma.</div>
      </div>
      {grupos.map((g, i) => (
        <fieldset key={g.id} className="grupo">
          <legend className="grupo__leg">Grupo {i + 1}</legend>
          <div className="row" style={{ gap: 7 }}>
            <input className="field" value={g.nombre} maxLength={80} placeholder="Ej. ¿Qué tan picante?" aria-label={`Pregunta del grupo ${i + 1}`} onChange={(e) => cambia(i, { nombre: e.target.value })} />
            <button type="button" className="iconbtn iconbtn--xs" aria-label={`Quitar grupo ${i + 1}`} onClick={() => onChange(grupos.filter((_, j) => j !== i))}><Icon name="trash" size={15} /></button>
          </div>
          {en && <input className="field" value={g.nombre_en} maxLength={80} placeholder="En inglés (opcional)" aria-label={`Pregunta del grupo ${i + 1} en inglés`} onChange={(e) => cambia(i, { nombre_en: e.target.value })} />}
          <div className="grupo__reglas">
            <label className="grupo__chk"><input type="checkbox" checked={g.obligatorio} onChange={(e) => cambia(i, { obligatorio: e.target.checked })} /> Obligatorio</label>
            <label className="grupo__chk">{g.obligatorio ? "Debe elegir" : "Puede elegir hasta"}
              <select className="field" value={g.max} onChange={(e) => cambia(i, { max: Number(e.target.value) })}>
                {Array.from({ length: Math.max(g.max, g.opciones.length, 1) }, (_, k) => <option key={k} value={k + 1}>{k + 1}</option>)}
              </select>
            </label>
          </div>
          {g.opciones.map((o, k) => (
            <div key={o.id} className="grupo__op">
              <input className="field" value={o.nombre} maxLength={80} placeholder={k ? "Otra opción" : "Ej. Suave"} aria-label={`Opción ${k + 1} del grupo ${i + 1}`} onChange={(e) => cambiaOp(i, k, { nombre: e.target.value })} />
              <div className="field-money">
                <span>+$</span>
                <input className="field" type="number" step="0.01" min="0" value={o.precio} placeholder="0" aria-label={`Precio extra de la opción ${k + 1} del grupo ${i + 1}`} onChange={(e) => cambiaOp(i, k, { precio: e.target.value })} />
              </div>
              <button type="button" className="iconbtn iconbtn--xs" disabled={g.opciones.length === 1} aria-label={`Quitar opción ${k + 1} del grupo ${i + 1}`} onClick={() => cambia(i, { opciones: g.opciones.filter((_, j) => j !== k) })}><Icon name="trash" size={15} /></button>
              {en && <input className="field grupo__en" value={o.nombre_en} maxLength={80} placeholder="En inglés (opcional)" aria-label={`Opción ${k + 1} del grupo ${i + 1} en inglés`} onChange={(e) => cambiaOp(i, k, { nombre_en: e.target.value })} />}
            </div>
          ))}
          {g.opciones.length < 30 && (
            <button type="button" className="btn btn--soft btn--sm" onClick={() => cambia(i, { opciones: [...g.opciones, opcionVacia()] })}><Icon name="plus" size={14} /> Opción</button>
          )}
        </fieldset>
      ))}
      {grupos.length < 10 && (
        <button type="button" className="btn btn--soft btn--sm" onClick={() => onChange([...grupos, { id: nuevoId(), nombre: "", nombre_en: "", obligatorio: false, max: 1, opciones: [opcionVacia(), opcionVacia()] }])}>
          <Icon name="plus" size={14} /> Grupo de opciones
        </button>
      )}
    </div>
  );
}
