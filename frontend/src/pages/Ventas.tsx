import { useEffect, useState } from "react";

import { listPedidos, type Pedido } from "../api/orders";
import Icon from "../ui/Icon";
import Metrics, { inicioDia } from "./Metrics";
import { extrasTicket, printTicket, tipoLabel, waTicketUrl } from "../ui/ticket";

const MAX_PEDIDOS_API = 200; // tope de pedidos que devuelve GET /pedidos/
const PERIODOS = [{ dias: 1, label: "Hoy" }, { dias: 7, label: "Últimos 7 días" }, { dias: 30, label: "Últimos 30 días" }];
const money = (n: number): string => "$" + n.toLocaleString("es-MX", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
const cuando = (p: Pedido, dias: number): string =>
  new Date(p.creado).toLocaleString("es-MX", dias === 1 ? { hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function Ventas({ negocio }: { negocio: string }) {
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [dias, setDias] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Pedido | null>(null);

  useEffect(() => {
    listPedidos()
      .then(setPedidos)
      .catch(() => setError("No se pudieron cargar las ventas."));
  }, []);

  if (error) return <div className="error">{error}</div>;

  if (!pedidos) return <div className="muted">Cargando ventas…</div>;

  // Ventas realizadas = pedidos confirmados y no cancelados.
  const desde = inicioDia(dias - 1);
  const ventas = pedidos.filter((p) => p.estado !== "cancelado" && p.estado !== "por_confirmar" && new Date(p.creado) >= desde);
  const total = ventas.reduce((s, p) => s + Number(p.total), 0);
  const incompleta = pedidos.length >= MAX_PEDIDOS_API && pedidos.every((p) => new Date(p.creado) >= desde);

  function enviarWhatsapp(p: Pedido) {
    if (!p.telefono) return;
    window.open(waTicketUrl(p, negocio, p.telefono), "_blank");
  }

  return (
    <div className="pagina">
      <header className="ptop">
        <h1>Ventas</h1>
        <select className="field ptop__sel" aria-label="Periodo" value={dias} onChange={(e) => setDias(Number(e.target.value))}>
          {PERIODOS.map((p) => <option key={p.dias} value={p.dias}>{p.label}</option>)}
        </select>
      </header>

      <p className="gran tnum">{money(total)}</p>
      <p className="gran__s">
        {ventas.length === 0 ? "Aún no hay ventas en este periodo." : `${ventas.length} ${ventas.length === 1 ? "pedido" : "pedidos"}, ${money(Math.round(total / ventas.length))} en promedio`}
      </p>
      {incompleta && <p className="fhint">Calculado con tus {MAX_PEDIDOS_API} pedidos más recientes.</p>}

      <Metrics ventas={ventas} dias={dias} />

      {ventas.length > 0 && <h2 className="sub-h">Pedidos</h2>}
      {ventas.map((p) => (
        <button key={p.id} className="venta" onClick={() => setOpen(p)}>
          <span className="grow">
            <span className="venta__t">{tipoLabel(p)} · {p.nombre_cliente}</span>
            <span className="venta__s">{cuando(p, dias)} · {p.metodo_pago_label}</span>
          </span>
          <b className="tnum">{money(Number(p.total))}</b>
        </button>
      ))}

      {open && (
        <div className="ov-modal-bg" onClick={() => setOpen(null)}>
          <div className="ov-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 17 }}>{open.numero} · {open.nombre_cliente}</div>
                <div className="mute2" style={{ fontSize: 12.5, marginTop: 2 }}>
                  {tipoLabel(open)} · {open.metodo_pago_label} · {open.estado_label}
                  {open.telefono ? ` · ${open.telefono}` : ""}
                </div>
              </div>
              <button className="btn btn--ghost btn--sm" onClick={() => setOpen(null)} aria-label="Cerrar"><Icon name="x" size={15} /></button>
            </div>

            <div className="ov-rule" />
            {open.lineas.map((l) => (
              <div key={l.id} className="ov-line">
                <span>{l.cantidad}× {l.nombre}{l.notas ? <span className="mute2"> — {l.notas}</span> : null}</span>
                <span className="tnum">{l.precio_normal && <s className="mute2">{money(Number(l.precio_normal) * l.cantidad)}</s>} {money(Number(l.precio_unitario) * l.cantidad)}</span>
              </div>
            ))}
            {open.entrega_direccion && <div style={{ fontSize: 12.5, marginTop: 8 }}>{open.entrega_direccion}{open.entrega_zona ? `, ${open.entrega_zona}` : ""}</div>}
            {open.nota && <div className="mute2" style={{ fontSize: 12.5, marginTop: 8 }}>Nota: {open.nota}</div>}
            <div className="ov-rule" />

            {extrasTicket(open).map((x) => <div key={x.label} className="ov-line"><span className="mute2">{x.label}</span><span className="tnum">{x.valor}</span></div>)}
            <div className="ov-total"><span>Total</span><span className="tnum">{money(Number(open.total))}</span></div>

            <div className="row" style={{ gap: 8, marginTop: 16 }}>
              <button className="btn btn--ghost btn--sm grow" onClick={() => printTicket(open, negocio)}>
                <Icon name="receipt" size={14} /> Imprimir
              </button>
              <button className="btn btn--wa btn--sm grow" disabled={!open.telefono} onClick={() => enviarWhatsapp(open)}>
                <Icon name="chat" size={14} /> WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
