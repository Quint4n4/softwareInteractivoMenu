import type { Pedido } from "../api/orders";

const DIAS = ["D", "L", "M", "M", "J", "V", "S"];

/** Inicio (hora local) del día de hace `n` días. */
export function inicioDia(n: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
}

// Lo más vendido y los pedidos por día, calculados SOLO con pedidos reales.
// Las vistas y los escaneos de QR no se muestran porque el sistema aún no los registra.
export default function Metrics({ ventas, dias }: { ventas: Pedido[]; dias: number }) {
  const vendidos = new Map<string, number>();
  ventas.forEach((p) => p.lineas.forEach((l) => vendidos.set(l.nombre, (vendidos.get(l.nombre) ?? 0) + l.cantidad)));
  const top = [...vendidos].sort((a, b) => b[1] - a[1]).slice(0, 5);

  const porDia = Array.from({ length: dias }, (_, i) => {
    const desde = inicioDia(dias - 1 - i);
    const hasta = inicioDia(dias - 2 - i);
    return { dia: DIAS[desde.getDay()], n: ventas.filter((p) => new Date(p.creado) >= desde && new Date(p.creado) < hasta).length };
  });
  const max = Math.max(1, ...porDia.map((d) => d.n));

  if (!ventas.length) return null;
  return (
    <>
      <h2 className="sub-h">Lo más vendido</h2>
      {top.map(([nombre, n]) => (
        <div key={nombre} className="top"><span>{nombre}</span><b className="tnum">{n}</b></div>
      ))}
      {dias === 7 && (
        <>
          <h2 className="sub-h">Pedidos por día</h2>
          <div className="bars">
            {porDia.map((d, i) => (
              <div key={i} className="bars__col">
                <span className="bars__n tnum">{d.n || ""}</span>
                <div className="bars__track">{d.n > 0 && <div className="bars__fill" style={{ height: `${(d.n / max) * 100}%` }} />}</div>
                <span className="bars__lbl">{d.dia}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
