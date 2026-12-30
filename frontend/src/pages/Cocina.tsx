import { useCallback, useEffect, useState } from "react";

import { listPedidos, type Pedido, setPedidoEstado } from "../api/orders";
import { apiError } from "../api/client";
import Icon from "../ui/Icon";
import { printTicket, tipoLabel, waTicketUrl } from "../ui/ticket";
import { useConfirm } from "../ui/confirm";

type Col = { estado: string; label: string; cls: string; next: string | null; action: string | null };

// Tablero de COCINA (restaurante): preparar y entregar.
const COCINA_COLS: Col[] = [
  { estado: "nuevo", label: "Recibido", cls: "st-new", next: "en_proceso", action: "Comenzar" },
  { estado: "en_proceso", label: "En preparación", cls: "st-prep", next: "listo", action: "Marcar listo" },
  { estado: "listo", label: "Listo", cls: "st-ready", next: "entregado", action: "Entregar" },
  { estado: "entregado", label: "Entregado", cls: "st-done", next: null, action: null },
];

// Tablero de PEDIDOS del catálogo (tienda): empacar y entregar/recoger.
const PEDIDOS_COLS: Col[] = [
  { estado: "por_confirmar", label: "Por confirmar", cls: "st-new", next: "nuevo", action: "Confirmar pedido" },
  { estado: "nuevo", label: "Recibido", cls: "st-new", next: "en_proceso", action: "Empacar" },
  { estado: "en_proceso", label: "Empacando", cls: "st-prep", next: "listo", action: "Marcar listo" },
  { estado: "listo", label: "Listo para entregar", cls: "st-ready", next: "entregado", action: "Entregar" },
  { estado: "entregado", label: "Entregado", cls: "st-done", next: null, action: null },
];

export default function Cocina({ kind = "cocina", negocio }: { kind?: "cocina" | "pedidos"; negocio: string }) {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const confirm = useConfirm();

  const load = useCallback(() => {
    listPedidos()
      .then((p) => { setPedidos(p); setError(null); })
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


  const cols = kind === "pedidos" ? PEDIDOS_COLS : COCINA_COLS;
  // Cocina muestra pedidos con algo de menú; Pedidos (catálogo) los que llevan productos.
  const visibles = pedidos.filter((p) =>
    kind === "pedidos" ? p.origen !== "menu" : p.origen !== "catalogo",
  );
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
    <>
      {(aviso || error) && <div className="error" role="alert" style={{ marginBottom: 12 }}>{aviso ?? error}</div>}
      {kind === "cocina" && mesasOcupadas.length > 0 && (
        <div className="mesas-bar">
          <span className="mute2" style={{ fontSize: 12, fontWeight: 800 }}>Mesas ocupadas:</span>
          {mesasOcupadas.map((m) => (
            <button key={m} className="mesa-chip" onClick={() => liberarMesa(m)} title={`Liberar Mesa ${m}`}>
              Mesa {m} <Icon name="x" size={12} />
            </button>
          ))}
        </div>
      )}
      <div className={"kds" + (kind === "pedidos" ? " kds--5" : "")}>
      {cols.map((col) => {
        const items = visibles.filter((p) => p.estado === col.estado);
        return (
          <div key={col.estado} className="kcol">
            <div className="kcol__h">
              <span>{col.label}</span>
              <span className={"chip " + col.cls}>{items.length}</span>
            </div>
            {items.length === 0 && <div className="mute2" style={{ fontSize: 12, padding: "6px 4px" }}>—</div>}
            {items.map((p) => (
              <div key={p.id} className="kcard">
                <div className="kcard__top">
                  <span className="kcard__num">{p.numero}</span>
                  <span className="mute2" style={{ fontSize: 11.5 }}>
                    {tipoLabel(p)}
                  </span>
                </div>
                <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 5 }}>{p.nombre_cliente}</div>
                {p.lineas.map((l) => (
                  <div key={l.id} className="kline">{l.cantidad}× {l.nombre}</div>
                ))}
                {p.entrega_direccion && (
                  <div className="kline" style={{ marginTop: 4 }}><b>{p.entrega_direccion}{p.entrega_zona ? `, ${p.entrega_zona}` : ""}</b></div>
                )}
                {kind === "pedidos" && <div className="kline" style={{ marginTop: 4 }}>${Number(p.total).toFixed(2)} · {p.metodo_pago_label}</div>}
                {p.nota && <div className="kline" style={{ marginTop: 4, fontStyle: "italic" }}>“{p.nota}”</div>}
                {col.next && col.action && (
                  <button
                    className="btn btn--primary btn--sm btn--block"
                    style={{ marginTop: 10 }}
                    onClick={() => avanzar(p, col.next as string)}
                  >
                    {col.action}
                  </button>
                )}
                {kind === "pedidos" && p.estado !== "entregado" && (
                  <button className="btn btn--ghost btn--sm btn--block" style={{ marginTop: 6 }} onClick={() => cancelar(p)}>Cancelar pedido</button>
                )}
                <div className="row" style={{ gap: 6, marginTop: 8 }}>
                  <button className="btn btn--ghost btn--sm grow" onClick={() => printTicket(p, negocio)} title="Imprimir / PDF">
                    <Icon name="receipt" size={13} /> Ticket
                  </button>
                  <button
                    className="btn btn--wa btn--sm grow"
                    disabled={!p.telefono}
                    onClick={() => p.telefono && window.open(waTicketUrl(p, negocio, p.telefono), "_blank")}
                    title={p.telefono ? `Enviar a ${p.telefono}` : "Sin teléfono"}
                  >
                    <Icon name="chat" size={13} /> WhatsApp
                  </button>
                </div>
              </div>
            ))}
          </div>
        );
      })}
      </div>
    </>
  );
}
