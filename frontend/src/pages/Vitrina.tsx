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

type Screen = "home" | "cart" | "pedido";
// Clave: "12" (artículo) o "12:5" (artículo:variante).
type Cart = Record<string, number>;
interface Line { key: string; it: PubItem; v: PubVariante | null; qty: number; precio: number; max: number }
interface PedidoForm {
  nombre: string; tipo?: string; mesa?: string; nota: string; propina: number; metodo: string; telefono: string; cupon: string;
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
      <img src="/ger-icono.png" alt="" className="v-powered__ico" aria-hidden="true" />
      <span>Hecho con <b>GER</b></span>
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

function QtyControl({ qty, onAdd, onDec, addLabel, soloIcono, nombre, max = Infinity }: { soloIcono?: boolean; nombre?: string; qty: number; onAdd: () => void; onDec: () => void; addLabel?: string; max?: number }) {
  if (qty <= 0) {
    return (
      <button className={"v-add" + (addLabel && !soloIcono ? " v-add--label" : "")} aria-label={[addLabel ?? "+", nombre].filter(Boolean).join(" ")} onClick={(e) => { e.stopPropagation(); onAdd(); }}>
        <Icon name="plus" size={addLabel && !soloIcono ? 17 : 20} />{addLabel && !soloIcono ? <span>{addLabel}</span> : null}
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
function CardAction({ it, qty, onAdd, onDec, onOpen, ui, soloIcono }: { soloIcono?: boolean; it: PubItem; qty: number; onAdd: () => void; onDec: () => void; onOpen: (it: PubItem) => void; ui: UIStrings }) {
  if (agotado(it)) return <span className="v-add v-add--off">{ui.soldOut}</span>;
  if (it.variantes.length > 0) {
    return (
      <button className="v-add v-add--label" onClick={(e) => { e.stopPropagation(); onOpen(it); }}>
        <span>{ui.choose}{qty > 0 ? ` · ${qty}` : ""}</span>
      </button>
    );
  }
  return <QtyControl qty={qty} onAdd={onAdd} onDec={onDec} addLabel={ui.addBtn} soloIcono={soloIcono} nombre={it.nombre} max={maxDe(it, null)} />;
}

/* ---------------- Platillo (renglón de la lista) ---------------- */
function ItemCard({ it, qty, onAdd, onDec, onOpen, ui }: { it: PubItem; qty: number; onAdd: () => void; onDec: () => void; onOpen: (it: PubItem) => void; ui: UIStrings }) {
  const sold = agotado(it);
  const etiqueta = it.es_paquete ? ui.bundle : it.etiqueta ? ui.etiquetas[it.etiqueta] ?? it.etiqueta : "";
  return (
    <div className={"v-item" + (sold ? " is-sold" : "")}>
      <button type="button" className="v-item__main" disabled={sold} onClick={() => onOpen(it)}>
        <span className="v-item__txt">
          <span className="v-item__n">{it.nombre}</span>
          {etiqueta && <span className="v-item__tag">{etiqueta}</span>}
          {it.descripcion && <span className="v-item__d">{it.descripcion}</span>}
          <span className="v-item__p">{precioTarjeta(it, ui)}</span>
        </span>
        {it.imagen && <img className="v-item__img" src={mediaUrl(it.imagen) ?? ""} alt="" />}
      </button>
      <CardAction soloIcono it={it} qty={qty} onAdd={onAdd} onDec={onDec} onOpen={onOpen} ui={ui} />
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

/* ---------------- Menú: todo en una página, con categorías arriba ---------------- */
const MENU_LARGO = 12; // a partir de aquí el menú también lleva buscador

function HomeScreen({ data, cats, mesa, ui, lang, idiomas, onLang, vista, hasTabs, onVista, tarjeta, order, verPedido }: {
  data: PublicMenu; cats: PubCategoria[]; mesa: string;
  ui: UIStrings; lang: string; idiomas: string[]; onLang: (l: string) => void;
  vista: "menu" | "tienda"; hasTabs: boolean; onVista: (v: "menu" | "tienda") => void;
  tarjeta: (it: PubItem) => ReactNode; order: Pedido | null; verPedido: () => void;
}) {
  const [q, setQ] = useState("");
  const [activa, setActiva] = useState<number | null>(null);
  const tienda = vista === "tienda";
  const conItems = cats.filter((c) => c.items.length > 0);
  const conBuscador = tienda || conItems.reduce((n, c) => n + c.items.length, 0) > MENU_LARGO;
  const busca = conBuscador ? plano(q.trim()) : "";
  const hallados = busca
    ? cats.flatMap((c) => c.items.filter((it) =>
        plano([it.nombre, it.descripcion, it.sku, c.nombre, ...it.variantes.map((v) => v.nombre)].join(" ")).includes(busca)))
    : [];
  const lista = tienda ? "v-grid" : "v-lista";
  const actual = conItems.find((c) => c.id === activa) ?? conItems[0];

  // La categoría marcada sigue a lo que se está viendo.
  useEffect(() => {
    const alMover = () => {
      const secs = [...document.querySelectorAll<HTMLElement>("[data-cat]")];
      if (!secs.length) return;
      const alFinal = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const pasadas = secs.filter((x) => x.getBoundingClientRect().top < 160);
      const sec = alFinal && window.scrollY > 0 ? secs[secs.length - 1] : pasadas[pasadas.length - 1] ?? secs[0];
      setActiva(Number(sec.dataset.cat));
    };
    window.addEventListener("scroll", alMover, { passive: true });
    return () => window.removeEventListener("scroll", alMover);
  }, []);
  useEffect(() => {
    document.querySelector(`[data-tab="${actual?.id}"]`)?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [actual?.id]);

  return (
    <div>
      <div className="v-toprow">
        <div className="v-brand">
          {data.tema.logo && <img className="v-brand__logo" src={mediaUrl(data.tema.logo) ?? ""} alt="" />}
          <div className="v-brand__txt">
            <h1 className="v-brand__name">{data.negocio.nombre}</h1>
            {mesa && !tienda && <div className="v-brand__sub">{ui.table} {mesa}</div>}
          </div>
        </div>
        <LangSwitch lang={lang} idiomas={idiomas} onChange={onLang} />
      </div>
      {order && (
        <button className="v-activo" onClick={verPedido}>
          <span>{order.numero} · <b>{order.estado === "por_confirmar" ? ui.waStepTitle : order.estado === "cancelado" ? ui.canceled : ui.steps[order.estado]?.label}</b></span>
          <Icon name="chevron" size={18} />
        </button>
      )}
      {hasTabs && <div style={{ padding: "8px 16px 0" }}><ViewTabs vista={vista} onVista={onVista} ui={ui} /></div>}
      {conBuscador && (
        <div className="v-search">
          <Icon name="search" size={18} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)}
            placeholder={tienda ? ui.searchStore : ui.searchPlaceholder} aria-label={tienda ? ui.searchStore : ui.searchPlaceholder} />
        </div>
      )}
      {busca ? (
        <section className="v-section">
          {hallados.length === 0 && <p className="v-co-note">{ui.noResultsPre} “{q.trim()}”</p>}
          <div className={lista}>{hallados.map(tarjeta)}</div>
        </section>
      ) : (
        <>
          {conItems.length > 1 && (
            <nav className="v-cats" aria-label={ui.categories}>
              {conItems.map((c) => (
                <button key={c.id} data-tab={c.id} className={"v-cat" + (c.id === actual?.id ? " is-on" : "")} aria-current={c.id === actual?.id ? "true" : undefined}
                  onClick={() => document.querySelector(`[data-cat="${c.id}"]`)?.scrollIntoView()}>{c.nombre}</button>
              ))}
            </nav>
          )}
          {conItems.length === 0 && <p className="v-co-note" style={{ padding: "60px 16px" }}>{ui.emptyMenu}</p>}
          {conItems.map((c) => (
            <section key={c.id} data-cat={c.id} className="v-section">
              <h2 className="v-sec-title">{c.nombre}</h2>
              <div className={lista}>{c.items.map(tarjeta)}</div>
            </section>
          ))}
        </>
      )}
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

/* ---------------- Checkout de tienda: una sola screen ---------------- */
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

/* ---------------- Pedido de restaurante: una sola screen ---------------- */
const TIPS = [0, 10, 15];

function CheckoutScreen({ lines, subtotal, guest, mesaQR, busy, error, onAdd, onDec, onRemove, onConfirm, ui, slug, promosActive }: {
  lines: Line[]; subtotal: number; guest: Guest | null; mesaQR: string; busy: boolean; error: string | null;
  onAdd: (key: string) => void; onDec: (key: string) => void; onRemove: (key: string) => void;
  onConfirm: (f: PedidoForm) => void; ui: UIStrings; slug: string; promosActive: boolean;
}) {
  const [nombre, setNombre] = useState(guest?.nombre ?? "");
  const [tipo, setTipo] = useState(mesaQR ? "mesa" : guest?.tipo ?? "mesa");
  const [mesa, setMesa] = useState("");
  const [nota, setNota] = useState("");
  const [telefono, setTelefono] = useState("");
  const [tipPct, setTipPct] = useState(0);
  const [metodo, setMetodo] = useState("efectivo");
  const cupon = useCupon(slug, subtotal);
  const propina = Math.round(subtotal * tipPct) / 100;
  const total = Math.max(0, subtotal - cupon.descuento) + propina;

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (nombre.trim().length < 2) return;
    onConfirm({
      nombre: nombre.trim(), tipo, mesa: tipo === "mesa" ? mesaQR || mesa.trim() : "",
      nota: nota.trim(), propina, metodo, telefono: telefono.trim(), cupon: cupon.aplicado,
    });
  }

  return (
    <form className="v-co v-hoja" onSubmit={enviar}>
      <CartLines lines={lines} onAdd={onAdd} onDec={onDec} onRemove={onRemove} ui={ui} />

      {mesaQR ? <p className="v-hoja__mesa">{ui.table} {mesaQR}</p> : (
        <>
          <div className="v-section-label" id="r-tipo">{ui.howVisit}</div>
          <div className="v-seg v-seg--2" role="group" aria-labelledby="r-tipo">
            {[["mesa", ui.dineIn], ["llevar", ui.takeout]].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={tipo === id} className={tipo === id ? "is-on" : ""} onClick={() => setTipo(id)}>{label}</button>
            ))}
          </div>
          {tipo === "mesa" && (
            <>
              <label className="v-section-label" htmlFor="r-mesa">{ui.tableNumber}</label>
              <input id="r-mesa" className="v-input" value={mesa} onChange={(e) => setMesa(e.target.value)} placeholder={ui.tablePh} required maxLength={20} />
            </>
          )}
        </>
      )}

      <label className="v-section-label" htmlFor="r-nombre">{ui.yourName}</label>
      <input id="r-nombre" className="v-input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={ui.yourNamePh} autoComplete="name" required minLength={2} maxLength={120} />

      <label className="v-section-label" htmlFor="r-nota">{ui.kitchenNotes}</label>
      <input id="r-nota" className="v-input" value={nota} onChange={(e) => setNota(e.target.value)} placeholder={ui.notesPh} maxLength={200} />

      <div className="v-section-label" id="r-pago">{ui.payment}</div>
      <div className="v-seg v-seg--2" role="group" aria-labelledby="r-pago">
        {[["efectivo", ui.cash], ["tarjeta", ui.card]].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={metodo === id} className={metodo === id ? "is-on" : ""} onClick={() => setMetodo(id)}>{label}</button>
        ))}
      </div>

      <div className="v-section-label" id="r-propina">{ui.tip}</div>
      <div className="v-seg" role="group" aria-labelledby="r-propina">
        {TIPS.map((t) => (
          <button key={t} type="button" aria-pressed={tipPct === t} className={tipPct === t ? "is-on" : ""} onClick={() => setTipPct(t)}>{t === 0 ? ui.noTip : `${t}%`}</button>
        ))}
      </div>

      <label className="v-section-label" htmlFor="r-tel">{ui.whatsappOptional}</label>
      <input id="r-tel" className="v-input" value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder={ui.whatsappPhonePh} type="tel" autoComplete="tel" maxLength={20} />

      {promosActive && <CuponField cupon={cupon} ui={ui} />}

      <div className="v-hoja__tot">
        {(cupon.descuento > 0 || propina > 0) && <div className="v-co-srow"><span>{ui.subtotal}</span><span>{money(subtotal)}</span></div>}
        {cupon.descuento > 0 && <div className="v-co-srow"><span>{ui.discount} ({cupon.codigo})</span><span>−{money(cupon.descuento)}</span></div>}
        {propina > 0 && <div className="v-co-srow"><span>{ui.tip} ({tipPct}%)</span><span>{money(propina)}</span></div>}
        <div className="v-hoja__total"><span>{ui.total}</span><b>{money(total)}</b></div>
      </div>

      {error && <div className="v-aviso" role="alert">{error}</div>}
      <div className="v-co-pay">
        <button type="submit" className="v-btn" disabled={busy || lines.some((l) => l.qty > l.max)}>{busy ? ui.sending : ui.confirmOrder}</button>
        <p className="v-co-note">{metodo === "tarjeta" ? ui.payCardNote : ui.payCashNote}</p>
      </div>
    </form>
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
        <Icon name="check" size={20} />
        <span>{ui.thanks}</span>
      </div>}
      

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

/** Cabecera de las screens que salen del menú: volver y título. */
function SubHead({ titulo, onBack, ui }: { titulo: string; onBack: () => void; ui: UIStrings }) {
  return (
    <header className="v-sub">
      <button type="button" className="v-sub__back" onClick={onBack} aria-label={ui.back}><Icon name="back" size={24} /></button>
      <h1>{titulo}</h1>
    </header>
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
          <CardAction soloIcono it={it} qty={qty} onAdd={onAdd} onDec={onDec} onOpen={onOpen} ui={ui} />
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
      g = { ...g, mesa: "" }; // QR general: la mesa guardada ya no aplica, se vuelve a preguntar.
      localStorage.setItem(`vd_guest_${slug}`, JSON.stringify(g));
    }
    setGuest(g);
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

  function ir(s: Screen) {
    setScreen(s);
    window.scrollTo({ top: 0 });
  }

  async function confirmar(f: PedidoForm) {
    if (!data) return;
    setSending(true);
    setAviso(null);
    try {
      const items = cartLines.map((l) => ({ item_id: l.it.id, variante_id: l.v?.id, cantidad: l.qty }));
      const ped = await createPedido(slug, {
        nombre_cliente: f.nombre, telefono: f.telefono,
        tipo: f.tipo ?? "llevar", mesa_texto: f.mesa ?? "",
        nota: f.nota, metodo_pago: f.metodo, propina: f.propina, cupon_codigo: f.cupon,
        entrega: f.entrega, entrega_direccion: f.direccion, entrega_zona: f.zona, items,
      });
      localStorage.setItem(`vd_order_${slug}`, ped.token);
      setOrder(ped);
      // Se recuerda para el siguiente pedido; la mesa solo vale en esta visita.
      const g: Guest = { nombre: f.nombre, tipo: f.tipo ?? guest?.tipo ?? "mesa", mesa: f.mesa ?? "" };
      localStorage.setItem(`vd_guest_${slug}`, JSON.stringify(g));
      setGuest(g);
      setCart({});
      ir("pedido");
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
    ir("home");
  }

  if (error) return <div className="vitrina"><div className="v-placeholder">{error}</div></div>;
  if (!data) return (
    <div className="vitrina">
      <div className="v-splash">
        <img src="/ger-icono.png" alt="GER" className="v-splash__logo" />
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

  const enTienda =
    screen === "cart" ? cartTienda
      : screen === "pedido" && order ? order.origen === "catalogo" : vista === "tienda";
  const ui = uiFor(activeLang, enTienda);
  const idiomas = data.negocio.idiomas ?? [];
  const accent = data.tema.color_primario || "#222222";
  const rootStyle = { "--v-accent": accent } as CSSProperties;

  const tarjeta = (it: PubItem) => {
    const Card = vista === "tienda" ? ProductCard : ItemCard;
    return <Card key={it.id} it={it} qty={qtyItem(it)} onAdd={() => addItem(claveDe(it, null))} onDec={() => decItem(claveDe(it, null))} onOpen={setOpenItem} ui={ui} />;
  };

  const mesaQR = mesaParam.trim();
  const promosActive = data.modulos?.includes("promociones") ?? false;
  const vacio = (titulo: string, nota: string) => (
    <div className="v-placeholder">
      <div className="v-title">{titulo}</div>
      <p>{nota}</p>
      <button className="v-btn" style={{ maxWidth: 200, marginTop: 8 }} onClick={() => ir("home")}>{ui.seeMenu}</button>
    </div>
  );

  return (
    <div className="vitrina" style={rootStyle}>
      <div className={"v-app" + (cartCount > 0 && screen === "home" ? " v-app--barra" : "")}>
        {screen === "home" && aviso && <div className="v-aviso" role="alert" style={{ margin: "14px 16px 0" }}>{aviso}</div>}
        {screen === "home" && (
          <HomeScreen
            key={vista} data={data} cats={cats} mesa={mesaQR} ui={ui} lang={activeLang} idiomas={idiomas} onLang={chooseLang}
            vista={vista} hasTabs={hasMenu && hasTienda} onVista={setVista} tarjeta={tarjeta} order={order} verPedido={() => ir("pedido")}
          />
        )}
        {screen === "cart" && <SubHead titulo={ui.yourCart} onBack={() => ir("home")} ui={ui} />}
        {screen === "cart" && cartLines.length === 0 && vacio(ui.cartEmpty, ui.cartEmptyNote)}
        {screen === "cart" && cartLines.length > 0 && cartTienda && (
          <StoreCheckout
            lines={cartLines} subtotal={subtotal} nombreInicial={guest?.nombre ?? ""} negocio={data.negocio} busy={sending} error={aviso}
            onAdd={addItem} onDec={decItem} onRemove={removeItem} onConfirm={confirmar} ui={ui} slug={slug} promosActive={promosActive}
          />
        )}
        {screen === "cart" && cartLines.length > 0 && !cartTienda && (
          <CheckoutScreen
            lines={cartLines} subtotal={subtotal} guest={guest} mesaQR={mesaQR} busy={sending} error={aviso}
            onAdd={addItem} onDec={decItem} onRemove={removeItem} onConfirm={confirmar} ui={ui} slug={slug} promosActive={promosActive}
          />
        )}
        {screen === "pedido" && <SubHead titulo={ui.tracking} onBack={() => ir("home")} ui={ui} />}
        {screen === "pedido" && (order
          ? <TrackingScreen order={order} negocio={data.negocio} onReorder={nuevoPedido} onTicket={() => setTicketOpen(true)} ui={ui} />
          : vacio(ui.noActiveOrders, ui.noActiveOrdersNote))}

        <PoweredBy />
        {cartCount > 0 && screen === "home" && (
          <div className="v-barra">
            <button className="v-btn" onClick={() => ir("cart")}>
              <span>{ui.viewOrder} ({cartCount})</span><span>{money(subtotal)}</span>
            </button>
          </div>
        )}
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
