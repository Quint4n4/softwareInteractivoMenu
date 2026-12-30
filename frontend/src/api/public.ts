import type { Entrega } from "./branding";
import { api } from "./client";

export interface PubVariante {
  id: number;
  nombre: string;
  precio_extra: string;
  stock: number | null;
}
/** Pregunta con opciones. Obligatoria: se eligen exactamente `max`; si no, hasta `max`. */
export interface Grupo {
  id: string;
  nombre: string;
  nombre_en: string;
  obligatorio: boolean;
  max: number;
  opciones: { id: string; nombre: string; nombre_en: string; precio: string }[];
}
// Traducciones por idioma. Ej: { en: { nombre, descripcion, incluye } }
export type I18n = Record<string, Record<string, unknown>>;

export interface PubItem {
  id: number;
  nombre: string;
  descripcion: string;
  precio: string;
  moneda: string;
  imagen: string | null;
  destacado: boolean;
  etiqueta: string;
  es_paquete: boolean;
  incluye: string[];
  sku: string;
  tiempo_preparacion: number | null;
  agotado_hoy: boolean;
  sin_existencias: boolean;
  stock: number | null;
  fotos: { id: number; imagen: string }[];
  i18n: I18n;
  variantes: PubVariante[];
  grupos: Grupo[];
  /** La oferta que aplica en este momento. `precio` del artículo sigue siendo el normal. */
  oferta: { precio: string; hasta: string | null; segundos: number } | null;
}
export type TituloDestacado = "mes" | "nuevo" | "recomendado";
export interface PubCategoria {
  id: number;
  nombre: string;
  imagen: string | null;
  ilustracion: string;
  orden: number;
  i18n: I18n;
  items: PubItem[];
}
export interface PubColeccion {
  id: number;
  tipo: string;
  nombre: string;
  orden: number;
  categorias: PubCategoria[];
}
export interface PublicMenu {
  negocio: {
    nombre: string;
    slug: string;
    modo_vitrina: string;
    idioma_default: string;
    idiomas: string[];
    whatsapp: string;
    opciones_entrega: Entrega[];
  };
  disponible: boolean;
  modulos: string[];
  tema: {
    color_primario: string;
    color_secundario: string;
    tipografia: string;
    logo: string | null;
  };
  destacados: { item_id: number; titulo: TituloDestacado }[];
  colecciones: PubColeccion[];
}

export async function getPublicMenu(slug: string): Promise<PublicMenu> {
  const { data } = await api.get<PublicMenu>(`/public/${slug}/menu/`);
  return data;
}

// ---- Pedidos (Fase 2) ----
export interface PedidoLinea {
  id: number;
  nombre: string;
  cantidad: number;
  precio_unitario: string;
  /** Lo que costaba sin la oferta; null si se vendió sin oferta. */
  precio_normal: string | null;
  notas: string;
}
export interface Pedido {
  id: number;
  numero: string;
  token: string;
  nombre_cliente: string;
  telefono: string;
  tipo: string;
  mesa_texto: string;
  nota: string;
  metodo_pago: string;
  metodo_pago_label: string;
  estado: string;
  estado_label: string;
  subtotal: string;
  propina: string;
  descuento: string;
  cupon_codigo: string;
  total: string;
  eta_min: number;
  creado: string;
  origen: string;
  canal: string;
  entrega: string;
  entrega_label: string;
  entrega_direccion: string;
  entrega_zona: string;
  lineas: PedidoLinea[];
}
export interface PedidoCreate {
  nombre_cliente: string;
  telefono?: string;
  tipo: string;
  mesa_texto?: string;
  nota?: string;
  metodo_pago?: string;
  propina?: number;
  cupon_codigo?: string;
  entrega?: string;
  entrega_direccion?: string;
  entrega_zona?: string;
  items: { item_id: number; variante_id?: number; opciones?: Record<string, string[]>; cantidad: number; precio_visto?: string }[];
}
export interface CuponValidacion {
  valido: boolean;
  descuento: string;
  codigo: string;
  mensaje: string;
}
export async function validarCupon(slug: string, codigo: string, subtotal: number): Promise<CuponValidacion> {
  const { data } = await api.post<CuponValidacion>(`/public/${slug}/cupon/`, { codigo, subtotal });
  return data;
}

export async function createPedido(slug: string, payload: PedidoCreate): Promise<Pedido> {
  const { data } = await api.post<Pedido>(`/public/${slug}/pedidos/`, payload);
  return data;
}
export async function getPedido(slug: string, token: string): Promise<Pedido> {
  const { data } = await api.get<Pedido>(`/public/${slug}/pedidos/${token}/`);
  return data;
}
