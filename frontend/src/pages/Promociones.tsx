import { type FormEvent, useEffect, useState } from "react";

import { type Cupon, type CuponInput, createCupon, deleteCupon, listCupones, setCuponActivo } from "../api/promociones";
import Icon from "../ui/Icon";
import { useConfirm } from "../ui/confirm";

function apiError(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: Record<string, unknown> } }).response?.data;
  if (data) {
    if (typeof data.detail === "string") return data.detail;
    const first = Object.values(data)[0];
    if (Array.isArray(first) && first.length) return String(first[0]);
    if (typeof first === "string") return first;
  }
  return fallback;
}

export default function Promociones() {
  const [cupones, setCupones] = useState<Cupon[] | null>(null);
  const [codigo, setCodigo] = useState("");
  const [tipo, setTipo] = useState("porcentaje");
  const [valor, setValor] = useState("");
  const [minCompra, setMinCompra] = useState("");
  const [expira, setExpira] = useState("");
  const [usosMax, setUsosMax] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();

  async function load() {
    setCupones(await listCupones());
  }
  useEffect(() => { void load(); }, []);

  async function crear(e: FormEvent) {
    e.preventDefault();
    if (!codigo.trim() || valor === "") return;
    setBusy(true);
    setError(null);
    try {
      const payload: CuponInput = {
        codigo: codigo.trim().toUpperCase(),
        tipo,
        valor,
        min_compra: minCompra.trim() === "" ? "0" : minCompra,
        expira: expira.trim() === "" ? null : expira,
        usos_max: usosMax.trim() === "" ? null : Number(usosMax),
      };
      await createCupon(payload);
      setCodigo(""); setValor(""); setMinCompra(""); setExpira(""); setUsosMax("");
      await load();
    } catch (err) {
      setError(apiError(err, "No se pudo crear el cupón."));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(c: Cupon) {
    await setCuponActivo(c.id, !c.activo);
    await load();
  }

  async function borrar(c: Cupon) {
    const ok = await confirm({ title: "Borrar cupón", message: `¿Borrar el cupón "${c.codigo}"?`, confirmLabel: "Borrar", danger: true });
    if (!ok) return;
    await deleteCupon(c.id);
    await load();
  }

  return (
    <div className="col" style={{ gap: 16, maxWidth: 720 }}>
      <form className="card" onSubmit={crear}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 12 }}>Nuevo cupón</div>
        <div className="row" style={{ gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ width: 170 }}>
            <label className="flabel">Código</label>
            <input className="field" value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="Ej. BIENVENIDA" required />
          </div>
          <div style={{ width: 160 }}>
            <label className="flabel">Tipo de descuento</label>
            <select className="field" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="porcentaje">% de descuento</option>
              <option value="monto">$ fijo de descuento</option>
            </select>
          </div>
          <div style={{ width: 120 }}>
            <label className="flabel">{tipo === "porcentaje" ? "Porcentaje" : "Monto ($)"}</label>
            <input className="field" type="number" min="0" step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={tipo === "porcentaje" ? "Ej. 10" : "Ej. 50"} required />
          </div>
        </div>
        <div className="row" style={{ gap: 12, alignItems: "flex-end", flexWrap: "wrap", marginTop: 10 }}>
          <div style={{ width: 170 }}>
            <label className="flabel">Mínimo de compra ($) — opcional</label>
            <input className="field" type="number" min="0" value={minCompra} onChange={(e) => setMinCompra(e.target.value)} placeholder="Sin mínimo" />
          </div>
          <div style={{ width: 160 }}>
            <label className="flabel">Vence — opcional</label>
            <input className="field" type="date" value={expira} onChange={(e) => setExpira(e.target.value)} />
          </div>
          <div style={{ width: 140 }}>
            <label className="flabel">Usos máx. — opcional</label>
            <input className="field" type="number" min="1" value={usosMax} onChange={(e) => setUsosMax(e.target.value)} placeholder="Sin límite" />
          </div>
        </div>
        {error && <div style={{ color: "#b3392f", fontSize: 13, marginTop: 10, fontWeight: 700 }}>{error}</div>}
        <button type="submit" className="btn btn--primary" style={{ marginTop: 14 }} disabled={busy}>
          {busy ? "Creando…" : "Crear cupón"}
        </button>
      </form>

      {cupones === null && <div className="muted">Cargando cupones…</div>}
      {cupones && cupones.length === 0 && <div className="muted">Aún no tienes cupones. Crea el primero arriba. ☝️</div>}
      {cupones?.map((c) => (
        <div key={c.id} className="venta-row">
          <div className="grow" style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 15 }}>
              {c.codigo}{" "}
              <span className="mute2" style={{ fontWeight: 700 }}>
                · {c.tipo === "porcentaje" ? `${Number(c.valor)}% de descuento` : `$${Number(c.valor)} de descuento`}
              </span>
            </div>
            <div className="mute2" style={{ fontSize: 12 }}>
              {Number(c.min_compra) > 0 ? `Mín. $${Number(c.min_compra)} · ` : ""}
              {c.expira ? `Vence ${c.expira} · ` : ""}
              Usos: {c.usos}{c.usos_max != null ? `/${c.usos_max}` : ""}
            </div>
          </div>
          <button type="button" className={"opt-tog" + (c.activo ? " is-on" : "")} onClick={() => toggle(c)}>
            {c.activo ? "Activo" : "Pausado"}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => borrar(c)} aria-label="Borrar"><Icon name="trash" size={14} /></button>
        </div>
      ))}
    </div>
  );
}
