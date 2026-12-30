import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";

import { apiError, mediaUrl } from "../api/client";
import {
  createPedido,
  getPedido,
  getPublicMenu,
  validarCupon,
  type Pedido,
  type PubCategoria,
  type PubItem,
  type PubVariante,
  type PublicMenu,
} from "../api/public";
import Icon from "../ui/Icon";
import { localizeCategoria, localizeItem, type UIStrings, uiFor } from "../ui/i18n";
import { extrasTicket, waPedidoUrl } from "../ui/ticket";

type Screen = "welcome" | "home" | "menu" | "cart" | "pedido";
// Clave: "12" (artículo) o "12:5" (artículo:variante).
type Cart = Record<string, number>;
interface Line { key: string; it: PubItem; v: PubVariante | null; qty: number; precio: number; max: number }
interface PedidoForm {
  nombre?: string; nota: string; propina: number; metodo: string; telefono: string; cupon: string;
  entrega?: string; direccion?: string; zona?: string;
}
interface Guest { nombre: string; tipo: string; mesa: string }

function cur(it: PubItem): string {
  return it.moneda === "MXN" ? "$" : it.moneda + " ";
}
function money(n: number, c = "$"): string {
  return c + (Number.isInteger(n) ? n.toString() : n.toFixed(2));
}

const claveDe = (it: PubItem, v: PubVariante | null) => (v ? `${it.id}:${v.id}` : String(it.id));
const precioDe = (it: PubItem, v: PubVariante | null) => Number(it.precio) + Number(v?.precio_extra ?? 0);
/** Unidades que se pueden pedir (Infinity si el negocio no lleva existencias). */
const maxDe = (it: PubItem, v: PubVariante | null) => Math.max(0, v?.stock ?? it.stock ?? Infinity);
const agotado = (it: PubItem) => it.agotado_hoy || it.sin_existencias;
/** Precio de la tarjeta: con variantes, el más bajo precedido de "Desde". */
function precioTarjeta(it: PubItem, ui: UIStrings): ReactNode {
  const precios = it.variantes.length ? it.variantes.map((v) => precioDe(it, v)) : [Number(it.precio)];
  const min = Math.min(...precios);
  return <>{Math.max(...precios) > min && <small className="v-desde">{ui.from}</small>}{money(min, cur(it))}</>;
}
/** Texto sin acentos ni mayúsculas, para buscar "labial" y encontrar "Labiál". */
const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/* ---------------- Language switch ---------------- */
function PoweredBy() {
  return (
    <div className="v-powered">
      <img src="/qito.png" alt="" className="v-powered__qito" aria-hidden="true" />
      <span>Hecho con <b>Qarta</b></span>
    </div>
  );
}

