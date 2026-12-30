import "@fontsource-variable/figtree/wght.css";
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { apiError, mediaUrl } from "../api/client";
import {
  createPedido,
  getPedido,
  getPublicMenu,
  type Grupo,
  validarCupon,
  type Pedido,
  type PubCategoria,
  type PubItem,
  type PubVariante,
  type PublicMenu,
  type TituloDestacado,
} from "../api/public";
import Icon from "../ui/Icon";
import { imagenCategoria, plano } from "../ui/categorias";
import { LANG_LABELS, localizeCategoria, localizeItem, type UIStrings, uiFor } from "../ui/i18n";
import { hastaHora } from "../ui/horario";
import { extrasTicket, waPedidoUrl } from "../ui/ticket";

/** Qué está abierto encima del menú. Vive en el historial: el botón "atrás" del celular lo cierra. */
interface Nav { n: number; todo?: boolean; cat?: number; item?: number; cart?: boolean; pedido?: boolean }
/** Opciones elegidas por grupo: { idGrupo: [idOpcion, …] } */
type Elegidas = Record<string, string[]>;
// Clave: "12" (artículo), "12:5" (con variante) o "12:5:g1.o1,g2.o3" (con opciones).
type Cart = Record<string, number>;
interface Line { key: string; it: PubItem; v: PubVariante | null; ops: Elegidas; detalle: string; qty: number; precio: number; antes: number; max: number }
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

function claveDe(it: PubItem, v: PubVariante | null, ops: Elegidas = {}): string {
  const o = it.grupos.flatMap((g) => g.opciones.filter((x) => ops[g.id]?.includes(x.id)).map((x) => `${g.id}.${x.id}`)).join(",");
  if (o) return `${it.id}:${v?.id ?? ""}:${o}`;
  return v ? `${it.id}:${v.id}` : String(it.id);
}
const opcionesDe = (it: PubItem, ops: Elegidas) => it.grupos.flatMap((g) => g.opciones.filter((o) => ops[g.id]?.includes(o.id)));
/** La oferta baja el precio del producto; el tamaño y los extras se cobran completos (igual que en el servidor). */
const conBase = (base: string, it: PubItem, v: PubVariante | null, ops: Elegidas) =>
  Math.max(0, Number(base) + Number(v?.precio_extra ?? 0)) + opcionesDe(it, ops).reduce((n, o) => n + Number(o.precio), 0);
const precioDe = (it: PubItem, v: PubVariante | null, ops: Elegidas = {}) => conBase(it.oferta?.precio ?? it.precio, it, v, ops);
/** Lo que costaría sin la oferta. */
const precioNormal = (it: PubItem, v: PubVariante | null, ops: Elegidas = {}) => conBase(it.precio, it, v, ops);
/** True si al grupo todavía le falta algo por elegir. */
const falta = (g: Grupo, ops: Elegidas) => g.obligatorio && (ops[g.id]?.length ?? 0) < g.max;
/** Con algo obligatorio por elegir, el "+" abre el producto en vez de agregarlo. */
const pideElegir = (it: PubItem) => it.variantes.length > 0 || it.grupos.some((g) => g.obligatorio);
/** Unidades que se pueden pedir (Infinity si el negocio no lleva existencias). */
const maxDe = (it: PubItem, v: PubVariante | null) => (it.agotado_hoy ? 0 : Math.max(0, v?.stock ?? it.stock ?? Infinity));
const agotado = (it: PubItem) => it.agotado_hoy || it.sin_existencias;
/** Precios que se anuncian: con variantes, los de la más barata. `antes` y `pct` solo cuentan si hay oferta. */
function anuncio(it: PubItem) {
  const vs = it.variantes.length ? it.variantes : [null];
  const v = vs.reduce((a, b) => (precioDe(it, b) < precioDe(it, a) ? b : a));
  const ahora = precioDe(it, v);
  const antes = precioNormal(it, v);
  return { ahora, antes, pct: antes > 0 ? Math.round((1 - ahora / antes) * 100) : 0, desde: vs.some((x) => precioDe(it, x) > ahora) };
}
const Tachado = ({ n, it, ui }: { n: number; it: PubItem; ui: UIStrings }) => <s className="v-antes"><span className="v-oculto">{ui.before} </span>{money(n, cur(it))}</s>;
/** Precio de la tarjeta: con variantes, el más bajo precedido de "Desde"; en oferta, con el normal tachado. */
function precioTarjeta(it: PubItem, ui: UIStrings): ReactNode {
  const { ahora, antes, desde } = anuncio(it);
  return <>{desde && <small className="v-desde">{ui.from}</small>}{money(ahora, cur(it))}{antes > ahora && <> <Tachado n={antes} it={it} ui={ui} /></>}</>;
}
/* ---------------- Language switch ---------------- */
function PoweredBy() {
  return (
    <div className="v-powered">
      <img src="/ger-icono.png" alt="" className="v-powered__ico" aria-hidden="true" />
      <span>Hecho con <b>GER</b></span>
    </div>
  );
}

/** Un solo botón con el idioma al que cambia. */
function LangButton({ lang, idiomas, onChange, ui }: { lang: string; idiomas: string[]; onChange: (l: string) => void; ui: UIStrings }) {
  if (idiomas.length < 2) return <span className="v-hueco" />;
  const otro = idiomas[(idiomas.indexOf(lang) + 1) % idiomas.length];
  return (
    <button type="button" className="v-redondo" lang={otro} aria-label={`${ui.language} ${LANG_LABELS[otro] ?? otro}`} onClick={() => onChange(otro)}>
      {otro.toUpperCase()}
    </button>
  );
}

