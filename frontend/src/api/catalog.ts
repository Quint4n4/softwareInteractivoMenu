import { api, fetchAll } from "./client";
import type { Grupo, TituloDestacado } from "./public";

export type { Grupo };

export interface Coleccion {
  id: number;
  tipo: "menu" | "catalogo";
  nombre: string;
  activo: boolean;
  orden: number;
}

export interface Categoria {
  id: number;
  coleccion_id: number;
  nombre: string;
  /** Foto que ve el cliente: la que se subió o la del producto elegido. */
  imagen: string | null;
  imagen_item_id: number | null;
  ilustracion: string;
  orden: number;
  activo: boolean;
  i18n: Record<string, unknown>;
}

export interface Variante {
  id: number;
  item_id: number;
  nombre: string;
  precio_extra: string;
  stock: number | null;
}

export interface ItemFoto {
  id: number;
  imagen: string;
  orden: number;
}

export interface Item {
  id: number;
  categoria_id: number;
  nombre: string;
  descripcion: string;
  precio: string;
  moneda: string;
  imagen: string | null;
  disponible: boolean;
  destacado: boolean;
  etiqueta: string;
  es_paquete: boolean;
  incluye: string[];
  orden: number;
  sku: string;
  stock: number | null;
  tiempo_preparacion: number | null;
  limite_diario: number | null;
  i18n: Record<string, unknown>;
  variantes: Variante[];
  grupos: Grupo[];
  fotos: ItemFoto[];
  sin_existencias: boolean;
}

// ---- Colecciones ----
export async function listColecciones(): Promise<Coleccion[]> {
  return fetchAll<Coleccion>("/colecciones/");
}
export async function createColeccion(payload: {
  tipo?: string;
  nombre: string;
  orden?: number;
}): Promise<Coleccion> {
  const { data } = await api.post<Coleccion>("/colecciones/", payload);
  return data;
}

// ---- Categorías ----
export async function listCategorias(): Promise<Categoria[]> {
  return fetchAll<Categoria>("/categorias/");
}
export async function createCategoria(payload: {
  coleccion_id: number;
  nombre: string;
  orden?: number;
}): Promise<Categoria> {
  const { data } = await api.post<Categoria>("/categorias/", payload);
  return data;
}
export async function updateCategoria(
  id: number,
  payload: { nombre?: string; orden?: number; i18n?: Record<string, unknown> },
): Promise<Categoria> {
  const { data } = await api.patch<Categoria>(`/categorias/${id}/`, payload);
  return data;
}
export async function uploadCategoriaImagen(id: number, file: File): Promise<Categoria> {
  const form = new FormData();
  form.append("imagen", file);
  const { data } = await api.post<Categoria>(`/categorias/${id}/imagen/`, form);
  return data;
}
/** Usa la foto de un producto o una ilustración, sin subir nada. */
export async function elegirCategoriaImagen(id: number, eleccion: { item_id: number } | { ilustracion: string }): Promise<void> {
  await api.put(`/categorias/${id}/imagen/`, eleccion);
}
export async function deleteCategoriaImagen(id: number): Promise<void> {
  await api.delete(`/categorias/${id}/imagen/`);
}
export async function deleteCategoria(id: number): Promise<void> {
  await api.delete(`/categorias/${id}/`);
}

// ---- Ítems ----
export interface ItemInput {
  categoria_id: number;
  nombre: string;
  precio: string;
  descripcion?: string;
  etiqueta?: string;
  es_paquete?: boolean;
  incluye?: string[];
  orden?: number;
  sku?: string;
  stock?: number | null;
  tiempo_preparacion?: number | null;
  limite_diario?: number | null;
  i18n?: Record<string, unknown>;
  grupos?: Grupo[];
}

export async function listItems(): Promise<Item[]> {
  return fetchAll<Item>("/items/");
}
export async function createItem(payload: ItemInput): Promise<Item> {
  const { data } = await api.post<Item>("/items/", payload);
  return data;
}
export async function updateItem(id: number, payload: Partial<ItemInput>): Promise<Item> {
  const { data } = await api.patch<Item>(`/items/${id}/`, payload);
  return data;
}
export async function setDisponible(id: number, disponible: boolean): Promise<Item> {
  const { data } = await api.post<Item>(`/items/${id}/disponibilidad/`, { disponible });
  return data;
}
export async function uploadItemImagen(id: number, file: File): Promise<Item> {
  const form = new FormData();
  form.append("imagen", file);
  const { data } = await api.post<Item>(`/items/${id}/imagen/`, form);
  return data;
}
export async function addItemFoto(id: number, file: File): Promise<ItemFoto> {
  const form = new FormData();
  form.append("imagen", file);
  const { data } = await api.post<ItemFoto>(`/items/${id}/fotos/`, form);
  return data;
}
export async function deleteItemFoto(id: number, fotoId: number): Promise<void> {
  await api.delete(`/items/${id}/fotos/${fotoId}/`);
}
export async function deleteItem(id: number): Promise<void> {
  await api.delete(`/items/${id}/`);
}

// ---- Portada ----
export interface Destacado {
  item_id: number;
  titulo: TituloDestacado;
}
export async function listDestacados(): Promise<Destacado[]> {
  const { data } = await api.get<Destacado[]>("/destacados/");
  return data;
}
/** Reemplaza la lista completa, en ese orden. */
export async function saveDestacados(destacados: Destacado[]): Promise<Destacado[]> {
  const { data } = await api.put<Destacado[]>("/destacados/", { destacados });
  return data;
}

// ---- Variantes ----
export async function createVariante(payload: {
  item_id: number;
  nombre: string;
  precio_extra: string;
  stock?: number | null;
}): Promise<Variante> {
  const { data } = await api.post<Variante>("/variantes/", payload);
  return data;
}
export async function updateVariante(
  id: number,
  payload: { nombre: string; precio_extra: string; stock?: number | null },
): Promise<Variante> {
  const { data } = await api.patch<Variante>(`/variantes/${id}/`, payload);
  return data;
}
export async function deleteVariante(id: number): Promise<void> {
  await api.delete(`/variantes/${id}/`);
}
