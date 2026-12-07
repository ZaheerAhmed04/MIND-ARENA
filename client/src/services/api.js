import { auth } from './firebase';

const API_BASE = import.meta.env.DEV ? import.meta.env.VITE_API_URL || '' : '';

export function getApiUrl(path) {
  return `${API_BASE}${path}`;
}

export async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  const authToken = (await auth?.currentUser?.getIdToken()) || token;
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(getApiUrl(path), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}
