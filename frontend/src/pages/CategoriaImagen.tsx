import { useEffect, useMemo, useState } from "react";

import { type Categoria, deleteCategoriaImagen, elegirCategoriaImagen, type Item, uploadCategoriaImagen } from "../api/catalog";
import { apiError, mediaUrl } from "../api/client";
import { ILUSTRACIONES, imagenCategoria, urlIlustracion } from "../ui/categorias";
import Icon from "../ui/Icon";
import { useAlInicio } from "../ui/useAlInicio";

type Eleccion = { archivo: File } | { item: Item } | { ilustracion: string } | "automatica" | null;

/** El dueño elige cómo se ve su categoría: su foto, la de un producto o una ilustración. */
export default function CategoriaImagen({ cat, items, onListo, onVolver }: {
  cat: Categoria; items: Item[]; onListo: () => Promise<void>; onVolver: () => void;
}) {
  useAlInicio();
  const [sel, setSel] = useState<Eleccion>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const conFoto = items.filter((i) => i.imagen);
  const propias = conFoto.filter((i) => i.categoria_id === cat.id);
  const fotos = propias.length ? propias : conFoto;

  const archivo = sel && typeof sel === "object" && "archivo" in sel ? sel.archivo : null;
  const local = useMemo(() => (archivo ? URL.createObjectURL(archivo) : null), [archivo]);
  useEffect(() => () => { if (local) URL.revokeObjectURL(local); }, [local]);

  const itemSel = sel === null ? cat.imagen_item_id : typeof sel === "object" && "item" in sel ? sel.item.id : null;
  const iluSel = sel === null ? cat.ilustracion : typeof sel === "object" && "ilustracion" in sel ? sel.ilustracion : "";
  const personalizada = sel === null ? Boolean(cat.imagen || cat.ilustracion) : sel !== "automatica";
  // La misma regla que usa la página del cliente.
  const foto = local ?? mediaUrl(sel === null ? cat.imagen : typeof sel === "object" && "item" in sel ? sel.item.imagen : null);
  const img = foto ? { src: foto, foto: true } : imagenCategoria({ nombre: cat.nombre, imagen: null, ilustracion: iluSel });
  const src = img?.src ?? mediaUrl(propias[0]?.imagen);

  async function guardar() {
    if (sel === null) { onVolver(); return; }
    setBusy(true);
    setError(null);
    try {
      if (sel === "automatica") await deleteCategoriaImagen(cat.id);
      else if ("archivo" in sel) await uploadCategoriaImagen(cat.id, sel.archivo);
      else await elegirCategoriaImagen(cat.id, "item" in sel ? { item_id: sel.item.id } : sel);
      await onListo();
      onVolver();
    } catch (e) {
      setError(apiError(e, "No se pudo guardar la imagen. Revisa tu conexión e intenta de nuevo."));
      setBusy(false);
    }
  }

  return (
    <div className="pagina">
      <header className="ptop ptop--sub">
        <button type="button" className="iconbtn iconbtn--plano" onClick={onVolver} aria-label="Volver"><Icon name="back" size={22} /></button>
        <h1>{cat.nombre}</h1>
      </header>
      <div className="cimg">
        {src ? <img src={src} alt="Así la ven tus clientes" className={img && !img.foto ? "" : "is-foto"} /> : <span className="cimg__nada"><Icon name="image" size={34} /></span>}
        <span>{cat.nombre}</span>
      </div>
      <label className="btn btn--ghost btn--block cimg__subir">
        <Icon name="image" size={18} /> Subir mi imagen
        <input type="file" accept="image/*" aria-label={`Subir imagen de ${cat.nombre}`} onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) setSel({ archivo: f });
        }} />
      </label>
      {fotos.length > 0 && <>
        <h2 className="sub-h">Fotos de tus productos</h2>
        <div className="cimg__fotos">
          {fotos.map((i) => (
            <button key={i.id} type="button" aria-label={`Foto de ${i.nombre}`} aria-pressed={itemSel === i.id} className={itemSel === i.id ? "is-on" : ""} onClick={() => setSel({ item: i })}>
              <img src={mediaUrl(i.imagen) ?? ""} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      </>}
      <h2 className="sub-h">Ilustraciones</h2>
      <div className="cimg__ilus">
        {ILUSTRACIONES.map(([clave, nombre]) => (
          <button key={clave} type="button" aria-label={nombre} title={nombre} aria-pressed={iluSel === clave} className={iluSel === clave ? "is-on" : ""} onClick={() => setSel({ ilustracion: clave })}>
            <img src={urlIlustracion(clave)} alt="" />
          </button>
        ))}
      </div>
      {personalizada && <button type="button" className="txtbtn" style={{ marginTop: 10 }} onClick={() => setSel("automatica")}>Volver a la imagen automática</button>}
      <footer className="pie-fijo">
        {error && <div className="error" role="alert">{error}</div>}
        <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={guardar}>{busy ? "Guardando…" : "Guardar"}</button>
      </footer>
    </div>
  );
}