function LangSwitch({ lang, idiomas, onChange, right }: {
  lang: string; idiomas: string[]; onChange: (l: string) => void; right?: boolean;
}) {
  if (!idiomas || idiomas.length < 2) return null;
  return (
    <div className={"v-lang" + (right ? " v-lang--right" : "")} role="group" aria-label="Idioma">
      {idiomas.map((l) => (
        <button
          key={l}
          type="button"
          className={"v-lang__btn" + (l === lang ? " is-on" : "")}
          onClick={() => onChange(l)}
          aria-pressed={l === lang}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function QtyControl({ qty, onAdd, onDec, addLabel, max = Infinity }: { qty: number; onAdd: () => void; onDec: () => void; addLabel?: string; max?: number }) {
  if (qty <= 0) {
    return (
      <button className={"v-add" + (addLabel ? " v-add--label" : "")} aria-label={addLabel ?? "+"} onClick={(e) => { e.stopPropagation(); onAdd(); }}>
        <Icon name="plus" size={addLabel ? 17 : 20} />{addLabel ? <span>{addLabel}</span> : null}
      </button>
    );
  }
  return (
    <div className="v-stepper" onClick={(e) => e.stopPropagation()}>
      <button onClick={onDec} aria-label="-"><Icon name="minus" size={16} /></button>
      <span className="v-count">{qty}</span>
      <button onClick={onAdd} disabled={qty >= max} aria-label="+"><Icon name="plus" size={16} /></button>
    </div>
  );
}

/** Botón de la tarjeta: con variantes hay que elegir primero, así que abre la ficha. */
function CardAction({ it, qty, onAdd, onDec, onOpen, ui }: { it: PubItem; qty: number; onAdd: () => void; onDec: () => void; onOpen: (it: PubItem) => void; ui: UIStrings }) {
  if (agotado(it)) return <span className="v-add v-add--off">{ui.soldOut}</span>;
  if (it.variantes.length > 0) {
    return (
      <button className="v-add v-add--label" onClick={(e) => { e.stopPropagation(); onOpen(it); }}>
        <span>{ui.choose}{qty > 0 ? ` · ${qty}` : ""}</span>
      </button>
    );
  }
  return <QtyControl qty={qty} onAdd={onAdd} onDec={onDec} addLabel={ui.addBtn} max={maxDe(it, null)} />;
}

/* ---------------- Menu item card (cuadrícula) ---------------- */
function ItemCard({ it, qty, onAdd, onDec, onOpen, ui }: { it: PubItem; qty: number; onAdd: () => void; onDec: () => void; onOpen: (it: PubItem) => void; ui: UIStrings }) {
  const sold = agotado(it);
  return (
    <div className={"v-mcard" + (sold ? " is-sold" : "")} onClick={() => { if (!sold) onOpen(it); }}>
      <div className="v-mthumb">
        {it.imagen ? <img src={mediaUrl(it.imagen) ?? ""} alt={it.nombre} /> : <Icon name={it.es_paquete ? "box" : "image"} size={26} />}
        {sold ? (
          <span className="v-mtag v-mtag--sold"><Icon name="alert" size={10} /> {ui.soldOut}</span>
        ) : it.es_paquete ? (
          <span className="v-mtag"><Icon name="box" size={10} /> {ui.bundle}</span>
        ) : it.etiqueta ? (
          <span className="v-mtag">
            {it.etiqueta === "Favorito" ? <Icon name="star" size={10} fill="var(--v-accent)" stroke="none" /> : <Icon name="leaf" size={10} />}
            {ui.etiquetas[it.etiqueta] ?? it.etiqueta}
          </span>
        ) : null}
      </div>
      <div className="v-mbody">
        <div className="v-mname">{it.nombre}</div>
        <div className="v-mbot">
          <span className="v-mprice">{precioTarjeta(it, ui)}</span>
          <CardAction it={it} qty={qty} onAdd={onAdd} onDec={onDec} onOpen={onOpen} ui={ui} />
        </div>
      </div>
    </div>
  );
}

/* ---------------- Item detail sheet ---------------- */
function DetailSheet({ it, qtyDe, onAdd, onDec, onClose, ui, slug }: {
  it: PubItem; qtyDe: (key: string) => number; onAdd: (key: string) => void; onDec: (key: string) => void;
  onClose: () => void; ui: UIStrings; slug: string;
}) {
  const [sel, setSel] = useState<PubVariante | null>(() => {
    const libres = it.variantes.filter((v) => maxDe(it, v) > 0);
    return it.variantes.length === 1 && libres.length === 1 ? libres[0] : null;
  });
  const [copiado, setCopiado] = useState(false);
  const fotos = [it.imagen, ...it.fotos.map((f) => f.imagen)].filter((f): f is string => Boolean(f));
  const faltaElegir = it.variantes.length > 0 && !sel;
  const key = claveDe(it, sel);
  const qty = qtyDe(key);
  const max = maxDe(it, sel);
  const sold = agotado(it) || (!faltaElegir && max === 0);

  async function compartir() {
    const url = `${window.location.origin}/v/${slug}?p=${it.id}`;
    try {
      if (navigator.share) { await navigator.share({ title: it.nombre, url }); return; }
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch { /* el cliente cerró el menú de compartir */ }
  }

  return (
    <div className="v-sheet-overlay" onClick={onClose}>
      <div className="v-sheet" role="dialog" aria-label={it.nombre} onClick={(e) => e.stopPropagation()}>
        <div className="v-sheet-grip" />
        {fotos.length > 1 ? (
          <div className="v-fotos">
            {fotos.map((f, i) => <img key={f} src={mediaUrl(f) ?? ""} alt={`${it.nombre} ${i + 1}/${fotos.length}`} />)}
          </div>
        ) : (
          <div className="v-sheet-photo">
            {fotos[0] ? <img src={mediaUrl(fotos[0]) ?? ""} alt={it.nombre} /> : <Icon name={it.es_paquete ? "box" : "image"} size={40} />}
          </div>
        )}
        <div className="v-sheet-top">
          <div>
            <div className="v-sheet-name">{it.nombre}</div>
            {it.es_paquete ? (
              <span className="v-chip v-chip--tag" style={{ marginTop: 6 }}><Icon name="box" size={12} /> {ui.bundle}</span>
            ) : (
              it.etiqueta && <span className="v-chip v-chip--tag" style={{ marginTop: 6 }}>{ui.etiquetas[it.etiqueta] ?? it.etiqueta}</span>
            )}
          </div>
          <span className="v-sheet-price">{faltaElegir ? precioTarjeta(it, ui) : money(precioDe(it, sel), cur(it))}</span>
        </div>
        <button type="button" className="v-share" onClick={compartir}><Icon name="link" size={15} /> {copiado ? ui.linkCopied : ui.share}</button>
        {it.descripcion && <p className="v-sheet-desc">{it.descripcion}</p>}
        {it.es_paquete && it.incluye.length > 0 && (
          <div className="v-incluye-card">
            <div className="v-incluye-title">{ui.includes}</div>
            {it.incluye.map((p, i) => (
              <div key={i} className="v-incluye-row"><span className="v-check"><Icon name="check" size={12} stroke={3} /></span><span>{p}</span></div>
            ))}
          </div>
        )}
        {it.variantes.length > 0 && (
          <>
            <div className="v-section-label" id="v-opciones">{ui.chooseOption}</div>
            <div className="v-opts" role="group" aria-labelledby="v-opciones">
              {it.variantes.map((v) => {
                const no = maxDe(it, v) === 0;
                return (
                  <button key={v.id} type="button" disabled={no} aria-pressed={sel?.id === v.id}
                    className={"v-opt" + (sel?.id === v.id ? " is-on" : "")} onClick={() => setSel(v)}>
                    <span>{v.nombre}</span>
                    <small>{no ? ui.soldOut : money(precioDe(it, v), cur(it))}</small>
                  </button>
                );
              })}
            </div>
          </>
        )}
        {!sold && !faltaElegir && max <= 5 && <p className="v-quedan">{[ui.onlyLeft, max, ui.onlyLeftPost].join(" ").trim()}</p>}
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {!faltaElegir && qty > 0 && <QtyControl qty={qty} onAdd={() => onAdd(key)} onDec={() => onDec(key)} max={max} />}
          <button className="v-btn" style={{ flex: 1 }} disabled={sold || faltaElegir || qty >= max} onClick={() => { onAdd(key); onClose(); }}>
            {sold ? ui.soldOut : faltaElegir ? ui.chooseOption : <><Icon name="plus" size={18} /> {qty > 0 ? ui.addAnother : ui.addToCart}</>}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Welcome (intake) ---------------- */
function WelcomeScreen({ nombreNegocio, mesaParam, onStart, ui }: { nombreNegocio: string; mesaParam: string; onStart: (g: Guest) => void; ui: UIStrings }) {
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState("mesa");
  const hasMesa = mesaParam.trim().length > 0;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (nombre.trim().length < 2) return;
    onStart({ nombre: nombre.trim(), tipo, mesa: mesaParam.trim() });
  }
  return (
    <form onSubmit={submit} style={{ padding: "26px 20px" }}>
      <img src="/qito.png" alt="" className="v-qito v-qito--wave" aria-hidden="true" />
      <div className="v-hero__script" style={{ color: "var(--v-accent)", fontSize: 30 }}>{ui.hi}</div>
      <div className="v-title" style={{ fontSize: 26 }}>{ui.welcomeTo} {nombreNegocio}</div>
      <p className="v-cta-note" style={{ textAlign: "left", margin: "8px 0 18px" }}>{ui.welcomeNote}</p>

      {hasMesa ? (
        <div style={{ marginBottom: 18 }}>
          <span className="v-mesa"><Icon name="pin" size={14} /> {ui.table} {mesaParam}</span>
        </div>
      ) : (
        <>
          <label className="v-field-label">{ui.howVisit}</label>
          <div className="v-typecards" style={{ marginBottom: 16 }}>
            <button type="button" className={"v-typecard" + (tipo === "mesa" ? " is-on" : "")} onClick={() => setTipo("mesa")}>
              <span className="ico"><Icon name="pin" size={20} /></span>
              <span><span className="t">{ui.dineIn}</span><div className="s">{ui.atTable}</div></span>
            </button>
            <button type="button" className={"v-typecard" + (tipo === "llevar" ? " is-on" : "")} onClick={() => setTipo("llevar")}>
              <span className="ico"><Icon name="box" size={20} /></span>
              <span><span className="t">{ui.takeout}</span><div className="s">{ui.pickupBar}</div></span>
            </button>
          </div>
        </>
      )}

      <label className="v-field-label">{ui.yourName}</label>
      <input className="v-input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={ui.yourNamePh} style={{ marginBottom: 14 }} autoFocus />

      <button className="v-btn" type="submit" disabled={nombre.trim().length < 2} style={{ marginTop: 8 }}>
        {ui.seeMenu} <Icon name="chevron" size={17} />
      </button>
    </form>
  );
}

/* ---------------- Home ---------------- */
function HomeScreen({ data, cats, goMenu, ui, lang, idiomas, onLang, vista, hasTabs, onVista, tarjeta }: {
  data: PublicMenu; cats: PubCategoria[];
  goMenu: (catId?: number) => void;
  ui: UIStrings; lang: string; idiomas: string[]; onLang: (l: string) => void;
  vista: "menu" | "tienda"; hasTabs: boolean; onVista: (v: "menu" | "tienda") => void;
  tarjeta: (it: PubItem) => ReactNode;
}) {
  const [q, setQ] = useState("");
  const busca = plano(q.trim());
  const hallados = busca
    ? cats.flatMap((c) => c.items.filter((it) =>
        plano([it.nombre, it.descripcion, it.sku, c.nombre, ...it.variantes.map((v) => v.nombre)].join(" ")).includes(busca)))
    : [];
  return (
    <div>
      <div className="v-toprow">
        <div className="v-brand">
          {data.tema.logo ? (
            <img className="v-brand__logo" src={mediaUrl(data.tema.logo) ?? ""} alt={data.negocio.nombre} />
          ) : (
            <span className="v-brand__logo v-brand__logo--ph"><Icon name={vista === "tienda" ? "box" : "coffee"} size={20} /></span>
          )}
          <div className="v-brand__txt">
            <div className="v-brand__name">{data.negocio.nombre}</div>
            <div className="v-brand__sub"><Icon name="pin" size={11} /> {ui.menuDigital}</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <LangSwitch lang={lang} idiomas={idiomas} onChange={onLang} />
          <span className="v-iconbtn" aria-hidden><Icon name="bell" size={19} /></span>
        </div>
      </div>
      {hasTabs && <div style={{ padding: "0 18px" }}><ViewTabs vista={vista} onVista={onVista} ui={ui} /></div>}
      <div className="v-search">
        <Icon name="search" size={18} />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder={vista === "tienda" ? ui.searchStore : ui.searchPlaceholder} aria-label={vista === "tienda" ? ui.searchStore : ui.searchPlaceholder} />
      </div>
      {busca && (
        <section className="v-section">
          {hallados.length === 0 && <p className="v-co-note">{ui.noResultsPre} “{q.trim()}”</p>}
          <div className={vista === "tienda" ? "v-grid" : "v-mgrid"}>{hallados.map(tarjeta)}</div>
        </section>
      )}
      {!busca && <>
      <div className="v-home-head">
        <div className="v-home-title">{ui.chooseTitle}</div>
        <div className="v-home-sub">{ui.tapCategory}</div>
      </div>
      <div className="v-catgrid">
        {cats.map((c) => {
          const catImg = c.items.find((it) => it.imagen)?.imagen ?? null;
          return (
            <button key={c.id} className="v-catcard" onClick={() => goMenu(c.id)}>
              <div className="v-cat-thumb">
                {catImg ? <img src={mediaUrl(catImg) ?? ""} alt={c.nombre} /> : <Icon name="image" size={26} />}
              </div>
              <div>
                <div className="v-cat-name">{c.nombre}</div>
              </div>
            </button>
          );
        })}
      </div>
      </>}
    </div>
  );
}

/* ---------------- Menu ---------------- */
function MenuScreen({ cats, active, tarjeta, goHome, ui, lang, idiomas, onLang, vista }: {
  cats: PubCategoria[]; active: number | null;
  tarjeta: (it: PubItem) => ReactNode; goHome: () => void;
  ui: UIStrings; lang: string; idiomas: string[]; onLang: (l: string) => void;
  vista: "menu" | "tienda";
}) {
  const cat = cats.find((c) => c.id === active) ?? cats[0];
  if (!cat) return <div className="v-placeholder" style={{ minHeight: 200 }}>{ui.emptyMenu}</div>;
  return (
    <div>
      <div style={{ padding: "14px 18px 0" }}>
        <button className="v-back" onClick={goHome}><Icon name="back" size={18} /> {ui.back}</button>
      </div>
      <div className="v-top" style={{ paddingTop: 4 }}>
        <span className="v-title">{cat.nombre}</span>
        <LangSwitch lang={lang} idiomas={idiomas} onChange={onLang} right />
      </div>
      <section className="v-section">
        <div className="v-sec-head"><span className="v-sec-count">{cat.items.length} {ui.options}</span></div>
        <div className={vista === "tienda" ? "v-grid" : "v-mgrid"}>
          {cat.items.map(tarjeta)}
        </div>
      </section>
    </div>
  );
}

/* ---------------- Carrito: piezas compartidas ---------------- */
function CartLines({ lines, onAdd, onDec, onRemove, ui }: {
  lines: Line[]; onAdd: (key: string) => void; onDec: (key: string) => void; onRemove: (key: string) => void; ui: UIStrings;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {lines.map(({ key, it, v, qty, precio, max }) => (
        <div key={key} className="v-co-item">
          <div className="v-co-thumb">{it.imagen ? <img src={mediaUrl(it.imagen) ?? ""} alt={it.nombre} /> : <Icon name={it.es_paquete ? "box" : "image"} size={20} />}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <div>
                <div className="v-co-name">{it.nombre}</div>
                <div className="v-co-unit">{v ? `${v.nombre} · ` : ""}{money(precio, cur(it))} {ui.each}</div>
                {qty > max && <div className="v-aviso-linea">{max === 0 ? ui.soldOut : [ui.onlyLeft, max, ui.onlyLeftPost].join(" ").trim()}</div>}
              </div>
              <button className="v-trash" aria-label="x" onClick={() => onRemove(key)}><Icon name="trash" size={18} /></button>
            </div>
            <div className="v-co-bottom">
              <QtyControl qty={qty} onAdd={() => onAdd(key)} onDec={() => onDec(key)} max={max} />
              <span className="v-co-line">{money(precio * qty, cur(it))}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Estado del cupón. Si cambia el carrito, el descuento se vuelve a pedir. */
function useCupon(slug: string, subtotal: number) {
  const [codigo, setCodigo] = useState("");
  const [descuento, setDescuento] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDescuento(0); setMsg(null); }, [subtotal]);

  async function aplicar() {
    if (!codigo.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await validarCupon(slug, codigo.trim(), subtotal);
      setDescuento(r.valido ? Number(r.descuento) : 0);
      setMsg(r.valido ? "✓ " + (r.mensaje || "Cupón aplicado") : r.mensaje || "Cupón inválido");
    } catch {
      setDescuento(0);
      setMsg("No se pudo validar el cupón.");
    } finally {
      setBusy(false);
    }
  }
  return {
    codigo, descuento, msg, busy, aplicar,
    cambiar: (c: string) => { setCodigo(c.toUpperCase()); setDescuento(0); setMsg(null); },
    aplicado: descuento > 0 ? codigo.trim() : "",
  };
}

function CuponField({ cupon, ui }: { cupon: ReturnType<typeof useCupon>; ui: UIStrings }) {
  return (
    <>
      <div className="v-section-label">{ui.couponLabel}</div>
      <div className="v-coupon">
        <input className="v-input" value={cupon.codigo} onChange={(e) => cupon.cambiar(e.target.value)} placeholder={ui.couponPh} aria-label={ui.couponPh} />
        <button type="button" disabled={cupon.busy || !cupon.codigo.trim()} onClick={cupon.aplicar}>{cupon.busy ? "…" : ui.apply}</button>
      </div>
      {cupon.msg && <div className="v-co-note" style={{ textAlign: "left", margin: "6px 0 0", color: cupon.descuento > 0 ? "#2e8b57" : "#b3392f" }}>{cupon.msg}</div>}
    </>
  );
}

/* ---------------- Checkout de tienda: una sola pantalla ---------------- */
function StoreCheckout({ lines, subtotal, nombreInicial, negocio, busy, error, onAdd, onDec, onRemove, onConfirm, ui, slug, promosActive }: {
  lines: Line[]; subtotal: number; nombreInicial: string; negocio: PublicMenu["negocio"]; busy: boolean; error: string | null;
  onAdd: (key: string) => void; onDec: (key: string) => void; onRemove: (key: string) => void;
  onConfirm: (f: PedidoForm) => void; ui: UIStrings; slug: string; promosActive: boolean;
}) {
  const porWhatsapp = Boolean(negocio.whatsapp);
  const opciones = negocio.opciones_entrega;
  const [nombre, setNombre] = useState(nombreInicial);
  const [telefono, setTelefono] = useState("");
  const [entrega, setEntrega] = useState<string>(opciones[0] ?? "");
  const [direccion, setDireccion] = useState("");
  const [zona, setZona] = useState("");
  const [metodo, setMetodo] = useState("efectivo");
  const [nota, setNota] = useState("");
  const cupon = useCupon(slug, subtotal);
  const total = Math.max(0, subtotal - cupon.descuento);
  const pideLugar = entrega === "domicilio" || entrega === "punto";

  function enviar(e: FormEvent) {
    e.preventDefault();
    onConfirm({
      nombre: nombre.trim(), telefono: telefono.trim(), nota: nota.trim(), propina: 0, metodo, cupon: cupon.aplicado,
      entrega, direccion: pideLugar ? direccion.trim() : "", zona: entrega === "domicilio" ? zona.trim() : "",
    });
  }

  return (
    <form className="v-co v-tienda" onSubmit={enviar}>
      <h1 className="v-title">{ui.yourCart}</h1>
      <CartLines lines={lines} onAdd={onAdd} onDec={onDec} onRemove={onRemove} ui={ui} />

      <label className="v-section-label" htmlFor="t-nombre">{ui.yourName}</label>
      <input id="t-nombre" className="v-input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={ui.yourNamePh} autoComplete="name" required minLength={2} maxLength={120} />

      {!porWhatsapp && (
        <>
          <label className="v-section-label" htmlFor="t-tel">{ui.whatsappPhone}</label>
          <input id="t-tel" className="v-input" value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder={ui.whatsappPhonePh} type="tel" autoComplete="tel" required minLength={8} maxLength={20} />
        </>
      )}

      {opciones.length > 0 && (
        <>
          <div className="v-section-label" id="t-entrega">{ui.delivery}</div>
          <div className="v-opts" role="group" aria-labelledby="t-entrega">
            {opciones.map((o) => (
              <button key={o} type="button" aria-pressed={entrega === o} className={"v-opt" + (entrega === o ? " is-on" : "")} onClick={() => setEntrega(o)}>{ui.deliveryOpts[o]}</button>
            ))}
          </div>
        </>
      )}
      {pideLugar && (
        <>
          <label className="v-section-label" htmlFor="t-dir">{entrega === "punto" ? ui.meetPoint : ui.address}</label>
          <input id="t-dir" className="v-input" value={direccion} onChange={(e) => setDireccion(e.target.value)} placeholder={entrega === "punto" ? ui.meetPointPh : ui.addressPh} autoComplete={entrega === "domicilio" ? "street-address" : "off"} required maxLength={250} />
        </>
      )}
      {entrega === "domicilio" && (
        <>
          <label className="v-section-label" htmlFor="t-zona">{ui.zone}</label>
          <input id="t-zona" className="v-input" value={zona} onChange={(e) => setZona(e.target.value)} placeholder={ui.zonePh} required maxLength={120} />
        </>
      )}

      <div className="v-section-label" id="t-pago">{ui.payment}</div>
      <div className="v-opts" role="group" aria-labelledby="t-pago">
        {[["efectivo", ui.payOnDelivery], ["transferencia", ui.payTransfer]].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={metodo === id} className={"v-opt" + (metodo === id ? " is-on" : "")} onClick={() => setMetodo(id)}>{label}</button>
        ))}
      </div>

      <label className="v-section-label" htmlFor="t-nota">{ui.kitchenNotes}</label>
      <textarea id="t-nota" className="v-textarea" value={nota} onChange={(e) => setNota(e.target.value)} placeholder={ui.notesPh} maxLength={200} />

      {promosActive && <CuponField cupon={cupon} ui={ui} />}

      <div className="v-co-summary">
        {cupon.descuento > 0 && (
          <>
            <div className="v-co-srow"><span>{ui.subtotal}</span><span>{money(subtotal)}</span></div>
            <div className="v-co-srow" style={{ color: "#2e8b57" }}><span>{ui.discount} ({cupon.codigo})</span><span>−{money(cupon.descuento)}</span></div>
          </>
        )}
        <div className="v-co-stotal" style={cupon.descuento > 0 ? undefined : { borderTop: 0, paddingTop: 0, marginTop: 0 }}><span>{ui.total}</span><b>{money(total)}</b></div>
      </div>

      {error && <div className="v-aviso" role="alert">{error}</div>}
      <div className="v-co-pay">
        <button type="submit" className={"v-btn" + (porWhatsapp ? " v-btn--wa" : "")} disabled={busy || lines.some((l) => l.qty > l.max)}>
          {porWhatsapp && <Icon name="chat" size={18} />} {busy ? ui.sending : porWhatsapp ? ui.sendOrderWa : `${ui.confirmOrder} · ${money(total)}`}
        </button>
      </div>
    </form>
  );
}

/* ---------------- Checkout de restaurante (3 pasos) ---------------- */
const TIPS = [{ pct: 0 }, { pct: 10 }, { pct: 15 }];

function CheckoutScreen({ lines, subtotal, guest, busy, error, onAdd, onDec, onRemove, onConfirm, ui, slug, promosActive }: {
  lines: Line[]; subtotal: number; guest: Guest; busy: boolean; error: string | null;
  onAdd: (key: string) => void; onDec: (key: string) => void; onRemove: (key: string) => void;
  onConfirm: (f: PedidoForm) => void; ui: UIStrings;
  slug: string; promosActive: boolean;
}) {
  const [nota, setNota] = useState("");
  const [telefono, setTelefono] = useState("");
  const [tipPct, setTipPct] = useState(10);
  const [metodo, setMetodo] = useState("tarjeta");
  const [paso, setPaso] = useState(1);
  const cupon = useCupon(slug, subtotal);
  const { descuento } = cupon;
  const propina = Math.round(subtotal * tipPct) / 100;
  const total = Math.max(0, subtotal - descuento) + propina;

  return (
    <div>
      {paso > 1 && (
        <div style={{ padding: "14px 18px 0" }}>
          <button className="v-back" onClick={() => setPaso(paso - 1)}><Icon name="back" size={18} /> {ui.back}</button>
        </div>
      )}
      <div className="v-steps">
        {[1, 2, 3].map((n) => (
          <span key={n} className={"v-step-dot" + (n < paso ? " is-done" : n === paso ? " is-on" : "")}>
            {n < paso ? <Icon name="check" size={14} stroke={3} /> : n}
          </span>
        ))}
      </div>
      <div className="v-step-kick">{ui.step} {paso} / 3</div>
      <div className="v-step-title">{paso === 1 ? ui.stepReview : paso === 2 ? ui.stepPay : ui.stepConfirm}</div>

      <div className="v-co">
        {paso === 1 && (
          <>
            <span className="v-mesa" style={{ marginBottom: 14 }}>
              <Icon name="pin" size={14} /> {guest.tipo === "mesa" ? `${ui.table} ${guest.mesa || "—"}` : ui.takeout} · {guest.nombre}
            </span>
            <CartLines lines={lines} onAdd={onAdd} onDec={onDec} onRemove={onRemove} ui={ui} />
            <div className="v-section-label">{ui.kitchenNotes}</div>
            <textarea className="v-textarea" value={nota} onChange={(e) => setNota(e.target.value)} placeholder={ui.notesPh} />
            <div className="v-section-label">{ui.whatsappPhone}</div>
            <input className="v-input" value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder={ui.whatsappPhonePh} inputMode="tel" />
            <div className="v-co-note" style={{ textAlign: "left", margin: "6px 0 0" }}>{ui.phoneOptional}</div>
          </>
        )}

        {paso === 2 && (
          <>
            <div className="v-section-label">{ui.tip}</div>
            <div className="v-seg">
              {TIPS.map((t) => (
                <button key={t.pct} className={tipPct === t.pct ? "is-on" : ""} onClick={() => setTipPct(t.pct)}>{t.pct === 0 ? ui.noTip : `${t.pct}%`}</button>
              ))}
            </div>
            <div className="v-section-label">{ui.payment}</div>
            <div className="v-pay">
              <button className={"v-pay-card" + (metodo === "tarjeta" ? " is-on" : "")} onClick={() => setMetodo("tarjeta")}>
                <span className="v-pay-ico"><Icon name="card" size={20} /></span>
                <span><span className="v-pay-t">{ui.payNow}</span><div className="v-pay-s">{ui.payNowSub}</div></span>
                <span className="v-radio">{metodo === "tarjeta" && <Icon name="check" size={13} stroke={3} />}</span>
              </button>
              <button className={"v-pay-card" + (metodo === "efectivo" ? " is-on" : "")} onClick={() => setMetodo("efectivo")}>
                <span className="v-pay-ico"><Icon name="cash" size={20} /></span>
                <span><span className="v-pay-t">{ui.payCash}</span><div className="v-pay-s">{ui.payCashSub}</div></span>
                <span className="v-radio">{metodo === "efectivo" && <Icon name="check" size={13} stroke={3} />}</span>
              </button>
            </div>
          </>
        )}

        {paso === 3 && (
          <>
            {promosActive && <CuponField cupon={cupon} ui={ui} />}
            <div className="v-co-summary" style={{ marginTop: 18 }}>
              <div className="v-co-srow"><span>{ui.subtotal}</span><span>{money(subtotal)}</span></div>
              {descuento > 0 && <div className="v-co-srow" style={{ color: "#2e8b57" }}><span>{ui.discount} ({cupon.codigo})</span><span>−{money(descuento)}</span></div>}
              <div className="v-co-srow"><span>{ui.tip} ({tipPct}%)</span><span>{money(propina)}</span></div>
              <div className="v-co-srow"><span>{ui.tableService}</span><span>{ui.included}</span></div>
              <div className="v-co-stotal"><span>{ui.total}</span><b>{money(total)}</b></div>
            </div>
          </>
        )}

        {error && <div className="v-aviso" role="alert">{error}</div>}
        <div className="v-co-pay">
          {paso < 3 ? (
            <button className="v-btn" onClick={() => setPaso(paso + 1)}>{ui.continueBtn} <Icon name="chevron" size={16} /></button>
          ) : (
            <button className="v-btn" disabled={busy} onClick={() => onConfirm({ nota, propina, metodo, telefono, cupon: cupon.aplicado })}>
              {busy ? ui.sending : `${ui.confirmOrder} · ${money(total)}`}
            </button>
          )}
          {paso === 3 && <p className="v-co-note">{metodo === "tarjeta" ? ui.payCardNote : ui.payCashNote}</p>}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Tracking ---------------- */
const STEP_ORDER: { key: string; icon: string }[] = [
  { key: "nuevo", icon: "receipt" },
  { key: "en_proceso", icon: "spark" },
  { key: "listo", icon: "bell" },
  { key: "entregado", icon: "check" },
];

function TrackingScreen({ order, negocio, onReorder, onTicket, ui }: { order: Pedido; negocio: PublicMenu["negocio"]; onReorder: () => void; onTicket: () => void; ui: UIStrings }) {
  const idx = STEP_ORDER.findIndex((p) => p.key === order.estado);
  const cancelado = order.estado === "cancelado";
  const tienda = order.origen === "catalogo";
  const porConfirmar = order.estado === "por_confirmar";
  const lugar = order.entrega ? ui.deliveryOpts[order.entrega] : order.tipo === "mesa" ? `${ui.table} ${order.mesa_texto || "—"}` : ui.takeout;
  return (
    <div>
      {!porConfirmar && <div className="v-thanks">
        <img src="/qito.png" alt="" className="v-qito v-qito--sm" aria-hidden="true" />
        <span>{ui.thanks}</span>
      </div>}
      <div className="v-top"><span className="v-title">{ui.tracking}</span></div>

      {porConfirmar && (
        <div className="v-falta">
          <b>{ui.waStepTitle}</b>
          <p>{ui.waStepText}</p>
          <a className="v-btn v-btn--wa" href={waPedidoUrl(order, negocio.nombre, negocio.whatsapp)}><Icon name="chat" size={18} /> {ui.waOpen}</a>
          <small>{ui.waitingShop}</small>
        </div>
      )}

      {tienda ? <p className="v-meta">{order.numero} · {lugar} · {order.nombre_cliente}</p> : <div className="v-eta">
        <div>
          <div className="v-eta__label">{ui.eta}</div>
          <div className="v-eta__big">{order.eta_min || 15} – {(order.eta_min || 15) + 5} min</div>
          <div className="v-eta__meta">
            {order.numero} · {lugar} · {order.nombre_cliente}
          </div>
        </div>
        <div className="v-eta__clock"><Icon name="clock" size={20} /></div>
      </div>}

      {cancelado ? (
        <div className="v-tl"><div className="v-track-card">{ui.canceled}</div></div>
      ) : porConfirmar ? null : (
        <div className="v-tl">
          {STEP_ORDER.map((p, i) => {
            const state = i < idx ? "done" : i === idx ? "now" : "";
            const step = ui.steps[p.key];
            return (
              <div key={p.key} className={"v-tl-step " + state}>
                <div className="v-tl-dot">{i < idx ? <Icon name="check" size={16} stroke={3} /> : <Icon name={p.icon} size={17} />}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center" }}>
                    <span className="v-tl-title">{step.label}</span>
                    {i === idx && <span className="v-now-badge">{ui.now}</span>}
                  </div>
                  <div className="v-tl-sub">{i === idx ? step.sub : i < idx ? ui.done : ui.pending}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ padding: "4px 18px 0" }}>
        <div className="v-section-label">{ui.orderSummary}</div>
        <div className="v-track-card">
          {order.lineas.map((l) => (
            <div key={l.id} className="v-track-line"><span>{l.cantidad}× {l.nombre}</span><span>{money(Number(l.precio_unitario) * l.cantidad)}</span></div>
          ))}
          {Number(order.descuento) > 0 && <div className="v-track-line"><span>{ui.discount} ({order.cupon_codigo})</span><span>−{money(Number(order.descuento))}</span></div>}
          {Number(order.propina) > 0 && <div className="v-track-line"><span>{ui.tip}</span><span>{money(Number(order.propina))}</span></div>}
          <div className="v-track-line" style={{ borderTop: "1px dashed var(--line)", marginTop: 6, paddingTop: 10 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 7, color: "var(--cocoa-soft)" }}>
              <Icon name={order.metodo_pago === "tarjeta" ? "card" : "cash"} size={16} />
              {order.metodo_pago === "tarjeta" ? ui.paidCard : order.metodo_pago === "transferencia" ? ui.payTransfer : ui.paidCash}
            </span>
            <b style={{ fontFamily: "var(--v-font)", fontSize: 18 }}>{money(Number(order.total))}</b>
          </div>
        </div>
        {(order.entrega_direccion || order.nota) && (
          <div className="v-track-card">
            {order.entrega_direccion && <div>{order.entrega_direccion}{order.entrega_zona ? `, ${order.entrega_zona}` : ""}</div>}
            {order.nota && <div style={{ color: "var(--cocoa-soft)" }}>“{order.nota}”</div>}
          </div>
        )}
        <button className={"v-btn" + (porConfirmar ? " v-btn--soft" : "")} onClick={onTicket} style={{ marginBottom: 10 }}><Icon name="receipt" size={17} /> {ui.ticketBtn}</button>
        <button className="v-btn v-btn--soft" onClick={onReorder} style={{ marginBottom: 8 }}>{ui.orderAgain}</button>
      </div>
    </div>
  );
}

/* ---------------- Ticket (WhatsApp) ---------------- */
function TicketSheet({ order, negocio, ui, onClose }: { order: Pedido; negocio: string; ui: UIStrings; onClose: () => void }) {
  const tipo = order.entrega ? ui.deliveryOpts[order.entrega] : order.tipo === "mesa" ? `${ui.table} ${order.mesa_texto || "—"}` : ui.takeout;
  return (
    <div className="v-sheet-overlay" onClick={onClose}>
      <div className="v-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="v-sheet-grip" />
        <div className="v-ticket">
          <div className="v-ticket__biz">{negocio}</div>
          <div className="v-ticket__meta">{order.numero} · {tipo} · {order.nombre_cliente}</div>
          <div className="v-ticket__rule" />
          {order.lineas.map((l) => (
            <div key={l.id} className="v-ticket__row">
              <span>{l.cantidad}× {l.nombre}</span>
              <span>{money(Number(l.precio_unitario) * l.cantidad)}</span>
            </div>
          ))}
          <div className="v-ticket__rule" />
          {extrasTicket(order).map((x) => <div key={x.label} className="v-ticket__row"><span>{x.label}</span><span>{x.valor}</span></div>)}
          <div className="v-ticket__row v-ticket__total"><span>{ui.total}</span><span>{money(Number(order.total))}</span></div>
          <div className="v-ticket__row"><span>{ui.payment}</span><span>{order.metodo_pago_label}</span></div>
          <div className="v-ticket__thanks">{ui.thanks}</div>
        </div>
        {order.canal !== "whatsapp" && <p className="v-co-note" style={{ marginTop: 16 }}>{order.telefono ? ui.willSendWhatsapp : ui.ticketNoPhone}</p>}
      </div>
    </div>
  );
}

/* ---------------- Tab bar ---------------- */
function TabBar({ screen, go, cartCount, ui }: { screen: Screen; go: (s: Screen) => void; cartCount: number; ui: UIStrings }) {
  const tabs: { id: Screen; label: string; icon: string }[] = [
    { id: "home", label: ui.tabs.home, icon: "home" },
    { id: "cart", label: ui.tabs.cart, icon: "clipboard" },
    { id: "pedido", label: ui.tabs.order, icon: "receipt" },
  ];
  const activeTab: Screen = screen === "menu" ? "home" : screen;
  return (
    <nav className="v-tabbar">
      {tabs.map((t) => (
        <button key={t.id} className={"v-tab" + (activeTab === t.id ? " is-on" : "")} onClick={() => go(t.id)}>
          <span style={{ position: "relative" }}>
            <Icon name={t.icon} size={26} stroke={activeTab === t.id ? 2.2 : 1.9} />
            {t.id === "cart" && cartCount > 0 && <span className="v-tab__badge">{cartCount}</span>}
          </span>
          {t.label}
        </button>
      ))}
    </nav>
  );
}

/* ---------------- Menú / Tienda tabs ---------------- */
function ViewTabs({ vista, onVista, ui }: { vista: "menu" | "tienda"; onVista: (v: "menu" | "tienda") => void; ui: UIStrings }) {
  return (
    <div className="v-vtabs" role="tablist">
      <button className={"v-vtab" + (vista === "menu" ? " is-on" : "")} role="tab" aria-selected={vista === "menu"} onClick={() => onVista("menu")}>
        <Icon name="menu" size={16} /> {ui.tabs.menu}
      </button>
      <button className={"v-vtab" + (vista === "tienda" ? " is-on" : "")} role="tab" aria-selected={vista === "tienda"} onClick={() => onVista("tienda")}>
        <Icon name="box" size={16} /> {ui.store}
      </button>
    </div>
  );
}

/* ---------------- Product card (grid, store mode) ---------------- */
function ProductCard({ it, qty, onAdd, onDec, onOpen, ui }: { it: PubItem; qty: number; onAdd: () => void; onDec: () => void; onOpen: (it: PubItem) => void; ui: UIStrings }) {
  const sold = agotado(it);
  return (
    <div className={"v-prod" + (sold ? " is-sold" : "")} onClick={() => onOpen(it)}>
      <div className="v-prod__thumb">
        {it.imagen ? <img src={mediaUrl(it.imagen) ?? ""} alt={it.nombre} /> : <Icon name="box" size={26} />}
        {sold ? <span className="v-prod__tag v-mtag--sold">{ui.soldOut}</span> : it.etiqueta && <span className="v-prod__tag">{ui.etiquetas[it.etiqueta] ?? it.etiqueta}</span>}
      </div>
      <div className="v-prod__body">
        <div className="v-prod__name">{it.nombre}</div>
        {it.descripcion && <div className="v-prod__desc">{it.descripcion}</div>}
        <div className="v-prod__bot">
          <span className="v-price">{precioTarjeta(it, ui)}</span>
          <CardAction it={it} qty={qty} onAdd={onAdd} onDec={onDec} onOpen={onOpen} ui={ui} />
        </div>
      </div>
    </div>
  );
}

/* ---------------- Root ---------------- */
export default function Vitrina() {
  const { slug = "" } = useParams();
  const mesaParam = new URLSearchParams(window.location.search).get("mesa") ?? "";
  const productoParam = Number(new URLSearchParams(window.location.search).get("p")) || null;
  const [data, setData] = useState<PublicMenu | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>("home");
  const [active, setActive] = useState<number | null>(null);
  const [openItem, setOpenItem] = useState<PubItem | null>(null);
  const [cart, setCart] = useState<Cart>(() => {
    try { return JSON.parse(localStorage.getItem(`vd_cart_${slug}`) || "{}") as Cart; } catch { return {}; }
  });
  const [guest, setGuest] = useState<Guest | null>(null);
  const [order, setOrder] = useState<Pedido | null>(null);
  const [sending, setSending] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [lang, setLang] = useState<string>(() => localStorage.getItem(`vd_lang_${slug}`) || "es");

  useEffect(() => {
    getPublicMenu(slug).then(setData).catch(() => setError("No pudimos abrir esta página. Revisa el enlace o tu conexión."));
  }, [slug]);

  // guest + pedido guardados
  useEffect(() => {
    let g: Guest | null = null;
    try { g = JSON.parse(localStorage.getItem(`vd_guest_${slug}`) || "null") as Guest | null; } catch { /* ignore */ }
    // Manda el QR que se acaba de escanear, no la mesa de una visita anterior.
    const mesaQR = mesaParam.trim();
    if (g && mesaQR) {
      g = { ...g, tipo: "mesa", mesa: mesaQR };
      localStorage.setItem(`vd_guest_${slug}`, JSON.stringify(g));
    } else if (g?.mesa) {
      g = null; // QR general: la mesa guardada ya no aplica, se vuelve a preguntar.
      localStorage.removeItem(`vd_guest_${slug}`);
    }
    setGuest(g);
    if (!g && !productoParam) setScreen("welcome");
    const token = localStorage.getItem(`vd_order_${slug}`);
    if (token) {
      getPedido(slug, token)
        .then((p) => {
          setOrder(p);
          // Al volver de WhatsApp, el cliente aterriza en su pedido.
          const reciente = Date.now() - new Date(p.creado).getTime() < 30 * 60_000;
          if (p.estado === "por_confirmar" && reciente && !productoParam) setScreen("pedido");
        })
        .catch((e: { response?: { status?: number } }) => {
          if (e.response?.status === 404) localStorage.removeItem(`vd_order_${slug}`);
        });
    }
  }, [slug, mesaParam, productoParam]);

  // Guarda el carrito en el navegador para que NO se pierda al recargar la página.
  useEffect(() => {
    localStorage.setItem(`vd_cart_${slug}`, JSON.stringify(cart));
  }, [cart, slug]);

  // Idioma inicial: si el visitante no eligió uno, usa el idioma por defecto del negocio.
  useEffect(() => {
    if (!data) return;
    const stored = localStorage.getItem(`vd_lang_${slug}`);
    if (!stored && data.negocio.idioma_default) setLang(data.negocio.idioma_default);
  }, [data, slug]);

  // Idioma efectivo: el elegido si el negocio lo ofrece; si no, el por defecto.
  const activeLang =
    data && data.negocio.idiomas?.includes(lang)
      ? lang
      : data?.negocio.idioma_default || "es";

  // Menú ya traducido al idioma activo (los componentes pintan estos campos sin saber de i18n).
  const localizedCols = useMemo(() => {
    if (!data) return [];
    return data.colecciones.map((col) => ({
      ...col,
      categorias: col.categorias.map((c) => ({
        ...localizeCategoria(c, activeLang),
        items: c.items.map((it) => localizeItem(it, activeLang)),
      })),
    }));
  }, [data, activeLang]);

  // Separa el contenido por tipo: menú vs tienda (catálogo).
  const menuCats: PubCategoria[] = useMemo(
    () => localizedCols.filter((c) => c.tipo !== "catalogo").flatMap((c) => c.categorias).sort((a, b) => a.orden - b.orden),
    [localizedCols],
  );
  const tiendaCats: PubCategoria[] = useMemo(
    () => localizedCols.filter((c) => c.tipo === "catalogo").flatMap((c) => c.categorias).sort((a, b) => a.orden - b.orden),
    [localizedCols],
  );
  const hasMenu = menuCats.length > 0;
  const hasTienda = tiendaCats.length > 0;
  const [vista, setVista] = useState<"menu" | "tienda">("menu");
  // Si el negocio solo tiene tienda, abre directo en modo tienda.
  useEffect(() => { if (hasTienda && !hasMenu) setVista("tienda"); }, [hasTienda, hasMenu]);

  const cats = useMemo(() => (vista === "tienda" ? tiendaCats : menuCats), [vista, tiendaCats, menuCats]);
  // El índice abarca TODO (el carrito puede tener ítems de ambas vistas).
  const itemIndex = useMemo(() => {
    const m = new Map<number, PubItem>();
    [...menuCats, ...tiendaCats].forEach((c) => c.items.forEach((it) => m.set(it.id, it)));
    return m;
  }, [menuCats, tiendaCats]);

  // Mantén una categoría activa válida en la vista actual (cubre el cambio de vista).
  useEffect(() => {
    if (cats.length && !cats.some((c) => c.id === active)) setActive(cats[0].id);
  }, [cats, active]);

  useEffect(() => {
    if (!order || order.estado === "entregado" || order.estado === "cancelado") return;
    const t = setInterval(() => { getPedido(slug, order.token).then(setOrder).catch(() => undefined); }, 5000);
    return () => clearInterval(t);
  }, [order, slug]);

  function chooseLang(l: string) {
    localStorage.setItem(`vd_lang_${slug}`, l);
    setLang(l);
  }

  const tiendaIds = useMemo(() => new Set(tiendaCats.flatMap((c) => c.items.map((it) => it.id))), [tiendaCats]);
  // Un artículo o variante que el negocio quitó simplemente ya no aparece en el carrito.
  const cartLines: Line[] = Object.entries(cart).flatMap(([key, qty]) => {
    const [itemId, varId] = key.split(":").map(Number);
    const it = itemIndex.get(itemId);
    if (!it) return [];
    const v = varId ? it.variantes.find((x) => x.id === varId) ?? null : null;
    if (it.variantes.length > 0 !== Boolean(v)) return [];
    return [{ key, it, v, qty, precio: precioDe(it, v), max: maxDe(it, v) }];
  });

  const addItem = (key: string) => { setAviso(null); setCart((c) => ({ ...c, [key]: (c[key] ?? 0) + 1 })); };
  const decItem = (key: string) => { setAviso(null); setCart((c) => {
    const n = (c[key] ?? 0) - 1; const next = { ...c };
    if (n <= 0) delete next[key]; else next[key] = n;
    return next;
  }); };
  const removeItem = (key: string) => { setAviso(null); setCart((c) => { const next = { ...c }; delete next[key]; return next; }); };
  const qtyDe = (key: string) => cart[key] ?? 0;
  const qtyItem = (it: PubItem) => cartLines.filter((l) => l.it.id === it.id).reduce((n, l) => n + l.qty, 0);

  const cartCount = cartLines.reduce((n, l) => n + l.qty, 0);
  const subtotal = cartLines.reduce((n, l) => n + l.precio * l.qty, 0);
  const cartTienda = cartLines.length ? cartLines.every((l) => tiendaIds.has(l.it.id)) : vista === "tienda";

  // Enlace directo (?p=12): abre la ficha del producto en su vista.
  useEffect(() => {
    if (!data || !productoParam) return;
    const it = itemIndex.get(productoParam);
    if (!it) { if (itemIndex.size) setAviso(uiFor(activeLang).notFound); return; }
    if (tiendaIds.has(it.id)) setVista("tienda");
    setOpenItem(it);
    // Solo al cargar: cambiar de idioma no debe reabrir la ficha.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  function goMenu(catId?: number) {
    if (catId != null) {
      setActive(catId);
      setScreen("menu");
      window.scrollTo({ top: 0 });
    } else {
      setScreen("home");
      window.scrollTo({ top: 0 });
    }
  }

  function startGuest(g: Guest) {
    localStorage.setItem(`vd_guest_${slug}`, JSON.stringify(g));
    setGuest(g);
    setScreen(cartCount > 0 ? "cart" : "home");
  }

  async function confirmar(f: PedidoForm) {
    if (!data || (!guest && !cartTienda)) return;
    setSending(true);
    setAviso(null);
    try {
      const items = cartLines.map((l) => ({ item_id: l.it.id, variante_id: l.v?.id, cantidad: l.qty }));
      const ped = await createPedido(slug, {
        nombre_cliente: f.nombre ?? guest?.nombre ?? "", telefono: f.telefono,
        tipo: cartTienda ? "llevar" : guest?.tipo ?? "llevar", mesa_texto: cartTienda ? "" : guest?.mesa ?? "",
        nota: f.nota, metodo_pago: f.metodo, propina: f.propina, cupon_codigo: f.cupon,
        entrega: f.entrega, entrega_direccion: f.direccion, entrega_zona: f.zona, items,
      });
      localStorage.setItem(`vd_order_${slug}`, ped.token);
      setOrder(ped);
      setCart({});
      setScreen("pedido");
      window.scrollTo({ top: 0 });
      // Navegar (y no window.open) porque iOS bloquea ventanas abiertas tras una espera.
      if (ped.canal === "whatsapp") window.location.href = waPedidoUrl(ped, data.negocio.nombre, data.negocio.whatsapp);
    } catch (e) {
      setAviso(apiError(e, uiFor(activeLang).sendError));
      // Refresca precios y existencias: el rechazo suele venir de ahí.
      getPublicMenu(slug).then(setData).catch(() => undefined);
    } finally {
      setSending(false);
    }
  }

  function nuevoPedido() {
    localStorage.removeItem(`vd_order_${slug}`);
    setOrder(null);
    goMenu();
  }

  if (error) return <div className="vitrina"><div className="v-placeholder">{error}</div></div>;
  if (!data) return (
    <div className="vitrina">
      <div className="v-splash">
        <img src="/QartaLogo.png" alt="Qarta" className="v-splash__logo" />
        <div className="v-splash__hint">Cargando…</div>
      </div>
    </div>
  );

  // Negocio suspendido por el super-admin: vitrina no disponible.
  if (!data.disponible) {
    return (
      <div className="vitrina">
        <div className="v-placeholder">
          <div className="v-emoji">🚧</div>
          <div className="v-title">{data.negocio.nombre}</div>
          <p>Este negocio no está disponible por el momento.</p>
        </div>
      </div>
    );
  }

  // Una tienda sin menú no necesita la bienvenida de restaurante. En cambio, pedir del
  // menú sin haber pasado por ella (enlace directo) sí la requiere: ahí se elige la mesa.
  const pantalla: Screen =
    screen === "welcome" && hasTienda && !hasMenu ? "home"
      : screen === "cart" && cartLines.length > 0 && !cartTienda && !guest ? "welcome" : screen;
  const enTienda =
    pantalla === "cart" ? cartTienda
      : pantalla === "pedido" && order ? order.origen === "catalogo" : vista === "tienda";
  const ui = uiFor(activeLang, enTienda);
  const idiomas = data.negocio.idiomas ?? [];
  const accent = data.tema.color_primario || "#6f4a35";
  const rootStyle = { "--v-accent": accent } as CSSProperties;

  // Pantalla de bienvenida (intake) ocupa todo, sin tabbar.
  if (pantalla === "welcome") {
    return (
      <div className="vitrina" style={rootStyle}>
        <div className="v-app" style={{ paddingBottom: 0 }}>
          <WelcomeScreen nombreNegocio={data.negocio.nombre} mesaParam={mesaParam} onStart={startGuest} ui={ui} />
          <PoweredBy />
        </div>
      </div>
    );
  }

  const tarjeta = (it: PubItem) => {
    const Card = vista === "tienda" ? ProductCard : ItemCard;
    return <Card key={it.id} it={it} qty={qtyItem(it)} onAdd={() => addItem(claveDe(it, null))} onDec={() => decItem(claveDe(it, null))} onOpen={setOpenItem} ui={ui} />;
  };

  return (
    <div className="vitrina" style={rootStyle}>
      <div className={"v-app" + (cartCount > 0 && pantalla !== "cart" ? " v-app--fab" : "")}>
        {pantalla === "home" && aviso && <div className="v-aviso" role="alert" style={{ margin: "14px 18px 0" }}>{aviso}</div>}
        {pantalla === "home" && <HomeScreen data={data} cats={cats} goMenu={goMenu} ui={ui} lang={activeLang} idiomas={idiomas} onLang={chooseLang} vista={vista} hasTabs={hasMenu && hasTienda} onVista={setVista} tarjeta={tarjeta} />}
        {pantalla === "menu" && (
          <MenuScreen
            cats={cats} active={active}
            tarjeta={tarjeta}
            goHome={() => { setScreen("home"); window.scrollTo({ top: 0 }); }} ui={ui}
            lang={activeLang} idiomas={idiomas} onLang={chooseLang} vista={vista}
          />
        )}
        {pantalla === "cart" && cartLines.length === 0 && (
          <div className="v-placeholder">
            <img src="/qito.png" alt="" className="v-qito" aria-hidden="true" />
            <div className="v-title">{ui.cartEmpty}</div>
            <p>{ui.cartEmptyNote}</p>
            <button className="v-btn" style={{ maxWidth: 200, marginTop: 8 }} onClick={() => goMenu()}>{ui.seeMenu}</button>
          </div>
        )}
        {pantalla === "cart" && cartLines.length > 0 && cartTienda && (
          <StoreCheckout
            lines={cartLines} subtotal={subtotal} nombreInicial={guest?.nombre ?? ""} negocio={data.negocio} busy={sending} error={aviso}
            onAdd={addItem} onDec={decItem} onRemove={removeItem} onConfirm={confirmar} ui={ui}
            slug={slug} promosActive={data.modulos?.includes("promociones") ?? false}
          />
        )}
        {pantalla === "cart" && cartLines.length > 0 && !cartTienda && guest && (
          <CheckoutScreen
            lines={cartLines} subtotal={subtotal} guest={guest} busy={sending} error={aviso}
            onAdd={addItem} onDec={decItem} onRemove={removeItem} onConfirm={confirmar} ui={ui}
            slug={slug} promosActive={data.modulos?.includes("promociones") ?? false}
          />
        )}
        {pantalla === "pedido" && (
          order ? (
            <TrackingScreen order={order} negocio={data.negocio} onReorder={nuevoPedido} onTicket={() => setTicketOpen(true)} ui={ui} />
          ) : (
            <div className="v-placeholder">
              <img src="/qito.png" alt="" className="v-qito" aria-hidden="true" />
              <div className="v-title">{ui.noActiveOrders}</div>
              <p>{ui.noActiveOrdersNote}</p>
              <button className="v-btn" style={{ maxWidth: 200, marginTop: 8 }} onClick={() => goMenu()}>{ui.seeMenu}</button>
            </div>
          )
        )}

        {cartCount > 0 && pantalla !== "cart" && (
          <button className="v-fab" onClick={() => setScreen("cart")}>
            <span className="v-fab__count">{cartCount}</span>
            <span>{ui.viewOrder}</span>
            <span className="v-fab__total">{money(subtotal)}</span>
          </button>
        )}
        <PoweredBy />
        <TabBar screen={pantalla} go={setScreen} cartCount={cartCount} ui={ui} />
      </div>

      {openItem && (
        <DetailSheet
          key={openItem.id} it={itemIndex.get(openItem.id) ?? openItem} qtyDe={qtyDe} slug={slug}
          onAdd={addItem} onDec={decItem} onClose={() => setOpenItem(null)} ui={ui}
        />
      )}
      {ticketOpen && order && (
        <TicketSheet order={order} negocio={data.negocio.nombre} ui={ui} onClose={() => setTicketOpen(false)} />
      )}
    </div>
  );
}
