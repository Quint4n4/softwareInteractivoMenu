import { type FormEvent, useEffect, useState } from "react";

import {
  type AdminNegocio,
  type AdminPlan,
  type ModuloCatalog,
  type ModuloOverview,
  type Pago,
  type PlatformStats,
  actualizarPlan,
  asignarPlan,
  crearNegocio,
  crearPlan,
  eliminarPlan,
  getNegocio,
  getPlatformStats,
  iniciarPrueba,
  listModulosCatalog,
  listModulosDe,
  listNegocios,
  listPagos,
  listPlanes,
  reactivarNegocio,
  registrarPago,
  resetPassword,
  setConTarjetas,
  setModulo,
  setProximoCobro,
  suspenderNegocio,
} from "../api/admin";
import { type Me } from "../api/auth";
import Icon from "../ui/Icon";
import { useConfirm } from "../ui/confirm";

function apiError(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: Record<string, unknown> } }).response?.data;
  if (data) {
    const first = Object.values(data)[0];
    if (Array.isArray(first) && first.length) return String(first[0]);
    if (typeof first === "string") return first;
  }
  return fallback;
}

const money = (s: string): string =>
  "$" + Number(s).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fecha = (iso: string): string =>
  new Date(iso + "T00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });

const ESTADO_PAGO: Record<string, { label: string; cls: string }> = {
  sin_fecha: { label: "Sin fecha de cobro", cls: "chip--line" },
  prueba: { label: "Prueba gratis", cls: "chip--line" },
  al_corriente: { label: "Al corriente", cls: "st-ready" },
  por_cobrar: { label: "Por cobrar", cls: "st-new" },
  vencido: { label: "Vencido", cls: "st-new" },
  pausado: { label: "Pausado por falta de pago", cls: "st-new" },
};
const METODOS: [string, string][] = [["transferencia", "Transferencia"], ["efectivo", "Efectivo"], ["tarjeta", "Tarjeta"], ["otro", "Otro"]];

/* ---------------- Modal: registrar pago e historial ---------------- */
function PagoModal({ negocio, onClose, onPagado }: { negocio: AdminNegocio; onClose: () => void; onPagado: (n: AdminNegocio) => void }) {
  const [monto, setMonto] = useState(negocio.cobro_total);
  const [metodo, setMetodo] = useState("transferencia");
  const [nota, setNota] = useState("");
  const [pagos, setPagos] = useState<Pago[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listPagos(negocio.id).then(setPagos).catch(() => setError("No se pudo cargar el historial."));
  }, [negocio.id]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onPagado(await registrarPago(negocio.id, { monto, metodo, nota }));
    } catch (err) {
      setError(apiError(err, "No se pudo registrar el pago."));
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <form className="sheet" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <div className="sheet__head spread">
          <span className="display" style={{ fontSize: 18 }}>Pago de {negocio.nombre}</span>
          <button type="button" className="iconbtn iconbtn--xs" onClick={onClose} aria-label="Cerrar"><Icon name="x" size={16} /></button>
        </div>
        <div className="sheet__body col" style={{ gap: 12 }}>
          <div>
            <label className="flabel" htmlFor="pg-monto">Monto recibido (MXN)</label>
            <input id="pg-monto" className="field" type="number" min={0} step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} required />
            <div className="fhint">{negocio.plan_nombre ?? "Sin plan"}{negocio.modulos_activos.some((m) => m.extra) ? " + extras" : ""}{negocio.con_tarjetas ? " + tarjetas NFC" : ""}: {money(negocio.cobro_total)}</div>
          </div>
          <div>
            <span className="flabel" id="pg-metodo">Cómo pagó</span>
            <div className="row wrap" style={{ gap: 8 }} role="group" aria-labelledby="pg-metodo">
              {METODOS.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={metodo === id} className={"opt-tog" + (metodo === id ? " is-on" : "")} onClick={() => setMetodo(id)}>{label}</button>
              ))}
            </div>
          </div>
          <div>
            <label className="flabel" htmlFor="pg-nota">Nota (opcional)</label>
            <input id="pg-nota" className="field" value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder="Ej. folio de la transferencia" />
          </div>
          {error && <div className="chip st-new">{error}</div>}
          <div>
            <div className="flabel">Pagos anteriores</div>
            {pagos === null && !error && <div className="mute2" style={{ fontSize: 13 }}>Cargando…</div>}
            {pagos?.length === 0 && <div className="mute2" style={{ fontSize: 13 }}>Todavía no hay pagos registrados.</div>}
            {pagos?.map((p) => (
              <div key={p.id} className="pmodrow">
                <div className="grow" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{fecha(p.fecha)} · {p.metodo_label}</div>
                  <div className="mute2" style={{ fontSize: 12 }}>{[p.plan_nombre, p.tarjetas > 0 && `${p.tarjetas} tarjetas NFC`, `cubre hasta ${fecha(p.cubre_hasta)}`, p.nota].filter(Boolean).join(" · ")}</div>
                </div>
                <b className="tnum">{money(p.monto)}</b>
              </div>
            ))}
          </div>
        </div>
        <div className="sheet__foot spread">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn--primary" disabled={busy || monto === ""}>{busy ? "Guardando…" : "Registrar pago"}</button>
        </div>
      </form>
    </div>
  );
}

