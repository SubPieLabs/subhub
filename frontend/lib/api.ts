export type ApiFetch = (path: string, init?: RequestInit) => Promise<Response>;

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "/api/v1";

export const apiFetch: ApiFetch = (path, init = {}) => {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return fetch(`${API_BASE}${normalized}`, {
    credentials: "include",
    ...init,
  });
};
