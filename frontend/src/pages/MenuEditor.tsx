import { type FormEvent, type ReactNode, useState } from "react";

import { useConfirm } from "../ui/confirm";

import {
  addItemFoto,
  type Categoria,
  type Coleccion,
  type Item,
  type ItemInput,
  createCategoria,
  createColeccion,
  createItem,
  createVariante,
  deleteCategoria,
  deleteItem,
  deleteItemFoto,
  deleteVariante,
  setDisponible,
  updateCategoria,
  updateItem,
  updateVariante,
  uploadItemImagen,
} from "../api/catalog";
import { apiError, mediaUrl } from "../api/client";
import { imagenCategoria } from "../ui/categorias";
import Icon from "../ui/Icon";
import CategoriaImagen from "./CategoriaImagen";
import GruposEditor, { errorGrupos, limpiarGrupos } from "./GruposEditor";

// Este editor sirve para el MENÚ y para el CATÁLOGO: ambos comparten estructura
// (colección → categorías → ítems → variantes). El 'kind' cambia los textos y
// activa campos propios del catálogo (SKU, stock).
type Kind = "menu" | "catalogo";

interface Labels {
  item: string;
  nuevo: string;
  editar: string;
  guardar: string;
  agregar: string;
  nombrePh: string;
  nombreLabel: string;
  vacioTitulo: string;
  vacioDesc: string;
  crear: string;
  borrarItem: string;
  borrarCat: string;
  sinItems: string;
  vistaEn: string;
}

function labelsFor(kind: Kind): Labels {
  if (kind === "catalogo") {
    return {
      item: "producto",
      nuevo: "Nuevo producto",
      editar: "Editar producto",
      guardar: "Guardar producto",
      agregar: "Agregar producto",
      nombrePh: "Ej. Café en grano 250g",
      nombreLabel: "Nombre del producto",
      vacioTitulo: "Aún no tienes un catálogo",
      vacioDesc: "Créalo para empezar a agregar categorías y productos.",
      crear: "Crear mi catálogo",
      borrarItem: "¿Borrar este producto?",
      borrarCat: "¿Borrar esta categoría y sus productos?",
      sinItems: "Sin productos todavía.",
      vistaEn: "Así se ve en la tienda",
    };
  }
  return {
    item: "platillo",
    nuevo: "Nuevo platillo",
    editar: "Editar platillo",
    guardar: "Guardar platillo",
    agregar: "Agregar platillo",
    nombrePh: "Ej. Cappuccino",
    nombreLabel: "Nombre del platillo",
    vacioTitulo: "Aún no tienes un menú",
    vacioDesc: "Créalo para empezar a agregar categorías y platillos.",
    crear: "Crear mi menú",
    borrarItem: "¿Borrar este platillo?",
    borrarCat: "¿Borrar esta categoría y sus platillos?",
    sinItems: "Sin platillos todavía.",
    vistaEn: "Así se ve en el menú",
  };
}

function money(p: string): string {
  const n = Number(p);
  return "$" + (Number.isInteger(n) ? n.toString() : n.toFixed(2));
}

// Nombre en inglés guardado en el i18n de una categoría (cadena vacía si no hay).
function catEnNombre(cat: Categoria): string {
  const en = (cat.i18n as Record<string, { nombre?: string }>)?.en;
  return en?.nombre ?? "";
}

interface VarDraft {
  id?: number;
  nombre: string;
  precio_extra: string;
  stock: string;
}

interface SheetState {
  item: Item | null;
  catId: number;
}

const MAX_FOTOS = 5; // además de la principal; el servidor aplica el mismo tope

function FotoMini({ src, onQuitar }: { src: string; onQuitar: () => void }) {
  return (
    <div className="irow__thumb" style={{ width: 58, height: 58, position: "relative" }}>
      <img src={src} alt="" />
      <button type="button" className="iconbtn iconbtn--xxs" style={{ position: "absolute", top: 2, right: 2 }} onClick={onQuitar} aria-label="Quitar foto"><Icon name="x" size={12} /></button>
    </div>
  );
}

/** Imagen de la categoría tal como la ve el cliente. Tocarla abre la página para cambiarla. */
function CatImagen({ cat, foto, onAbrir }: { cat: Categoria; foto: string | null; onAbrir: () => void }) {
  const img = imagenCategoria(cat);
  const src = img?.src ?? mediaUrl(foto);
  return (
    <span className="catimg">
      <button type="button" aria-label={`Cambiar imagen de ${cat.nombre}`} onClick={onAbrir}>
        {src ? <img src={src} alt="" className={img && !img.foto ? "" : "is-foto"} /> : <Icon name="image" size={20} />}
      </button>
    </span>
  );
}

