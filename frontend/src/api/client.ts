import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8001/api";

// Convierte una ruta de medios relativa ("/media/...") en URL absoluta del backend,
// para que el navegador (en otro puerto) cargue las imágenes correctamente.
export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  const origin = API_URL.replace(/\/api\/?$/, "");
  return origin + path;
}

const ACCESS_KEY = "vd_access";
const REFRESH_KEY = "vd_refresh";

export function setTokens(access: string, refresh: string): void {
  localStorage.setItem(ACCESS_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
}
export function clearTokens(): void {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}
export function getAccess(): string | null {
  return localStorage.getItem(ACCESS_KEY);
}
export function getRefresh(): string | null {
  return localStorage.getItem(REFRESH_KEY);
}

export const api = axios.create({ baseURL: API_URL });

/** Trae TODAS las páginas de una lista paginada (el backend entrega 50 por página). */
export async function fetchAll<T>(url: string): Promise<T[]> {
  type Page = { count: number; results: T[] };
  const { data } = await api.get<Page | T[]>(url);
  if (Array.isArray(data)) return data;
  const size = data.results.length;
  const pages = size ? Math.ceil(data.count / size) : 1;
  const rest = await Promise.all(
    Array.from({ length: pages - 1 }, (_, i) => api.get<Page>(url, { params: { page: i + 2 } })),
  );
  return [data, ...rest.map((r) => r.data)].flatMap((p) => p.results);
}

/** Primer mensaje legible de un error de la API; `fallback` si no trae ninguno. */
export function apiError(e: unknown, fallback: string): string {
  if (!axios.isAxiosError(e) || !e.response) return fallback;
  if (e.response.status === 429) return "Hay muchas solicitudes en este momento. Espera un minuto e intenta de nuevo.";
  if (e.response.status >= 500) return fallback;
  let d: unknown = e.response.data;
  while (d && typeof d === "object") d = Object.values(d)[0];
  return typeof d === "string" && d.trim() ? d : fallback;
}

// Adjunta el access token a cada petición.
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccess();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Ante un 401, intenta refrescar el token una sola vez.
let refreshing: Promise<string | null> | null = null;

async function refreshAccess(): Promise<string | null> {
  const refresh = getRefresh();
  if (!refresh) return null;
  try {
    const { data } = await axios.post(`${API_URL}/auth/token/refresh/`, { refresh });
    localStorage.setItem(ACCESS_KEY, data.access);
    return data.access as string;
  } catch {
    clearTokens();
    return null;
  }
}

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retry?: boolean };
    if (error.response?.status === 401 && original && !original._retry) {
      original._retry = true;
      refreshing = refreshing ?? refreshAccess();
      const newToken = await refreshing;
      refreshing = null;
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      }
    }
    return Promise.reject(error);
  },
);
