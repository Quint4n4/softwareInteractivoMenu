import { type FormEvent, useState } from "react";

import type { Categoria, Item } from "../api/catalog";
import { apiError, mediaUrl } from "../api/client";
import { deleteOferta, type Oferta, saveOferta } from "../api/promociones";
import { useConfirm } from "../ui/confirm";
import { fechaLarga } from "../ui/horario";
import Icon from "../ui/Icon";
import ProductoPicker from "../ui/ProductoPicker";
import { useAlInicio } from "../ui/useAlInicio";

const PORCENTAJES = [10, 20, 30, 50];
const DIAS = [["L", "Lunes"], ["M", "Martes"], ["Mi", "Miércoles"], ["J", "Jueves"], ["V", "Viernes"], ["S", "Sábado"], ["D", "Domingo"]];

const dinero = (n: number) => "$" + (Number.isInteger(n) ? n : n.toFixed(2));
const redondea = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Fechas de "Termina", contadas con el día de hoy en el horario del negocio. */
function finales(zona: string, actual: string | null): [string, string][] {
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: zona });
  const [a, m, d] = hoy.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  const domingo = iso(new Date(Date.UTC(a, m - 1, d + ((7 - f.getUTCDay()) % 7))));
  const finDeMes = iso(new Date(Date.UTC(a, m, 0)));
  const ops: [string, string][] = [["", "Cuando yo la apague"], [hoy, "Hoy"], [domingo, "Este domingo"], [finDeMes, "Fin de mes"]];
  if (actual) ops.push([actual, `El ${fechaLarga(actual)}`]);
  return ops.filter(([v], i) => ops.findIndex(([x]) => x === v) === i);
}