function ItemSheet({
  state,
  cats,
  onClose,
  onSaved,
  enActive,
  kind,
  seVende,
  L,
  slug,
}: {
  state: SheetState;
  cats: Categoria[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  enActive: boolean;
  kind: Kind;
  seVende: boolean;
  L: Labels;
  slug: string;
}) {
  const it = state.item;
  const [nombre, setNombre] = useState(it?.nombre ?? "");
  const [precio, setPrecio] = useState(it?.precio ?? "");
  const [catId, setCatId] = useState<number>(it?.categoria_id ?? state.catId);
  const [descripcion, setDescripcion] = useState(it?.descripcion ?? "");
  const [destacado, setDestacado] = useState((it?.destacado || it?.etiqueta === "Favorito") ?? false);
  const [agotado, setAgotado] = useState(it ? !it.disponible : false);
  const [paquete, setPaquete] = useState(it?.es_paquete ?? false);
  const [incluye, setIncluye] = useState<string[]>(it?.incluye ?? []);
  const [sku, setSku] = useState(it?.sku ?? "");
  const [stock, setStock] = useState<string>(it?.stock != null ? String(it.stock) : "");
  const [tiempoPrep, setTiempoPrep] = useState<string>(it?.tiempo_preparacion != null ? String(it.tiempo_preparacion) : "");
  const [limiteDiario, setLimiteDiario] = useState<string>(it?.limite_diario != null ? String(it.limite_diario) : "");
  const [vars, setVars] = useState<VarDraft[]>(
    it?.variantes.map((v) => ({ id: v.id, nombre: v.nombre, precio_extra: v.precio_extra, stock: v.stock != null ? String(v.stock) : "" })) ?? [],
  );
  const [grupos, setGrupos] = useState(it?.grupos ?? []);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fotos, setFotos] = useState(it?.fotos ?? []);
  const [nuevasFotos, setNuevasFotos] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [mas, setMas] = useState(false);
  // Si algo falla después de crear el producto, reintentar lo actualiza en vez de duplicarlo.
  const [guardado, setGuardado] = useState<Item | null>(it);
  // Traducción al inglés (si el negocio tiene el idioma activo).
  const enInit = ((it?.i18n ?? {}) as Record<string, { nombre?: string; descripcion?: string; incluye?: string[] }>).en ?? {};
  const [nombreEn, setNombreEn] = useState(enInit.nombre ?? "");
  const [descEn, setDescEn] = useState(enInit.descripcion ?? "");
  const [incluyeEn, setIncluyeEn] = useState<string[]>(enInit.incluye ?? []);
  const preview = file ? URL.createObjectURL(file) : mediaUrl(it?.imagen ?? null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const mal = errorGrupos(grupos);
    if (mal) { setError(mal); return; }
    setBusy(true);
    setError(null);
    try {
      const payload: ItemInput = {
        categoria_id: catId,
        nombre,
        precio,
        descripcion,
        es_paquete: paquete,
        incluye: paquete ? incluye.map((s) => s.trim()).filter(Boolean) : [],
        etiqueta: destacado ? "Favorito" : "",
        tiempo_preparacion: tiempoPrep.trim() === "" ? null : Number(tiempoPrep),
        limite_diario: limiteDiario.trim() === "" ? null : Number(limiteDiario),
        grupos: limpiarGrupos(grupos),
      };
      if (kind === "catalogo") {
        payload.sku = sku.trim();
        payload.stock = stock.trim() === "" ? null : Number(stock);
      }
      if (enActive) {
        // Solo guardamos campos con texto; vacío => se respeta el español (fallback).
        const en: Record<string, unknown> = {};
        if (nombreEn.trim()) en.nombre = nombreEn.trim();
        if (descEn.trim()) en.descripcion = descEn.trim();
        if (paquete) {
          const inc = incluyeEn.map((s) => s.trim()).filter(Boolean);
          if (inc.length) en.incluye = inc;
        }
        const i18n: Record<string, unknown> = { ...(it?.i18n ?? {}) };
        if (Object.keys(en).length) i18n.en = en;
        else delete i18n.en;
        payload.i18n = i18n;
      }
      const saved = guardado ? await updateItem(guardado.id, payload) : await createItem(payload);
      setGuardado(saved);

      if (file) {
        await uploadItemImagen(saved.id, file);
        setFile(null);
      }
      for (const f of saved.fotos) {
        if (!fotos.some((x) => x.id === f.id)) await deleteItemFoto(saved.id, f.id);
      }
      const subidas = [...fotos];
      for (const [i, f] of nuevasFotos.entries()) {
        subidas.push(await addItemFoto(saved.id, f));
        setFotos([...subidas]);
        setNuevasFotos(nuevasFotos.slice(i + 1));
      }

      if (saved.disponible === agotado) {
        await setDisponible(saved.id, !agotado);
      }

      // Variantes: se actualizan en su lugar, para no romper carritos ni pedidos que ya las usan.
      const quedan = vars.filter((v) => v.nombre.trim());
      for (const v of saved.variantes) {
        if (!quedan.some((x) => x.id === v.id)) await deleteVariante(v.id);
      }
      const listas: VarDraft[] = [];
      for (const [i, v] of quedan.entries()) {
        const datos = {
          nombre: v.nombre.trim(),
          precio_extra: v.precio_extra || "0",
          stock: v.stock.trim() === "" ? null : Number(v.stock),
        };
        const r = v.id ? await updateVariante(v.id, datos) : await createVariante({ item_id: saved.id, ...datos });
        listas.push({ ...v, id: r.id });
        setVars([...listas, ...quedan.slice(i + 1)]);
      }

      await onSaved();
      onClose();
    } catch (err) {
      setError(apiError(err, "No se pudo guardar. Revisa tu conexión e intenta de nuevo."));
    } finally {
      setBusy(false);
    }
  }

  async function copiarEnlace() {
    if (!guardado) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/v/${slug}?p=${guardado.id}`);
      setCopiado(true);
    } catch {
      setError("No se pudo copiar el enlace.");
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <form className="sheet sheet--wide" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet__head spread">
          <span className="display" style={{ fontSize: 18 }}>{it ? L.editar : L.nuevo}</span>
          <button type="button" className="iconbtn iconbtn--xs" onClick={onClose} aria-label="Cerrar"><Icon name="x" size={16} /></button>
        </div>

        <div className="sheet__cols">
        <div className="sheet__body col" style={{ gap: 14 }}>
          <div className="row" style={{ gap: 14, alignItems: "flex-start" }}>
            <label
              className="irow__thumb"
              style={{ width: 84, height: 84, borderRadius: 14, flexDirection: "column", gap: 2, cursor: "pointer", overflow: "hidden", position: "relative" }}
              title="Subir foto"
            >
              {preview ? (
                <img src={preview} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <>
                  <Icon name="image" size={22} />
                  <span style={{ fontSize: 9, fontWeight: 700 }}>Foto</span>
                </>
              )}
              <input
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <div className="grow">
              <label className="flabel">{L.nombreLabel}</label>
              <input className="field" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={L.nombrePh} required />
            </div>
          </div>

          <div className="row" style={{ gap: 12, alignItems: "flex-end" }}>
            <div style={{ width: 130 }}>
              <label className="flabel">Precio</label>
              <div className="field-money">
                <span>$</span>
                <input className="field" type="number" step="0.01" min="0" value={precio} onChange={(e) => setPrecio(e.target.value)} required style={{ border: 0, padding: "12px 4px" }} />
              </div>
            </div>
            <div className="grow">
              <label className="flabel">Categoría</label>
              <select className="field" value={catId} onChange={(e) => setCatId(Number(e.target.value))}>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="flabel">Descripción</label>
            <textarea className="field" rows={2} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder={kind === "catalogo" ? "Material, medidas, modo de uso…" : "Ingredientes, notas…"} />
          </div>

          <GruposEditor grupos={grupos} onChange={setGrupos} en={enActive} />

          <button type="button" className="mas-op" aria-expanded={mas} onClick={() => setMas(!mas)}>
            Más opciones <Icon name="chevron" size={18} style={{ transform: mas ? "rotate(90deg)" : undefined }} />
          </button>
          {mas && <>
          <div>
            <span className="flabel">Más fotos ({fotos.length + nuevasFotos.length} de {MAX_FOTOS})</span>
            <div className="row wrap" style={{ gap: 8 }}>
              {fotos.map((f) => (
                <FotoMini key={f.id} src={mediaUrl(f.imagen) ?? ""} onQuitar={() => setFotos(fotos.filter((x) => x.id !== f.id))} />
              ))}
              {nuevasFotos.map((f, i) => (
                <FotoMini key={`${f.name}-${i}`} src={URL.createObjectURL(f)} onQuitar={() => setNuevasFotos(nuevasFotos.filter((_, j) => j !== i))} />
              ))}
              {fotos.length + nuevasFotos.length < MAX_FOTOS && (
                <label className="irow__thumb" style={{ width: 58, height: 58, cursor: "pointer" }} title="Agregar fotos">
                  <Icon name="plus" size={18} />
                  <input type="file" accept="image/*" multiple style={{ display: "none" }} aria-label="Agregar fotos"
                    onChange={(e) => {
                      const libres = MAX_FOTOS - fotos.length - nuevasFotos.length;
                      setNuevasFotos([...nuevasFotos, ...Array.from(e.target.files ?? []).slice(0, libres)]);
                      e.target.value = "";
                    }} />
                </label>
              )}
            </div>
          </div>

          {kind === "menu" && seVende && <div className="row" style={{ gap: 12, alignItems: "flex-end" }}>
            <div className="grow">
              <label className="flabel">Tiempo de preparación (min)</label>
              <input className="field" type="number" min="0" value={tiempoPrep} onChange={(e) => setTiempoPrep(e.target.value)} placeholder="Ej. 15" />
            </div>
            <div className="grow">
              <label className="flabel">Límite por día</label>
              <input className="field" type="number" min="0" value={limiteDiario} onChange={(e) => setLimiteDiario(e.target.value)} placeholder="Sin límite" />
            </div>
          </div>}

          {kind === "catalogo" && (
            <div className="row" style={{ gap: 12, alignItems: "flex-end" }}>
              <div className="grow">
                <label className="flabel">SKU / código (opcional)</label>
                <input className="field" value={sku} onChange={(e) => setSku(e.target.value)} placeholder="Ej. CAFE-250" />
              </div>
              <div style={{ width: 130 }}>
                <label className="flabel">Existencias</label>
                <input className="field" type="number" min="0" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Sin control" />
              </div>
            </div>
          )}
          {kind === "catalogo" && (
            <div className="fhint" style={{ margin: "-8px 0 0" }}>
              Las existencias bajan con cada pedido confirmado y al llegar a cero se marca “Agotado”. Déjalo vacío si no quieres llevar la cuenta.
            </div>
          )}

          <div className="row wrap" style={{ gap: 9 }}>
            <button type="button" className={"opt-tog" + (destacado ? " is-on" : "")} onClick={() => setDestacado(!destacado)}>
              <Icon name="star" size={15} /> Destacado
            </button>
            <button type="button" className={"opt-tog" + (agotado ? " is-on is-sold" : "")} onClick={() => setAgotado(!agotado)}>
              <Icon name="alert" size={15} /> Agotado
            </button>
            <button type="button" className={"opt-tog" + (paquete ? " is-on" : "")} onClick={() => setPaquete(!paquete)}>
              <Icon name="box" size={15} /> Paquete
            </button>
          </div>

          {paquete && (
            <div className="varbox">
              <div className="spread" style={{ marginBottom: 8 }}>
                <span className="flabel" style={{ margin: 0 }}>Incluye</span>
                <button type="button" className="btn btn--soft btn--sm" onClick={() => setIncluye([...incluye, ""])}>
                  <Icon name="plus" size={14} /> Añadir
                </button>
              </div>
              {incluye.length === 0 && <div className="fhint" style={{ margin: 0 }}>Agrega lo que incluye el paquete.</div>}
              <div className="col" style={{ gap: 7 }}>
                {incluye.map((line, i) => (
                  <div key={i} className="row" style={{ gap: 7 }}>
                    <input className="field" value={line} onChange={(e) => setIncluye(incluye.map((x, j) => (j === i ? e.target.value : x)))} placeholder="Ej. Café americano" />
                    <button type="button" className="iconbtn iconbtn--xs" onClick={() => setIncluye(incluye.filter((_, j) => j !== i))}><Icon name="trash" size={15} /></button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {enActive && (
            <div className="varbox">
              <div className="row" style={{ gap: 7, alignItems: "center", marginBottom: 10 }}>
                <Icon name="globe" size={15} />
                <span className="flabel" style={{ margin: 0 }}>Traducción al inglés (English)</span>
              </div>
              <label className="flabel">Nombre (EN)</label>
              <input className="field" value={nombreEn} onChange={(e) => setNombreEn(e.target.value)} placeholder="Name in English" />
              <label className="flabel" style={{ marginTop: 10 }}>Descripción (EN)</label>
              <textarea className="field" rows={2} value={descEn} onChange={(e) => setDescEn(e.target.value)} placeholder="Description in English" />
              {paquete && (
                <div style={{ marginTop: 10 }}>
                  <div className="spread" style={{ marginBottom: 8 }}>
                    <span className="flabel" style={{ margin: 0 }}>Incluye (EN)</span>
                    <button type="button" className="btn btn--soft btn--sm" onClick={() => setIncluyeEn([...incluyeEn, ""])}>
                      <Icon name="plus" size={14} /> Añadir
                    </button>
                  </div>
                  <div className="col" style={{ gap: 7 }}>
                    {incluyeEn.map((line, i) => (
                      <div key={i} className="row" style={{ gap: 7 }}>
                        <input className="field" value={line} onChange={(e) => setIncluyeEn(incluyeEn.map((x, j) => (j === i ? e.target.value : x)))} placeholder="e.g. Americano coffee" />
                        <button type="button" className="iconbtn iconbtn--xs" onClick={() => setIncluyeEn(incluyeEn.filter((_, j) => j !== i))}><Icon name="trash" size={15} /></button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="fhint" style={{ marginTop: 8 }}>Si dejas un campo vacío, se muestra el texto en español.</div>
            </div>
          )}

          <div className="varbox">
            <div className="spread" style={{ marginBottom: 8 }}>
              <div>
                <span className="flabel" style={{ margin: 0 }}>{kind === "catalogo" ? "Tonos, tallas o tamaños" : "Tamaños o versiones"}</span>
                <div className="fhint" style={{ margin: "2px 0 0" }}>El cliente elige uno. El precio se suma al del {L.item}.</div>
              </div>
              <button type="button" className="btn btn--soft btn--sm" onClick={() => setVars([...vars, { nombre: "", precio_extra: "0", stock: "" }])}>
                <Icon name="plus" size={14} /> Añadir
              </button>
            </div>
            <div className="col" style={{ gap: 7 }}>
              {vars.map((v, i) => (
                <div key={i} className="row" style={{ gap: 7 }}>
                  <input className="field" value={v.nombre} placeholder={kind === "catalogo" ? "Ej. Rojo" : "Ej. Grande"} aria-label="Nombre de la opción" onChange={(e) => setVars(vars.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))} />
                  <div className="field-money" style={{ width: 116, flex: "none" }}>
                    <span>+$</span>
                    <input className="field" type="number" step="0.01" value={v.precio_extra} onChange={(e) => setVars(vars.map((x, j) => (j === i ? { ...x, precio_extra: e.target.value } : x)))} style={{ border: 0, padding: "10px 4px" }} />
                  </div>
                  {kind === "catalogo" && (
                    <input className="field" type="number" min="0" style={{ width: 84, flex: "none" }} value={v.stock} placeholder="Exist." aria-label="Existencias de la opción" onChange={(e) => setVars(vars.map((x, j) => (j === i ? { ...x, stock: e.target.value } : x)))} />
                  )}
                  <button type="button" className="iconbtn iconbtn--xs" onClick={() => setVars(vars.filter((_, j) => j !== i))}><Icon name="trash" size={15} /></button>
                </div>
              ))}
            </div>
          </div>
          </>}
        </div>

        <aside className="pv">
          <div className="pv__title">Vista previa</div>

          <div className="pv__hint">{L.vistaEn}</div>
          <div className="pv-tarj">
            <div className="pv-tarj__foto">
              {preview ? <img src={preview} alt="" /> : <Icon name={paquete ? "box" : "image"} size={26} />}
              {seVende && <span className="pv-tarj__mas"><Icon name="plus" size={16} stroke={2.6} /></span>}
            </div>
            <b>{money(precio || "0")}</b>
            <span>{nombre || L.nombreLabel}</span>
          </div>

          <div className="pv__hint">Al tocar el {L.item}</div>
          <div className="pv-ficha">
            <div className="pv-ficha__foto">
              {preview ? <img src={preview} alt="" /> : <Icon name={paquete ? "box" : "image"} size={30} />}
            </div>
            <div className="pv-ficha__txt">
              <b>{money(precio || "0")}</b>
              <strong>{nombre || L.nombreLabel}</strong>
              {descripcion && <p>{descripcion}</p>}
              {paquete && incluye.filter((s) => s.trim()).map((p, i) => <div key={i}>✓ {p}</div>)}
            </div>
            {limpiarGrupos(grupos).map((g) => (
              <div key={g.id} className="pv-ficha__g">
                <b>{g.nombre}</b>{seVende && <small>{g.obligatorio ? "Obligatorio" : `Hasta ${g.max}`}</small>}
                {g.opciones.map((o) => <div key={o.id}><span>{o.nombre}</span><span>{Number(o.precio) > 0 ? `+${money(o.precio)}` : ""}</span></div>)}
              </div>
            ))}
          </div>

          <div className="pv__note">
            En el menú la foto se recorta en cuadrado: deja el {L.item} al centro.
          </div>
        </aside>
        </div>

        {error && <div className="error" role="alert" style={{ margin: "0 20px 10px" }}>{error}</div>}
        <div className="sheet__foot spread">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
          {guardado && (
            <button type="button" className="btn btn--soft" onClick={copiarEnlace} style={{ marginLeft: "auto", marginRight: 8 }}>
              <Icon name="link" size={15} /> {copiado ? "Copiado" : "Copiar enlace"}
            </button>
          )}
          <button type="submit" className="btn btn--primary" disabled={busy || !nombre || !precio}>
            {busy ? "Guardando…" : L.guardar}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function MenuEditor({
  coleccion,
  cats,
  items,
  reload,
  idiomas,
  kind = "menu",
  seVende,
  slug,
  selector,
  onPortada,
}: {
  coleccion: Coleccion | null;
  cats: Categoria[];
  items: Item[];
  reload: () => Promise<void>;
  idiomas: string[];
  kind?: Kind;
  /** False en un menú de solo ver: no hay pedidos que limitar ni botón de agregar. */
  seVende: boolean;
  slug: string;
  selector?: ReactNode;
  onPortada: () => void;
}) {
  const L = labelsFor(kind);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [ordenar, setOrdenar] = useState(false);
  const [catSel, setCatSel] = useState<number | null>(null);
  const [imgCat, setImgCat] = useState<number | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  /** Ejecuta un cambio, recarga la lista y, si falla, lo dice. */
  async function cambiar(fn: () => Promise<unknown>) {
    setAviso(null);
    try {
      await fn();
    } catch (e) {
      setAviso(apiError(e, "No se pudo guardar el cambio. Revisa tu conexión e intenta de nuevo."));
    }
    await reload();
  }
  const enActive = idiomas.includes("en");
  // Arrastrar para reordenar ítems dentro de su categoría.
  const [drag, setDrag] = useState<{ catId: number; index: number } | null>(null);
  const [over, setOver] = useState<number | null>(null);

  async function crearColeccion() {
    await cambiar(() => createColeccion({ tipo: kind, nombre: kind === "catalogo" ? "Catálogo" : "Menú" }));
  }

  async function addCategoria() {
    if (!coleccion) return;
    await cambiar(() => createCategoria({ coleccion_id: coleccion.id, nombre: "Nueva categoría", orden: cats.length }));
  }

  async function renameCategoria(cat: Categoria, nombre: string) {
    if (nombre.trim() && nombre !== cat.nombre) {
      await cambiar(() => updateCategoria(cat.id, { nombre: nombre.trim() }));
    }
  }

  async function renameCategoriaEn(cat: Categoria, nombreEn: string) {
    const v = nombreEn.trim();
    if (v === catEnNombre(cat)) return;
    const i18n: Record<string, unknown> = { ...(cat.i18n ?? {}) };
    if (v) i18n.en = { nombre: v };
    else delete i18n.en;
    await cambiar(() => updateCategoria(cat.id, { i18n }));
  }

  async function moveCategoria(idx: number, dir: number) {
    const j = idx + dir;
    if (j < 0 || j >= cats.length) return;
    const a = cats[idx];
    const b = cats[j];
    await cambiar(() => Promise.all([
      updateCategoria(a.id, { orden: b.orden }),
      updateCategoria(b.id, { orden: a.orden }),
    ]));
  }

  const confirm = useConfirm();

  async function removeCategoria(id: number) {
    if (!(await confirm({ title: "Borrar categoría", message: L.borrarCat, confirmLabel: "Borrar", danger: true }))) return;
    await cambiar(() => deleteCategoria(id));
  }

  async function moveItem(catItems: Item[], idx: number, dir: number) {
    const j = idx + dir;
    if (j < 0 || j >= catItems.length) return;
    const a = catItems[idx];
    const b = catItems[j];
    await cambiar(() => Promise.all([
      updateItem(a.id, { orden: b.orden }),
      updateItem(b.id, { orden: a.orden }),
    ]));
  }

  // Mueve un ítem de una posición a otra (arrastrar y soltar) y reasigna el orden.
  async function reorderItems(catItems: Item[], from: number, to: number) {
    if (from === to) return;
    const arr = [...catItems];
    const [moved] = arr.splice(from, 1);
    arr.splice(to, 0, moved);
    await cambiar(() => Promise.all(arr
      .map((it, idx) => [it, idx] as const)
      .filter(([it, idx]) => it.orden !== idx)
      .map(([it, idx]) => updateItem(it.id, { orden: idx }))));
  }

  async function toggleAgotado(it: Item) {
    await cambiar(() => setDisponible(it.id, !it.disponible));
  }

  async function removeItem(id: number) {
    if (!(await confirm({ title: `Borrar ${L.item}`, message: L.borrarItem, confirmLabel: "Borrar", danger: true }))) return;
    await cambiar(() => deleteItem(id));
  }

  if (!coleccion) {
    return (
      <div className="meditor">
        <header className="ptop"><h1>Productos</h1></header>
        {selector}
        <h2 className="sub-h">{L.vacioTitulo}</h2>
        <p className="muted" style={{ fontSize: 14 }}>{L.vacioDesc}</p>
        <button className="btn btn--primary" onClick={crearColeccion}><Icon name="plus" size={16} /> {L.crear}</button>
      </div>
    );
  }

  const conImagen = cats.find((c) => c.id === imgCat);
  if (conImagen) return <CategoriaImagen cat={conImagen} items={items.filter((i) => cats.some((c) => c.id === i.categoria_id))} onListo={reload} onVolver={() => setImgCat(null)} />;

  const cat = cats.find((c) => c.id === catSel) ?? cats[0];
  const visibles = items.filter((i) => i.categoria_id === cat?.id).sort((a, b) => a.orden - b.orden);

  return (
    <div className="meditor">
      <header className="ptop">
        <h1>{ordenar ? "Ordenar" : "Productos"}</h1>
        {ordenar ? (
          <button className="btn btn--primary" onClick={() => setOrdenar(false)}>Listo</button>
        ) : (
          <button className="btn btn--primary" disabled={cats.length === 0} onClick={() => setSheet({ item: null, catId: cat?.id ?? 0 })}>
            <Icon name="plus" size={18} /> Agregar
          </button>
        )}
      </header>
      {aviso && <div className="error" role="alert" style={{ marginBottom: 14 }}>{aviso}</div>}

      {!ordenar && (
        <>
          {items.length > 0 && (
            <button className="fila fila--portada" onClick={onPortada}>
              <span>Portada</span><span className="fila__v"><span>Lo primero que ven tus clientes</span><Icon name="chevron" size={18} /></span>
            </button>
          )}
          {selector}
          <nav className="tabs" aria-label="Categorías">
            {cats.map((c) => (
              <button key={c.id} className={"tab" + (c.id === cat?.id ? " is-on" : "")} aria-pressed={c.id === cat?.id} onClick={() => setCatSel(c.id)}>{c.nombre}</button>
            ))}
          </nav>
          <div className="prow-h">
            <button className="txtbtn" onClick={() => setOrdenar(true)}>Ordenar y categorías</button>
            {visibles.length > 0 && <span>Disponible</span>}
          </div>
          {visibles.map((it) => (
            <div key={it.id} className={"prow" + (it.disponible ? "" : " is-off")}>
              <button className="prow__main" onClick={() => setSheet({ item: it, catId: it.categoria_id })}>
                <span className="prow__img">
                  {it.imagen ? <img src={mediaUrl(it.imagen) ?? ""} alt="" /> : <Icon name={it.es_paquete ? "box" : "image"} size={20} />}
                </span>
                <span className="grow">
                  <span className="prow__n">{it.nombre}</span>
                  <span className="prow__p">{money(it.precio)}{kind === "catalogo" && it.stock != null ? ` · ${it.stock} en existencia` : ""}</span>
                </span>
              </button>
              {!it.disponible && <span className="prow__off">Agotado</span>}
              <button type="button" role="switch" className="switch" data-on={it.disponible} aria-checked={it.disponible} aria-label={`${it.nombre} disponible`} onClick={() => toggleAgotado(it)}><i /></button>
            </div>
          ))}
          {visibles.length === 0 && <p className="vacio">{cats.length ? L.sinItems : "Crea tu primera categoría en “Ordenar y categorías”."}</p>}
        </>
      )}

      {ordenar && <>
      <button className="btn btn--ghost" onClick={addCategoria} style={{ marginBottom: 14 }}><Icon name="plus" size={16} /> Categoría</button>

      <div className="col" style={{ gap: 14 }}>
        {cats.map((cat, ci) => {
          const catItems = items.filter((i) => i.categoria_id === cat.id).sort((a, b) => a.orden - b.orden);
          return (
            <section key={cat.id} className="catblock">
              <div className="catblock__head">
                <CatImagen cat={cat} foto={catItems.find((i) => i.imagen)?.imagen ?? null} onAbrir={() => setImgCat(cat.id)} />
                <input
                  className="catname"
                  defaultValue={cat.nombre}
                  onBlur={(e) => renameCategoria(cat, e.target.value)}
                />
                <span className="chip chip--line">{catItems.length}</span>
                <span className="grow" />
                <button className="iconbtn iconbtn--xs" onClick={() => moveCategoria(ci, -1)} disabled={ci === 0}><Icon name="chevron" size={15} style={{ transform: "rotate(-90deg)" }} /></button>
                <button className="iconbtn iconbtn--xs" onClick={() => moveCategoria(ci, 1)} disabled={ci === cats.length - 1}><Icon name="chevron" size={15} style={{ transform: "rotate(90deg)" }} /></button>
                <button className="iconbtn iconbtn--xs" onClick={() => removeCategoria(cat.id)}><Icon name="trash" size={15} /></button>
              </div>

              {enActive && (
                <div className="row" style={{ gap: 7, alignItems: "center", margin: "0 0 8px", paddingLeft: 26 }}>
                  <Icon name="globe" size={14} />
                  <input
                    className="field"
                    defaultValue={catEnNombre(cat)}
                    onBlur={(e) => renameCategoriaEn(cat, e.target.value)}
                    placeholder="Nombre de la categoría en inglés"
                    style={{ maxWidth: 300, fontSize: 13, padding: "8px 12px" }}
                  />
                </div>
              )}

              {catItems.length === 0 && <div className="catblock__empty">{L.sinItems}</div>}

              <div className="col" style={{ gap: 8 }}>
                {catItems.map((it, ii) => (
                  <div
                    key={it.id}
                    className={
                      "irow" +
                      (it.disponible ? "" : " is-sold") +
                      (drag?.catId === cat.id && drag.index === ii ? " is-drag" : "") +
                      (drag?.catId === cat.id && over === ii && drag.index !== ii ? " is-over" : "")
                    }
                    draggable
                    onDragStart={(e) => {
                      setDrag({ catId: cat.id, index: ii });
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", String(it.id));
                    }}
                    onDragOver={(e) => {
                      if (drag && drag.catId === cat.id) {
                        e.preventDefault();
                        setOver(ii);
                      }
                    }}
                    onDragLeave={() => setOver((o) => (o === ii ? null : o))}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (drag && drag.catId === cat.id) void reorderItems(catItems, drag.index, ii);
                      setDrag(null);
                      setOver(null);
                    }}
                    onDragEnd={() => { setDrag(null); setOver(null); }}
                  >
                    <span className="grip"><Icon name="grip" size={16} /></span>
                    <div className="irow__thumb">
                      {it.imagen
                        ? <img src={mediaUrl(it.imagen) ?? ""} alt={it.nombre} />
                        : <Icon name={it.es_paquete ? "box" : "image"} size={18} />}
                    </div>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row wrap" style={{ gap: 6 }}>
                        <span className="irow__name">{it.nombre}</span>
                        {it.es_paquete && <span className="chip" style={{ fontSize: 10.5 }}><Icon name="box" size={11} /> Paquete</span>}
                        {(it.destacado || it.etiqueta === "Favorito") && <Icon name="star" size={13} fill="var(--accent)" stroke="none" />}
                        {kind === "catalogo" && it.stock != null && <span className="chip chip--line" style={{ fontSize: 10.5 }}>{it.stock} en stock</span>}
                        {it.es_paquete && it.incluye.length > 0 && <span className="chip chip--line" style={{ fontSize: 10.5 }}>{it.incluye.length} incluidos</span>}
                      </div>
                      {it.descripcion && <div className="irow__desc mute2">{it.descripcion}</div>}
                    </div>
                    <span className="irow__price">{money(it.precio)}</span>
                    <div className="irow__acts">
                      <button className="iconbtn iconbtn--xxs" onClick={() => moveItem(catItems, ii, -1)} disabled={ii === 0}><Icon name="chevron" size={13} style={{ transform: "rotate(-90deg)" }} /></button>
                      <button className="iconbtn iconbtn--xxs" onClick={() => moveItem(catItems, ii, 1)} disabled={ii === catItems.length - 1}><Icon name="chevron" size={13} style={{ transform: "rotate(90deg)" }} /></button>
                      <button className="iconbtn iconbtn--xs" onClick={() => removeItem(it.id)}><Icon name="trash" size={15} /></button>
                    </div>
                  </div>
                ))}
              </div>

              <button className="additem" onClick={() => setSheet({ item: null, catId: cat.id })}>
                <Icon name="plus" size={16} /> {L.agregar}
              </button>
            </section>
          );
        })}
      </div>
      </>}

      {sheet && (
        <ItemSheet
          state={sheet}
          cats={cats}
          onClose={() => setSheet(null)}
          onSaved={reload}
          enActive={enActive}
          kind={kind}
          seVende={seVende}
          L={L}
          slug={slug}
        />
      )}
    </div>
  );
}
