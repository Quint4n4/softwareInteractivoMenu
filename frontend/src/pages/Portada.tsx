import { useEffect, useState } from "react";

import { patchBranding } from "../api/branding";
import { type Categoria, type Destacado, type Item, listDestacados, saveDestacados } from "../api/catalog";
import { apiError } from "../api/client";
import { listOfertas, type Oferta, setOfertaActiva } from "../api/promociones";
import type { TituloDestacado } from "../api/public";
import { fechaLarga, hora12, resumenDias } from "../ui/horario";
import Icon from "../ui/Icon";
import ProductoPicker, { Mini } from "../ui/ProductoPicker";
import { useAlInicio } from "../ui/useAlInicio";
import OfertaForm from "./OfertaForm";

const TITULOS: [TituloDestacado, string][] = [["mes", "Producto del mes"], ["nuevo", "Nuevo"], ["recomendado", "Recomendado"]];
const MAX_DESTACADOS = 6; // el servidor aplica el mismo tope
const ZONAS: [string, string][] = [
  ["America/Mexico_City", "Centro de México"], ["America/Cancun", "Quintana Roo"],
  ["America/Mazatlan", "Sinaloa, Nayarit y Baja California Sur"], ["America/Hermosillo", "Sonora"],
  ["America/Ciudad_Juarez", "Ciudad Juárez"], ["America/Tijuana", "Baja California"],
];

function cuando(o: Oferta): string {
  if (o.terminada && o.termina) return `Terminó el ${fechaLarga(o.termina)}`;
  const partes = [resumenDias(o.dias)];
  if (o.hora_inicio && o.hora_fin) partes.push(`de ${hora12(o.hora_inicio.slice(0, 5))} a ${hora12(o.hora_fin.slice(0, 5))}`);
  if (o.termina) partes.push(`hasta el ${fechaLarga(o.termina)}`);
  return partes.join(", ");
}