export default function OfertaForm({ oferta, items, cats, zona, color, onListo, onVolver }: {
  oferta: Oferta | null; items: Item[]; cats: Categoria[]; zona: string; color: string; onListo: () => Promise<void>; onVolver: () => void;
}) {
  const [item, setItem] = useState<Item | null>(items.find((i) => i.id === oferta?.item_id) ?? null);
  const [eligiendo, setEligiendo] = useState(!oferta);
  const [tipo, setTipo] = useState<Oferta["tipo"]>(oferta?.tipo ?? "porcentaje");
  const [valor, setValor] = useState(oferta ? String(Number(oferta.valor)) : "20");
  const [dias, setDias] = useState<number[]>(oferta?.dias ?? [0, 1, 2, 3, 4, 5, 6]);
  const [porHoras, setPorHoras] = useState(Boolean(oferta?.hora_inicio));
  const [desde, setDesde] = useState(oferta?.hora_inicio?.slice(0, 5) ?? "09:00");
  const [hasta, setHasta] = useState(oferta?.hora_fin?.slice(0, 5) ?? "18:00");
  const [termina, setTermina] = useState(oferta?.termina ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();
  useAlInicio(eligiendo);

  if (eligiendo || !item) {
    return <ProductoPicker items={items} cats={cats} onVolver={() => (item ? setEligiendo(false) : onVolver())} onElegir={(i) => { setItem(i); setEligiendo(false); }} />;
  }

  const normal = Number(item.precio);
  const precio = tipo === "precio" ? Number(valor) : redondea(normal * (1 - Number(valor) / 100));
  const valido = valor !== "" && precio > 0 && precio < normal;
  const pct = valido ? Math.round((1 - precio / normal) * 100) : 0;

  async function publicar(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    if (!valido) { setError(`El precio de oferta debe ser menor al normal (${dinero(normal)}).`); return; }
    if (porHoras && desde === hasta) { setError("La hora en que empieza y la hora en que termina son iguales."); return; }
    setBusy(true);
    setError(null);
    try {
      await saveOferta(oferta?.id ?? null, {
        item_id: item.id, tipo, valor, dias, termina: termina || null,
        hora_inicio: porHoras ? desde : null, hora_fin: porHoras ? hasta : null,
      });
      await onListo();
      onVolver();
    } catch (err) {
      setError(apiError(err, "No se pudo guardar la oferta. Revisa tu conexión e intenta de nuevo."));
      setBusy(false);
    }
  }

  async function borrar() {
    if (!oferta || !(await confirm({ title: "Borrar oferta", message: "¿Borrar esta oferta? El producto vuelve a su precio normal.", confirmLabel: "Borrar", danger: true }))) return;
    setBusy(true);
    try {
      await deleteOferta(oferta.id);
      await onListo();
      onVolver();
    } catch (err) {
      setError(apiError(err, "No se pudo borrar la oferta."));
      setBusy(false);
    }
  }

  return (
    <form className="pagina" onSubmit={publicar}>
      <header className="ptop ptop--sub">
        <button type="button" className="iconbtn iconbtn--plano" onClick={onVolver} aria-label="Volver"><Icon name="back" size={22} /></button>
        <h1>{oferta ? "Editar oferta" : "Nueva oferta"}</h1>
      </header>

      <div className="opv" style={{ background: color }} role="img" aria-label={`Vista previa: ${item.nombre}, ${valido ? dinero(precio) : "falta el precio"}, antes ${dinero(normal)}`}>
        <span className="opv__foto">{item.imagen ? <img src={mediaUrl(item.imagen) ?? ""} alt="" /> : <Icon name="image" size={26} />}{valido && <b>−{pct}%</b>}</span>
        <span className="opv__txt"><span>{item.nombre}</span><span><b>{valido ? dinero(precio) : "$—"}</b> <s>{dinero(normal)}</s></span></span>
      </div>

      <button type="button" className="fila" onClick={() => setEligiendo(true)}>
        <span>Producto</span><span className="fila__v"><span>{item.nombre}</span><Icon name="chevron" size={18} /></span>
      </button>
      {item.variantes.some((v) => Number(v.precio_extra)) || item.grupos.length > 0
        ? <p className="fhint">El descuento es sobre los {dinero(normal)}. Los tamaños y extras se cobran completos.</p> : null}

      <h2 className="sub-h" id="o-desc">Descuento</h2>
      <div className="oseg" role="group" aria-labelledby="o-desc">
        {PORCENTAJES.map((p) => {
          const on = tipo === "porcentaje" && Number(valor) === p;
          return <button key={p} type="button" aria-pressed={on} className={on ? "is-on" : ""} onClick={() => { setTipo("porcentaje"); setValor(String(p)); }}>{p}%</button>;
        })}
      </div>
      <label className="olinea">O escribe el precio de oferta
        <input className="field" type="number" inputMode="decimal" min="0.01" step="0.01" value={tipo === "precio" ? valor : ""} placeholder={valido ? String(precio) : ""}
          onChange={(e) => { setTipo("precio"); setValor(e.target.value); }} />
      </label>

      <h2 className="sub-h" id="o-dias">Días</h2>
      <div className="odias" role="group" aria-labelledby="o-dias">
        {DIAS.map(([l, nombre], i) => {
          const on = dias.includes(i);
          return <button key={nombre} type="button" aria-label={nombre} aria-pressed={on} disabled={on && dias.length === 1} className={on ? "is-on" : ""}
            onClick={() => setDias(on ? dias.filter((d) => d !== i) : [...dias, i].sort())}>{l}</button>;
        })}
      </div>

      <h2 className="sub-h" id="o-hora">Horario</h2>
      <div className="oseg" role="group" aria-labelledby="o-hora">
        <button type="button" aria-pressed={!porHoras} className={porHoras ? "" : "is-on"} onClick={() => setPorHoras(false)}>Todo el día</button>
        <button type="button" aria-pressed={porHoras} className={porHoras ? "is-on" : ""} onClick={() => setPorHoras(true)}>Por horas</button>
      </div>
      {porHoras && <>
        <div className="ohoras">
          <label>Desde<input className="field" type="time" value={desde} required onChange={(e) => setDesde(e.target.value)} /></label>
          <label>Hasta<input className="field" type="time" value={hasta} required onChange={(e) => setHasta(e.target.value)} /></label>
        </div>
        {hasta < desde && <p className="fhint">Termina en la madrugada del día siguiente.</p>}
      </>}

      <label className="flabel" htmlFor="o-fin" style={{ marginTop: 24 }}>Termina</label>
      <select id="o-fin" className="field" value={termina} onChange={(e) => setTermina(e.target.value)}>
        {finales(zona, oferta?.termina ?? null).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>

      {oferta && <button type="button" className="txtbtn" style={{ marginTop: 16 }} onClick={borrar} disabled={busy}>Borrar oferta</button>}
      <footer className="pie-fijo">
        {error && <div className="error" role="alert">{error}</div>}
        <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? "Guardando…" : oferta ? "Guardar oferta" : "Publicar oferta"}</button>
      </footer>
    </form>
  );
}