/* ---------------- Módulo de un negocio: incluido, o extra con su precio ---------------- */
function ModuloFila({ m, busy, onSet }: { m: ModuloOverview; busy: boolean; onSet: (activo: boolean, precio: string) => void }) {
  const inicial = m.activo && m.precio_aplicado !== null ? m.precio_aplicado : m.precio_addon;
  const [precio, setPrecio] = useState(inicial);
  useEffect(() => setPrecio(inicial), [inicial]);
  return (
    <div className="pmodrow">
      <div className="grow" style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 13.5 }}>{m.nombre}</div>
        <div className="mute2" style={{ fontSize: 12 }}>{m.descripcion}</div>
        {!m.incluido && (
          <label className="row mute2" style={{ gap: 6, fontSize: 12, marginTop: 6 }}>
            Extra al año $
            <input className="field" style={{ width: 96, padding: "4px 8px" }} type="number" min={0} step="0.01" value={precio} disabled={busy}
              onChange={(e) => setPrecio(e.target.value)} aria-label={`Precio al año de ${m.nombre}`} />
            {m.activo && precio !== "" && Number(precio) !== Number(inicial) && (
              <button type="button" className="btn btn--soft btn--sm" disabled={busy} onClick={() => onSet(true, precio)}>Guardar</button>
            )}
          </label>
        )}
      </div>
      {m.incluido ? <span className="chip st-ready">Incluido en el plan</span> : (
        <button type="button" className="switch" data-on={m.activo} disabled={busy || (!m.activo && precio === "")} aria-pressed={m.activo}
          onClick={() => onSet(!m.activo, precio || "0")} aria-label={(m.activo ? "Quitar " : "Agregar ") + m.nombre}><i /></button>
      )}
    </div>
  );
}

