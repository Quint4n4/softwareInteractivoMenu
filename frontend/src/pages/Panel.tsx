import { type CSSProperties, useEffect, useState } from "react";

import { type Me } from "../api/auth";
import { type Entrega, getBranding } from "../api/branding";
import { mediaUrl } from "../api/client";
import {
  type Categoria,
  type Coleccion,
  type Item,
  listCategorias,
  listColecciones,
  listItems,
} from "../api/catalog";
import Icon from "../ui/Icon";
import PhonePreview from "../ui/PhonePreview";
import { PALETTES } from "../ui/brandOptions";
import Cocina from "./Cocina";
import MenuEditor from "./MenuEditor";
import Negocio from "./Negocio";
import Portada from "./Portada";
import Ventas from "./Ventas";

export interface Brand {
  nombre: string;
  modo: string;
  accentHex: string;
  fontLabel: string;
  logoUrl: string | null;
  idiomas: string[];
  num_mesas: number;
  whatsapp: string;
  opciones_entrega: Entrega[];
  zona_horaria: string;
}

type Section = "pedidos" | "productos" | "ventas" | "negocio";

const NAV: { id: Section; label: string; icon: string }[] = [
  { id: "pedidos", label: "Pedidos", icon: "receipt" },
  { id: "productos", label: "Productos", icon: "box" },
  { id: "ventas", label: "Ventas", icon: "chart" },
  { id: "negocio", label: "Mi negocio", icon: "store" },
];

/** Avisa al dueño antes de que su página se pause, y cuando ya no está en línea. */
function AvisoCobro({ cobro }: { cobro: Me["cobro"] }) {
  if (!cobro || (cobro.en_linea && !cobro.vencido && !cobro.en_prueba)) return null;
  const fecha = (d: string | null) => d && new Date(d + "T00:00").toLocaleDateString("es-MX", { day: "numeric", month: "long" });
  const dia = fecha(cobro.se_pausa_el);
  return (
    <div className="aviso-cobro" role="status">
      {cobro.en_linea
        ? !cobro.vencido ? <><b>Estás en tu prueba gratis.</b> Termina el {fecha(cobro.vence)}.</>
          : <><b>{cobro.en_prueba ? "Tu prueba gratis terminó." : "Tu plan venció."}</b> {cobro.en_prueba ? "Contrátalo" : "Renuévalo"} antes del {dia} para que tu página siga en línea.</>
        : <><b>Tu página está pausada.</b> Tus clientes no la pueden ver. Comunícate con GER para activarla; tu información sigue guardada.</>}
    </div>
  );
}

