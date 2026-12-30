// Cliente del panel de PLATAFORMA (super-admin). Todo pasa por el cliente
// central `api` (axios con refresh automático). El backend es la autoridad de
// permisos: estos endpoints ya exigen IsPlatformAdmin (403 si no eres admin).
import { api, fetchAll } from "./client";

export interface AdminNegocio {
  id: string;
  nombre: string;
  slug: string;
  tipo_negocio: string;
  modo_vitrina: string;
  idiomas: string[];
  activo: boolean;
  plan: number | null;
  plan_nombre: string | null;
  owner_email: string | null;
  proximo_cobro: string | null;
  estado_pago: string;
  modulos_activos: { clave: string; nombre: string; extra: boolean }[];
  /** Lo que toca cobrar: plan + extras. */
  cobro_total: string;
  se_pausa_el: string | null;
  en_prueba: boolean;
  /** El próximo cobro es el paquete del plan con tarjetas NFC. */
  con_tarjetas: boolean;
  tiene_pagos: boolean;
  creado: string;
}

export interface AdminPlan {
  id: number;
  nombre: string;
  precio_base: string;
  descripcion: string;
  ciclo: string;
  modulos: string[];
  /** Paquete opcional: primer año del plan + tarjetas NFC a un solo precio. */
  tarjetas: number;
  precio_paquete: string | null;
}

export type PlanPayload = Omit<AdminPlan, "id">;

export interface ModuloOverview {
  clave: string;
  nombre: string;
  descripcion: string;
  precio_addon: string;
  /** Viene en el plan: no se cobra aparte ni se apaga suelto. */
  incluido: boolean;
  activo: boolean;
  precio_aplicado: string | null;
}

export interface ModuloCatalog {
  clave: string;
  nombre: string;
  descripcion: string;
  precio_addon: string;
}

export interface PlatformStats {
  negocios_total: number;
  negocios_activos: number;
  negocios_suspendidos: number;
  negocios_vencidos: number;
  mrr: string;
  ventas_total: string;
  pedidos_total: number;
  ventas_por_mes: { mes: string; total: string }[];
  por_cobrar_mes: string;
  cobrado_mes: string;
}

export interface Pago {
  id: number;
  fecha: string;
  monto: string;
  metodo: string;
  metodo_label: string;
  nota: string;
  plan_nombre: string;
  tarjetas: number;
  cubre_hasta: string;
}

export interface NuevoNegocio {
  username: string;
  email: string;
  password: string;
  nombre_negocio: string;
  slug?: string;
}

// ---- Negocios ----
export async function listNegocios(): Promise<AdminNegocio[]> {
  return fetchAll<AdminNegocio>("/admin/negocios/");
}
export async function getNegocio(id: string): Promise<AdminNegocio> {
  const { data } = await api.get<AdminNegocio>(`/admin/negocios/${id}/`);
  return data;
}
export async function crearNegocio(payload: NuevoNegocio): Promise<AdminNegocio> {
  const { data } = await api.post<AdminNegocio>("/admin/negocios/", payload);
  return data;
}
export async function suspenderNegocio(id: string): Promise<AdminNegocio> {
  const { data } = await api.post<AdminNegocio>(`/admin/negocios/${id}/suspender/`);
  return data;
}
export async function reactivarNegocio(id: string): Promise<AdminNegocio> {
  const { data } = await api.post<AdminNegocio>(`/admin/negocios/${id}/reactivar/`);
  return data;
}
export async function asignarPlan(id: string, plan_id: number | null): Promise<AdminNegocio> {
  const { data } = await api.patch<AdminNegocio>(`/admin/negocios/${id}/`, { plan_id });
  return data;
}
export async function iniciarPrueba(id: string): Promise<AdminNegocio> {
  const { data } = await api.post<AdminNegocio>(`/admin/negocios/${id}/prueba/`);
  return data;
}
export async function setConTarjetas(id: string, con_tarjetas: boolean): Promise<AdminNegocio> {
  const { data } = await api.patch<AdminNegocio>(`/admin/negocios/${id}/`, { con_tarjetas });
  return data;
}
export async function listPagos(id: string): Promise<Pago[]> {
  const { data } = await api.get<Pago[]>(`/admin/negocios/${id}/pago/`);
  return data;
}
export async function registrarPago(id: string, payload: { monto: string; metodo: string; nota: string }): Promise<AdminNegocio> {
  const { data } = await api.post<AdminNegocio>(`/admin/negocios/${id}/pago/`, payload);
  return data;
}
export async function setProximoCobro(id: string, proximo_cobro: string | null): Promise<AdminNegocio> {
  const { data } = await api.patch<AdminNegocio>(`/admin/negocios/${id}/`, { proximo_cobro });
  return data;
}
export async function resetPassword(id: string): Promise<{ password: string }> {
  const { data } = await api.post<{ password: string }>(`/admin/negocios/${id}/reset-password/`);
  return data;
}

// ---- Planes ----
export async function listPlanes(): Promise<AdminPlan[]> {
  const { data } = await api.get<AdminPlan[]>("/admin/planes/");
  return data;
}
export async function crearPlan(payload: PlanPayload): Promise<AdminPlan> {
  const { data } = await api.post<AdminPlan>("/admin/planes/", payload);
  return data;
}
export async function actualizarPlan(id: number, payload: PlanPayload): Promise<AdminPlan> {
  const { data } = await api.patch<AdminPlan>(`/admin/planes/${id}/`, payload);
  return data;
}
export async function eliminarPlan(id: number): Promise<void> {
  await api.delete(`/admin/planes/${id}/`);
}

// ---- Estadísticas de la plataforma ----
export async function getPlatformStats(): Promise<PlatformStats> {
  const { data } = await api.get<PlatformStats>("/admin/stats/");
  return data;
}

// ---- Módulos ----
export async function listModulosDe(id: string): Promise<ModuloOverview[]> {
  const { data } = await api.get<ModuloOverview[]>(`/admin/negocios/${id}/modulos/`);
  return data;
}
export async function setModulo(
  id: string,
  clave: string,
  activo: boolean,
  precio_aplicado?: string,
): Promise<ModuloOverview[]> {
  const { data } = await api.post<ModuloOverview[]>(`/admin/negocios/${id}/modulos/`, {
    clave,
    activo,
    precio_aplicado,
  });
  return data;
}
export async function listModulosCatalog(): Promise<ModuloCatalog[]> {
  const { data } = await api.get<ModuloCatalog[]>("/admin/modulos/");
  return data;
}
