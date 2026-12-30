// Cupones / promociones del negocio (panel del dueño). Requiere el módulo
// "promociones" activo; si no, el backend responde 403.
import { api } from "./client";

export interface Cupon {
  id: number;
  codigo: string;
  tipo: string; // "porcentaje" | "monto"
  tipo_label: string;
  valor: string;
  activo: boolean;
  min_compra: string;
  expira: string | null;
  usos_max: number | null;
  usos: number;
}

export interface CuponInput {
  codigo: string;
  tipo: string;
  valor: string;
  min_compra?: string;
  expira?: string | null;
  usos_max?: number | null;
}

export async function listCupones(): Promise<Cupon[]> {
  const { data } = await api.get<Cupon[]>("/cupones/");
  return data;
}
export async function createCupon(payload: CuponInput): Promise<Cupon> {
  const { data } = await api.post<Cupon>("/cupones/", payload);
  return data;
}
export async function updateCupon(id: number, payload: Partial<CuponInput>): Promise<Cupon> {
  const { data } = await api.patch<Cupon>(`/cupones/${id}/`, payload);
  return data;
}
export async function setCuponActivo(id: number, activo: boolean): Promise<Cupon> {
  const { data } = await api.post<Cupon>(`/cupones/${id}/activo/`, { activo });
  return data;
}
export async function deleteCupon(id: number): Promise<void> {
  await api.delete(`/cupones/${id}/`);
}

// ---- Ofertas por producto ----
export interface OfertaInput {
  item_id: number;
  tipo: "porcentaje" | "precio";
  valor: string;
  /** 0 = lunes … 6 = domingo */
  dias: number[];
  hora_inicio: string | null;
  hora_fin: string | null;
  termina: string | null;
}
export interface Oferta extends OfertaInput {
  id: number;
  activo: boolean;
  /** Precio ya con descuento; null si el normal bajó y la oferta ya no lo mejora. */
  precio: string | null;
  vigente: boolean;
  terminada: boolean;
}

export async function listOfertas(): Promise<Oferta[]> {
  const { data } = await api.get<Oferta[]>("/ofertas/");
  return data;
}
export async function saveOferta(id: number | null, payload: OfertaInput): Promise<Oferta> {
  const { data } = id ? await api.put<Oferta>(`/ofertas/${id}/`, payload) : await api.post<Oferta>("/ofertas/", payload);
  return data;
}
export async function setOfertaActiva(id: number, activo: boolean): Promise<Oferta> {
  const { data } = await api.post<Oferta>(`/ofertas/${id}/activo/`, { activo });
  return data;
}
export async function deleteOferta(id: number): Promise<void> {
  await api.delete(`/ofertas/${id}/`);
}