export default function Panel({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const catalogActive = me.modulos.includes("catalogo");
  const menuActive = me.modulos.includes("menu");
  const conPedidos = me.modulos.includes("pedidos") && menuActive;
  const recibePedidos = conPedidos || catalogActive;
  const promosActive = me.modulos.includes("promociones") && recibePedidos;
  // Una tienda sin menú de restaurante no ve el menú ni las mesas.
  const [soloTienda, setSoloTienda] = useState(
    catalogActive && (!menuActive || me.tenant?.modo_vitrina === "catalogo"),
  );
  const [section, setSection] = useState<Section>(recibePedidos ? "pedidos" : "productos");
  const [lista, setLista] = useState<"menu" | "catalogo">(soloTienda ? "catalogo" : "menu");
  const [enPortada, setEnPortada] = useState(false);
  const [cargaError, setCargaError] = useState(false);
  const [wide, setWide] = useState(window.innerWidth >= 1180);

  const [brand, setBrand] = useState<Brand>({
    nombre: me.tenant?.nombre ?? "Mi negocio",
    modo: me.tenant?.modo_vitrina ?? "menu",
    accentHex: PALETTES["Tomate"],
    fontLabel: "Editorial",
    logoUrl: null,
    idiomas: [],
    num_mesas: 0,
    whatsapp: "",
    opciones_entrega: [],
    zona_horaria: "America/Mexico_City",
  });

  const [menuCol, setMenuCol] = useState<Coleccion | null>(null);
  const [catalogCol, setCatalogCol] = useState<Coleccion | null>(null);
  const [allCats, setAllCats] = useState<Categoria[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [pvVersion, setPvVersion] = useState(0);

  useEffect(() => {
    const onR = () => setWide(window.innerWidth >= 1180);
    window.addEventListener("resize", onR);
    return () => window.removeEventListener("resize", onR);
  }, []);

  async function cargar() {
    const cols = await listColecciones();
    setMenuCol(cols.find((c) => c.tipo === "menu") ?? null);
    setCatalogCol(cols.find((c) => c.tipo === "catalogo") ?? null);
    const [cs, its] = await Promise.all([listCategorias(), listItems()]);
    setAllCats(cs);
    setItems(its);
    setPvVersion((v) => v + 1);
    return its.length;
  }

  function cargarMarca() {
    return getBranding()
      .then((b) =>
        setBrand({
          nombre: b.negocio.nombre,
          modo: b.negocio.modo_vitrina,
          accentHex: b.tema.color_primario || PALETTES["Tomate"],
          fontLabel: b.tema.tipografia || "Editorial",
          logoUrl: b.tema.logo,
          idiomas: b.negocio.idiomas ?? [],
          num_mesas: b.negocio.num_mesas ?? 0,
          whatsapp: b.negocio.whatsapp,
          opciones_entrega: b.negocio.opciones_entrega,
          zona_horaria: b.negocio.zona_horaria,
        }),
      )
      .catch(() => undefined);
  }

  useEffect(() => {
    // Un negocio que apenas empieza abre en Productos: todavía no puede tener pedidos.
    cargar()
      .then((n) => { if (n === 0) setSection("productos"); })
      .catch(() => setCargaError(true));
    void cargarMarca();
  }, []);

  const accent = brand.accentHex;
  // El panel lleva la marca GER; el color del negocio solo se usa en sus vistas previas.
  const cssVars = { "--negocio": accent } as CSSProperties;

  // Categorías e ítems de cada colección (el editor filtra por estas categorías).
  const menuCats = allCats.filter((c) => menuCol && c.coleccion_id === menuCol.id).sort((a, b) => a.orden - b.orden);
  const catalogCats = allCats.filter((c) => catalogCol && c.coleccion_id === catalogCol.id).sort((a, b) => a.orden - b.orden);

  // Cada plan ve solo lo suyo: las ventas del restaurante no aplican a un catálogo ni a un menú de solo ver.
  const secciones = NAV.filter((n) => (n.id === "pedidos" ? recibePedidos : n.id === "ventas" ? conPedidos : true));
  const conMenu = !soloTienda;
  const verLista = catalogActive && (!conMenu || lista === "catalogo") ? "catalogo" : "menu";
  const catsVisibles = [...(conMenu ? menuCats : []), ...(catalogActive ? catalogCats : [])];
  const showPreview = wide && (section === "productos" || section === "negocio");
  const slug = me.tenant?.slug ?? "";

  return (
    <div className="admin" style={cssVars}>
      <aside className="asied">
        <div className="asied__brand">
          <img src="/ger-icono.png" alt="GER" className="asied__ger" />
        </div>

        <div className="asied__biz">
          <div className="asied__logo">
            {brand.logoUrl ? <img src={mediaUrl(brand.logoUrl) ?? ""} alt="" /> : <Icon name="store" size={20} />}
          </div>
          <span className="asied__nombre">{brand.nombre}</span>
        </div>

        <nav className="asied__nav" aria-label="Secciones">
          {secciones.map((n) => (
            <button
              key={n.id}
              className={"navitem" + (section === n.id ? " is-active" : "")}
              aria-current={section === n.id ? "page" : undefined}
              onClick={() => { setSection(n.id); setEnPortada(false); }}
            >
              <Icon name={n.icon} size={22} /> {n.label}
            </button>
          ))}
        </nav>

        <div className="asied__foot">
          <a href={`/v/${slug}`} target="_blank" rel="noreferrer" className="navitem">
            <Icon name="eye" size={18} /> Ver mi página
          </a>
          <button className="navitem" onClick={onLogout}>
            <Icon name="logout" size={18} /> Salir
          </button>
        </div>
      </aside>

      <div className="amain">
        <div className="abody thin-scroll">
          <div className="acontent">
            <AvisoCobro cobro={me.cobro} />
            {cargaError && <div className="error" role="alert">No se pudo cargar tu información. Revisa tu conexión y recarga la página.</div>}
            {section === "pedidos" && <Cocina negocio={brand.nombre} conTienda={catalogActive} />}
            {section === "productos" && enPortada && (
              <Portada
                items={items.filter((i) => catsVisibles.some((c) => c.id === i.categoria_id))} cats={catsVisibles} slug={slug}
                conOfertas={me.modulos.includes("promociones")} zona={brand.zona_horaria} color={accent}
                onZona={(z) => setBrand((b) => ({ ...b, zona_horaria: z }))} onCambio={() => setPvVersion((v) => v + 1)} onVolver={() => setEnPortada(false)}
              />
            )}
            {section === "productos" && !enPortada && (
              <MenuEditor
                key={verLista}
                coleccion={verLista === "catalogo" ? catalogCol : menuCol}
                cats={verLista === "catalogo" ? catalogCats : menuCats}
                items={items} reload={async () => { await cargar(); }} idiomas={brand.idiomas} kind={verLista} onPortada={() => setEnPortada(true)} seVende={verLista === "catalogo" || conPedidos} slug={slug}
                selector={catalogActive && conMenu ? (
                  <div className="lista-sel" role="group" aria-label="Qué lista editar">
                    {(["menu", "catalogo"] as const).map((l) => (
                      <button key={l} className={"opt-tog" + (verLista === l ? " is-on" : "")} aria-pressed={verLista === l} onClick={() => setLista(l)}>
                        {l === "menu" ? "Menú" : "Catálogo"}
                      </button>
                    ))}
                  </div>
                ) : null}
              />
            )}
            {section === "ventas" && <Ventas negocio={brand.nombre} />}
            {section === "negocio" && (
              <Negocio
                brand={brand} setBrand={setBrand} slug={slug} onLogout={onLogout}
                catalogActive={catalogActive} eligeVista={catalogActive && menuActive} promosActive={promosActive} conMesas={conMenu && conPedidos}
                recargar={cargarMarca}
                onSaved={() => { setSoloTienda(catalogActive && (!menuActive || brand.modo === "catalogo")); setPvVersion((v) => v + 1); }}
              />
            )}
          </div>

          {showPreview && (
            <div className="apreview">
              <div className="apreview__label eyebrow"><Icon name="eye" size={13} /> Vista previa en vivo</div>
              <PhonePreview slug={slug} version={`${pvVersion}-${brand.logoUrl ?? ""}`} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