function BotonVolver({ onClick, ui }: { onClick: () => void; ui: UIStrings }) {
  return <button type="button" className="v-redondo v-redondo--plano" onClick={onClick} aria-label={ui.back}><Icon name="back" size={26} /></button>;
}

function BotonPedido({ n, onClick, ui }: { n: number; onClick: () => void; ui: UIStrings }) {
  return (
    <button type="button" className="v-redondo v-canasta" onClick={onClick} aria-label={`${ui.yourCart}: ${n}`}>
      <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10h18l-2 9.5a1.5 1.5 0 0 1-1.5 1.2h-11A1.5 1.5 0 0 1 5 19.500zM7.500 10l3-6M16.500 10l-3-6" />
      </svg>
      {n > 0 && <span className="v-canasta__n">{n}</span>}
    </button>
  );
}

/** Pantalla que se abre encima del menú; el menú queda debajo, en el mismo lugar. */
function Capa({ titulo, onClose, children }: { titulo: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return (
    <div ref={ref} className="v-capa" role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      {children}
    </div>
  );
}

function QtyControl({ qty, onAdd, onDec, nombre, max = Infinity, min = 0 }: { qty: number; onAdd: () => void; onDec: () => void; nombre: string; max?: number; min?: number }) {
  return (
    <div className="v-stepper">
      <button type="button" onClick={onDec} disabled={qty <= min} aria-label={`− ${nombre}`}><Icon name="minus" size={18} /></button>
      <span className="v-count" aria-live="polite">{qty}</span>
      <button type="button" onClick={onAdd} disabled={qty >= max} aria-label={`+ ${nombre}`}><Icon name="plus" size={18} /></button>
    </div>
  );
}

/* ---------------- Producto: foto, precio y nombre ---------------- */
function Tarjeta({ it, qty, onMas, onOpen, ui }: { it: PubItem; qty: number; onMas: (() => void) | null; onOpen: () => void; ui: UIStrings }) {
  const sold = agotado(it);
  return (
    <div className={"v-tarj" + (sold ? " is-sold" : "")}>
      <button type="button" className="v-tarj__main" onClick={onOpen}>
        <span className="v-tarj__foto">
          {it.imagen ? <img src={mediaUrl(it.imagen) ?? ""} alt="" loading="lazy" /> : <Icon name={it.es_paquete ? "box" : "image"} size={30} />}
        </span>
        <span className="v-tarj__p">{sold ? ui.soldOut : precioTarjeta(it, ui)}</span>
        <span className="v-tarj__n">{it.nombre}</span>
      </button>
      {!sold && onMas && (
        <button type="button" className="v-mas" onClick={onMas} disabled={!pideElegir(it) && qty >= maxDe(it, null)} aria-label={`${ui.add} ${it.nombre}${qty ? ` (${qty})` : ""}`}>
          <span>{qty > 0 ? qty : <Icon name="plus" size={20} stroke={2.8} />}</span>
        </button>
      )}
    </div>
  );
}

function ImagenCat({ c }: { c: PubCategoria }) {
  const img = imagenCategoria(c);
  const foto = img?.foto ? img.src : img ? null : mediaUrl(c.items.find((i) => i.imagen)?.imagen);
  if (foto) return <img className="is-foto" src={foto} alt="" />;
  return img ? <img src={img.src} alt="" /> : <span className="is-foto"><Icon name="image" size={24} /></span>;
}

/* ---------------- Producto abierto: aquí se configura ---------------- */
function GrupoOpciones({ id, nombre, sub, obligatorio, listo, ui, children }: {
  id: string; nombre: string; sub: string; obligatorio: boolean; listo: boolean; ui: UIStrings; children: ReactNode;
}) {
  const [abierto, setAbierto] = useState(true);
  return (
    <section className="v-grupo" data-falta={obligatorio && !listo ? "" : undefined} aria-labelledby={`g-${id}`}>
      <button type="button" className="v-grupo__cab" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        <span className="v-grupo__t"><b id={`g-${id}`}>{nombre}</b><small>{sub}</small></span>
        {obligatorio && <span className={"v-grupo__est" + (listo ? " is-ok" : "")}>{listo ? ui.ready : ui.required}</span>}
        <span className="v-grupo__flecha"><Icon name="chevron" size={16} stroke={2.4} style={{ transform: abierto ? "rotate(-90deg)" : "rotate(90deg)" }} /></span>
      </button>
      {abierto && children}
    </section>
  );
}

function Opcion({ nombre, nota, on, varias, disabled, onClick }: { nombre: string; nota: string; on: boolean; varias?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={"v-op" + (on ? " is-on" : "")} aria-pressed={on} disabled={disabled} onClick={onClick}>
      <span className="v-op__n">{nombre}</span>
      <span className="v-op__x">{nota}</span>
      <span className={"v-op__m" + (varias ? " v-op__m--c" : "")}>{on && <Icon name="check" size={14} stroke={3.6} />}</span>
    </button>
  );
}

/** La misma lista cuando el menú es solo para ver: informa, no se toca. */
function OpcionesInfo({ nombre, opciones }: { nombre: string; opciones: { id: string; nombre: string; nota: string }[] }) {
  return (
    <section className="v-grupo">
      <h2 className="v-grupo__cab"><span className="v-grupo__t"><b>{nombre}</b></span></h2>
      {opciones.map((o) => <div key={o.id} className="v-op v-op--info"><span className="v-op__n">{o.nombre}</span><span className="v-op__x">{o.nota}</span></div>)}
    </section>
  );
}

function Producto({ it, soloVer, enPedido, onAdd, onClose, canasta, logo, ui, slug, lang }: {
  it: PubItem; soloVer: boolean; enPedido: (v: PubVariante | null) => number; onAdd: (key: string, n: number) => void;
  onClose: () => void; canasta: ReactNode; logo: ReactNode; ui: UIStrings; slug: string; lang: string;
}) {
  const [sel, setSel] = useState<PubVariante | null>(() => (it.variantes.length === 1 && maxDe(it, it.variantes[0]) > 0 ? it.variantes[0] : null));
  const [ops, setOps] = useState<Elegidas>({});
  const [n, setN] = useState(1);
  const [copiado, setCopiado] = useState(false);
  const cuerpo = useRef<HTMLDivElement>(null);
  const fotos = [it.imagen, ...it.fotos.map((f) => f.imagen)].filter((f): f is string => Boolean(f));
  const faltaVariante = it.variantes.length > 0 && !sel;
  const incompleto = faltaVariante || it.grupos.some((g) => falta(g, ops));
  const quedan = Math.max(0, maxDe(it, sel) - enPedido(sel));
  const sold = agotado(it) || (!faltaVariante && quedan === 0);
  const extra = (p: number) => (p ? `${p > 0 ? "+" : "−"}${money(Math.abs(p), cur(it))}` : "");

  function elegir(g: Grupo, id: string) {
    setOps((o) => {
      const p = o[g.id] ?? [];
      if (p.includes(id)) return g.max === 1 && g.obligatorio ? o : { ...o, [g.id]: p.filter((x) => x !== id) };
      return { ...o, [g.id]: g.max === 1 ? [id] : p.length < g.max ? [...p, id] : p };
    });
  }
  function agregar() {
    if (incompleto) {
      cuerpo.current?.querySelector("[data-falta]")?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    onAdd(claveDe(it, sel, ops), Math.min(n, quedan));
  }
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
    <Capa titulo={it.nombre} onClose={onClose}>
      <header className="v-head"><BotonVolver onClick={onClose} ui={ui} />{logo}{canasta}</header>
      <div className="v-capa__cuerpo" ref={cuerpo}>
        {fotos.length > 0 && (
          <div className={"v-fotos" + (fotos.length > 1 ? " v-fotos--varias" : "")}>
            {fotos.map((f, i) => <img key={f} src={mediaUrl(f) ?? ""} alt={i ? `${it.nombre} ${i + 1}/${fotos.length}` : it.nombre} />)}
          </div>
        )}
        <div className="v-prodinfo">
          <div className="v-prodinfo__top">
            <span className="v-prodinfo__p">
              {soloVer || faltaVariante ? precioTarjeta(it, ui)
                : <>{money(precioDe(it, sel), cur(it))}{it.oferta && <> <Tachado n={precioNormal(it, sel)} it={it} ui={ui} /></>}</>}
              {it.oferta && <>
                <span className="v-pct">−{sel ? Math.round((1 - precioDe(it, sel) / precioNormal(it, sel)) * 100) : anuncio(it).pct}%</span>
                <small className="v-hasta">{it.oferta.hasta ? hastaHora(it.oferta.hasta, lang) : ui.today}</small>
              </>}
            </span>
            <button type="button" className="v-share" onClick={compartir} aria-label={ui.share}>{copiado ? ui.linkCopied : <Icon name="link" size={20} />}</button>
          </div>
          <h1>{it.nombre}</h1>
          {it.descripcion && <p>{it.descripcion}</p>}
          {it.es_paquete && it.incluye.length > 0 && (
            <ul className="v-incluye" aria-label={ui.includes}>
              {it.incluye.map((p, i) => <li key={i}><Icon name="check" size={16} stroke={2.6} /> {p}</li>)}
            </ul>
          )}
        </div>
        {soloVer && (
          <>
            {it.variantes.length > 0 && <OpcionesInfo nombre={ui.options} opciones={it.variantes.map((v) => ({
              id: String(v.id), nombre: v.nombre, nota: maxDe(it, v) === 0 ? ui.soldOut : money(precioDe(it, v), cur(it)) }))} />}
            {it.grupos.map((g) => <OpcionesInfo key={g.id} nombre={g.nombre} opciones={g.opciones.map((o) => ({ id: o.id, nombre: o.nombre, nota: extra(Number(o.precio)) }))} />)}
            {agotado(it) && <p className="v-quedan">{ui.soldOut}</p>}
          </>
        )}
        {!soloVer && it.variantes.length > 0 && (
          <GrupoOpciones id="v" nombre={ui.chooseOption} sub={`${ui.chooseN} 1`} obligatorio listo={!faltaVariante} ui={ui}>
            {it.variantes.map((v) => {
              const no = maxDe(it, v) === 0;
              return <Opcion key={v.id} nombre={v.nombre} nota={no ? ui.soldOut : extra(Number(v.precio_extra))} on={sel?.id === v.id} disabled={no} onClick={() => setSel(v)} />;
            })}
          </GrupoOpciones>
        )}
        {!soloVer && it.grupos.map((g) => {
          const p = ops[g.id] ?? [];
          return (
            <GrupoOpciones key={g.id} id={g.id} nombre={g.nombre} obligatorio={g.obligatorio} listo={!falta(g, ops)} ui={ui}
              sub={g.obligatorio ? `${ui.chooseN} ${g.max}` : g.max === 1 ? ui.optional : `${ui.upTo} ${g.max}`}>
              {g.opciones.map((o) => (
                <Opcion key={o.id} nombre={o.nombre} nota={extra(Number(o.precio))} varias={g.max > 1} on={p.includes(o.id)}
                  disabled={g.max > 1 && p.length >= g.max && !p.includes(o.id)} onClick={() => elegir(g, o.id)} />
              ))}
            </GrupoOpciones>
          );
        })}
        {!soloVer && !sold && !faltaVariante && quedan <= 5 && <p className="v-quedan">{[ui.onlyLeft, quedan, ui.onlyLeftPost].join(" ").trim()}</p>}
      </div>
      {!soloVer && <footer className="v-pie v-pie--fila">
        <QtyControl qty={n} min={1} max={quedan} nombre={it.nombre} onAdd={() => setN(n + 1)} onDec={() => setN(n - 1)} />
        <button type="button" className={"v-btn v-btn--doble" + (incompleto ? " is-falta" : "")} disabled={sold} onClick={agregar}>
          <span>{sold ? ui.soldOut : ui.add}</span>{!sold && <span>{money(precioDe(it, sel, ops) * n, cur(it))}</span>}
        </button>
      </footer>}
    </Capa>
  );
}

/* ---------------- Portada ---------------- */
interface Hero { it: PubItem; titulo: TituloDestacado }

/** Lo destacado: una foto grande que ocupa casi toda la pantalla. */
function Destacados({ heros, onOpen, ui }: { heros: Hero[]; onOpen: (it: PubItem) => void; ui: UIStrings }) {
  return (
    <div className="v-heros">
      {heros.map(({ it, titulo }) => (
        <button key={it.id} type="button" className="v-hero" onClick={() => onOpen(it)}>
          {it.imagen && <img src={mediaUrl(it.imagen) ?? ""} alt="" />}
          <span className="v-hero__pie">
            <span className="v-hero__txt"><small>{ui.featured[titulo]}</small> <b>{it.nombre}</b></span>
            <span className="v-hero__p">{anuncio(it).desde && <small>{ui.from} </small>}{money(anuncio(it).ahora, cur(it))}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

function Ofertas({ items, onOpen, ui, lang }: { items: PubItem[]; onOpen: (it: PubItem) => void; ui: UIStrings; lang: string }) {
  const horas = new Set(items.map((it) => it.oferta?.hasta ?? ""));
  const comun = horas.size === 1 ? [...horas][0] : "";
  return (
    <section className="v-section">
      <div className="v-ofertas__cab"><h2>{ui.todayOffers}</h2>{comun && <span>{hastaHora(comun, lang)}</span>}</div>
      <div className="v-ofertas">
        {items.map((it) => {
          const { ahora, antes, pct, desde } = anuncio(it);
          return (
            <button key={it.id} type="button" className="v-oferta" onClick={() => onOpen(it)}>
              <span className="v-oferta__foto">
                {it.imagen ? <img src={mediaUrl(it.imagen) ?? ""} alt="" /> : <Icon name="image" size={26} />}
                <span className="v-pct">−{pct}%</span>
              </span>
              <span className="v-oferta__txt">
                <span className="v-oferta__n">{it.nombre}</span>
                <span className="v-oferta__p">{desde && <small>{ui.from} </small>}<b>{money(ahora, cur(it))}</b> <Tachado n={antes} it={it} ui={ui} /></span>
                {!comun && it.oferta?.hasta && <small>{hastaHora(it.oferta.hasta, lang)}</small>}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

const favoritosDe = (cats: PubCategoria[]) => cats.flatMap((c) => c.items.filter((it) => it.destacado || it.etiqueta === "Favorito"));

/** El menú completo: favoritos y cada categoría en su fila. */
function TodoElMenu({ cats, tarjeta, ui }: { cats: PubCategoria[]; tarjeta: (it: PubItem) => ReactNode; ui: UIStrings }) {
  const favoritos = favoritosDe(cats);
  return (
    <>
      {favoritos.length > 0 && cats.length > 1 && (
        <section className="v-section"><h2>{ui.favorites}</h2><div className="v-fila">{favoritos.map(tarjeta)}</div></section>
      )}
      {cats.map((c) => (
        <section key={c.id} className="v-section">
          <h2>{c.nombre}</h2>
          <div className={cats.length > 1 ? "v-fila" : "v-rejilla"}>{c.items.map(tarjeta)}</div>
        </section>
      ))}
    </>
  );
}

/* ---------------- Menú ---------------- */
function HomeScreen({ data, cats, ui, logo, idioma, canasta, vista, hasTabs, onVista, tarjeta, order, verPedido, abrirCat, abrirItem, verTodo, aviso, lang }: {
  data: PublicMenu; cats: PubCategoria[]; ui: UIStrings; logo: ReactNode; idioma: ReactNode; canasta: ReactNode;
  vista: "menu" | "tienda"; hasTabs: boolean; onVista: (v: "menu" | "tienda") => void;
  tarjeta: (it: PubItem) => ReactNode; order: Pedido | null; verPedido: () => void; abrirCat: (id: number) => void;
  abrirItem: (it: PubItem) => void; verTodo: () => void; aviso: string | null; lang: string;
}) {
  const [q, setQ] = useState("");
  const conItems = cats.filter((c) => c.items.length > 0);
  // La portada solo invita a lo que hoy sí se puede pedir.
  const disponibles = new Map(conItems.flatMap((c) => c.items).filter((it) => !agotado(it)).map((it) => [it.id, it]));
  const heros: Hero[] = data.destacados.flatMap((d) => { const it = disponibles.get(d.item_id); return it ? [{ it, titulo: d.titulo }] : []; });
  const ofertas = [...disponibles.values()].filter((it) => it.oferta);
  const hayPortada = heros.length > 0 || ofertas.length > 0;
  // Sin nada que destacar, los favoritos hacen de portada; si tampoco hay, se ve todo el menú.
  const favoritos = hayPortada || conItems.length < 2 ? [] : favoritosDe(conItems).filter((it) => !agotado(it));
  const busca = plano(q.trim());
  const hallados = busca
    ? conItems.flatMap((c) => c.items.filter((it) =>
        plano([it.nombre, it.descripcion, it.sku, c.nombre, ...it.variantes.map((v) => v.nombre)].join(" ")).includes(busca)))
    : [];

  return (
    <div>
      <header className="v-head v-head--fija">{idioma}{logo}{canasta}</header>
      {data.tema.logo && <h1 className="v-oculto">{data.negocio.nombre}</h1>}
      {aviso && <div className="v-aviso" role="alert" style={{ margin: "0 16px 12px" }}>{aviso}</div>}
      {order && (
        <button type="button" className="v-activo" onClick={verPedido}>
          <span>{order.numero} · <b>{order.estado === "por_confirmar" ? ui.waStepTitle : order.estado === "cancelado" ? ui.canceled : ui.steps[order.estado]?.label}</b></span>
          <Icon name="chevron" size={18} />
        </button>
      )}
      {hasTabs && <ViewTabs vista={vista} onVista={onVista} ui={ui} />}
      <label className="v-search">
        <Icon name="search" size={22} stroke={2.4} />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={ui.search} aria-label={ui.search} />
      </label>
      {busca ? (
        <section className="v-section">
          {hallados.length === 0 && <p className="v-co-note">{ui.noResultsPre} “{q.trim()}”</p>}
          <div className="v-rejilla">{hallados.map(tarjeta)}</div>
        </section>
      ) : (
        <>
          {conItems.length > 1 && (
            <nav className="v-cats" aria-label={ui.categories}>
              {conItems.map((c) => (
                <button key={c.id} type="button" className="v-cat" onClick={() => abrirCat(c.id)}><ImagenCat c={c} /><span>{c.nombre}</span></button>
              ))}
            </nav>
          )}
          {conItems.length === 0 && <p className="v-co-note" style={{ padding: "60px 16px" }}>{ui.emptyMenu}</p>}
          {heros.length > 0 && <Destacados heros={heros} onOpen={abrirItem} ui={ui} />}
          {ofertas.length > 0 && <Ofertas items={ofertas} onOpen={abrirItem} ui={ui} lang={lang} />}
          {favoritos.length > 0 && <section className="v-section"><h2>{ui.favorites}</h2><div className="v-fila">{favoritos.map(tarjeta)}</div></section>}
          {hayPortada || favoritos.length > 0
            ? <button type="button" className="v-todo" onClick={verTodo}>{ui.seeAll}</button>
            : <TodoElMenu cats={conItems} tarjeta={tarjeta} ui={ui} />}
        </>
      )}
    </div>
  );
}

/* ---------------- Carrito: piezas compartidas ---------------- */
function CartLines({ lines, onAdd, onDec, ui }: { lines: Line[]; onAdd: (key: string) => void; onDec: (key: string) => void; ui: UIStrings }) {
  return (
    <div className="v-lineas">
      {lines.map(({ key, it, detalle, qty, precio, antes, max }) => (
        <div key={key} className="v-linea">
          <span className="v-linea__foto">{it.imagen ? <img src={mediaUrl(it.imagen) ?? ""} alt="" /> : <Icon name={it.es_paquete ? "box" : "image"} size={20} />}</span>
          <div className="v-linea__txt">
            <b>{it.nombre}</b>
            {detalle && <small>{detalle}</small>}
            <b>{money(precio * qty, cur(it))}{antes > precio && <> <Tachado n={antes * qty} it={it} ui={ui} /></>}</b>
            {qty > max && <span className="v-aviso-linea">{max === 0 ? ui.soldOut : [ui.onlyLeft, max, ui.onlyLeftPost].join(" ").trim()}</span>}
          </div>
          <QtyControl qty={qty} onAdd={() => onAdd(key)} onDec={() => onDec(key)} max={max} nombre={it.nombre} />
        </div>
      ))}
    </div>
  );
}

/** Estado del cupón. Si cambia el carrito, el descuento se vuelve a pedir.
 *  Solo descuenta lo que no está en oferta: `subtotal` es el de esos artículos. */
function useCupon(slug: string, subtotal: number, ui: UIStrings) {
  const [codigo, setCodigo] = useState("");
  const [descuento, setDescuento] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDescuento(0); setMsg(null); }, [subtotal]);

  async function aplicar() {
    if (!codigo.trim()) return;
    if (subtotal <= 0) { setMsg(ui.couponNotOnOffers); return; }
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
function StoreCheckout({ lines, subtotal, nombreInicial, negocio, busy, error, onAdd, onDec, onConfirm, ui, slug, promosActive, sinOferta }: {
  lines: Line[]; subtotal: number; nombreInicial: string; negocio: PublicMenu["negocio"]; busy: boolean; error: string | null;
  onAdd: (key: string) => void; onDec: (key: string) => void;
  onConfirm: (f: PedidoForm) => void; ui: UIStrings; slug: string; promosActive: boolean; sinOferta: number;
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
  const cupon = useCupon(slug, sinOferta, ui);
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
    <form className="v-form" onSubmit={enviar}>
      <div className="v-capa__cuerpo v-co">
      <CartLines lines={lines} onAdd={onAdd} onDec={onDec} ui={ui} />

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

      <details className="v-extras">
        <summary>{ui.extras}</summary>
        <label className="v-section-label" htmlFor="t-nota">{ui.kitchenNotes}</label>
        <textarea id="t-nota" className="v-textarea" value={nota} onChange={(e) => setNota(e.target.value)} placeholder={ui.notesPh} maxLength={200} />
        {promosActive && <CuponField cupon={cupon} ui={ui} />}
      </details>

      {cupon.descuento > 0 && (
        <div className="v-hoja__tot">
          <div className="v-co-srow"><span>{ui.subtotal}</span><span>{money(subtotal)}</span></div>
          <div className="v-co-srow"><span>{ui.discount} ({cupon.codigo})</span><span>−{money(cupon.descuento)}</span></div>
        </div>
      )}
      </div>
      <footer className="v-pie">
        {error && <div className="v-aviso" role="alert">{error}</div>}
        <button type="submit" className={"v-btn v-btn--doble" + (porWhatsapp ? " v-btn--wa" : "")} disabled={busy || lines.some((l) => l.qty > l.max)}>
          <span>{porWhatsapp && <Icon name="chat" size={18} />} {busy ? ui.sending : porWhatsapp ? ui.sendOrderWa : ui.confirmOrder}</span><span>{money(total)}</span>
        </button>
      </footer>
    </form>
  );
}

/* ---------------- Pedido de restaurante: una sola screen ---------------- */
const TIPS = [0, 10, 15];

function CheckoutScreen({ lines, subtotal, guest, mesaQR, busy, error, onAdd, onDec, onConfirm, ui, slug, promosActive, sinOferta }: {
  lines: Line[]; subtotal: number; guest: Guest | null; mesaQR: string; busy: boolean; error: string | null;
  onAdd: (key: string) => void; onDec: (key: string) => void;
  onConfirm: (f: PedidoForm) => void; ui: UIStrings; slug: string; promosActive: boolean; sinOferta: number;
}) {
  const [nombre, setNombre] = useState(guest?.nombre ?? "");
  const [tipo, setTipo] = useState(mesaQR ? "mesa" : guest?.tipo ?? "mesa");
  const [mesa, setMesa] = useState("");
  const [nota, setNota] = useState("");
  const [telefono, setTelefono] = useState("");
  const [tipPct, setTipPct] = useState(0);
  const [metodo, setMetodo] = useState("efectivo");
  const cupon = useCupon(slug, sinOferta, ui);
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
    <form className="v-form" onSubmit={enviar}>
      <div className="v-capa__cuerpo v-co">
        <CartLines lines={lines} onAdd={onAdd} onDec={onDec} ui={ui} />

        <div className="v-datos">
          {mesaQR ? <h2>{ui.table} {mesaQR}</h2> : (
            <>
              <div className="v-seg" role="group" aria-label={ui.howVisit}>
                {[["mesa", ui.dineIn], ["llevar", ui.takeout]].map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={tipo === id} className={tipo === id ? "is-on" : ""} onClick={() => setTipo(id)}>{label}</button>
                ))}
              </div>
              {tipo === "mesa" && (
                <input id="r-mesa" className="v-input" value={mesa} onChange={(e) => setMesa(e.target.value)} placeholder={ui.tableNumber} aria-label={ui.tableNumber} required maxLength={20} />
              )}
            </>
          )}
          <input id="r-nombre" className="v-input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={ui.yourName} aria-label={ui.yourName} autoComplete="name" required minLength={2} maxLength={120} />
          <div className="v-seg" role="group" aria-label={ui.payment}>
            {[["efectivo", ui.cash], ["tarjeta", ui.card]].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={metodo === id} className={metodo === id ? "is-on" : ""} onClick={() => setMetodo(id)}>{label}</button>
            ))}
          </div>
          <p className="v-co-note">{metodo === "tarjeta" ? ui.payCardNote : ui.payCashNote}</p>
        </div>

        <details className="v-extras">
          <summary>{ui.extras}</summary>
          <label className="v-section-label" htmlFor="r-nota">{ui.kitchenNotes}</label>
          <input id="r-nota" className="v-input" value={nota} onChange={(e) => setNota(e.target.value)} placeholder={ui.notesPh} maxLength={200} />
          <div className="v-section-label" id="r-propina">{ui.tip}</div>
          <div className="v-seg v-seg--3" role="group" aria-labelledby="r-propina">
            {TIPS.map((t) => (
              <button key={t} type="button" aria-pressed={tipPct === t} className={tipPct === t ? "is-on" : ""} onClick={() => setTipPct(t)}>{t === 0 ? ui.noTip : `${t}%`}</button>
            ))}
          </div>
          <label className="v-section-label" htmlFor="r-tel">{ui.whatsappOptional}</label>
          <input id="r-tel" className="v-input" value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder={ui.whatsappPhonePh} type="tel" autoComplete="tel" maxLength={20} />
          {promosActive && <CuponField cupon={cupon} ui={ui} />}
        </details>

        {(cupon.descuento > 0 || propina > 0) && (
          <div className="v-hoja__tot">
            <div className="v-co-srow"><span>{ui.subtotal}</span><span>{money(subtotal)}</span></div>
            {cupon.descuento > 0 && <div className="v-co-srow"><span>{ui.discount} ({cupon.codigo})</span><span>−{money(cupon.descuento)}</span></div>}
            {propina > 0 && <div className="v-co-srow"><span>{ui.tip} ({tipPct}%)</span><span>{money(propina)}</span></div>}
          </div>
        )}
      </div>
      <footer className="v-pie">
        {error && <div className="v-aviso" role="alert">{error}</div>}
        <button type="submit" className="v-btn v-btn--doble" disabled={busy || lines.some((l) => l.qty > l.max)}>
          <span>{busy ? ui.sending : ui.confirmOrder}</span><span>{money(total)}</span>
        </button>
      </footer>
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
    <div className="v-capa__cuerpo">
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
      <BotonVolver onClick={onBack} ui={ui} />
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

/* ---------------- Root ---------------- */
export default function Vitrina() {
  const { slug = "" } = useParams();
  const mesaParam = new URLSearchParams(window.location.search).get("mesa") ?? "";
  const productoParam = Number(new URLSearchParams(window.location.search).get("p")) || null;
  const [data, setData] = useState<PublicMenu | null>(null);
  const [error, setError] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const nav: Nav = typeof location.state?.n === "number" ? location.state : { n: 0 };
  const aqui = { pathname: location.pathname, search: location.search };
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

  // Las ofertas empiezan y terminan solas: al vencer la primera, o al volver a la
  // página después de un rato, se piden los precios otra vez.
  const cargado = useRef(0);
  useEffect(() => {
    if (!data) return;
    cargado.current = Date.now();
    const pedir = () => { getPublicMenu(slug).then(setData).catch(() => undefined); };
    const alVolver = () => { if (!document.hidden && Date.now() - cargado.current > 60_000) pedir(); };
    document.addEventListener("visibilitychange", alVolver);
    const faltan = data.colecciones.flatMap((c) => c.categorias).flatMap((c) => c.items).flatMap((i) => (i.oferta ? [i.oferta.segundos] : []));
    const t = faltan.length ? setTimeout(pedir, (Math.min(...faltan) + 1) * 1000) : undefined;
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", alVolver); };
  }, [data, slug]);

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
          if (p.estado === "por_confirmar" && reciente && !productoParam && !nav.n) abrir({ pedido: true });
        })
        .catch((e: { response?: { status?: number } }) => {
          if (e.response?.status === 404) localStorage.removeItem(`vd_order_${slug}`);
        });
    }
    // Solo al entrar: navegar dentro de la página no debe repetirlo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  // Sin pedidos en restaurante, el menú es solo para ver; la tienda siempre vende.
  const conPedidos = data?.modulos.includes("pedidos") ?? false;
  const sePide = (it: PubItem) => conPedidos || tiendaIds.has(it.id);
  // Un artículo o variante que el negocio quitó simplemente ya no aparece en el carrito.
  const cartLines: Line[] = Object.entries(cart).flatMap(([key, qty]) => {
    const [itemId, varId, elegidas = ""] = key.split(":");
    const it = itemIndex.get(Number(itemId));
    if (!it || !sePide(it)) return [];
    const v = varId ? it.variantes.find((x) => x.id === Number(varId)) ?? null : null;
    if (it.variantes.length > 0 !== Boolean(v)) return [];
    const ops: Elegidas = {};
    const pares = elegidas ? elegidas.split(",") : [];
    for (const par of pares) { const [g, o] = par.split("."); (ops[g] ??= []).push(o); }
    const hallados = opcionesDe(it, ops);
    if (hallados.length !== pares.length || it.grupos.some((g) => falta(g, ops) || (ops[g.id]?.length ?? 0) > g.max)) return [];
    const detalle = [v?.nombre, ...hallados.map((o) => o.nombre)].filter(Boolean).join(", ");
    return [{ key, it, v, ops, detalle, qty, precio: precioDe(it, v, ops), antes: precioNormal(it, v, ops), max: maxDe(it, v) }];
  });

  const addItem = (key: string, n = 1) => { setAviso(null); setCart((c) => ({ ...c, [key]: (c[key] ?? 0) + n })); };
  const decItem = (key: string) => { setAviso(null); setCart((c) => {
    const n = (c[key] ?? 0) - 1; const next = { ...c };
    if (n <= 0) delete next[key]; else next[key] = n;
    return next;
  }); };
  /** Unidades de un producto en el pedido; con `v`, solo las que gastan esas existencias. */
  const qtyItem = (it: PubItem, v?: PubVariante | null) => cartLines
    .filter((l) => l.it.id === it.id && (v?.stock == null || l.v?.id === v.id)).reduce((n, l) => n + l.qty, 0);

  const cartCount = cartLines.reduce((n, l) => n + l.qty, 0);
  const subtotal = cartLines.reduce((n, l) => n + l.precio * l.qty, 0);
  const sinOferta = cartLines.reduce((n, l) => n + (l.it.oferta ? 0 : l.precio * l.qty), 0);
  const cartTienda = cartLines.length ? cartLines.every((l) => tiendaIds.has(l.it.id)) : vista === "tienda";

  // Enlace directo (?p=12): abre la ficha del producto en su vista.
  useEffect(() => {
    if (!data || !productoParam) return;
    const it = itemIndex.get(productoParam);
    if (!it) { if (itemIndex.size) setAviso(uiFor(activeLang).notFound); return; }
    if (tiendaIds.has(it.id)) setVista("tienda");
    if (!nav.n) abrir({ item: it.id });
    // Solo al cargar: cambiar de idioma no debe reabrir la ficha.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  function abrir(p: Partial<Nav>) { navigate(aqui, { state: { ...nav, ...p, n: nav.n + 1 } }); }
  function cerrar() { if (nav.n > 0) navigate(-1); else navigate(aqui, { replace: true, state: null }); }
  function inicio() { if (nav.n > 0) navigate(-nav.n); else cerrar(); }

  const encima = Boolean(nav.todo || nav.cat || nav.item || nav.cart || nav.pedido);
  useEffect(() => {
    document.body.style.overflow = encima ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [encima]);

  async function confirmar(f: PedidoForm) {
    if (!data) return;
    setSending(true);
    setAviso(null);
    try {
      const items = cartLines.map((l) => ({ item_id: l.it.id, variante_id: l.v?.id, opciones: l.ops, cantidad: l.qty, precio_visto: l.precio.toFixed(2) }));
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
      navigate(aqui, { replace: true, state: { n: nav.n, pedido: true } });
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
    inicio();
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
    nav.cart ? cartTienda
      : nav.pedido && order ? order.origen === "catalogo" : vista === "tienda";
  const ui = uiFor(activeLang, enTienda);
  const idiomas = data.negocio.idiomas ?? [];
  const accent = data.tema.color_primario || "#222222";
  const rootStyle = { "--v-accent": accent } as CSSProperties;

  const mas = (it: PubItem) => (pideElegir(it) ? abrir({ item: it.id }) : addItem(claveDe(it, null)));
  const tarjeta = (it: PubItem) => (
    <Tarjeta key={it.id} it={it} qty={qtyItem(it)} onMas={sePide(it) ? () => mas(it) : null} onOpen={() => abrir({ item: it.id })} ui={ui} />
  );
  const logo = data.tema.logo
    ? <img className="v-logo" src={mediaUrl(data.tema.logo) ?? ""} alt={data.negocio.nombre} />
    : <span className="v-nombre">{data.negocio.nombre}</span>;
  const canasta = conPedidos || hasTienda
    ? <BotonPedido n={cartCount} onClick={() => abrir({ cart: true })} ui={ui} /> : <span className="v-hueco" />;
  const cat = [...menuCats, ...tiendaCats].find((c) => c.id === nav.cat);
  const item = nav.item ? itemIndex.get(nav.item) : undefined;

  const mesaQR = mesaParam.trim();
  const promosActive = data.modulos?.includes("promociones") ?? false;
  const vacio = (titulo: string, nota: string) => (
    <div className="v-placeholder">
      <div className="v-title">{titulo}</div>
      <p>{nota}</p>
      <button type="button" className="v-btn" style={{ maxWidth: 200, marginTop: 8 }} onClick={inicio}>{ui.seeMenu}</button>
    </div>
  );
  const hoja = {
    lines: cartLines, subtotal, busy: sending, error: aviso, onAdd: addItem, onDec: decItem, onConfirm: confirmar, ui, slug, promosActive, sinOferta,
  };

  return (
    <div className="vitrina" style={rootStyle}>
      <main className="v-app" aria-hidden={encima || undefined}>
        <HomeScreen
          key={vista} data={data} cats={cats} ui={ui} logo={logo} canasta={canasta} aviso={encima ? null : aviso}
          idioma={<LangButton lang={activeLang} idiomas={idiomas} onChange={chooseLang} ui={ui} />}
          vista={vista} hasTabs={hasMenu && hasTienda} onVista={setVista} tarjeta={tarjeta} order={order}
          verPedido={() => abrir({ pedido: true })} abrirCat={(id) => abrir({ cat: id })}
          abrirItem={(it) => abrir({ item: it.id })} verTodo={() => abrir({ todo: true })} lang={activeLang}
        />
        <PoweredBy />
      </main>

      {nav.todo && (
        <Capa titulo={vista === "tienda" ? ui.store : ui.tabs.menu} onClose={cerrar}>
          <header className="v-head"><BotonVolver onClick={cerrar} ui={ui} /><h1 className="v-head__t">{vista === "tienda" ? ui.store : ui.tabs.menu}</h1>{canasta}</header>
          <div className="v-capa__cuerpo v-capa__todo"><TodoElMenu cats={cats.filter((c) => c.items.length > 0)} tarjeta={tarjeta} ui={ui} /></div>
        </Capa>
      )}
      {cat && (
        <Capa titulo={cat.nombre} onClose={cerrar}>
          <header className="v-head"><BotonVolver onClick={cerrar} ui={ui} /><h1 className="v-head__t">{cat.nombre}</h1>{canasta}</header>
          <div className="v-capa__cuerpo"><div className="v-rejilla v-rejilla--capa">{cat.items.map(tarjeta)}</div></div>
        </Capa>
      )}
      {item && (
        <Producto
          key={item.id} it={item} soloVer={!sePide(item)} enPedido={(v) => qtyItem(item, v)} slug={slug} logo={logo} canasta={canasta} ui={ui} lang={activeLang}
          onAdd={(key, n) => { addItem(key, n); cerrar(); }} onClose={cerrar}
        />
      )}
      {nav.cart && (
        <Capa titulo={ui.yourCart} onClose={cerrar}>
          <SubHead titulo={ui.yourCart} onBack={cerrar} ui={ui} />
          {cartLines.length === 0 ? vacio(ui.cartEmpty, ui.cartEmptyNote)
            : cartTienda ? <StoreCheckout {...hoja} nombreInicial={guest?.nombre ?? ""} negocio={data.negocio} />
              : <CheckoutScreen {...hoja} guest={guest} mesaQR={mesaQR} />}
        </Capa>
      )}
      {nav.pedido && (
        <Capa titulo={ui.tracking} onClose={cerrar}>
          <SubHead titulo={ui.tracking} onBack={cerrar} ui={ui} />
          {order
            ? <TrackingScreen order={order} negocio={data.negocio} onReorder={nuevoPedido} onTicket={() => setTicketOpen(true)} ui={ui} />
            : vacio(ui.noActiveOrders, ui.noActiveOrdersNote)}
        </Capa>
      )}
      {ticketOpen && order && (
        <TicketSheet order={order} negocio={data.negocio.nombre} ui={ui} onClose={() => setTicketOpen(false)} />
      )}
    </div>
  );
}
