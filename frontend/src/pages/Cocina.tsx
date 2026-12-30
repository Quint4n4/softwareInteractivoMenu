import { type CSSProperties, useCallback, useEffect, useState } from "react";

import { listPedidos, type Pedido, setPedidoEstado } from "../api/orders";
import { apiError } from "../api/client";
import { printTicket, tipoLabel, waTicketUrl } from "../ui/ticket";
import { useConfirm } from "../ui/confirm";

type Col = { estado: string; label: string; next: string; action: (p: Pedido) => string };

const deTienda = (p: Pedido) => p.origen === "catalogo";

// Un solo tablero para menú y tienda. Lo entregado se consulta en Ventas.
const COLS: Col[] = [
  { estado: "por_confirmar", label: "Por confirmar", next: "nuevo", action: () => "Confirmar pedido" },
  { estado: "nuevo", label: "Nuevos", next: "en_proceso", action: (p) => (deTienda(p) ? "Empacar" : "Empezar") },
  { estado: "en_proceso", label: "Preparando", next: "listo", action: () => "Marcar listo" },
  { estado: "listo", label: "Listos", next: "entregado", action: () => "Entregar" },
];

function hace(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return "Ahora";
  if (min < 60) return `Hace ${min} min`;
  if (min < 1440) return `Hace ${Math.floor(min / 60)} h`;
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

export default function Cocina({ negocio, conTienda }: { negocio: string; conTienda: boolean }) {
  const [tab, setTab] = useState("nuevo");
  const [cargado, setCargado] = useState(false);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const confirm = useConfirm();

  const load = useCallback(() => {
    listPedidos()
      .then((p) => { setPedidos(p); setError(null); setCargado(true); })
      .catch(() => setError("No se pudieron cargar los pedidos."));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  async function avanzar(p: Pedido, next: string) {
    setAviso(null);
    try {
      await setPedidoEstado(p.id, next);
    } catch (e) {
      setAviso(`${p.numero}: ${apiError(e, "no se pudo cambiar el estado. Intenta de nuevo.")}`);
    }
    load();
  }

  async function cancelar(p: Pedido) {
    const ok = await confirm({
      title: `Cancelar ${p.numero}`,
      message: `¿Cancelar el pedido de ${p.nombre_cliente}?`,
      confirmLabel: "Cancelar pedido",
      danger: true,
    });
    if (ok) await avanzar(p, "cancelado");
  }

  // Libera una mesa: cierra (entrega) todos sus pedidos activos para que quede libre.
  async function liberarMesa(mesa: string) {
    const activos = pedidos.filter(
      (p) => p.tipo === "mesa" && p.mesa_texto === mesa && p.estado !== "entregado" && p.estado !== "cancelado",
    );
    if (!activos.length) return;
    const ok = await confirm({
      title: "Liberar mesa",
      message: `¿Liberar Mesa ${mesa}? Se cerrarán ${activos.length} pedido(s) y la mesa quedará libre.`,
      confirmLabel: "Liberar",
    });
    if (!ok) return;
    await Promise.all(activos.map((p) => setPedidoEstado(p.id, "entregado")));
    load();
  }

  const cols = COLS.filter((c) => c.estado !== "por_confirmar" || conTienda || pedidos.some((p) => p.estado === c.estado));
  const cuenta = (estado: string) => pedidos.filter((p) => p.estado === estado).length;
  // Mesas con pedidos activos (para poder liberarlas).
  const mesasOcupadas = [
    ...new Set(
      pedidos
        .filter((p) => p.tipo === "mesa" && p.estado !== "entregado" && p.estado !== "cancelado")
        .map((p) => p.mesa_texto)
        .filter(Boolean),
    ),
  ];

  return (
    <div className="pedidos">
      <header className="ptop"><h1>Pedidos</h1></header>
      {(aviso || error) && <div className="error" role="alert" style={{ marginBottom: 12 }}>{aviso ?? error}</div>}
      <nav className="tabs tabs--pedidos" aria-label="Estado de los pedidos">
        {cols.map((c) => (
          <button key={c.estado} className={"tab" + (tab === c.estado ? " is-on" : "")} aria-pressed={tab === c.estado} onClick={() => setTab(c.estado)}>
            {c.label}{cuenta(c.estado) > 0 ? ` (${cuenta(c.estado)})` : ""}
          </button>
        ))}
      </nav>
      {mesasOcupadas.length > 0 && (
        <div className="mesas-bar">
          <span className="mute2">Liberar mesa:</span>
          {mesasOcupadas.map((m) => (
            <button key={m} className="mesa-chip" onClick={() => liberarMesa(m)} aria-label={`Liberar mesa ${m}`}>{m}</button>
          ))}
        </div>
      )}
      <div className="tablero" style={{ "--cols": cols.length } as CSSProperties}>
        {cols.map((col) => {
          const items = pedidos.filter((p) => p.estado === col.estado);
          return (
            <section key={col.estado} className={"tcol" + (tab === col.estado ? " is-on" : "")}>
              <h2 className="tcol__h">{col.label} <span>{items.length || ""}</span></h2>
              {cargado && items.length === 0 && <p className="vacio">No hay pedidos aquí.</p>}
              {items.map((p) => (
                <article key={p.id} className="ped">
                  <div className="spread"><h3>{tipoLabel(p)}</h3><span className="mute2">{hace(p.creado)}</span></div>
                  <p className="ped__s">{p.numero} · {p.nombre_cliente}</p>
                  <ul className="ped__l">
                    {p.lineas.map((l) => <li key={l.id}>{l.cantidad} × {l.nombre}</li>)}
                  </ul>
                  {p.nota && <p className="ped__nota">{p.nota}</p>}
                  {p.entrega_direccion && <p className="ped__s"><b>{p.entrega_direccion}{p.entrega_zona ? `, ${p.entrega_zona}` : ""}</b></p>}
                  <p className="ped__s">${Number(p.total).toFixed(2)} · {p.metodo_pago_label}</p>
                  <button className="btn btn--primary btn--block" onClick={() => avanzar(p, col.next)}>{col.action(p)}</button>
                  <div className="ped__mas">
                    <button className="txtbtn" onClick={() => printTicket(p, negocio)}>Ticket</button>
                    {p.telefono && <button className="txtbtn" onClick={() => window.open(waTicketUrl(p, negocio, p.telefono), "_blank")}>WhatsApp</button>}
                    {p.origen !== "menu" && <button className="txtbtn" onClick={() => cancelar(p)}>Cancelar</button>}
                  </div>
                </article>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
