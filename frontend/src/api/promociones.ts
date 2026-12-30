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
