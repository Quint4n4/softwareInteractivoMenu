import { useState } from "react";

import type { Categoria, Item } from "../api/catalog";
import { mediaUrl } from "../api/client";
import { plano } from "./categorias";
import Icon from "./Icon";
import { useAlInicio } from "./useAlInicio";

/** Foto pequeña del producto, igual en todas las listas del panel. */
export function Mini({ it }: { it: Item | undefined }) {
  return <span className="prow__img">{it?.imagen ? <img src={mediaUrl(it.imagen) ?? ""} alt="" /> : <Icon name={it?.es_paquete ? "box" : "image"} size={20} />}</span>;
}

/** Página para elegir un producto. Los de `excluir` no salen. */
export default function ProductoPicker({ items, cats, excluir = [], onElegir, onVolver }: {
  items: Item[]; cats: Categoria[]; excluir?: number[]; onElegir: (it: Item) => void; onVolver: () => void;
}) {
  useAlInicio();
  const [q, setQ] = useState("");
  const busca = plano(q.trim());
  const grupos = cats
    .map((c) => ({ c, its: items.filter((i) => i.categoria_id === c.id && !excluir.includes(i.id) && plano(i.nombre).includes(busca)).sort((a, b) => a.orden - b.orden) }))
    .filter((g) => g.its.length > 0);
  return (
    <div className="pagina">
      <header className="ptop ptop--sub">
        <button type="button" className="iconbtn iconbtn--plano" onClick={onVolver} aria-label="Volver"><Icon name="back" size={22} /></button>
        <h1>Elige un producto</h1>
      </header>
      <input className="field" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" aria-label="Buscar producto" />
      {grupos.map(({ c, its }) => (
        <section key={c.id}>
          <h2 className="sub-h">{c.nombre}</h2>
          {its.map((it) => (
            <div key={it.id} className="prow">
              <button type="button" className="prow__main" onClick={() => onElegir(it)}>
                <Mini it={it} />
                <span className="grow"><span className="prow__n">{it.nombre}</span><span className="prow__p">${Number(it.precio)}</span></span>
              </button>
            </div>
          ))}
        </section>
      ))}
      {grupos.length === 0 && <p className="vacio">No hay productos que mostrar.</p>}
    </div>
  );
}
