import { useState } from "react";

import Icon from "../ui/Icon";
import { PALETTES } from "../ui/brandOptions";
import Branding, { type Parte } from "./Branding";
import Mesas from "./Mesas";
import type { Brand } from "./Panel";
import Promociones from "./Promociones";
import QRView from "./QRView";

type Pagina = Parte | "mesas" | "cupones";

const TITULOS: Record<Pagina, string> = {
  identidad: "Nombre y logo",
  color: "Color",
  tienda: "Tienda y WhatsApp",
  mesas: "Mesas",
  idiomas: "Idiomas",
  cupones: "Cupones",
};
const VISTAS: Record<string, string> = { menu: "Menú", catalogo: "Catálogo", ambos: "Menú y catálogo" };

export default function Negocio({ brand, setBrand, slug, onLogout, catalogActive, eligeVista, promosActive, conMesas, recargar, onSaved }: {
  brand: Brand;
  setBrand: (b: Brand) => void;
  slug: string;
  onLogout: () => void;
  catalogActive: boolean;
  eligeVista: boolean;
  promosActive: boolean;
  conMesas: boolean;
  recargar: () => Promise<void>;
  onSaved: () => void;
}) {
  const [pagina, setPagina] = useState<Pagina | null>(null);

  function volver() {
    setPagina(null);
    void recargar(); // descarta lo que se haya cambiado sin guardar
  }

  if (pagina) {
    return (
      <div className="pagina">
        <header className="ptop ptop--sub">
          <button className="iconbtn iconbtn--plano" onClick={volver} aria-label="Volver a Mi negocio"><Icon name="back" size={22} /></button>
          <h1>{TITULOS[pagina]}</h1>
        </header>
        {pagina === "mesas" ? <Mesas slug={slug} num={brand.num_mesas} onSaved={(n) => setBrand({ ...brand, num_mesas: n })} />
          : pagina === "cupones" ? <Promociones />
          : <Branding parte={pagina} brand={brand} setBrand={setBrand} catalogActive={catalogActive} eligeVista={eligeVista} onSaved={onSaved} />}
      </div>
    );
  }

  const color = Object.entries(PALETTES).find(([, hex]) => hex.toLowerCase() === brand.accentHex.toLowerCase())?.[0] ?? "Propio";
  const filas: { id: Pagina; valor: string; ver: boolean }[] = [
    { id: "identidad", valor: brand.nombre, ver: true },
    { id: "color", valor: color, ver: true },
    { id: "tienda", valor: !brand.whatsapp ? "Falta tu WhatsApp" : eligeVista ? VISTAS[brand.modo] ?? "" : brand.whatsapp, ver: catalogActive },
    { id: "mesas", valor: String(brand.num_mesas), ver: conMesas },
    { id: "idiomas", valor: brand.idiomas.includes("en") ? "Español, inglés" : "Español", ver: true },
    { id: "cupones", valor: "", ver: promosActive },
  ];

  return (
    <div className="pagina">
      <header className="ptop"><h1>Mi negocio</h1></header>
      <QRView slug={slug} />
      <div className="filas">
        {filas.filter((f) => f.ver).map((f) => (
          <button key={f.id} className="fila" onClick={() => setPagina(f.id)}>
            <span>{TITULOS[f.id]}</span>
            <span className="fila__v"><span>{f.valor}</span><Icon name="chevron" size={18} /></span>
          </button>
        ))}
      </div>
      <button className="fila fila--salir" onClick={onLogout}>Salir</button>
    </div>
  );
}
