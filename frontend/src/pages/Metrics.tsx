import { useEffect, useState } from "react";

import { type Item } from "../api/catalog";
import { listPedidos, type Pedido } from "../api/orders";
import Icon from "../ui/Icon";

const DIAS = ["D", "L", "M", "M", "J", "V", "S"];
const MAX_PEDIDOS_API = 200; // tope de pedidos que devuelve GET /pedidos/

function money(n: number): string {
  return "$" + n.toLocaleString("es-MX", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
}

// Inicio (hora local) del día de hace `n` días.
function inicioDia(n: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
}

// Métricas calculadas SOLO con pedidos reales de los últimos 7 días.
// Las vistas y los escaneos de QR no se muestran porque el sistema aún no los registra.
export default function Metrics({ items }: { items: Item[] }) {
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    listPedidos().then(setPedidos).catch(() => setError(true));
  }, []);

  if (error) return <div className="error">No se pudieron cargar las métricas.</div>;
  if (!pedidos) return <div className="muted">Cargando métricas…</div>;

  const desde = inicioDia(6);
  const semana = pedidos.filter((p) => p.estado !== "cancelado" && p.estado !== "por_confirmar" && new Date(p.creado) >= desde);
  const total = semana.reduce((s, p) => s + Number(p.total), 0);
  const incompleta = pedidos.length >= MAX_PEDIDOS_API && pedidos.every((p) => new Date(p.creado) >= desde);

  const dias = Array.from({ length: 7 }, (_, i) => {
    const inicio = inicioDia(6 - i);
    const fin = inicioDia(5 - i);
    const n = semana.filter((p) => {
      const c = new Date(p.creado);
      return c >= inicio && c < fin;
    }).length;
    return { label: DIAS[inicio.getDay()], n };
  });
  const diaMax = Math.max(1, ...dias.map((d) => d.n));

  const vendidos = new Map<string, number>();
  semana.forEach((p) => p.lineas.forEach((l) => vendidos.set(l.nombre, (vendidos.get(l.nombre) ?? 0) + l.cantidad)));
  const top = [...vendidos].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n).slice(0, 6);
  const topMax = top.length ? top[0].n : 1;

  const stats = [
    { label: "Ventas", value: money(total), sub: "últimos 7 días", icon: "cash" },
    { label: "Pedidos", value: String(semana.length), sub: "últimos 7 días", icon: "receipt" },
    { label: "Ticket promedio", value: money(semana.length ? total / semana.length : 0), sub: "por pedido", icon: "chart" },
    { label: "Platillos activos", value: String(items.filter((i) => i.disponible).length), sub: `${items.length} en total`, icon: "box" },
  ];

  return (
    <div className="col" style={{ gap: 16, maxWidth: 920 }}>
      <div className="statgrid">
        {stats.map((s) => (
          <div key={s.label} className="card statcard">
            <div className="statcard__ico"><Icon name={s.icon} size={18} /></div>
            <div className="statcard__val tnum">{s.value}</div>
            <div className="statcard__lbl">{s.label}</div>
            <div className="mute2" style={{ fontSize: 11.5, marginTop: 2 }}>{s.sub}</div>
          </div>
        ))}
      </div>
      {incompleta && (
        <div className="muted" style={{ fontSize: 13 }}>Calculado con tus {MAX_PEDIDOS_API} pedidos más recientes.</div>
      )}

      <div className="metrics2">
        <section className="card panelcard">
          <h3 className="panelcard__h"><Icon name="chart" size={17} /> Pedidos por día</h3>
          <div className="bars">
            {dias.map((d, i) => (
              <div key={i} className="bars__col">
                <div className="bars__track">
                  {d.n > 0 && <div className="bars__fill" style={{ height: (d.n / diaMax) * 100 + "%" }} title={d.n + " pedidos"} />}
                </div>
                <span className="bars__lbl">{d.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card panelcard">
          <h3 className="panelcard__h"><Icon name="star" size={16} /> Lo más vendido</h3>
          <div className="col" style={{ gap: 11 }}>
            {top.map((t, i) => (
              <div key={t.name} className="toprow">
                <span className="toprow__rank">{i + 1}</span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="spread" style={{ marginBottom: 5 }}>
                    <span className="toprow__name">{t.name}</span>
                    <span className="mute2 tnum" style={{ fontSize: 12.5 }}>{t.n}</span>
                  </div>
                  <div className="toprow__track"><div className="toprow__fill" style={{ width: (t.n / topMax) * 100 + "%" }} /></div>
                </div>
              </div>
            ))}
            {top.length === 0 && <div className="mute2" style={{ fontSize: 13 }}>Aún no hay pedidos esta semana.</div>}
          </div>
        </section>
      </div>
    </div>
  );
}
