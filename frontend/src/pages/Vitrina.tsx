import { type CSSProperties, type FormEvent, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";

import { mediaUrl } from "../api/client";
import {
  createPedido,
  getPedido,
  getPublicMenu,
  validarCupon,
  type Pedido,
  type PubCategoria,
  type PubItem,
  type PublicMenu,
} from "../api/public";
import Icon from "../ui/Icon";
import { localizeCategoria, localizeItem, type UIStrings, uiFor } from "../ui/i18n";

type Screen = "welcome" | "home" | "menu" | "cart" | "pedido";
type Cart = Record<number, number>;
interface Guest { nombre: string; tipo: string; mesa: string }

function cur(it: PubItem): string {
  return it.moneda === "MXN" ? "$" : it.moneda + " ";
}
function money(n: number, c = "$"): string {
  return c + (Number.isInteger(n) ? n.toString() : n.toFixed(2));
}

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

function QtyControl({ qty, onAdd, onDec, addLabel }: { qty: number; onAdd: () => void; onDec: () => void; addLabel?: string }) {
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
      <button onClick={onAdd} aria-label="+"><Icon name="plus" size={16} /></button>
    </div>
  );
}

/* ---------------- Menu item card (cuadrícula) ---------------- */
function ItemCard({ it, qty, onAdd, onDec, onOpen, ui }: { it: PubItem; qty: number; onAdd: () => void; onDec: () => void; onOpen: (it: PubItem) => void; ui: UIStrings }) {
  const sold = it.agotado_hoy;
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
          <span className="v-mprice">{money(Number(it.precio), cur(it))}</span>
          {sold ? <span className="v-add v-add--off">{ui.soldOut}</span> : <QtyControl qty={qty} onAdd={onAdd} onDec={onDec} addLabel={ui.addBtn} />}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Item detail sheet ---------------- */
function DetailSheet({ it, qty, onAdd, onDec, onClose, ui }: { it: PubItem; qty: number; onAdd: () => void; onDec: () => void; onClose: () => void; ui: UIStrings }) {
  return (
    <div className="v-sheet-overlay" onClick={onClose}>
      <div className="v-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="v-sheet-grip" />
        <div className="v-sheet-photo">
          {it.imagen ? <img src={mediaUrl(it.imagen) ?? ""} alt={it.nombre} /> : <Icon name={it.es_paquete ? "box" : "image"} size={40} />}
        </div>
        <div className="v-sheet-top">
          <div>
            <div className="v-sheet-name">{it.nombre}</div>
            {it.es_paquete ? (
              <span className="v-chip v-chip--tag" style={{ marginTop: 6 }}><Icon name="box" size={12} /> {ui.bundle}</span>
            ) : (
              it.etiqueta && <span className="v-chip v-chip--tag" style={{ marginTop: 6 }}>{ui.etiquetas[it.etiqueta] ?? it.etiqueta}</span>
            )}
          </div>
          <span className="v-sheet-price">{money(Number(it.precio), cur(it))}</span>
        </div>
        {it.descripcion && <p className="v-sheet-desc">{it.descripcion}</p>}
        {it.es_paquete && it.incluye.length > 0 && (
          <div className="v-incluye-card">
            <div className="v-incluye-title">{ui.includes}</div>
            {it.incluye.map((p, i) => (
              <div key={i} className="v-incluye-row"><span className="v-check"><Icon name="check" size={12} stroke={3} /></span><span>{p}</span></div>
            ))}
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {qty > 0 && <QtyControl qty={qty} onAdd={onAdd} onDec={onDec} />}
          <button className="v-btn" style={{ flex: 1 }} onClick={() => { onAdd(); onClose(); }}>
            <Icon name="plus" size={18} /> {qty > 0 ? ui.addAnother : ui.addToCart}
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
function HomeScreen({ data, cats, goMenu, ui, lang, idiomas, onLang, vista, hasTabs, onVista }: {
  data: PublicMenu; cats: PubCategoria[];
  goMenu: (catId?: number) => void;
  ui: UIStrings; lang: string; idiomas: string[]; onLang: (l: string) => void;
  vista: "menu" | "tienda"; hasTabs: boolean; onVista: (v: "menu" | "tienda") => void;
}) {
  return (
    <div>
      <div className="v-toprow">
        <div className="v-brand">
          {data.tema.logo ? (
            <img className="v-brand__logo" src={mediaUrl(data.tema.logo) ?? ""} alt={data.negocio.nombre} />
          ) : (
            <span className="v-brand__logo v-brand__logo--ph"><Icon name="coffee" size={20} /></span>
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
    </div>
  );
}

/* ---------------- Menu ---------------- */
function MenuScreen({ cats, active, qtyOf, onAdd, onDec, onOpen, goHome, ui, lang, idiomas, onLang, vista }: {
  cats: PubCategoria[]; active: number | null;
  qtyOf: (id: number) => number; onAdd: (id: number) => void; onDec: (id: number) => void;
  onOpen: (it: PubItem) => void; goHome: () => void;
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
          {cat.items.map((it) => (vista === "tienda"
            ? <ProductCard key={it.id} it={it} qty={qtyOf(it.id)} onAdd={() => onAdd(it.id)} onDec={() => onDec(it.id)} onOpen={onOpen} ui={ui} />
            : <ItemCard key={it.id} it={it} qty={qtyOf(it.id)} onAdd={() => onAdd(it.id)} onDec={() => onDec(it.id)} onOpen={onOpen} ui={ui} />))}
        </div>
      </section>
    </div>
  );
}

/* ---------------- Checkout (cart) ---------------- */
const TIPS = [{ pct: 0 }, { pct: 10 }, { pct: 15 }];

function CheckoutScreen({ lines, subtotal, guest, busy, onAdd, onDec, onRemove, goMenu, onConfirm, ui, slug, promosActive }: {
  lines: { it: PubItem; qty: number }[]; subtotal: number; guest: Guest; busy: boolean;
  onAdd: (id: number) => void; onDec: (id: number) => void; onRemove: (id: number) => void;
  goMenu: () => void; onConfirm: (f: { nota: string; propina: number; metodo: string; telefono: string; cupon: string }) => void; ui: UIStrings;
  slug: string; promosActive: boolean;
}) {
  const [nota, setNota] = useState("");
  const [telefono, setTelefono] = useState("");
  const [tipPct, setTipPct] = useState(10);
  const [metodo, setMetodo] = useState("tarjeta");
  const [paso, setPaso] = useState(1);
  const [cupon, setCupon] = useState("");
  const [descuento, setDescuento] = useState(0);
  const [cuponMsg, setCuponMsg] = useState<string | null>(null);
  const [cuponBusy, setCuponBusy] = useState(false);
  const propina = Math.round(subtotal * tipPct) / 100;
  const total = Math.max(0, subtotal - descuento) + propina;

  async function aplicarCupon() {
    if (!cupon.trim()) return;
    setCuponBusy(true);
    setCuponMsg(null);
    try {
      const r = await validarCupon(slug, cupon.trim().toUpperCase(), subtotal);
      if (r.valido) { setDescuento(Number(r.descuento)); setCuponMsg("✓ " + (r.mensaje || "Cupón aplicado")); }
      else { setDescuento(0); setCuponMsg(r.mensaje || "Cupón inválido"); }
    } catch {
      setDescuento(0); setCuponMsg("No se pudo validar el cupón.");
    } finally {
      setCuponBusy(false);
    }
  }

  if (lines.length === 0) {
    return (
      <div className="v-placeholder">
        <img src="/qito.png" alt="" className="v-qito" aria-hidden="true" />
        <div className="v-title">{ui.cartEmpty}</div>
        <p>{ui.cartEmptyNote}</p>
        <button className="v-btn" style={{ maxWidth: 200, marginTop: 8 }} onClick={() => goMenu()}>{ui.seeMenu}</button>
      </div>
    );
  }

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
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {lines.map(({ it, qty }) => (
                <div key={it.id} className="v-co-item">
                  <div className="v-co-thumb">{it.imagen ? <img src={mediaUrl(it.imagen) ?? ""} alt={it.nombre} /> : <Icon name={it.es_paquete ? "box" : "image"} size={20} />}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <div>
                        <div className="v-co-name">{it.nombre}</div>
                        <div className="v-co-unit">{money(Number(it.precio), cur(it))} {ui.each}</div>
                      </div>
                      <button className="v-trash" aria-label="x" onClick={() => onRemove(it.id)}><Icon name="trash" size={18} /></button>
                    </div>
                    <div className="v-co-bottom">
                      <QtyControl qty={qty} onAdd={() => onAdd(it.id)} onDec={() => onDec(it.id)} />
                      <span className="v-co-line">{money(Number(it.precio) * qty, cur(it))}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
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
            {promosActive && (
              <>
                <div className="v-section-label">{ui.couponLabel}</div>
                <div className="v-coupon">
                  <input className="v-input" value={cupon} onChange={(e) => { setCupon(e.target.value.toUpperCase()); setDescuento(0); setCuponMsg(null); }} placeholder={ui.couponPh} />
                  <button type="button" disabled={cuponBusy || !cupon.trim()} onClick={aplicarCupon}>{cuponBusy ? "…" : ui.apply}</button>
                </div>
                {cuponMsg && <div className="v-co-note" style={{ textAlign: "left", margin: "6px 0 0", color: descuento > 0 ? "#2e8b57" : "#b3392f" }}>{cuponMsg}</div>}
              </>
            )}
            <div className="v-co-summary" style={{ marginTop: 18 }}>
              <div className="v-co-srow"><span>{ui.subtotal}</span><span>{money(subtotal)}</span></div>
              {descuento > 0 && <div className="v-co-srow" style={{ color: "#2e8b57" }}><span>{ui.discount} ({cupon})</span><span>−{money(descuento)}</span></div>}
              <div className="v-co-srow"><span>{ui.tip} ({tipPct}%)</span><span>{money(propina)}</span></div>
              <div className="v-co-srow"><span>{ui.tableService}</span><span>{ui.included}</span></div>
              <div className="v-co-stotal"><span>{ui.total}</span><b>{money(total)}</b></div>
            </div>
          </>
        )}

        <div className="v-co-pay">
          {paso < 3 ? (
            <button className="v-btn" onClick={() => setPaso(paso + 1)}>{ui.continueBtn} <Icon name="chevron" size={16} /></button>
          ) : (
            <button className="v-btn" disabled={busy} onClick={() => onConfirm({ nota, propina, metodo, telefono, cupon: descuento > 0 ? cupon.trim().toUpperCase() : "" })}>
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

function TrackingScreen({ order, onReorder, onTicket, ui }: { order: Pedido; onReorder: () => void; onTicket: () => void; ui: UIStrings }) {
  const idx = STEP_ORDER.findIndex((p) => p.key === order.estado);
  const cancelado = order.estado === "cancelado";
  return (
    <div>
      <div className="v-thanks">
        <img src="/qito.png" alt="" className="v-qito v-qito--sm" aria-hidden="true" />
        <span>{ui.thanks}</span>
      </div>
      <div className="v-top"><span className="v-title">{ui.tracking}</span></div>

      <div className="v-eta">
        <div>
          <div className="v-eta__label">{ui.eta}</div>
          <div className="v-eta__big">{order.eta_min || 15} – {(order.eta_min || 15) + 5} min</div>
          <div className="v-eta__meta">
            {order.numero} · {order.tipo === "mesa" ? `${ui.table} ${order.mesa_texto || "—"}` : ui.takeout} · {order.nombre_cliente}
          </div>
        </div>
        <div className="v-eta__clock"><Icon name="clock" size={20} /></div>
      </div>

      {cancelado ? (
        <div className="v-tl"><div className="v-track-card">{ui.canceled}</div></div>
      ) : (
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
          <div className="v-track-line" style={{ borderTop: "1px dashed var(--line)", marginTop: 6, paddingTop: 10 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 7, color: "var(--cocoa-soft)" }}>
              <Icon name={order.metodo_pago === "tarjeta" ? "card" : "cash"} size={16} />
              {order.metodo_pago === "tarjeta" ? ui.paidCard : ui.paidCash}
            </span>
            <b style={{ fontFamily: "var(--v-font)", fontSize: 18 }}>{money(Number(order.total))}</b>
          </div>
        </div>
        <button className="v-btn" onClick={onTicket} style={{ marginBottom: 10 }}><Icon name="receipt" size={17} /> {ui.ticketBtn}</button>
        <button className="v-btn v-btn--soft" onClick={onReorder} style={{ marginBottom: 8 }}>{ui.orderAgain}</button>
      </div>
    </div>
  );
}

/* ---------------- Ticket (WhatsApp) ---------------- */
function TicketSheet({ order, negocio, ui, onClose }: { order: Pedido; negocio: string; ui: UIStrings; onClose: () => void }) {
  const tipo = order.tipo === "mesa" ? `${ui.table} ${order.mesa_texto || "—"}` : ui.takeout;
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
          <div className="v-ticket__row"><span>{ui.subtotal}</span><span>{money(Number(order.subtotal))}</span></div>
          <div className="v-ticket__row"><span>{ui.tip}</span><span>{money(Number(order.propina))}</span></div>
          <div className="v-ticket__row v-ticket__total"><span>{ui.total}</span><span>{money(Number(order.total))}</span></div>
          <div className="v-ticket__row"><span>{ui.payment}</span><span>{order.metodo_pago_label}</span></div>
          <div className="v-ticket__thanks">{ui.thanks}</div>
        </div>
        <p className="v-co-note" style={{ marginTop: 16 }}>{order.telefono ? ui.willSendWhatsapp : ui.ticketNoPhone}</p>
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
  const sold = it.agotado_hoy;
  return (
    <div className={"v-prod" + (sold ? " is-sold" : "")} onClick={() => { if (!sold) onOpen(it); }}>
      <div className="v-prod__thumb">
        {it.imagen ? <img src={mediaUrl(it.imagen) ?? ""} alt={it.nombre} /> : <Icon name="box" size={26} />}
        {sold ? <span className="v-prod__tag v-mtag--sold">{ui.soldOut}</span> : it.etiqueta && <span className="v-prod__tag">{ui.etiquetas[it.etiqueta] ?? it.etiqueta}</span>}
      </div>
      <div className="v-prod__body">
        <div className="v-prod__name">{it.nombre}</div>
        {it.descripcion && <div className="v-prod__desc">{it.descripcion}</div>}
        <div className="v-prod__bot">
          <span className="v-price">{money(Number(it.precio), cur(it))}</span>
          {sold ? <span className="v-add v-add--off">{ui.soldOut}</span> : <QtyControl qty={qty} onAdd={onAdd} onDec={onDec} addLabel={ui.addBtn} />}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Root ---------------- */
export default function Vitrina() {
  const { slug = "" } = useParams();
  const mesaParam = new URLSearchParams(window.location.search).get("mesa") ?? "";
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
  const [ticketOpen, setTicketOpen] = useState(false);
  const [lang, setLang] = useState<string>(() => localStorage.getItem(`vd_lang_${slug}`) || "es");

  useEffect(() => {
    getPublicMenu(slug).then(setData).catch(() => setError("No encontramos este menú."));
  }, [slug]);

  // guest + pedido guardados
  useEffect(() => {
    const g = localStorage.getItem(`vd_guest_${slug}`);
    if (g) {
      try { setGuest(JSON.parse(g) as Guest); } catch { /* ignore */ }
    } else {
      setScreen("welcome");
    }
    const token = localStorage.getItem(`vd_order_${slug}`);
    if (token) getPedido(slug, token).then(setOrder).catch(() => localStorage.removeItem(`vd_order_${slug}`));
  }, [slug]);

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

  const addItem = (id: number) => setCart((c) => ({ ...c, [id]: (c[id] ?? 0) + 1 }));
  const decItem = (id: number) => setCart((c) => {
    const n = (c[id] ?? 0) - 1; const next = { ...c };
    if (n <= 0) delete next[id]; else next[id] = n;
    return next;
  });
  const removeItem = (id: number) => setCart((c) => { const next = { ...c }; delete next[id]; return next; });
  const qtyOf = (id: number) => cart[id] ?? 0;

  const cartCount = Object.values(cart).reduce((a, b) => a + b, 0);
  const cartLines = Object.entries(cart)
    .map(([id, qty]) => ({ it: itemIndex.get(Number(id)), qty }))
    .filter((l): l is { it: PubItem; qty: number } => Boolean(l.it));
  const subtotal = cartLines.reduce((s, l) => s + Number(l.it.precio) * l.qty, 0);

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
    setScreen("home");
  }

  async function confirmar(f: { nota: string; propina: number; metodo: string; telefono: string; cupon: string }) {
    if (!guest) return;
    setSending(true);
    try {
      const items = cartLines.map((l) => ({ item_id: l.it.id, cantidad: l.qty }));
      const ped = await createPedido(slug, {
        nombre_cliente: guest.nombre, telefono: f.telefono, tipo: guest.tipo, mesa_texto: guest.mesa,
        nota: f.nota, metodo_pago: f.metodo, propina: f.propina, cupon_codigo: f.cupon, items,
      });
      localStorage.setItem(`vd_order_${slug}`, ped.token);
      setOrder(ped);
      setCart({});
      setScreen("pedido");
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
        <div className="v-splash__hint">Cargando menú…</div>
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

  const ui = uiFor(activeLang);
  const idiomas = data.negocio.idiomas ?? [];
  const accent = data.tema.color_primario || "#6f4a35";
  const rootStyle = { "--v-accent": accent } as CSSProperties;

  // Pantalla de bienvenida (intake) ocupa todo, sin tabbar.
  if (screen === "welcome") {
    return (
      <div className="vitrina" style={rootStyle}>
        <div className="v-app" style={{ paddingBottom: 0 }}>
          <WelcomeScreen nombreNegocio={data.negocio.nombre} mesaParam={mesaParam} onStart={startGuest} ui={ui} />
          <PoweredBy />
        </div>
      </div>
    );
  }

  return (
    <div className="vitrina" style={rootStyle}>
      <div className={"v-app" + (cartCount > 0 && screen !== "cart" ? " v-app--fab" : "")}>
        {screen === "home" && <HomeScreen data={data} cats={cats} goMenu={goMenu} ui={ui} lang={activeLang} idiomas={idiomas} onLang={chooseLang} vista={vista} hasTabs={hasMenu && hasTienda} onVista={setVista} />}
        {screen === "menu" && (
          <MenuScreen
            cats={cats} active={active}
            qtyOf={qtyOf} onAdd={addItem} onDec={decItem} onOpen={setOpenItem}
            goHome={() => { setScreen("home"); window.scrollTo({ top: 0 }); }} ui={ui}
            lang={activeLang} idiomas={idiomas} onLang={chooseLang} vista={vista}
          />
        )}
        {screen === "cart" && guest && (
          <CheckoutScreen
            lines={cartLines} subtotal={subtotal} guest={guest} busy={sending}
            onAdd={addItem} onDec={decItem} onRemove={removeItem}
            goMenu={() => goMenu()} onConfirm={confirmar} ui={ui}
            slug={slug} promosActive={data.modulos?.includes("promociones") ?? false}
          />
        )}
        {screen === "pedido" && (
          order ? (
            <TrackingScreen order={order} onReorder={nuevoPedido} onTicket={() => setTicketOpen(true)} ui={ui} />
          ) : (
            <div className="v-placeholder">
              <img src="/qito.png" alt="" className="v-qito" aria-hidden="true" />
              <div className="v-title">{ui.noActiveOrders}</div>
              <p>{ui.noActiveOrdersNote}</p>
              <button className="v-btn" style={{ maxWidth: 200, marginTop: 8 }} onClick={() => goMenu()}>{ui.seeMenu}</button>
            </div>
          )
        )}

        {cartCount > 0 && screen !== "cart" && (
          <button className="v-fab" onClick={() => setScreen("cart")}>
            <span className="v-fab__count">{cartCount}</span>
            <span>{ui.viewOrder}</span>
            <span className="v-fab__total">{money(subtotal)}</span>
          </button>
        )}
        <PoweredBy />
        <TabBar screen={screen} go={setScreen} cartCount={cartCount} ui={ui} />
      </div>

      {openItem && (
        <DetailSheet
          it={openItem} qty={qtyOf(openItem.id)}
          onAdd={() => addItem(openItem.id)} onDec={() => decItem(openItem.id)}
          onClose={() => setOpenItem(null)} ui={ui}
        />
      )}
      {ticketOpen && order && (
        <TicketSheet order={order} negocio={data.negocio.nombre} ui={ui} onClose={() => setTicketOpen(false)} />
      )}
    </div>
  );
}