/* ---------------- Tarjeta de un negocio ---------------- */
function NegocioCard({
  negocio,
  planes,
  onChange,
  onCobrar,
}: {
  negocio: AdminNegocio;
  planes: AdminPlan[];
  onChange: (n: AdminNegocio) => void;
  onCobrar: (n: AdminNegocio) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [openMods, setOpenMods] = useState(false);
  const [mods, setMods] = useState<ModuloOverview[] | null>(null);
  const [modBusy, setModBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetPw, setResetPw] = useState<string | null>(null);
  const confirm = useConfirm();

  // Un plan nuevo (o editado) cambia qué viene incluido.
  useEffect(() => {
    if (openMods) listModulosDe(negocio.id).then(setMods).catch(() => setError("No se pudieron cargar los módulos."));
  }, [negocio.id, negocio.plan, negocio.modulos_activos, openMods]);

  async function toggleEstado() {
    setBusy(true);
    try {
      const updated = negocio.activo
        ? await suspenderNegocio(negocio.id)
        : await reactivarNegocio(negocio.id);
      onChange(updated);
    } finally {
      setBusy(false);
    }
  }

  async function cambiarPlan(planId: number | null) {
    setBusy(true);
    try {
      onChange(await asignarPlan(negocio.id, planId));
    } finally {
      setBusy(false);
    }
  }

  async function guardar(cambio: Promise<AdminNegocio>, falla: string) {
    setBusy(true);
    setError(null);
    try {
      onChange(await cambio);
    } catch (err) {
      setError(apiError(err, falla));
    } finally {
      setBusy(false);
    }
  }

  async function cambiarFecha(dia: string | null) {
    setBusy(true);
    try {
      onChange(await setProximoCobro(negocio.id, dia));
    } finally {
      setBusy(false);
    }
  }

  async function resetear() {
    const ok = await confirm({
      title: "Resetear contraseña",
      message: `¿Resetear la contraseña del dueño de ${negocio.nombre}? Se generará una nueva.`,
      confirmLabel: "Resetear",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const { password } = await resetPassword(negocio.id);
      setResetPw(password);
    } finally {
      setBusy(false);
    }
  }

  async function cambiarModulo(clave: string, activo: boolean, precio: string) {
    setModBusy(clave);
    setError(null);
    try {
      await setModulo(negocio.id, clave, activo, precio);
      onChange(await getNegocio(negocio.id)); // el total a cobrar cambió
    } catch (err) {
      setError(apiError(err, "No se pudo cambiar el módulo."));
    } finally {
      setModBusy(null);
    }
  }

  const pago = ESTADO_PAGO[negocio.estado_pago] ?? ESTADO_PAGO.sin_fecha;
  const planActual = planes.find((p) => p.id === negocio.plan);
  const modulos = negocio.modulos_activos;
  const debe = ["por_cobrar", "vencido", "pausado"].includes(negocio.estado_pago);

  return (
    <section className="card panelcard">
      {/* Encabezado: nombre + estado + pago de un vistazo */}
      <div className="neg-head">
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="neg-badges">
            <span style={{ fontWeight: 800, fontSize: 16 }}>{negocio.nombre}</span>
            {(!negocio.activo || negocio.estado_pago !== "pausado") && <span className={"chip " + (negocio.activo ? "st-ready" : "st-new")}>
              {negocio.activo ? "Activo" : "Suspendido"}
            </span>}
            <span className={"chip " + pago.cls}>{pago.label}</span>
          </div>
          <div className="mute2" style={{ fontSize: 12.5, marginTop: 4 }}>
            /v/{negocio.slug} · {negocio.owner_email ?? "sin dueño"}
          </div>
        </div>
      </div>

      {/* Cuerpo: 3 secciones (Plan · Cobro · Módulos) */}
      <div className="neg-body">
        <div className="neg-col">
          <div className="neg-lbl">Plan</div>
          <select
            className="field"
            value={negocio.plan ?? ""}
            disabled={busy}
            onChange={(e) => cambiarPlan(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Sin plan</option>
            {planes.map((p) => (
              <option key={p.id} value={p.id}>{p.nombre}</option>
            ))}
          </select>
          {planActual && (
            <div className="mute2" style={{ fontSize: 12.5, marginTop: 7 }}>
              ${Number(planActual.precio_base).toLocaleString("es-MX")}{planActual.ciclo === "anual" ? " / año" : " · 3 meses"}
            </div>
          )}
          {planActual?.precio_paquete != null && (
            <label className="row" style={{ gap: 8, fontSize: 13, marginTop: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={negocio.con_tarjetas} disabled={busy}
                onChange={(e) => void guardar(setConTarjetas(negocio.id, e.target.checked), "No se pudo cambiar el paquete.")} />
              <span>Cobrar paquete con {planActual.tarjetas} tarjetas NFC: <b className="tnum">{money(planActual.precio_paquete)}</b></span>
            </label>
          )}
          {planActual && planActual.ciclo === "anual" && !negocio.tiene_pagos && !negocio.en_prueba && (
            <button className="btn btn--soft btn--sm" style={{ marginTop: 8 }} disabled={busy}
              onClick={() => void guardar(iniciarPrueba(negocio.id), "No se pudo iniciar la prueba.")}>
              Dar 30 días de prueba gratis
            </button>
          )}
        </div>

        <div className="neg-col">
          <div className="neg-lbl">Cobro</div>
          <input
            type="date"
            className="field"
            style={{ padding: "6px 10px" }}
            value={negocio.proximo_cobro ?? ""}
            disabled={busy}
            onChange={(ev) => cambiarFecha(ev.target.value || null)}
          />
          <div className="mute2" style={{ fontSize: 12.5, marginTop: 7 }}>
            {debe ? "Toca cobrar" : negocio.en_prueba ? "Al terminar la prueba" : "Próximo cobro"}: <b className="tnum">{money(negocio.cobro_total)}</b>
            {negocio.estado_pago === "vencido" && negocio.se_pausa_el && <><br />Su página se pausa el {fecha(negocio.se_pausa_el)}</>}
          </div>
          <button className="btn btn--soft btn--sm" style={{ marginTop: 8 }} disabled={busy} onClick={() => onCobrar(negocio)}>
            <Icon name="cash" size={14} /> Registrar pago
          </button>
        </div>

        <div className="neg-col">
          <div className="neg-lbl">Módulos · {modulos.length}</div>
          {modulos.length > 0 ? (
            <div className="neg-chips">
              {modulos.map((m) => (
                <span key={m.clave} className="neg-chip"><span className="neg-dot" /> {m.nombre}{m.extra && " (extra)"}</span>
              ))}
            </div>
          ) : (
            <div className="mute2" style={{ fontSize: 13, padding: "2px 0" }}>Sin plan: solo muestra su menú</div>
          )}
          <button className="btn btn--ghost btn--sm" style={{ marginTop: 10 }} onClick={() => setOpenMods(!openMods)} aria-expanded={openMods}>
            <Icon name="box" size={14} /> Gestionar
          </button>
        </div>
      </div>

      {/* Barra de acciones secundarias */}
      <div className="neg-foot">
        <a className="btn btn--ghost btn--sm" href={`/v/${negocio.slug}`} target="_blank" rel="noreferrer">
          <Icon name="eye" size={15} /> Ver vitrina
        </a>
        <button className="btn btn--ghost btn--sm" disabled={busy} onClick={resetear} title="Resetear contraseña del dueño">
          <Icon name="user" size={15} /> Contraseña
        </button>
        <div className="grow" />
        <button
          className={"btn btn--sm " + (negocio.activo ? "btn--ghost" : "btn--primary")}
          disabled={busy}
          onClick={toggleEstado}
        >
          {negocio.activo ? "Suspender" : "Activar"}
        </button>
      </div>

      {openMods && (
        <div style={{ marginTop: 6 }}>
          <div className="mute2" style={{ fontSize: 11.5, padding: "2px 0 8px" }}>Lo que trae el plan ya está activo. Aquí agregas <b>extras</b> con su precio al año: se suman al cobro y se conservan si cambias el plan.</div>
          {mods === null && <div className="muted" style={{ fontSize: 13, padding: "8px 0" }}>Cargando módulos…</div>}
          {mods?.map((m) => (
            <ModuloFila key={m.clave} m={m} busy={modBusy === m.clave} onSet={(activo, precio) => void cambiarModulo(m.clave, activo, precio)} />
          ))}
        </div>
      )}
      {error && <div className="chip st-new" role="alert">{error}</div>}

      {resetPw && (
        <div className="overlay" onClick={() => setResetPw(null)}>
          <div className="sheet" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
            <div className="sheet__head spread">
              <span className="display" style={{ fontSize: 17 }}>Nueva contraseña</span>
              <button type="button" className="iconbtn iconbtn--xs" onClick={() => setResetPw(null)} aria-label="Cerrar"><Icon name="x" size={16} /></button>
            </div>
            <div className="sheet__body col" style={{ gap: 10 }}>
              <p className="mute2" style={{ fontSize: 13 }}>Compártela con el dueño de <b>{negocio.nombre}</b>. Podrá cambiarla al entrar.</p>
              <div className="field" style={{ fontWeight: 800, fontSize: 16, textAlign: "center", letterSpacing: "0.05em" }}>{resetPw}</div>
              <button className="btn btn--primary btn--block" onClick={() => void navigator.clipboard.writeText(resetPw)}>
                <Icon name="check" size={15} /> Copiar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------------- Modal: nuevo negocio ---------------- */
function NuevoNegocioModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [nombre, setNombre] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await crearNegocio({
        nombre_negocio: nombre.trim(),
        username: username.trim(),
        email: email.trim(),
        password,
      });
      onCreated();
    } catch (err) {
      setError(apiError(err, "No se pudo crear el negocio."));
    } finally {
      setBusy(false);
    }
  }

  const valido = nombre.trim() && username.trim() && email.trim() && password.length >= 8;

  return (
    <div className="overlay" onClick={onClose}>
      <form className="sheet" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet__head spread">
          <span className="display" style={{ fontSize: 18 }}>Nuevo negocio</span>
          <button type="button" className="iconbtn iconbtn--xs" onClick={onClose} aria-label="Cerrar"><Icon name="x" size={16} /></button>
        </div>
        <div className="sheet__body col" style={{ gap: 12 }}>
          <div>
            <label className="flabel">Nombre del negocio</label>
            <input className="field" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Café del Centro" required />
          </div>
          <div>
            <label className="flabel">Usuario del dueño</label>
            <input className="field" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Ej. cafecentro" required />
          </div>
          <div>
            <label className="flabel">Correo del dueño</label>
            <input className="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="dueño@correo.com" required />
          </div>
          <div>
            <label className="flabel">Contraseña inicial</label>
            <input className="field" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="mínimo 8 caracteres" required minLength={8} />
            <div className="fhint">El dueño podrá cambiarla después al entrar.</div>
          </div>
          {error && <div className="chip st-new">{error}</div>}
        </div>
        <div className="sheet__foot spread">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn--primary" disabled={busy || !valido}>
            {busy ? "Creando…" : "Crear negocio"}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ---------------- Gráfica de ventas por mes (SVG) ---------------- */
function VentasChart({ data }: { data: { mes: string; total: string }[] }) {
  const vals = data.map((d) => Number(d.total));
  const max = Math.max(1, ...vals);
  const W = 520, H = 150, pad = 20;
  const n = Math.max(1, vals.length);
  const xx = (i: number) => pad + (i * (W - 2 * pad)) / Math.max(1, n - 1);
  const yy = (v: number) => H - pad - (v / max) * (H - 2 * pad);
  const line = vals.map((v, i) => `${xx(i).toFixed(1)},${yy(v).toFixed(1)}`).join(" ");
  const area = `${pad},${H - pad} ${line} ${(W - pad).toFixed(1)},${H - pad}`;
  return (
    <svg viewBox={`0 0 ${W} ${H + 24}`} style={{ width: "100%", height: "auto", display: "block" }}>
      <defs>
        <linearGradient id="vchart" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill="url(#vchart)" />
      <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {vals.map((v, i) => <circle key={i} cx={xx(i)} cy={yy(v)} r="3" fill="var(--accent)" />)}
      {data.map((d, i) => <text key={i} x={xx(i)} y={H + 16} textAnchor="middle" fontSize="9.5" fill="var(--ink-mute)">{d.mes}</text>)}
    </svg>
  );
}

/* ---------------- Calendario de cobros ---------------- */
function CobrosCalendar({ negocios, onCobrar }: { negocios: AdminNegocio[]; onCobrar: (n: AdminNegocio) => void }) {
  const [ym, setYm] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const pd = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };

  const byDate = new Map<string, AdminNegocio[]>();
  for (const n of negocios) {
    if (n.proximo_cobro) {
      const arr = byDate.get(n.proximo_cobro) ?? [];
      arr.push(n);
      byDate.set(n.proximo_cobro, arr);
    }
  }

  const first = new Date(ym.y, ym.m, 1);
  const daysInMonth = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < first.getDay(); i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  const mes = first.toLocaleDateString("es-MX", { month: "long", year: "numeric" });
  const monthLabel = mes.charAt(0).toUpperCase() + mes.slice(1);
  const ds = (d: number) => `${ym.y}-${String(ym.m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const shift = (delta: number) => setYm((s) => { const dd = new Date(s.y, s.m + delta, 1); return { y: dd.getFullYear(), m: dd.getMonth() }; });

  const due = negocios
    .filter((n) => n.proximo_cobro && (["vencido", "pausado"].includes(n.estado_pago) || (pd(n.proximo_cobro).getFullYear() === ym.y && pd(n.proximo_cobro).getMonth() === ym.m)))
    .sort((a, b) => (a.proximo_cobro! < b.proximo_cobro! ? -1 : 1));

  return (
    <section className="card panelcard">
      <div className="cal-head">
        <span style={{ fontWeight: 800, fontSize: 15 }}>{monthLabel}</span>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn btn--ghost btn--sm" onClick={() => shift(-1)} aria-label="Mes anterior"><Icon name="back" size={14} /></button>
          <button className="btn btn--ghost btn--sm" onClick={() => shift(1)} aria-label="Mes siguiente"><Icon name="chevron" size={14} /></button>
        </div>
      </div>
      <div className="cal-grid">
        {["D", "L", "M", "M", "J", "V", "S"].map((d, i) => <div key={i} className="cal-dow">{d}</div>)}
        {cells.map((d, i) => {
          if (d === null) return <div key={i} className="cal-day is-empty" />;
          const list = byDate.get(ds(d));
          const cellDate = new Date(ym.y, ym.m, d);
          const overdue = !!list && cellDate < today;
          const isToday = cellDate.getTime() === today.getTime();
          const cls = "cal-day" + (list ? (overdue ? " is-overdue" : " has-cobro") : "") + (isToday ? " is-today" : "");
          return (
            <div key={i} className={cls} title={list ? list.map((n) => n.nombre).join(", ") : undefined}>
              {d}{list && <span className="cal-dot" />}
            </div>
          );
        })}
      </div>
      {due.length > 0 ? (
        <div className="cob-list">
          {due.slice(0, 5).map((n) => (
            <div key={n.id} className="cob-item">
              <span className={"chip " + (["por_cobrar", "vencido", "pausado"].includes(n.estado_pago) ? "st-new" : "chip--line")} style={{ fontSize: 10.5 }}>{n.proximo_cobro}</span>
              <span style={{ fontWeight: 700, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.nombre}</span>
              <span className="tnum" style={{ fontSize: 13 }}>{money(n.cobro_total)}</span>
              <button className="btn btn--soft btn--sm" onClick={() => onCobrar(n)}>Cobrar</button>
            </div>
          ))}
        </div>
      ) : (
        <div className="mute2" style={{ fontSize: 12.5, marginTop: 12 }}>Sin cobros este mes.</div>
      )}
    </section>
  );
}

/* ---------------- Modal: planes ---------------- */
function PlanesModal({ planes, onClose, onChanged }: { planes: AdminPlan[]; onClose: () => void; onChanged: () => void }) {
  const [editId, setEditId] = useState<number | null>(null);
  const [nombre, setNombre] = useState("");
  const [precio, setPrecio] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [ciclo, setCiclo] = useState("anual");
  const [tarjetas, setTarjetas] = useState("");
  const [paquete, setPaquete] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<ModuloCatalog[]>([]);
  const [modSel, setModSel] = useState<string[]>([]);
  const confirm = useConfirm();

  useEffect(() => { listModulosCatalog().then(setCatalog).catch(() => undefined); }, []);

  function reset() { setEditId(null); setNombre(""); setPrecio(""); setDescripcion(""); setCiclo("anual"); setTarjetas(""); setPaquete(""); setModSel([]); setError(null); }
  function editar(p: AdminPlan) { setEditId(p.id); setNombre(p.nombre); setPrecio(p.precio_base); setDescripcion(p.descripcion); setCiclo(p.ciclo); setTarjetas(p.tarjetas ? String(p.tarjetas) : ""); setPaquete(p.precio_paquete ?? ""); setModSel(p.modulos); setError(null); }
  function toggleMod(clave: string) {
    setModSel((s) => {
      if (s.includes(clave)) return s.filter((c) => c !== clave && !(clave === "menu" && c === "pedidos"));
      return clave === "pedidos" && !s.includes("menu") ? [...s, "menu", clave] : [...s, clave]; // los pedidos salen del menú
    });
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!nombre.trim() || precio === "") return;
    setBusy(true);
    setError(null);
    try {
      const plan = { nombre: nombre.trim(), precio_base: precio, descripcion, ciclo, modulos: modSel, tarjetas: Number(tarjetas) || 0, precio_paquete: paquete || null };
      if (editId) await actualizarPlan(editId, plan);
      else await crearPlan(plan);
      reset();
      onChanged();
    } catch (err) {
      setError(apiError(err, "No se pudo guardar el plan."));
    } finally {
      setBusy(false);
    }
  }

  async function borrar(p: AdminPlan) {
    const ok = await confirm({ title: "Borrar plan", message: `¿Borrar el plan "${p.nombre}"? Los negocios que lo tengan quedarán sin plan, con su menú solo para ver y los extras que ya pagan.`, confirmLabel: "Borrar", danger: true });
    if (!ok) return;
    try {
      await eliminarPlan(p.id);
      if (editId === p.id) reset();
      onChanged();
    } catch (err) {
      setError(apiError(err, "No se pudo borrar el plan."));
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <form className="sheet" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <div className="sheet__head spread">
          <span className="display" style={{ fontSize: 18 }}>Planes</span>
          <button type="button" className="iconbtn iconbtn--xs" onClick={onClose} aria-label="Cerrar"><Icon name="x" size={16} /></button>
        </div>
        <div className="sheet__body col" style={{ gap: 12 }}>
          {planes.length === 0 && <div className="mute2" style={{ fontSize: 13 }}>Aún no hay planes. Crea el primero abajo.</div>}
          {planes.map((p) => (
            <div key={p.id} className="venta-row">
              <div className="grow" style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800 }}>{p.nombre} · <span className="tnum">${Number(p.precio_base).toLocaleString("es-MX")}</span>{p.ciclo === "anual" ? "/año" : " · 3 meses"}</div>
                {p.precio_paquete != null && <div style={{ fontSize: 12.5 }}>Con {p.tarjetas} tarjetas NFC: <b className="tnum">{money(p.precio_paquete)}</b> el primer año</div>}
                {p.descripcion && <div className="mute2" style={{ fontSize: 12 }}>{p.descripcion}</div>}
                {p.modulos.length > 0 && <div className="mute2" style={{ fontSize: 11.5, marginTop: 2 }}>Incluye: {p.modulos.map((c) => catalog.find((m) => m.clave === c)?.nombre ?? c).join(", ")}</div>}
              </div>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => editar(p)} aria-label="Editar"><Icon name="edit" size={13} /></button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => borrar(p)} aria-label="Borrar"><Icon name="trash" size={13} /></button>
            </div>
          ))}

          <div className="varbox" style={{ marginTop: 4 }}>
            <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 10 }}>{editId ? "Editar plan" : "Nuevo plan"}</div>
            <label className="flabel">Nombre</label>
            <input className="field" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Básico" required />
            <label className="flabel" style={{ marginTop: 8 }}>{ciclo === "anual" ? "Precio anual (MXN)" : "Precio por 3 meses (MXN)"}</label>
            <input className="field" type="number" min={0} step="0.01" value={precio} onChange={(e) => setPrecio(e.target.value)} placeholder="Ej. 1990" required />
            <label className="flabel" style={{ marginTop: 8 }}>Descripción (opcional)</label>
            <input className="field" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Qué incluye el plan" />
            <div className="flabel" style={{ marginTop: 12 }}>Paquete con tarjetas NFC (opcional)</div>
            <div className="row" style={{ gap: 8 }}>
              <input className="field" type="number" min={0} max={1000} step={1} value={tarjetas} onChange={(e) => setTarjetas(e.target.value)} placeholder="Tarjetas" aria-label="Cuántas tarjetas NFC trae" />
              <input className="field" type="number" min={0} step="0.01" value={paquete} onChange={(e) => setPaquete(e.target.value)} placeholder="Precio total" aria-label="Precio del paquete" />
            </div>
            <div className="fhint">Precio del primer año con las tarjetas incluidas. Después se renueva al precio anual.</div>
            <label className="flabel" style={{ marginTop: 12 }}>Qué incluye</label>
            {editId && <div className="fhint" style={{ margin: "0 0 8px" }}>Lo que cambies aquí se aplica también a los negocios que ya tienen este plan.</div>}
            <div className="row wrap" style={{ gap: 8 }}>
              {catalog.map((m) => {
                const on = modSel.includes(m.clave);
                return (
                  <button type="button" key={m.clave} className={"opt-tog" + (on ? " is-on" : "")} onClick={() => toggleMod(m.clave)}>
                    <Icon name={on ? "check" : "plus"} size={13} /> {m.nombre}
                  </button>
                );
              })}
              {catalog.length === 0 && <span className="mute2" style={{ fontSize: 12.5 }}>Cargando módulos…</span>}
            </div>
          </div>
          {error && <div className="chip st-new">{error}</div>}
        </div>
        <div className="sheet__foot spread">
          {editId ? <button type="button" className="btn btn--ghost" onClick={reset}>Cancelar edición</button> : <span />}
          <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Guardando…" : editId ? "Guardar cambios" : "Crear plan"}</button>
        </div>
      </form>
    </div>
  );
}

/* ---------------- Panel raíz ---------------- */
export default function Admin({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [negocios, setNegocios] = useState<AdminNegocio[]>([]);
  const [planes, setPlanes] = useState<AdminPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [showPlanes, setShowPlanes] = useState(false);
  const [cobrar, setCobrar] = useState<AdminNegocio | null>(null);
  const [stats, setStats] = useState<PlatformStats | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [ns, ps, st] = await Promise.all([listNegocios(), listPlanes(), getPlatformStats().catch(() => null)]);
      setNegocios(ns);
      setPlanes(ps);
      setStats(st);
    } catch (err) {
      setError(apiError(err, "No se pudieron cargar los negocios."));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, []);

  function patchNegocio(n: AdminNegocio) {
    setNegocios((list) => list.map((x) => (x.id === n.id ? n : x)));
    getPlatformStats().then(setStats).catch(() => undefined); // plan, extras y pagos mueven los totales
  }

  const activos = negocios.filter((n) => n.activo && n.estado_pago !== "pausado").length;

  return (
    <div className="padmin">
      <header className="padmin__top">
        <img src="/ger-icono.png" alt="" aria-hidden="true" style={{ width: 38, height: 38, objectFit: "contain", flex: "none" }} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 15 }}>Plataforma GER</div>
          <div className="mute2" style={{ fontSize: 12 }}>Administración de negocios</div>
        </div>
        <span className="muted hide-sm" style={{ fontSize: 13 }}>{me.user.email}</span>
        <button className="btn btn--ghost btn--sm" onClick={onLogout}><Icon name="logout" size={16} /> Salir</button>
      </header>

      <div className="padmin__wrap">
        {stats && (
          <>
            <div className="statgrid" style={{ marginBottom: 16 }}>
              <div className="card statcard">
                <div className="statcard__ico"><Icon name="box" size={18} /></div>
                <div className="statcard__val tnum">{stats.negocios_total}</div>
                <div className="statcard__lbl">Negocios</div>
                <div className="mute2" style={{ fontSize: 11.5, marginTop: 2 }}>{stats.negocios_activos} activos · {stats.negocios_vencidos} vencidos</div>
              </div>
              <div className="card statcard">
                <div className="statcard__ico"><Icon name="cash" size={18} /></div>
                <div className="statcard__val tnum">{money(stats.mrr)}</div>
                <div className="statcard__lbl">Ingreso mensual</div>
                <div className="mute2" style={{ fontSize: 11.5, marginTop: 2 }}>planes y extras al año, entre 12</div>
              </div>
              <div className="card statcard">
                <div className="statcard__ico"><Icon name="receipt" size={18} /></div>
                <div className="statcard__val tnum">{money(stats.ventas_total)}</div>
                <div className="statcard__lbl">Ventas de la plataforma</div>
                <div className="mute2" style={{ fontSize: 11.5, marginTop: 2 }}>{stats.pedidos_total} {stats.pedidos_total === 1 ? "pedido" : "pedidos"}</div>
              </div>
              <div className="card statcard">
                <div className="statcard__ico"><Icon name="clock" size={18} /></div>
                <div className="statcard__val tnum">{money(stats.por_cobrar_mes)}</div>
                <div className="statcard__lbl">Por cobrar este mes</div>
                <div className="mute2" style={{ fontSize: 11.5, marginTop: 2 }}>{money(stats.cobrado_mes)} ya cobrado</div>
              </div>
            </div>
            <div className="padmin-grid2">
              <section className="card panelcard">
                <div className="padmin-card-h"><span className="t">Ventas de la plataforma</span><span className="mute2" style={{ fontSize: 12 }}>últimos 6 meses</span></div>
                <VentasChart data={stats.ventas_por_mes} />
              </section>
              <CobrosCalendar negocios={negocios} onCobrar={setCobrar} />
            </div>
          </>
        )}
        <div className="spread">
          <div>
            <div className="display" style={{ fontSize: 22 }}>Negocios</div>
            <div className="muted" style={{ fontSize: 13 }}>{negocios.length} en total · {activos} activos</div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn--ghost" onClick={() => setShowPlanes(true)}>
              <Icon name="box" size={16} /> Planes
            </button>
            <button className="btn btn--primary" onClick={() => setShowNew(true)}>
              <Icon name="plus" size={16} /> Nuevo negocio
            </button>
          </div>
        </div>

        {loading && <div className="muted">Cargando…</div>}
        {error && <div className="chip st-new">{error}</div>}
        {!loading && !error && negocios.length === 0 && (
          <div className="muted">Aún no hay negocios. Crea el primero con “Nuevo negocio”.</div>
        )}

        {negocios.map((n) => (
          <NegocioCard key={n.id} negocio={n} planes={planes} onChange={patchNegocio} onCobrar={setCobrar} />
        ))}
      </div>

      {showNew && (
        <NuevoNegocioModal onClose={() => setShowNew(false)} onCreated={() => { setShowNew(false); void load(); }} />
      )}
      {cobrar && (
        <PagoModal negocio={cobrar} onClose={() => setCobrar(null)} onPagado={(n) => { setCobrar(null); patchNegocio(n); }} />
      )}
      {showPlanes && (
        <PlanesModal planes={planes} onClose={() => setShowPlanes(false)} onChanged={() => void load()} />
      )}
    </div>
  );
}