/** Lo primero que ve el cliente: productos destacados y ofertas. */
export default function Portada({ items, cats, slug, conOfertas, zona, color, onZona, onCambio, onVolver }: {
  items: Item[]; cats: Categoria[]; slug: string; conOfertas: boolean; zona: string; color: string;
  onZona: (z: string) => void; onCambio: () => void; onVolver: () => void;
}) {
  const [destacados, setDestacados] = useState<Destacado[] | null>(null);
  const [ofertas, setOfertas] = useState<Oferta[]>([]);
  const [eligiendo, setEligiendo] = useState(false);
  const [editar, setEditar] = useState<Oferta | "nueva" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useAlInicio(eligiendo || editar);

  async function cargarOfertas() { if (conOfertas) setOfertas(await listOfertas()); }
  useEffect(() => {
    Promise.all([listDestacados().then(setDestacados), cargarOfertas()])
      .catch(() => setError("No se pudo cargar tu portada. Revisa tu conexión y vuelve a entrar."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Ejecuta un cambio y, si falla, lo dice y vuelve a lo que hay guardado. */
  async function cambiar(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      onCambio();
    } catch (e) {
      setError(apiError(e, "No se pudo guardar el cambio. Revisa tu conexión e intenta de nuevo."));
      await Promise.all([listDestacados().then(setDestacados), cargarOfertas()]).catch(() => undefined);
    }
  }
  function guardarDestacados(lista: Destacado[]) {
    setDestacados(lista);
    void cambiar(() => saveDestacados(lista));
  }

  const item = (id: number) => items.find((i) => i.id === id);

  if (eligiendo && destacados) {
    return <ProductoPicker items={items} cats={cats} excluir={destacados.map((d) => d.item_id)} onVolver={() => setEligiendo(false)}
      onElegir={(i) => { guardarDestacados([...destacados, { item_id: i.id, titulo: destacados.some((d) => d.titulo === "mes") ? "nuevo" : "mes" }]); setEligiendo(false); }} />;
  }
  if (editar) {
    return <OfertaForm oferta={editar === "nueva" ? null : editar} items={items} cats={cats} zona={zona} color={color} onVolver={() => setEditar(null)}
      onListo={async () => { await cargarOfertas(); onCambio(); }} />;
  }

  return (
    <div className="pagina">
      <header className="ptop ptop--sub">
        <button type="button" className="iconbtn iconbtn--plano" onClick={onVolver} aria-label="Volver a Productos"><Icon name="back" size={22} /></button>
        <h1>Portada</h1>
      </header>
      {error && <div className="error" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

      <h2 className="sub-h">Destacados</h2>
      {destacados?.map((d) => {
        const it = item(d.item_id);
        const apagado = it && (!it.disponible || it.sin_existencias);
        return (
          <div key={d.item_id} className={"prow prow--dest" + (apagado ? " is-off" : "")}>
            <Mini it={it} />
            <div className="grow">
              <span className="prow__n">{it?.nombre}</span>
              {apagado && <span className="prow__p">Agotado: no sale en la portada</span>}
              <select className="field" aria-label={`Título de ${it?.nombre}`} value={d.titulo}
                onChange={(e) => guardarDestacados(destacados.map((x) => (x === d ? { ...x, titulo: e.target.value as TituloDestacado } : x)))}>
                {TITULOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </div>
            <button type="button" className="iconbtn iconbtn--plano" aria-label={`Quitar ${it?.nombre}`} onClick={() => guardarDestacados(destacados.filter((x) => x !== d))}><Icon name="x" size={20} /></button>
          </div>
        );
      })}
      {destacados?.length === 0 && <p className="fhint">El producto nuevo o del mes sale en grande al abrir tu página.</p>}
      {destacados && destacados.length < MAX_DESTACADOS && <button type="button" className="omas" onClick={() => setEligiendo(true)}><Icon name="plus" size={20} /> Agregar destacado</button>}

      {conOfertas && <>
        <h2 className="sub-h">Ofertas</h2>
        {ofertas.map((o) => {
          const it = item(o.item_id);
          return (
            <div key={o.id} className={"prow" + (o.activo && !o.terminada ? "" : " is-off")}>
              <button type="button" className="prow__main" onClick={() => setEditar(o)}>
                <Mini it={it} />
                <span className="grow">
                  <span className="prow__n">{it?.nombre}</span>
                  <span className="prow__of">{o.precio ? <>${Number(o.precio)} <s>${Number(it?.precio)}</s></> : "Ya no baja el precio: edítala"}</span>
                  <span className="prow__p">{cuando(o)}</span>
                </span>
              </button>
              {!o.terminada && <button type="button" role="switch" className="switch" data-on={o.activo} aria-checked={o.activo} aria-label={`Oferta de ${it?.nombre}`}
                onClick={() => cambiar(async () => { const r = await setOfertaActiva(o.id, !o.activo); setOfertas((l) => l.map((x) => (x.id === o.id ? r : x))); })}><i /></button>}
            </div>
          );
        })}
        <button type="button" className="omas" onClick={() => setEditar("nueva")}><Icon name="plus" size={20} /> Nueva oferta</button>
        {ofertas.length > 0 && <>
          <label className="flabel" htmlFor="p-zona" style={{ marginTop: 12 }}>Hora de tu negocio</label>
          <select id="p-zona" className="field" value={zona} onChange={(e) => {
            const z = e.target.value;
            void cambiar(async () => { await patchBranding({ negocio: { zona_horaria: z } }); onZona(z); await cargarOfertas(); });
          }}>
            {ZONAS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
          <p className="fhint">Con esta hora empiezan y terminan tus ofertas.</p>
        </>}
      </>}

      <a className="btn btn--ghost btn--block overcli" href={`/v/${slug}`} target="_blank" rel="noreferrer">Ver como cliente</a>
    </div>
  );
}
